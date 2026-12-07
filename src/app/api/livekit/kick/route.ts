import { RoomServiceClient } from "livekit-server-sdk";
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

type KickRequest = {
  roomId?: string;
  targetUserId?: string;
};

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

  const body = (await request.json().catch(() => null)) as KickRequest | null;
  const roomId = body?.roomId?.trim() || "";
  const targetUserId = body?.targetUserId?.trim() || "";
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuidPattern.test(roomId) || !uuidPattern.test(targetUserId)) {
    return NextResponse.json({ error: "Mã phòng hoặc người dùng không hợp lệ." }, { status: 400 });
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
  const { data: authData, error: authError } = await supabase.auth.getUser(accessToken);
  if (authError || !authData.user) {
    return NextResponse.json({ error: "Phiên đăng nhập không hợp lệ." }, { status: 401 });
  }
  const adminSupabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  if (authData.user.id === targetUserId) {
    return NextResponse.json({ error: "Bạn không thể tự kick mình." }, { status: 400 });
  }

  const { data: room, error: roomError } = await adminSupabase
    .from("rooms")
    .select("host_id, is_live")
    .eq("id", roomId)
    .eq("is_live", true)
    .maybeSingle();
  if (roomError) {
    return NextResponse.json({ error: "Không thể xác minh quyền quản lý phòng." }, { status: 500 });
  }
  if (!room) {
    return NextResponse.json({ error: "Phòng không tồn tại hoặc đã kết thúc." }, { status: 404 });
  }
  if (targetUserId === room.host_id) {
    return NextResponse.json({ error: "Không thể kick chủ phòng." }, { status: 403 });
  }

  if (room.host_id !== authData.user.id) {
    const { data: moderator, error: moderatorError } = await adminSupabase
      .from("room_moderators")
      .select("user_id")
      .eq("room_id", roomId)
      .eq("user_id", authData.user.id)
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

  try {
    const liveKitHost = new URL(liveKitUrl);
    if (liveKitHost.protocol === "wss:") liveKitHost.protocol = "https:";
    else if (liveKitHost.protocol === "ws:") liveKitHost.protocol = "http:";
    if (liveKitHost.protocol !== "https:" && liveKitHost.protocol !== "http:") {
      return NextResponse.json({ error: "Địa chỉ LiveKit không hợp lệ." }, { status: 500 });
    }

    const roomService = new RoomServiceClient(liveKitHost.toString(), apiKey, apiSecret);
    const participants = await roomService.listParticipants(roomId);
    if (!participants.some((participant) => participant.identity === targetUserId)) {
      return NextResponse.json({ error: "Người này không còn ở trong phòng." }, { status: 404 });
    }
    const { data: profiles, error: profilesError } = await adminSupabase
      .from("profiles")
      .select("id, display_name")
      .in("id", [authData.user.id, targetUserId]);
    if (profilesError) {
      return NextResponse.json({ error: "Không tải được tên thành viên để ghi thông báo." }, { status: 500 });
    }
    const actorName = profiles?.find((profile) => profile.id === authData.user.id)?.display_name || "Quản lý";
    const targetName = profiles?.find((profile) => profile.id === targetUserId)?.display_name || "Người nghe";
    await roomService.removeParticipant(roomId, targetUserId);
    const { error: eventError } = await adminSupabase.from("room_events").insert({
      room_id: roomId,
      event_type: "kicked",
      actor_id: authData.user.id,
      actor_name: actorName,
      target_id: targetUserId,
      target_name: targetName,
    });
    return NextResponse.json({
      ok: true,
      ...(eventError ? { warning: "Đã kick thành viên nhưng không lưu được thông báo cho cả phòng." } : {}),
    });
  } catch {
    return NextResponse.json({ error: "LiveKit không thể kick người nghe lúc này." }, { status: 502 });
  }
}
