import { sailProjectPreviewWriteAccess, sailProjectHeaders as headers } from "@/data/sail-project-api";
import { SailReviewError, type SailTripReviewOperation } from "@/data/sail-trip-review-store";
import { sailTripReviews } from "@/data/sail-trip-reviews";

export async function approvePreviewTripReview(request: Request, reviewId: string, operation: SailTripReviewOperation) {
  const access = sailProjectPreviewWriteAccess(request, process.env);
  if (access instanceof Response) return access;
  try {
    const tripId = await sailTripReviews().approve(access.ownerId, reviewId, { assetId: access.assetId, operation });
    return Response.json({ tripId, tripPath: `/sail/manage/${tripId}`, operation }, { headers });
  } catch (error) {
    if (error instanceof SailReviewError)
      return Response.json({ error: error.message }, { status: 422, headers });
    return Response.json({ error: "unavailable" }, { status: 503, headers });
  }
}
