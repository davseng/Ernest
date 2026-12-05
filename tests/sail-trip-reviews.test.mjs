import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { sailDatabase, OWNER, OTHER, voyage, person } from "./helpers/sail-database.mjs";
import { loadTypeScript } from "./helpers/load-typescript.mjs";

test("trip reviews are owner-approved, idempotent, revision-safe and preserve archive history", async () => {
  const { db, sql, store } = await sailDatabase();
  try {
    for (const name of [
      "028_sail_photos.sql", "029_sail_position.sql", "030_sail_optional_email.sql",
      "031_sail_timeline_notifications.sql", "032_sail_trip_reviews.sql",
    ]) await db.exec(await readFile(`migrations/${name}`, "utf8"));
    const { createSailTripReviewStore } = await loadTypeScript("src/data/sail-trip-review-store.ts");
    const { createSailTimelineStore } = await loadTypeScript("src/data/sail-timeline-store.ts");
    const reviews = createSailTripReviewStore(sql);
    const timeline = createSailTimelineStore(sql);
    const create = { requestId: randomUUID(), operation: "create", changes: { title: "Draft trip" }, availability: { crewNeeded: 0 } };
    const propose = (patch) => reviews.propose(OWNER, "vessel", { requestId: randomUUID(), ...patch });
    const prepared = await reviews.prepare(OWNER, "vessel", create);
    assert.equal(prepared.display.draft.crewNeeded, 0);
    assert.equal(prepared.display.draft.published, false);
    assert.equal((await db.query("SELECT count(*)::int AS count FROM sail_trip_reviews")).rows[0].count, 0);
    const review = await propose(prepared.input);
    assert.equal(await propose(create), review);
    await assert.rejects(propose({ ...create, changes: { title: "Another draft" } }), /new request ID/);
    assert.equal(await reviews.get(OTHER, review), null);
    await assert.rejects(reviews.approve(OTHER, review), /unavailable/);
    assert.deepEqual(await store.ownerList(OWNER), []);
    await assert.rejects(propose({ ...create, requestId: randomUUID(), changes: { title: "Public", published: true } }), /unsupported/);
    await assert.rejects(reviews.approve(OWNER, review, { assetId: "other", operation: "create" }), /unavailable/);
    const draftId = await reviews.approve(OWNER, review, { assetId: "vessel", operation: "create" });
    assert.equal(await reviews.approve(OWNER, review), draftId);
    const [draft] = await store.ownerList(OWNER);
    assert.equal(draft.id, draftId);
    assert.equal(draft.published, false);
    assert.equal(draft.departureFrom, null);
    assert.equal((await timeline.projectTrips(OWNER, "vessel"))[0].crewNeeded, 0);

    const id = await store.save(OWNER, "vessel", null, voyage({ published: true }));
    const participant = await store.addPerson(id, OWNER, person());
    const { token } = await store.issue(id, OWNER, participant);
    await store.respond(token, "accepted", 1, 2);
    const update = { operation: "update", voyageId: id, expectedRevision: 1, changes: { arrivalPort: "New port" } };
    const plan = await reviews.prepare(OWNER, "vessel", { ...update, requestId: randomUUID() });
    assert.deepEqual(plan.display.update.changes, [{ field: "arrivalPort", before: "Port B", after: "New port" }]);
    const first = await propose(plan.input);
    const stale = await propose(update);
    await assert.rejects(reviews.approve(OWNER, first, { assetId: "vessel", operation: "create" }), /unavailable/);
    await reviews.approve(OWNER, first, { assetId: "vessel", operation: "update" });
    await assert.rejects(reviews.approve(OWNER, stale, { assetId: "vessel", operation: "update" }), /trip changed/);
    assert.equal((await store.ownerVoyage(id, OWNER)).arrivalPort, "New port");
    assert.equal((await timeline.projectTrips(OWNER, "vessel")).find((trip) => trip.id === id).roster[0].response, "needs_reconfirmation");

    const archive = await propose({ operation: "archive", voyageId: id, expectedRevision: 2 });
    await assert.rejects(reviews.approve(OWNER, archive, { assetId: "vessel", operation: "update" }), /unavailable/);
    await reviews.approve(OWNER, archive, { assetId: "vessel", operation: "archive" });
    assert.equal(await reviews.approve(OWNER, archive), id);
    assert.ok((await store.ownerVoyage(id, OWNER)).archivedAt);
    assert.equal(await store.publicVoyage(id), null);
    assert.equal(await store.guest(token), null);
    assert.equal((await store.participants(id, OWNER))[0].status, "accepted");
    assert.deepEqual((await timeline.projectTrips(OWNER, "vessel")).map(({ id }) => id), [draftId]);
    await assert.rejects(store.issue(id, OWNER, participant), /closed/);
    await reviews.restore(OTHER, id);
    assert.ok((await store.ownerVoyage(id, OWNER)).archivedAt);
    await reviews.restore(OWNER, id);
    const restored = await store.ownerVoyage(id, OWNER);
    assert.equal(restored.archivedAt, null);
    assert.equal(restored.published, false);
    assert.equal(await store.guest(token), null);

    const expired = await propose({ ...create, requestId: randomUUID() });
    await db.query("UPDATE sail_trip_reviews SET expires_at=now() WHERE id=$1", [expired]);
    await assert.rejects(reviews.approve(OWNER, expired), /expired/);
  } finally {
    await db.close();
  }
});
