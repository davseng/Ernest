import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { auth } from "@/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return new Response(null, { status: 303, headers: { Location: "/sign-in", "Cache-Control": "private, no-store" } });
  }
  // Serve the same self-contained page as the offline generator, without app scripts.
  const html = await readFile(join(process.cwd(), "docs/ernest-library-key.html"), "utf8");
  return new Response(html, { headers: {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "private, no-store",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex",
  } });
}
