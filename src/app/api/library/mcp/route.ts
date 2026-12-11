import { libraryRequest } from "@/data/library-mcp";
import { libraryStore } from "@/data/library-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(request: Request) {
  return libraryRequest(request, process.env, libraryStore);
}
