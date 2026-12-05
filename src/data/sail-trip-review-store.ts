import { createHash } from "node:crypto";
import type { Sql } from "postgres";
import { blankVoyage, parseVoyage, type VoyageInput } from "../domain/sail";
import { parseSailAvailability } from "../domain/sail-timeline";
import { createSailStore } from "./sail-store";

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
export const sailTripReviewFields = [
  "title", "summary", "departurePort", "arrivalPort",
  "departureFrom", "departureTo", "arrivalEstimate", "timingNote",
] as const;

export type SailTripReviewOperation = "create" | "update" | "archive";
type Review = {
  id: string;
  operation: SailTripReviewOperation;
  assetId: string;
  voyageId: string | null;
  expectedRevision: number | null;
  before: VoyageInput | null;
  after: VoyageInput | null;
  initialAvailability: ReturnType<typeof parseSailAvailability> | null;
  resultId: string | null;
  expired: boolean;
};
export class SailReviewError extends Error {}

function parseRequest(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new SailReviewError("Enter a trip change.");
  const { requestId, operation, voyageId, expectedRevision, changes, availability } =
    input as Record<string, unknown>;
  if (typeof requestId !== "string" || !uuid.test(requestId))
    throw new SailReviewError("A request UUID is required.");
  if (operation !== "create" && operation !== "update" && operation !== "archive")
    throw new SailReviewError("Choose create, update, or archive.");
  if (operation !== "create" && (
    typeof voyageId !== "string" || !uuid.test(voyageId) ||
    !Number.isSafeInteger(expectedRevision) || Number(expectedRevision) < 1
  )) throw new SailReviewError("Read the current trip before proposing a change.");
  const patch = changes ?? {};
  if (typeof patch !== "object" || Array.isArray(patch))
    throw new SailReviewError("Enter trip fields to change.");
  for (const field of Object.keys(patch)) {
    if (!sailTripReviewFields.some((key) => key === field))
      throw new SailReviewError("The proposal contains an unsupported trip field.");
    const value = (patch as Record<string, unknown>)[field];
    if (value !== null && typeof value !== "string")
      throw new SailReviewError("Trip fields must be text or null.");
  }
  if (operation === "archive" && Object.keys(patch).length)
    throw new SailReviewError("Archive reviews only change archive status.");
  if (operation !== "create" && availability !== undefined)
    throw new SailReviewError("Initial spaces are only used for new trips.");
  let initialAvailability = null;
  if (operation === "create") {
    try {
      initialAvailability = parseSailAvailability(availability ?? {});
    } catch (error) {
      throw new SailReviewError((error as Error).message);
    }
  }
  return {
    requestId, operation: operation as SailTripReviewOperation, initialAvailability,
    voyageId: operation === "create" ? null : voyageId as string,
    expectedRevision: operation === "create" ? null : expectedRevision as number,
    patch,
  };
}

export function createSailTripReviewStore(sql: Sql) {
  const sail = createSailStore(sql);
  async function get(owner: string, id: string, tx = sql, lock = false) {
    if (!uuid.test(id)) return null;
    const [row] = await tx.unsafe<Review[]>(
      `SELECT r.id,r.operation,r.asset_id AS "assetId",r.voyage_id AS "voyageId",
        r.expected_revision AS "expectedRevision",r.before_plan AS "before",
        r.after_plan AS "after",r.initial_availability AS "initialAvailability",r.result_id AS "resultId",r.expires_at <= now() AS expired
        FROM sail_trip_reviews r JOIN assets a ON a.id=r.asset_id AND a.owner_id=r.owner_id
        WHERE r.owner_id=$1 AND r.id=$2${lock ? " FOR UPDATE OF r" : ""}`,
      [owner, id],
    );
    return row ?? null;
  }
  async function resolvePlan(owner: string, asset: string, request: ReturnType<typeof parseRequest>, tx: Sql) {
    const current = request.voyageId ? await sail.ownerVoyage(request.voyageId, owner, tx) : null;
    if (request.voyageId && (!current || current.assetId !== asset || current.archivedAt))
      throw new SailReviewError("Trip unavailable.");
    if (current && current.revision !== request.expectedRevision)
      throw new SailReviewError("The trip changed. Read it again before proposing a change.");
    const before = current ? parseVoyage(current) : null;
    let after: VoyageInput | null = null;
    if (request.operation !== "archive") {
      try {
        after = parseVoyage({ ...(before ?? blankVoyage()), ...request.patch });
      } catch (error) {
        throw new SailReviewError((error as Error).message);
      }
    }
    return { before, after };
  }

  return {
    get,
    async prepare(owner: string, asset: string, input: unknown) {
      const request = parseRequest(input);
      if (!(await sql`SELECT id FROM assets WHERE id=${asset} AND owner_id=${owner}`).length)
        throw new SailReviewError("Vessel unavailable.");
      const { before, after } = await resolvePlan(owner, asset, request, sql);
      const draft = request.operation === "create" && after ? {
        ...Object.fromEntries(sailTripReviewFields.map((field) => [field, after[field]])),
        crewNeeded: request.initialAvailability?.crewNeeded ?? null,
        passengerPlaces: request.initialAvailability?.passengerPlaces ?? null,
        availabilityNote: request.initialAvailability?.note ?? "",
        published: false,
      } : undefined;
      const update = request.operation === "update" && before && after ? {
        title: before.title,
        published: before.published,
        changes: sailTripReviewFields.flatMap((field) =>
          before[field] === after[field] ? [] : [{ field, before: before[field], after: after[field] }]
        ),
      } : undefined;
      const archive = request.operation === "archive" && before ? {
        title: before.title,
        published: before.published,
      } : undefined;
      return {
        input: {
          requestId: request.requestId,
          operation: request.operation,
          voyageId: request.voyageId,
          expectedRevision: request.expectedRevision,
          changes: request.patch,
          availability: request.initialAvailability ?? undefined,
        },
        display: { operation: request.operation, draft, update, archive },
      };
    },
    async propose(owner: string, asset: string, input: unknown) {
      const request = parseRequest(input);
      const requestHash = createHash("sha256").update(JSON.stringify({
        ...request, patch: Object.fromEntries(Object.entries(request.patch).sort(([a], [b]) => a.localeCompare(b))),
      })).digest("hex");
      return sql.begin(async (connection) => {
        const tx = connection as unknown as Sql;
        if (!(await tx`SELECT id FROM assets WHERE id=${asset} AND owner_id=${owner} FOR UPDATE`).length)
          throw new SailReviewError("Vessel unavailable.");
        const [existing] = await tx<{ id: string; expired: boolean; request_hash: string }[]>`
          SELECT id, request_hash, (expires_at <= now() AND result_id IS NULL) AS expired FROM sail_trip_reviews
          WHERE owner_id=${owner} AND asset_id=${asset} AND request_id=${request.requestId}`;
        if (existing?.expired) throw new SailReviewError("This review expired. Request a new review.");
        if (existing) {
          if (existing.request_hash !== requestHash)
            throw new SailReviewError("Use a new request ID for a different change.");
          return existing.id;
        }
        const [quota] = await tx<{ count: number }[]>`
          SELECT count(*)::int AS count FROM sail_trip_reviews WHERE owner_id=${owner}
          AND asset_id=${asset} AND result_id IS NULL AND expires_at>now()`;
        if (quota.count >= 25) throw new SailReviewError("Too many pending trip reviews.");
        const { before, after } = await resolvePlan(owner, asset, request, tx);
        const [created] = await tx<{ id: string }[]>`
          INSERT INTO sail_trip_reviews(request_id,request_hash,owner_id,asset_id,operation,voyage_id,
            expected_revision,before_plan,after_plan,initial_availability)
          VALUES (${request.requestId},${requestHash},${owner},${asset},${request.operation},${request.voyageId},
            ${request.expectedRevision},${before ? tx.json(before) : null},${after ? tx.json(after) : null},
            ${request.initialAvailability ? tx.json(request.initialAvailability) : null})
          RETURNING id`;
        return created.id;
      });
    },
    async approve(owner: string, id: string, preview?: { assetId: string; operation: SailTripReviewOperation }) {
      return sql.begin(async (connection) => {
        const tx = connection as unknown as Sql;
        const review = await get(owner, id, tx, true);
        if (!review || (preview && (
          review.assetId !== preview.assetId || review.operation !== preview.operation
        ))) throw new SailReviewError("Trip review unavailable.");
        if (review.resultId) return review.resultId;
        if (review.expired) throw new SailReviewError("This review expired. Ask Ernest to prepare it again.");
        const { assetId, voyageId, expectedRevision } = review;
        if (!(await tx`SELECT id FROM assets WHERE id=${assetId} AND owner_id=${owner} FOR UPDATE`).length)
          throw new SailReviewError("Vessel unavailable.");
        if (voyageId) {
          const current = await sail.ownerVoyage(voyageId, owner, tx, true);
          if (!current || current.assetId !== assetId || current.archivedAt || current.revision !== expectedRevision)
            throw new SailReviewError("The trip changed. Ask Ernest to prepare a new review.");
        }
        let resultId: string;
        if (review.operation === "archive" && voyageId) {
          await tx`UPDATE sail_voyages SET archived_at=now(),published=false,
            revision=revision+1,updated_at=now() WHERE id=${voyageId}`;
          await tx`UPDATE sail_participants SET token_hash=NULL,token_expires_at=NULL,revision=revision+1
            WHERE voyage_id=${voyageId} AND token_hash IS NOT NULL`;
          resultId = voyageId;
        } else {
          resultId = await sail.saveInTransaction(tx, owner, assetId, voyageId, review.after, expectedRevision ?? undefined, review.initialAvailability);
        }
        await tx`UPDATE sail_trip_reviews SET result_id=${resultId},approved_at=now() WHERE id=${id}`;
        return resultId;
      });
    },
    async restore(owner: string, id: string) {
      if (!uuid.test(id)) return;
      await sql`UPDATE sail_voyages v SET archived_at=NULL,revision=v.revision+1,updated_at=now()
        FROM assets a WHERE v.id=${id} AND v.asset_id=a.id AND v.owner_id=${owner}
          AND a.owner_id=${owner} AND v.archived_at IS NOT NULL`;
    },
  };
}
