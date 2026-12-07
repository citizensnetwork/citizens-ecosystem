// Edge Function: notify-dm
// Fire-and-forget from POST /api/conversations/[id]/messages after the in-app
// notification row is written (Slice B). Delivers FCM/APNs only (skipInApp).
// Safe no-op when FCM_SERVICE_ACCOUNT_JSON is unset or the recipient has no tokens.

import { serve } from "std/http";
import { sendNotifications } from "../_shared/push.ts";
import { createServiceClient } from "../_shared/client.ts";

serve(async (req) => {
  try {
    const body = await req.json();
    const userId = typeof body.user_id === "string" ? body.user_id : "";
    const title = typeof body.title === "string" ? body.title : "";
    const text = typeof body.body === "string" ? body.body : "";
    const type = body.type === "dm_response" ? "dm_response" : "dm_received";
    const conversationId = typeof body.conversation_id === "string" ? body.conversation_id : "";

    if (!userId || !title || !text || !conversationId) {
      return new Response(JSON.stringify({ error: "missing fields" }), { status: 400 });
    }

    const supabase = createServiceClient();
    await sendNotifications(supabase, {
      user_ids: [userId],
      title,
      body: text,
      type,
      data: {
        conversation_id: conversationId,
        url: `/messages/${conversationId}`,
      },
      skipInApp: true,
    });

    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  } catch (err) {
    console.error("notify-dm error:", err);
    return new Response(JSON.stringify({ error: String(err) }), { status: 500 });
  }
});
