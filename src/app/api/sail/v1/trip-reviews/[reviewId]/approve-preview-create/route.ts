import { sailProjectPreviewCreateAccess, sailProjectHeaders as headers } from "@/data/sail-project-api";
import { SailReviewError } from "@/data/sail-trip-review-store";
import { sailTripReviews } from "@/data/sail-trip-reviews";

export async function POST(request: Request, context: { params: Promise<{ reviewId: string }> }) {
  const access = sailProjectPreviewCreateAccess(request, process.env);
  if (access instanceof Response) return access;
  const { reviewId } = await context.params;

  try {
    const tripId = await sailTripReviews().approve(access.ownerId, reviewId, access.assetId);
    return Response.json({
      tripId,
      tripPath: `/sail/manage/${tripId}`,
    }, { headers });
  } catch (error) {
    if (error instanceof SailReviewError)
      return Response.json({ error: error.message }, { status: 422, headers });
    return Response.json({ error: "unavailable" }, { status: 503, headers });
  }
}
