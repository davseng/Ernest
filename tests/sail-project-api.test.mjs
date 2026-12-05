import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { sailDatabase, OWNER, OTHER, voyage, person } from "./helpers/sail-database.mjs";
import { loadTypeScript } from "./helpers/load-typescript.mjs";

const key = randomBytes(32).toString("hex");
const env = {
  SAIL_PROJECT_KEY_SHA256: createHash("sha256").update(key).digest("hex"),
  SAIL_PROJECT_OWNER_ID: OWNER,
  SAIL_PROJECT_ASSET_ID: "vessel",
};
const request = (authorization) => new Request("https://example.invalid/api/sail/v1/trips", {
  headers: authorization ? { authorization } : {},
});

test("Project API rejects missing or incorrect credentials before querying and hides backend failures", async () => {
  const { readSailProjectTrips } = await loadTypeScript("src/data/sail-project-api.ts");
  let calls = 0;
  const read = async () => {
    calls++;
    throw new Error("private backend failure");
  };
  for (const authorization of [undefined, "Basic abc", `Bearer ${"1".repeat(64)}`]) {
    const res = await readSailProjectTrips(request(authorization), env, read);
    assert.equal(res.status, 401);
    assert.equal(res.headers.get("cache-control"), "private, no-store");
  }
  assert.equal((await readSailProjectTrips(request(`Bearer ${key}`), {}, read)).status, 503);
  assert.equal(calls, 0);
  const failure = await readSailProjectTrips(request(`Bearer ${key}`), env, read);
  assert.equal(failure.status, 503);
  assert.deepEqual(await failure.json(), { error: "unavailable" });
  assert.equal(calls, 1);
});

test("Project API returns only the configured vessel's active trips and minimal planning data", async () => {
  const { db, sql, store } = await sailDatabase();
  try {
    for (const name of [
      "028_sail_photos.sql",
      "029_sail_position.sql",
      "030_sail_optional_email.sql",
      "031_sail_timeline_notifications.sql",
    ]) await db.exec(await readFile(`migrations/${name}`, "utf8"));
    const { createSailTimelineStore } = await loadTypeScript("src/data/sail-timeline-store.ts");
    const { readSailProjectTrips } = await loadTypeScript("src/data/sail-project-api.ts");
    const timeline = createSailTimelineStore(sql);
    await db.query("INSERT INTO assets VALUES ('second', $1, 'Second vessel')", [OWNER]);
    assert.deepEqual(await timeline.projectTrips(OWNER, "vessel"), []);
    const trip = await store.save(OWNER, "vessel", null, voyage(), undefined, {
      crewNeeded: 0,
      passengerPlaces: null,
      note: "Private availability note",
    });
    await store.save(OWNER, "vessel", null, voyage({ status: "cancelled" }));
    await store.save(OWNER, "second", null, voyage({ title: "Other asset" }));
    await store.save(OTHER, "other", null, voyage({ title: "Other owner" }));
    const accepted = await store.addPerson(trip, OWNER, person({ fullName: "Jamie" }));
    const invite = await store.issue(trip, OWNER, accepted);
    await store.respond(invite.token, "accepted", 1, 2);
    await store.addPerson(trip, OWNER, person({ fullName: "Taylor", email: null }));
    const read = (owner, asset) => timeline.projectTrips(owner, asset);
    const res = await readSailProjectTrips(request(`Bearer ${key}`), env, read);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.trips.length, 1);
    assert.deepEqual(body.trips[0], {
      id: trip,
      title: "Coastal passage",
      departurePort: "Port A",
      arrivalPort: "Port B",
      departureFrom: "2026-11-10",
      departureTo: "2026-11-15",
      arrivalEstimate: "2026-11-18",
      timingNote: "Waiting for a suitable weather window.",
      status: "planning",
      revision: 1,
      published: false,
      crewNeeded: 0,
      passengerPlaces: null,
      roster: [
        { name: "Jamie", role: "crew", response: "confirmed" },
        { name: "Taylor", role: "crew", response: "draft" },
      ],
    });
    await store.save(OWNER, "vessel", trip, voyage({ arrivalPort: "Port C" }), 1);
    assert.equal((await timeline.projectTrips(OWNER, "vessel"))[0].roster[0].response, "needs_reconfirmation");
    assert.equal(await timeline.projectTrips(OTHER, "vessel"), null);
    assert.equal((await readSailProjectTrips(request(`Bearer ${key}`), {
      ...env,
      SAIL_PROJECT_ASSET_ID: "other",
    }, read)).status, 503);
  } finally {
    await db.close();
  }
});

test("Preview create requires a distinct key and the isolated Preview branch", async () => {
  const { sailProjectPreviewWriteAccess } = await loadTypeScript("src/data/sail-project-api.ts");
  const createKey = randomBytes(32).toString("hex");
  const preview = {
    ...env,
    VERCEL_ENV: "preview",
    VERCEL_GIT_COMMIT_REF: "preview",
    SAIL_PROJECT_PREVIEW_CREATE_KEY_SHA256: createHash("sha256").update(createKey).digest("hex"),
  };
  const authorize = (secret, config) =>
    sailProjectPreviewWriteAccess(request(`Bearer ${secret}`), config);
  assert.equal(authorize(createKey, { ...preview, VERCEL_ENV: "production" }).status, 503);
  assert.equal(authorize(createKey, { ...preview, VERCEL_GIT_COMMIT_REF: "other" }).status, 503);
  assert.equal(authorize(key, { ...preview, SAIL_PROJECT_PREVIEW_CREATE_KEY_SHA256: env.SAIL_PROJECT_KEY_SHA256 }).status, 503);
  assert.equal(authorize(key, preview).status, 401);
  assert.deepEqual(authorize(createKey, preview), { ownerId: OWNER, assetId: "vessel" });
});

test("Production commit requires a dedicated write key and rejects Preview credentials", async () => {
  const { sailProjectTripCommitAccess } = await loadTypeScript("src/data/sail-project-api.ts");
  const writeKey = randomBytes(32).toString("hex");
  const cfg = {
    ...env,
    VERCEL_ENV: "production",
    SAIL_PROJECT_WRITE_KEY_SHA256: createHash("sha256").update(writeKey).digest("hex"),
  };
  const check = (secret, config) => sailProjectTripCommitAccess(request(`Bearer ${secret}`), config);
  assert.equal(check(key, cfg).status, 401);
  assert.equal(check(writeKey, { ...cfg, VERCEL_ENV: "preview" }).status, 503);
  assert.equal(check(key, { ...cfg, SAIL_PROJECT_WRITE_KEY_SHA256: env.SAIL_PROJECT_KEY_SHA256 }).status, 503);
  assert.deepEqual(check(writeKey, cfg), { ownerId: OWNER, assetId: "vessel" });
});

test("trip plan tokens reject changes, cross-environment replay and expired plans", async () => {
  const { readSailTripPlan, signSailTripPlan } = await loadTypeScript("src/data/sail-trip-plan-token.ts");
  const binding = { ownerId: OWNER, assetId: "vessel", environment: "preview" };
  const input = { operation: "create", changes: { title: "Draft" } };
  const token = signSailTripPlan("synthetic secret", binding, "create", input);
  assert.deepEqual(readSailTripPlan("synthetic secret", binding, token).input, input);
  assert.equal(readSailTripPlan("other secret", binding, token), null);
  assert.equal(readSailTripPlan("synthetic secret", { ...binding, environment: "production" }, token), null);
  const [payload, mac] = token.split(".");
  assert.equal(readSailTripPlan("synthetic secret", binding, `A${payload}.${mac}`), null);
  const now = Date.now;
  try {
    Date.now = () => now() + 31 * 60_000;
    assert.equal(readSailTripPlan("synthetic secret", binding, token), null);
  } finally {
    Date.now = now;
  }
});
