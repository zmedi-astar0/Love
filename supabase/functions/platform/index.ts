import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

class HttpError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

const response = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders });

const fail = (status, code) => {
  throw new HttpError(status, code);
};

const isUuid = (value) =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (request.method !== "POST") return response(405, { error: "method_not_allowed" });

  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return response(401, { error: "unauthorized" });
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 16_384) return response(413, { error: "request_too_large" });

  let input;
  try {
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > 16_384) {
      return response(413, { error: "request_too_large" });
    }
    input = JSON.parse(rawBody);
  } catch {
    return response(400, { error: "invalid_json" });
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return response(400, { error: "invalid_request" });
  }

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceRoleKey) {
    console.error("Platform function is missing Supabase environment configuration.");
    return response(500, { error: "service_unavailable" });
  }

  const userClient = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: authorization } },
  });
  const { data: authData, error: authError } = await userClient.auth.getUser();
  if (authError || !authData.user) return response(401, { error: "unauthorized" });

  const admin = createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const userId = authData.user.id;

  const memberSession = async (sessionId, activeOnly = false) => {
    if (!isUuid(sessionId)) fail(400, "invalid_session");
    const { data: membership, error: membershipError } = await admin
      .from("session_members")
      .select("session_id")
      .eq("session_id", sessionId)
      .eq("user_id", userId)
      .maybeSingle();
    if (membershipError) throw membershipError;
    if (!membership) fail(403, "not_a_session_member");

    const { data: session, error: sessionError } = await admin
      .from("sessions")
      .select("id, owner_id, status, code, duration_min, invite_expires_at, started_at, expires_at")
      .eq("id", sessionId)
      .maybeSingle();
    if (sessionError) throw sessionError;
    if (!session) fail(404, "session_not_found");
    if (activeOnly && session.status !== "active") fail(409, "session_not_active");
    return session;
  };

  try {
    switch (input.action) {
      case "create_session": {
        const duration = input.durationMin;
        if (!Number.isInteger(duration)) fail(400, "invalid_duration");
        const { data, error } = await userClient.rpc("create_session_for_user", {
          p_duration_min: duration,
        });
        if (error) fail(400, "session_create_failed");
        return response(200, { session: data });
      }

      case "join_session": {
        if (typeof input.code !== "string" || input.code.length > 32) {
          fail(400, "invalid_invite_code");
        }
        const { data, error } = await userClient.rpc("join_session_as_user", {
          p_code: input.code,
        });
        if (error) fail(400, "session_join_failed");
        return response(200, data);
      }

      case "end_session": {
        if (!isUuid(input.sessionId)) fail(400, "invalid_session");
        const { data, error } = await userClient.rpc("end_session_as_user", {
          p_session_id: input.sessionId,
        });
        if (error) fail(403, "session_end_failed");
        return response(200, { ended: data });
      }

      case "current_session": {
        const { data: memberships, error } = await admin
          .from("session_members")
          .select("session_id, joined_at")
          .eq("user_id", userId)
          .order("joined_at", { ascending: false })
          .limit(10);
        if (error) throw error;

        for (const membership of memberships || []) {
          const session = await memberSession(membership.session_id);
          if (!["pending", "active"].includes(session.status)) continue;
          const { data: members, error: membersError } = await admin
            .from("session_members")
            .select("user_id, role")
            .eq("session_id", session.id);
          if (membersError) throw membersError;
          const partnerId = members?.find((member) => member.user_id !== userId)?.user_id;
          let partner = null;
          if (partnerId) {
            const { data: profile, error: profileError } = await admin
              .from("profiles")
              .select("id, display_name, avatar_path, cover_path")
              .eq("id", partnerId)
              .maybeSingle();
            if (profileError) throw profileError;
            if (profile) {
              partner = {
                id: profile.id,
                displayName: profile.display_name,
                avatarUrl: profile.avatar_path,
                coverUrl: profile.cover_path,
              };
            }
          }
          return response(200, {
            session: {
              id: session.id,
              code: session.code,
              status: session.status,
              durationMin: session.duration_min,
              inviteExpiresAt: session.invite_expires_at,
              startedAt: session.started_at,
              expiresAt: session.expires_at,
              partner,
            },
          });
        }
        return response(200, { session: null });
      }

      case "list_messages": {
        const session = await memberSession(input.sessionId, true);
        const { data, error } = await userClient
          .from("messages")
          .select("id, session_id, sender_id, kind, body, reply_to, created_at, read_at, deleted_at")
          .eq("session_id", session.id)
          .order("created_at", { ascending: true })
          .limit(200);
        if (error) throw error;
        return response(200, {
          messages: (data || []).map((message) => ({
            id: message.id,
            sessionId: message.session_id,
            senderId: message.sender_id,
            kind: message.kind,
            body: message.deleted_at ? "" : message.body,
            replyTo: message.reply_to,
            createdAt: message.created_at,
            readAt: message.read_at,
            deleted: !!message.deleted_at,
          })),
        });
      }

      case "send_message": {
        const session = await memberSession(input.sessionId, true);
        const kind = input.kind;
        const body = input.body;
        if (!["text", "sticker", "card"].includes(String(kind))) {
          fail(400, "unsupported_message_type");
        }
        if (typeof body !== "string" || body.length > 2000 || !body.trim()) {
          fail(400, "invalid_message");
        }
        if (kind === "sticker" && !/^[a-z0-9_-]{1,48}$/i.test(body)) {
          fail(400, "invalid_sticker");
        }
        if (kind === "card") {
          const { data: card, error: cardError } = await admin
            .from("love_cards")
            .select("id")
            .eq("id", body)
            .eq("session_id", session.id)
            .eq("sender_id", userId)
            .maybeSingle();
          if (cardError) throw cardError;
          if (!card) fail(400, "card_not_found");
        }
        if (input.replyTo != null && !isUuid(input.replyTo)) fail(400, "invalid_reply");
        if (input.replyTo) {
          const { data: parent, error: parentError } = await admin
            .from("messages")
            .select("id")
            .eq("id", input.replyTo)
            .eq("session_id", session.id)
            .maybeSingle();
          if (parentError) throw parentError;
          if (!parent) fail(400, "reply_not_found");
        }
        const { data, error } = await admin
          .from("messages")
          .insert({
            session_id: session.id,
            sender_id: userId,
            kind,
            body: body.trim(),
            reply_to: input.replyTo || null,
          })
          .select("id, session_id, sender_id, kind, body, reply_to, created_at")
          .single();
        if (error) throw error;
        return response(201, {
          message: {
            id: data.id,
            sessionId: data.session_id,
            senderId: data.sender_id,
            kind: data.kind,
            body: data.body,
            replyTo: data.reply_to,
            createdAt: data.created_at,
          },
        });
      }

      case "delete_message": {
        const session = await memberSession(input.sessionId, true);
        if (!isUuid(input.messageId)) fail(400, "invalid_message");
        const { data, error } = await admin
          .from("messages")
          .update({ deleted_at: new Date().toISOString(), body: "" })
          .eq("id", input.messageId)
          .eq("session_id", session.id)
          .eq("sender_id", userId)
          .is("deleted_at", null)
          .select("id")
          .maybeSingle();
        if (error) throw error;
        if (!data) fail(404, "message_not_found");
        return response(200, { deleted: true });
      }

      case "list_notifications": {
        const { data, error } = await userClient
          .from("notifications")
          .select("id, type, title, body, data, created_at, read_at")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(100);
        if (error) throw error;
        return response(200, { notifications: data || [] });
      }

      case "mark_notification_read": {
        if (!isUuid(input.notificationId)) fail(400, "invalid_notification");
        const { data, error } = await userClient.rpc("mark_notification_read", {
          p_notification_id: input.notificationId,
        });
        if (error) fail(403, "notification_update_failed");
        return response(200, { updated: data });
      }

      default:
        return response(400, { error: "unknown_action" });
    }
  } catch (error) {
    if (error instanceof HttpError) return response(error.status, { error: error.code });
    console.error("Platform function request failed:", error instanceof Error ? error.message : "unknown");
    return response(500, { error: "internal_error" });
  }
});
