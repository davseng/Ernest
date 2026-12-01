import { sailTimeline } from "@/data/sail-timeline";
import { readSailProjectTrips } from "@/data/sail-project-api";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return readSailProjectTrips(request, process.env, (ownerId, assetId) =>
    sailTimeline().projectTrips(ownerId, assetId),
  );
}
