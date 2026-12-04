import { createHash, timingSafeEqual } from "node:crypto";

export const sailProjectHeaders = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex",
};

export function sailProjectAccess(
  request: Request,
  env: Record<string, string | undefined>,
) {
  const headers = sailProjectHeaders;
  const digest = env.SAIL_PROJECT_KEY_SHA256;
  const ownerId = env.SAIL_PROJECT_OWNER_ID;
  const assetId = env.SAIL_PROJECT_ASSET_ID?.trim();
  if (
    !digest || !/^[a-f0-9]{64}$/i.test(digest) ||
    !ownerId || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(ownerId) ||
    !assetId
  ) {
    return Response.json({ error: "unavailable" }, { status: 503, headers });
  }

  const key = /^Bearer ([a-f0-9]{64})$/i.exec(
    request.headers.get("authorization") ?? "",
  )?.[1];
  if (!key || !timingSafeEqual(
    createHash("sha256").update(key).digest(),
    Buffer.from(digest, "hex"),
  )) {
    return Response.json({ error: "unauthorized" }, {
      status: 401,
      headers: { ...headers, "WWW-Authenticate": "Bearer" },
    });
  }

  return { ownerId, assetId };
}

export async function readSailProjectTrips(
  request: Request,
  env: Record<string, string | undefined>,
  readTrips: (ownerId: string, assetId: string) => Promise<unknown>,
) {
  const headers = sailProjectHeaders;
  const access = sailProjectAccess(request, env);
  if (access instanceof Response) return access;
  try {
    const trips = await readTrips(access.ownerId, access.assetId);
    if (trips != null) return Response.json({ trips }, { headers });
  } catch {
    // Keep database error details out of the response.
  }
  return Response.json({ error: "unavailable" }, { status: 503, headers });
}
