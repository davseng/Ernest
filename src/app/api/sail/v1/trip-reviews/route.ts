import { sailProjectAccess, sailProjectHeaders as headers } from "@/data/sail-project-api";
import { SailReviewError, sailTripReviewFields } from "@/data/sail-trip-review-store";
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
    const reviews = sailTripReviews();
    const id = await reviews.propose(access.ownerId, access.assetId, input);
    const review = await reviews.get(access.ownerId, id);
    const after = review?.operation === "create" ? review.after : null;
    const draft = after ? {
      title: after.title,
      summary: after.summary,
      departurePort: after.departurePort,
      arrivalPort: after.arrivalPort,
      departureFrom: after.departureFrom,
      departureTo: after.departureTo,
      arrivalEstimate: after.arrivalEstimate,
      timingNote: after.timingNote,
      crewNeeded: review?.initialAvailability?.crewNeeded ?? null,
      passengerPlaces: review?.initialAvailability?.passengerPlaces ?? null,
      availabilityNote: review?.initialAvailability?.note ?? "",
      published: false,
    } : undefined;
    const before = review?.before;
    const updated = review?.operation === "update" ? review.after : null;
    const update = before && updated ? {
      voyageId: review?.voyageId,
      title: before.title,
      published: before.published,
      changes: sailTripReviewFields.flatMap((field) => {
        const oldValue = before[field];
        const newValue = updated[field];
        return oldValue === newValue ? [] : [{ field, before: oldValue, after: newValue }];
      }),
    } : undefined;
    const archive = review?.operation === "archive" && before ? {
      voyageId: review.voyageId,
      title: before.title,
      published: before.published,
    } : undefined;
    return Response.json({
      reviewId: id,
      reviewPath: `/sail/manage/trip-review/${id}`,
      operation: review?.operation,
      draft,
      update,
      archive,
    }, { headers });
  } catch (error) {
    if (error instanceof SailReviewError)
      return Response.json({ error: error.message }, { status: 422, headers });
    return Response.json({ error: "unavailable" }, { status: 503, headers });
  }
}
