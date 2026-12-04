import { sailProjectAccess, sailProjectHeaders as headers } from "@/data/sail-project-api";
import { SailReviewError } from "@/data/sail-trip-review-store";
import { sailTripReviews } from "@/data/sail-trip-reviews";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const access = sailProjectAccess(request, process.env);
  if (access instanceof Response) return access;
  if (!request.headers.get("content-type")?.split(";")[0].trim().match(/^application\/json$/i))
    return Response.json({ error: "expected_json" }, { status: 415, headers });

  const reader = request.body?.getReader();
  if (!reader) return Response.json({ error: "invalid_json" }, { status: 400, headers });
  let body = "";
  let bytes = 0;
  const decoder = new TextDecoder();
  let input: unknown;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 16_384) {
        await reader.cancel();
        return Response.json({ error: "payload_too_large" }, { status: 413, headers });
      }
      body += decoder.decode(value, { stream: true });
    }
    input = JSON.parse(body + decoder.decode());
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400, headers });
  }

  try {
    const id = await sailTripReviews().propose(access.ownerId, access.assetId, input);
    return Response.json({ reviewPath: `/sail/manage/trip-review/${id}` }, { headers });
  } catch (error) {
    if (error instanceof SailReviewError)
      return Response.json({ error: error.message }, { status: 422, headers });
    return Response.json({ error: "unavailable" }, { status: 503, headers });
  }
}
