import { readSailProjectJson, sailProjectAccess, sailProjectHeaders as headers } from "@/data/sail-project-api";
import { SailReviewError, sailTripReviewFields } from "@/data/sail-trip-review-store";
import { sailTripReviews } from "@/data/sail-trip-reviews";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const access = sailProjectAccess(request, process.env);
  if (access instanceof Response) return access;
  if (process.env.VERCEL_ENV === "production")
    return Response.json({ error: "unavailable" }, { status: 503, headers });
  const body = await readSailProjectJson(request, 16_384);
  if (body.response) return body.response;

  try {
    const reviews = sailTripReviews();
    const id = await reviews.propose(access.ownerId, access.assetId, body.input);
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
