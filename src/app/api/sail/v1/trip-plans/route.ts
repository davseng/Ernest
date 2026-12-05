import { readSailProjectJson, sailProjectAccess, sailProjectHeaders as headers } from "@/data/sail-project-api";
import { signSailTripPlan } from "@/data/sail-trip-plan-token";
import { SailReviewError } from "@/data/sail-trip-review-store";
import { sailTripReviews } from "@/data/sail-trip-reviews";

export async function POST(request: Request) {
  const access = sailProjectAccess(request, process.env);
  if (access instanceof Response) return access;
  const secret = process.env.AUTH_SECRET;
  if (!secret) return Response.json({ error: "unavailable" }, { status: 503, headers });
  const body = await readSailProjectJson(request, 16_384);
  if (body.response) return body.response;
  try {
    const { input, display } = await sailTripReviews().prepare(access.ownerId, access.assetId, body.input);
    return Response.json({
      ...display,
      planToken: signSailTripPlan(secret, { ...access, environment: process.env.VERCEL_ENV ?? "local" }, display.operation, input),
    }, { headers });
  } catch (error) {
    if (error instanceof SailReviewError)
      return Response.json({ error: error.message }, { status: 422, headers });
    return Response.json({ error: "unavailable" }, { status: 503, headers });
  }
}
