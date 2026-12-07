import { createClient } from "@supabase/supabase-js";
import { RoomServiceClient } from "livekit-server-sdk";
import { NextResponse } from "next/server";

type ManageAction = "ban" | "unban" | "promote" | "demote";

type ManageRequest = {
  roomId?: string;
  targetUserId?: string;
  action?: ManageAction;
};

function getLiveKitRoomService(url: string, apiKey: string, apiSecret: string) {
  const liveKitHost = new URL(url);
  if (liveKitHost.protocol === "wss:") liveKitHost.protocol = "https:";
  else if (liveKitHost.protocol === "ws:") liveKitHost.protocol = "http:";
  if (liveKitHost.protocol !== "https:" && liveKitHost.protocol !== "http:") {
    throw new Error("Địa chỉ LiveKit không hợp lệ.");
  }
  return new RoomServiceClient(liveKitHost.toString(), apiKey, apiSecret);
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
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuidPattern.test(roomId) || !uuidPattern.test(targetUserId)) {
    return NextResponse.json({ error: "Mã phòng hoặc người dùng không hợp lệ." }, { status: 400 });
  }
  if (!action || !["ban", "unban", "promote", "demote"].includes(action)) {
    return NextResponse.json({ error: "Thao tác quản lý không hợp lệ." }, { status: 400 });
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
  if (actorId === targetUserId) {
    return NextResponse.json({ error: "Bạn không thể tự quản lý chính mình." }, { status: 400 });
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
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
  if (!isHost) {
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
  if ((action === "promote" || action === "demote") && !isHost) {
    return NextResponse.json({ error: "Chỉ chủ phòng mới được phân quyền quản lý." }, { status: 403 });
  }

  let roomService: RoomServiceClient;
  try {
    roomService = getLiveKitRoomService(liveKitUrl, apiKey, apiSecret);
    const participants = await roomService.listParticipants(roomId);
    if (!participants.some((participant) => participant.identity === targetUserId)) {
      return NextResponse.json({ error: "Người này không còn ở trong phòng." }, { status: 404 });
    }
  } catch (error) {
    console.error("Failed to verify room participant for moderation:", error);
    return NextResponse.json({ error: "Không thể kiểm tra thành viên trong phòng." }, { status: 502 });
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
