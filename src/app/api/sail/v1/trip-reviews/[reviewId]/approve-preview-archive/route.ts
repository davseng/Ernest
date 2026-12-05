import { approvePreviewTripReview } from "../../approve-preview";

export async function POST(request: Request, context: { params: Promise<{ reviewId: string }> }) {
  return approvePreviewTripReview(request, (await context.params).reviewId, "archive");
}
