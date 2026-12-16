/** POST /api/social/meta/data-deletion — Meta's data-deletion callback. What it does and why: lib/social/metaRemoval.ts. */
import { handleMetaRemoval } from "@/lib/social/metaRemoval";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = (request: Request) => handleMetaRemoval(request, "data-deletion");
