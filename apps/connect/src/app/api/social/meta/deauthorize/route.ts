/** POST /api/social/meta/deauthorize — Meta's deauthorize callback. What it does and why: lib/social/metaRemoval.ts. */
import { handleMetaRemoval } from "@/lib/social/metaRemoval";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = (request: Request) => handleMetaRemoval(request, "deauthorize");
