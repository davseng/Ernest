import { createHash, timingSafeEqual } from "node:crypto";

export const sailProjectHeaders = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex",
};

function projectAccess(
  request: Request,
  env: Record<string, string | undefined>,
  digest: string | undefined,
) {
  const headers = sailProjectHeaders;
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

export function sailProjectAccess(
  request: Request,
  env: Record<string, string | undefined>,
) {
  return projectAccess(request, env, env.SAIL_PROJECT_KEY_SHA256);
}

export function sailProjectPreviewWriteAccess(
  request: Request,
  env: Record<string, string | undefined>,
) {
  const digest = env.SAIL_PROJECT_PREVIEW_CREATE_KEY_SHA256;
  if (
    env.VERCEL_ENV !== "preview" || env.VERCEL_GIT_COMMIT_REF !== "preview" ||
    !digest || digest.toLowerCase() === env.SAIL_PROJECT_KEY_SHA256?.toLowerCase()
  ) {
    return Response.json({ error: "unavailable" }, { status: 503, headers: sailProjectHeaders });
  }
  return projectAccess(request, env, digest);
}

export function sailProjectTripCommitAccess(
  request: Request,
  env: Record<string, string | undefined>,
) {
  if (env.VERCEL_ENV !== "production") return sailProjectPreviewWriteAccess(request, env);
  const digest = env.SAIL_PROJECT_WRITE_KEY_SHA256;
  if (!digest || digest.toLowerCase() === env.SAIL_PROJECT_KEY_SHA256?.toLowerCase())
    return Response.json({ error: "unavailable" }, { status: 503, headers: sailProjectHeaders });
  return projectAccess(request, env, digest);
}

export async function readSailProjectJson(request: Request, limit: number) {
  const headers = sailProjectHeaders;
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json")
    return { response: Response.json({ error: "expected_json" }, { status: 415, headers }) };
  const reader = request.body?.getReader();
  if (!reader) return { response: Response.json({ error: "invalid_json" }, { status: 400, headers }) };
  let body = "";
  let bytes = 0;
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) {
        await reader.cancel();
        return { response: Response.json({ error: "payload_too_large" }, { status: 413, headers }) };
      }
      body += decoder.decode(value, { stream: true });
    }
    return { input: JSON.parse(body + decoder.decode()) as unknown };
  } catch {
    return { response: Response.json({ error: "invalid_json" }, { status: 400, headers }) };
  }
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
