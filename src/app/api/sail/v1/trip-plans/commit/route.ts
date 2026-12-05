import { readSailProjectJson, sailProjectTripCommitAccess, sailProjectHeaders as headers } from "@/data/sail-project-api";
import { readSailTripPlan } from "@/data/sail-trip-plan-token";
import { SailReviewError } from "@/data/sail-trip-review-store";
import { sailTripReviews } from "@/data/sail-trip-reviews";

export async function POST(request: Request) {
  const access = sailProjectTripCommitAccess(request, process.env);
  if (access instanceof Response) return access;
  const secret = process.env.AUTH_SECRET;
  if (!secret) return Response.json({ error: "unavailable" }, { status: 503, headers });
  const body = await readSailProjectJson(request, 34_816);
  if (body.response) return body.response;
  const token = (body.input as { planToken?: unknown } | null)?.planToken;
  const plan = readSailTripPlan(secret, { ...access, environment: process.env.VERCEL_ENV ?? "local" }, token);
  if (!plan) return Response.json({ error: "The plan expired or is invalid. Prepare a fresh plan for approval." }, { status: 422, headers });

  try {
    const reviews = sailTripReviews();
    const reviewId = await reviews.propose(access.ownerId, access.assetId, plan.input);
    const tripId = await reviews.approve(access.ownerId, reviewId, { assetId: access.assetId, operation: plan.operation });
    return Response.json({ operation: plan.operation, tripId, tripPath: `/sail/manage/${tripId}` }, { headers });
  } catch (error) {
    if (error instanceof SailReviewError)
      return Response.json({ error: error.message }, { status: 422, headers });
    return Response.json({ error: "unavailable" }, { status: 503, headers });
  }
}
