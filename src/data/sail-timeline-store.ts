import type { Sql } from "postgres";
import {
  parseSailAvailability,
  type SailAvailability,
} from "../domain/sail-timeline";
export function createSailTimelineStore(sql: Sql) {
  return {
    async available() {
      return (
        (
          await sql`SELECT to_regclass('public.sail_availability') IS NOT NULL AS ready`
        )[0]?.ready === true
      );
    },
    async projectTrips(owner: string, assetId: string) {
      const [asset] = await sql<{ trips: unknown[] }[]>`
        SELECT COALESCE((
          SELECT jsonb_agg(trip.record ORDER BY trip.departure, trip.title, trip.id)
          FROM (
            SELECT v.id, v.title, v.departure_from AS departure, jsonb_build_object(
              'id', v.id,
              'title', v.title,
              'departurePort', NULLIF(v.departure_port, ''),
              'arrivalPort', NULLIF(v.arrival_port, ''),
              'departureFrom', v.departure_from,
              'departureTo', v.departure_to,
              'arrivalEstimate', v.arrival_estimate,
              'timingNote', NULLIF(v.timing_note, ''),
              'status', v.status,
              'revision', v.revision,
              'published', v.published,
              'crewNeeded', av.crew_needed,
              'passengerPlaces', av.passenger_places,
              'roster', COALESCE((
                SELECT jsonb_agg(jsonb_build_object(
                  'name', p.full_name,
                  'role', p.role,
                  'response', CASE
                    WHEN p.status = 'accepted' AND p.accepted_revision = v.revision THEN 'confirmed'
                    WHEN p.status = 'accepted' THEN 'needs_reconfirmation'
                    WHEN p.status = 'declined' THEN 'declined'
                    WHEN p.token_hash IS NULL THEN 'draft'
                    WHEN p.token_expires_at <= now() THEN 'expired'
                    ELSE 'awaiting_response'
                  END
                ) ORDER BY p.created_at, p.id)
                FROM sail_participants p
                WHERE p.voyage_id = v.id AND p.status <> 'cancelled'
              ), '[]'::jsonb)
            ) AS record
            FROM sail_voyages v
            LEFT JOIN sail_availability av ON av.voyage_id = v.id AND av.owner_id = v.owner_id
            WHERE v.asset_id = a.id AND v.owner_id = a.owner_id
              AND v.status IN ('planning', 'ready', 'underway')
              AND to_jsonb(v)->>'archived_at' IS NULL
          ) trip
        ), '[]'::jsonb) AS trips
        FROM assets a
        WHERE a.id = ${assetId} AND a.owner_id = ${owner}
      `;
      return asset?.trips ?? null;
    },
    async publicAvailability() {
      return sql<
        SailAvailability[]
      >`SELECT av.voyage_id AS "voyageId",av.crew_needed AS "crewNeeded",av.passenger_places AS "passengerPlaces",av.note,av.revision FROM sail_availability av JOIN sail_voyages v ON v.id=av.voyage_id AND v.owner_id=av.owner_id JOIN assets a ON a.id=v.asset_id AND a.owner_id=v.owner_id WHERE v.published`;
    },
    async ownerAvailability(owner: string) {
      return sql<
        SailAvailability[]
      >`SELECT av.voyage_id AS "voyageId",av.crew_needed AS "crewNeeded",av.passenger_places AS "passengerPlaces",av.note,av.revision FROM sail_availability av JOIN sail_voyages v ON v.id=av.voyage_id AND v.owner_id=av.owner_id JOIN assets a ON a.id=v.asset_id AND a.owner_id=v.owner_id WHERE v.owner_id=${owner}`;
    },
    async roster(owner: string) {
      return sql<
        {
          voyageId: string;
          fullName: string;
          role: "crew" | "passenger";
          status: string;
          acceptedRevision: number | null;
          invited: boolean;
        }[]
      >`SELECT p.voyage_id AS "voyageId",p.full_name AS "fullName",p.role,p.status,p.accepted_revision AS "acceptedRevision",p.token_hash IS NOT NULL AS invited FROM sail_participants p JOIN sail_voyages v ON v.id=p.voyage_id JOIN assets a ON a.id=v.asset_id AND a.owner_id=v.owner_id WHERE v.owner_id=${owner} ORDER BY p.created_at,p.id`;
    },
    async summary(owner: string) {
      return sql<
        {
          voyageId: string;
          acceptedCrew: number;
          acceptedPassengers: number;
          waiting: number;
          drafts: number;
          reconfirm: number;
          enquiries: number;
        }[]
      >`SELECT v.id AS "voyageId",(SELECT count(*)::int FROM sail_participants p WHERE p.voyage_id=v.id AND p.status='accepted' AND p.accepted_revision=v.revision AND p.role='crew') AS "acceptedCrew",(SELECT count(*)::int FROM sail_participants p WHERE p.voyage_id=v.id AND p.status='accepted' AND p.accepted_revision=v.revision AND p.role='passenger') AS "acceptedPassengers",(SELECT count(*)::int FROM sail_participants p WHERE p.voyage_id=v.id AND p.status='invited' AND p.token_hash IS NOT NULL) AS waiting,(SELECT count(*)::int FROM sail_participants p WHERE p.voyage_id=v.id AND p.status='invited' AND p.token_hash IS NULL) AS drafts,(SELECT count(*)::int FROM sail_participants p WHERE p.voyage_id=v.id AND p.status='accepted' AND p.accepted_revision IS DISTINCT FROM v.revision) AS reconfirm,(SELECT count(*)::int FROM sail_interest i WHERE i.voyage_id=v.id AND NOT i.reviewed) AS enquiries FROM sail_voyages v JOIN assets a ON a.id=v.asset_id AND a.owner_id=v.owner_id WHERE v.owner_id=${owner}`;
    },
    async save(owner: string, id: string, input: unknown, revision: number) {
      const p = parseSailAvailability(input);
      if (!Number.isInteger(revision) || revision < 0)
        throw Error("Reload the trip before saving.");
      return sql.begin(async (raw) => {
        const tx = raw as unknown as Sql;
        if (
          !(
            await tx`SELECT v.id FROM sail_voyages v JOIN assets a ON a.id=v.asset_id AND a.owner_id=v.owner_id WHERE v.id=${id} AND v.owner_id=${owner} AND to_jsonb(v)->>'archived_at' IS NULL FOR UPDATE OF v`
          ).length
        )
          throw Error("Trip not found.");
        const [old] = await tx<
          {
            crew_needed: number | null;
            passenger_places: number | null;
            note: string;
            revision: number;
          }[]
        >`SELECT crew_needed,passenger_places,note,revision FROM sail_availability WHERE voyage_id=${id} AND owner_id=${owner} FOR UPDATE`;
        if ((old?.revision ?? 0) !== revision)
          throw Error("Availability changed. Reload before saving.");
        if (
          old &&
          old.crew_needed === p.crewNeeded &&
          old.passenger_places === p.passengerPlaces &&
          old.note === p.note
        )
          return old.revision;
        const result =
          await tx`INSERT INTO sail_availability(voyage_id,owner_id,crew_needed,passenger_places,note,revision) VALUES(${id},${owner},${p.crewNeeded},${p.passengerPlaces},${p.note},${revision + 1}) ON CONFLICT(voyage_id) DO UPDATE SET crew_needed=excluded.crew_needed,passenger_places=excluded.passenger_places,note=excluded.note,revision=excluded.revision,updated_at=now() WHERE sail_availability.owner_id=excluded.owner_id RETURNING revision`;
        if (!result.length) throw Error("Availability is unavailable.");
        return revision + 1;
      });
    },
  };
}
