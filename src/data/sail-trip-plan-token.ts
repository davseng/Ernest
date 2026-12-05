import { createHmac, timingSafeEqual } from "node:crypto";
import type { SailTripReviewOperation } from "./sail-trip-review-store";

type Binding = { ownerId: string; assetId: string; environment: string };
type Plan = Binding & { operation: SailTripReviewOperation; input: unknown; expires: number };

const signature = (secret: string, payload: string) =>
  createHmac("sha256", secret).update("sail-trip-plan-v1:").update(payload).digest();

export function signSailTripPlan(
  secret: string, binding: Binding, operation: SailTripReviewOperation, input: unknown,
) {
  const plan: Plan = { ...binding, operation, input, expires: Date.now() + 30 * 60_000 };
  const payload = Buffer.from(JSON.stringify(plan)).toString("base64url");
  return `${payload}.${signature(secret, payload).toString("base64url")}`;
}

export function readSailTripPlan(secret: string, binding: Binding, token: unknown) {
  if (typeof token !== "string" || token.length > 32_768) return null;
  const match = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!match) return null;
  const [, payload, mac] = match;
  if (!timingSafeEqual(signature(secret, payload), Buffer.from(mac, "base64url"))) return null;
  const plan = JSON.parse(Buffer.from(payload, "base64url").toString()) as Plan;
  if (plan.ownerId !== binding.ownerId || plan.assetId !== binding.assetId ||
    plan.environment !== binding.environment || Date.now() >= plan.expires)
    return null;
  return plan;
}
