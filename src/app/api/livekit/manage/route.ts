import { createClient } from "@supabase/supabase-js";
import { RoomServiceClient, TrackSource } from "livekit-server-sdk";
import { NextResponse } from "next/server";

type ManageAction =
  | "ban"
  | "unban"
  | "promote"
  | "demote"
  | "mic_on"
  | "mic_off"
  | "leave_mic"
  | "request_mic"
  | "approve_mic"
  | "reject_mic";

type ManageRequest = {
  roomId?: string;
  targetUserId?: string;
  action?: ManageAction;
  requestId?: number;
};

type LiveKitParticipant = Awaited<ReturnType<RoomServiceClient["listParticipants"]>>[number];

function getLiveKitRoomService(url: string, apiKey: string, apiSecret: string) {
  const liveKitHost = new URL(url);
  if (liveKitHost.protocol === "wss:") liveKitHost.protocol = "https:";
  else if (liveKitHost.protocol === "ws:") liveKitHost.protocol = "http:";
  if (liveKitHost.protocol !== "https:" && liveKitHost.protocol !== "http:") {
    throw new Error("Địa chỉ LiveKit không hợp lệ.");
  }
  return new RoomServiceClient(liveKitHost.toString(), apiKey, apiSecret);
}

function updateMicrophonePermission(
  roomService: RoomServiceClient,
  roomId: string,
  participant: LiveKitParticipant,
  enabled: boolean,
) {
  return roomService.updateParticipant(roomId, participant.identity, {
    permission: {
      canSubscribe: participant.permission?.canSubscribe ?? true,
      canPublish: enabled,
      canPublishData: participant.permission?.canPublishData ?? true,
      canPublishSources: enabled ? [TrackSource.MICROPHONE] : [],
      hidden: participant.permission?.hidden ?? false,
      recorder: participant.permission?.recorder ?? false,
      canUpdateMetadata: participant.permission?.canUpdateMetadata ?? false,
    },
  });
}

export async function POST(request: Request) {
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  const liveKitUrl = process.env.LIVEKIT_URL;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!apiKey || !apiSecret || !liveKitUrl || !supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return NextResponse.json({ error: "Thiếu cấu hình LiveKit hoặc Supabase phía server." }, { status: 500 });
  }

  const authorization = request.headers.get("authorization");
  const accessToken = authorization?.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length)
    : null;
  if (!accessToken) {
    return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as ManageRequest | null;
  const roomId = body?.roomId?.trim() || "";
  const targetUserId = body?.targetUserId?.trim() || "";
  const action = body?.action;
  const requestId = body?.requestId ?? 0;
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuidPattern.test(roomId) || !uuidPattern.test(targetUserId)) {
    return NextResponse.json({ error: "Mã phòng hoặc người dùng không hợp lệ." }, { status: 400 });
  }
  if (
    !action ||
    ![
      "ban",
      "unban",
      "promote",
      "demote",
      "mic_on",
      "mic_off",
      "leave_mic",
      "request_mic",
      "approve_mic",
      "reject_mic",
    ].includes(action)
  ) {
    return NextResponse.json({ error: "Thao tác quản lý không hợp lệ." }, { status: 400 });
  }
  if (
    (action === "approve_mic" || action === "reject_mic") &&
    (!Number.isSafeInteger(requestId) || requestId < 1)
  ) {
    return NextResponse.json({ error: "Yêu cầu lên mic không hợp lệ." }, { status: 400 });
  }

  const authClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: authData, error: authError } = await authClient.auth.getUser(accessToken);
  if (authError || !authData.user) {
    return NextResponse.json({ error: "Phiên đăng nhập không hợp lệ." }, { status: 401 });
  }
  const actorId = authData.user.id;
  if (action === "request_mic" && actorId !== targetUserId) {
    return NextResponse.json({ error: "Bạn chỉ có thể yêu cầu lên mic cho chính mình." }, { status: 403 });
  }
  if (action === "leave_mic" && actorId !== targetUserId) {
    return NextResponse.json({ error: "Bạn chỉ có thể tự xuống mic." }, { status: 403 });
  }
  if (action !== "request_mic" && action !== "leave_mic" && actorId === targetUserId) {
    return NextResponse.json({ error: "Bạn không thể tự quản lý chính mình." }, { status: 400 });
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  async function addMicRoomEvent(targetId: string, eventType: "mic_up" | "mic_down") {
    const { data: profiles, error: profilesError } = await adminClient
      .from("profiles")
      .select("id, display_name")
      .in("id", [actorId, targetId]);
    if (profilesError) {
      console.error("Failed to load names for microphone room event:", profilesError);
      return "Đã đổi quyền micro nhưng chưa tạo được thông báo cho cả phòng.";
    }

    const actorName = profiles?.find((profile) => profile.id === actorId)?.display_name || "Quản lý";
    const targetName = profiles?.find((profile) => profile.id === targetId)?.display_name || "Người nghe";
    const { error: eventError } = await adminClient.from("room_events").insert({
      room_id: roomId,
      event_type: eventType,
      actor_id: actorId,
      actor_name: actorName,
      target_id: targetId,
      target_name: targetName,
    });
    if (eventError) {
      console.error("Failed to create microphone room event:", eventError);
      return "Đã đổi quyền micro nhưng chưa tạo được thông báo cho cả phòng.";
    }
    return null;
  }

  const { data: room, error: roomError } = await adminClient
    .from("rooms")
    .select("host_id")
    .eq("id", roomId)
    .eq("is_live", true)
    .maybeSingle();
  if (roomError) {
    return NextResponse.json({ error: "Không thể xác minh phòng." }, { status: 500 });
  }
  if (!room) {
    return NextResponse.json({ error: "Phòng không tồn tại hoặc đã kết thúc." }, { status: 404 });
  }
  if (targetUserId === room.host_id) {
    return NextResponse.json({ error: "Không thể quản lý chủ phòng." }, { status: 403 });
  }

  const isHost = room.host_id === actorId;
  const hostOnlyAction = [
    "promote",
    "demote",
    "mic_on",
    "mic_off",
    "approve_mic",
    "reject_mic",
  ].includes(action);
  if (hostOnlyAction && !isHost) {
    return NextResponse.json({ error: "Chỉ chủ phòng mới được thực hiện thao tác này." }, { status: 403 });
  }
  if (!isHost && action !== "request_mic" && action !== "leave_mic") {
    const { data: moderator, error: moderatorError } = await adminClient
      .from("room_moderators")
      .select("user_id")
      .eq("room_id", roomId)
      .eq("user_id", actorId)
      .maybeSingle();
    if (moderatorError) {
      return NextResponse.json(
        { error: "Chưa cấu hình quản lý phòng. Hãy chạy supabase/schemas/07_room_features.sql." },
        { status: 500 },
      );
    }
    if (!moderator) {
      return NextResponse.json({ error: "Bạn không có quyền quản lý phòng này." }, { status: 403 });
    }
  }

  let roomService: RoomServiceClient;
  let targetParticipant: Awaited<ReturnType<RoomServiceClient["listParticipants"]>>[number] | undefined;
  try {
    roomService = getLiveKitRoomService(liveKitUrl, apiKey, apiSecret);
    const participants = await roomService.listParticipants(roomId);
    targetParticipant = participants.find((participant) => participant.identity === targetUserId);
  } catch (error) {
    console.error("Failed to verify room participant for moderation:", error);
    return NextResponse.json({ error: "Không thể kiểm tra thành viên trong phòng." }, { status: 502 });
  }
  if (!targetParticipant) {
    if (action !== "reject_mic") {
      return NextResponse.json({ error: "Người này không còn ở trong phòng." }, { status: 404 });
    }
  }

  if (action === "request_mic") {
    if (targetParticipant?.permission?.canPublish) {
      const allowedSources = targetParticipant.permission.canPublishSources;
      if (!allowedSources.length || allowedSources.includes(TrackSource.MICROPHONE)) {
        return NextResponse.json({ error: "Bạn đã được cấp quyền lên mic." }, { status: 409 });
      }
    }
    const { data: micRequest, error: requestError } = await adminClient
      .from("room_mic_requests")
      .insert({ room_id: roomId, user_id: actorId })
      .select("id")
      .single();
    if (requestError) {
      if (requestError.code === "23505") {
        return NextResponse.json({ error: "Yêu cầu của bạn đang chờ chủ phòng xử lý." }, { status: 409 });
      }
      console.error("Failed to create room microphone request:", requestError);
      return NextResponse.json(
        { error: "Không gửi được yêu cầu lên mic. Hãy chạy supabase/schemas/10_room_mic_requests.sql." },
        { status: 500 },
      );
    }
    return NextResponse.json({ ok: true, requestId: micRequest.id });
  }

  if (action === "approve_mic" || action === "reject_mic") {
    const { data: micRequest, error: micRequestError } = await adminClient
      .from("room_mic_requests")
      .select("id, user_id")
      .eq("id", requestId)
      .eq("room_id", roomId)
      .eq("status", "pending")
      .maybeSingle();
    if (micRequestError) {
      console.error("Failed to load pending microphone request:", micRequestError);
      return NextResponse.json({ error: "Không tải được yêu cầu lên mic." }, { status: 500 });
    }
    if (!micRequest || micRequest.user_id !== targetUserId) {
      return NextResponse.json({ error: "Yêu cầu đã được xử lý hoặc không còn hợp lệ." }, { status: 409 });
    }

    if (action === "approve_mic") {
      if (!targetParticipant) {
        return NextResponse.json({ error: "Người này không còn ở trong phòng." }, { status: 404 });
      }
      try {
        await updateMicrophonePermission(roomService, roomId, targetParticipant, true);
      } catch (error) {
        console.error("Failed to approve participant microphone request:", error);
        return NextResponse.json({ error: "Không thể cấp quyền micro." }, { status: 502 });
      }
    }

    const { data: resolvedRequest, error: resolveError } = await adminClient
      .from("room_mic_requests")
      .update({
        status: action === "approve_mic" ? "approved" : "rejected",
        resolved_at: new Date().toISOString(),
        resolved_by: actorId,
      })
      .eq("id", micRequest.id)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();
    if (resolveError || !resolvedRequest) {
      console.error("Failed to resolve room microphone request:", resolveError);
      return NextResponse.json(
        {
          error:
            action === "approve_mic"
              ? "Mic đã được cấp nhưng chưa lưu được trạng thái yêu cầu."
              : "Không cập nhật được trạng thái yêu cầu.",
        },
        { status: 500 },
      );
    }
    if (action === "approve_mic") {
      const warning = await addMicRoomEvent(targetUserId, "mic_up");
      return NextResponse.json({ ok: true, ...(warning ? { warning } : {}) });
    }
    return NextResponse.json({ ok: true });
  }

  if (action === "mic_on" || action === "mic_off" || action === "leave_mic") {
    if (!targetParticipant) {
      return NextResponse.json({ error: "Người này không còn ở trong phòng." }, { status: 404 });
    }
    try {
      await updateMicrophonePermission(roomService, roomId, targetParticipant, action === "mic_on");
    } catch (error) {
      console.error("Failed to update participant microphone permission:", error);
      return NextResponse.json({ error: "Không thể cập nhật quyền micro." }, { status: 502 });
    }
    const { data: latestMicRequest, error: latestMicRequestError } = await adminClient
      .from("room_mic_requests")
      .select("id")
      .eq("room_id", roomId)
      .eq("user_id", targetUserId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (latestMicRequestError) {
      console.error("Failed to load latest microphone request:", latestMicRequestError);
    }

    const resolvedAt = new Date().toISOString();
    let statusWarning: string | null = latestMicRequestError
      ? "Đã đổi quyền micro nhưng chưa cập nhật được trạng thái yêu cầu."
      : null;
    if (!latestMicRequestError) {
      const requestResolution = latestMicRequest
        ? await adminClient
            .from("room_mic_requests")
            .update({
              status: action === "mic_on" ? "approved" : "rejected",
              resolved_at: resolvedAt,
              resolved_by: actorId,
            })
            .eq("id", latestMicRequest.id)
        : action === "mic_on"
          ? await adminClient.from("room_mic_requests").insert({
              room_id: roomId,
              user_id: targetUserId,
              status: "approved",
              resolved_at: resolvedAt,
              resolved_by: actorId,
            })
          : { error: null };
      if (requestResolution.error) {
        console.error("Failed to resolve latest microphone request:", requestResolution.error);
        statusWarning = "Đã đổi quyền micro nhưng chưa cập nhật được trạng thái yêu cầu.";
      }
    }
    const warning = await addMicRoomEvent(
      targetUserId,
      action === "mic_on" ? "mic_up" : "mic_down",
    );
    const warnings = [statusWarning, warning].filter(Boolean).join(" ");
    return NextResponse.json({ ok: true, ...(warnings ? { warning: warnings } : {}) });
  }

  const { data: profiles, error: profilesError } = await adminClient
    .from("profiles")
    .select("id, display_name")
    .in("id", [actorId, targetUserId]);
  if (profilesError) {
    return NextResponse.json({ error: "Không tải được tên thành viên để ghi thông báo." }, { status: 500 });
  }
  const actorName = profiles?.find((profile) => profile.id === actorId)?.display_name || "Quản lý";
  const targetName = profiles?.find((profile) => profile.id === targetUserId)?.display_name || "Người nghe";

  let eventType: string;
  let mutationError: { code?: string } | null = null;
  let noChange = false;
  if (action === "ban") {
    const result = await adminClient.from("room_chat_bans").insert({
      room_id: roomId,
      user_id: targetUserId,
      banned_by: actorId,
    });
    mutationError = result.error;
    eventType = "chat_banned";
  } else if (action === "unban") {
    const result = await adminClient
      .from("room_chat_bans")
      .delete()
      .eq("room_id", roomId)
      .eq("user_id", targetUserId)
      .select("user_id")
      .maybeSingle();
    mutationError = result.error;
    noChange = !result.data;
    eventType = "chat_unbanned";
  } else if (action === "promote") {
    const result = await adminClient.from("room_moderators").insert({
      room_id: roomId,
      user_id: targetUserId,
      granted_by: actorId,
    });
    mutationError = result.error;
    eventType = "manager_added";
  } else {
    const result = await adminClient
      .from("room_moderators")
      .delete()
      .eq("room_id", roomId)
      .eq("user_id", targetUserId)
      .select("user_id")
      .maybeSingle();
    mutationError = result.error;
    noChange = !result.data;
    eventType = "manager_removed";
  }

  if (mutationError) {
    if (mutationError.code === "23505") {
      return NextResponse.json({ error: "Thành viên đã có trạng thái này." }, { status: 409 });
    }
    return NextResponse.json({ error: "Không cập nhật được quyền thành viên." }, { status: 500 });
  }
  if (noChange) {
    return NextResponse.json({ error: "Thành viên không có trạng thái cần gỡ." }, { status: 409 });
  }

  const { error: eventError } = await adminClient.from("room_events").insert({
    room_id: roomId,
    event_type: eventType,
    actor_id: actorId,
    actor_name: actorName,
    target_id: targetUserId,
    target_name: targetName,
  });
  return NextResponse.json({
    ok: true,
    ...(eventError ? { warning: "Đã thực hiện thao tác nhưng không lưu được thông báo cho cả phòng." } : {}),
  });
}
