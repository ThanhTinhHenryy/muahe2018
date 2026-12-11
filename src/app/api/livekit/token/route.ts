import { AccessToken, TrackSource } from "livekit-server-sdk";
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

export async function POST(request: Request) {
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  const liveKitUrl = process.env.LIVEKIT_URL;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!apiKey || !apiSecret || !liveKitUrl || !supabaseUrl || !supabaseAnonKey) {
    return NextResponse.json(
      { error: "Thiếu cấu hình LiveKit hoặc Supabase phía server." },
      { status: 500 },
    );
  }

  const authorization = request.headers.get("authorization");
  const accessToken = authorization?.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length)
    : null;

  if (!accessToken) {
    return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  }

  const body = await request.json().catch(() => null) as { roomId?: string } | null;
  const roomId = body?.roomId?.trim();
  if (!roomId) {
    return NextResponse.json({ error: "Thiếu mã phòng." }, { status: 400 });
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
  const { data: authData, error: authError } = await supabase.auth.getUser(accessToken);
  if (authError || !authData.user) {
    return NextResponse.json({ error: "Phiên đăng nhập không hợp lệ." }, { status: 401 });
  }

  const userId = authData.user.id;
  const { data: room, error: roomError } = await supabase
    .from("rooms")
    .select("id, host_id, title, description, cover_url, created_at, is_live, like_count")
    .eq("id", roomId)
    .eq("is_live", true)
    .maybeSingle();

  if (roomError) {
    return NextResponse.json(
      { error: "Chưa cấu hình đầy đủ phòng live. Hãy chạy supabase/schemas/07_room_features.sql." },
      { status: 500 },
    );
  }
  if (!room) {
    return NextResponse.json({ error: "Phòng không tồn tại hoặc đã kết thúc." }, { status: 404 });
  }

  const isHost = room.host_id === userId;
  let hasMicrophonePermission = isHost;
  if (!isHost) {
    const { data: micRequest, error: micRequestError } = await supabase
      .from("room_mic_requests")
      .select("status")
      .eq("room_id", roomId)
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (micRequestError) {
      console.error("Failed to load microphone permission for room token:", micRequestError);
      return NextResponse.json(
        { error: "Chưa cấu hình yêu cầu lên mic. Hãy chạy supabase/schemas/10_room_mic_requests.sql." },
        { status: 500 },
      );
    }
    hasMicrophonePermission = micRequest?.status === "approved";
  }

  const { data: existingLike, error: likeError } = await supabase
    .from("room_likes")
    .select("room_id")
    .eq("room_id", roomId)
    .eq("user_id", userId)
    .maybeSingle();
  if (likeError) {
    return NextResponse.json(
      { error: "Chưa cấu hình chức năng tim phòng. Hãy chạy supabase/schemas/07_room_features.sql." },
      { status: 500 },
    );
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, avatar, avatar_url")
    .eq("id", userId)
    .maybeSingle();

  let hostProfile = isHost ? profile : null;

  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!hostProfile && serviceRoleKey) {
    const adminSupabase = createClient(supabaseUrl, serviceRoleKey);
    const { data } = await adminSupabase
      .from("profiles")
      .select("display_name, avatar, avatar_url")
      .eq("id", room.host_id)
      .maybeSingle();
    hostProfile = data;
  }

  const displayName = profile?.display_name || "Người nghe";
  const accessTokenResult = new AccessToken(apiKey, apiSecret, {
    identity: userId,
    name: displayName,
    metadata: JSON.stringify({
      avatar: profile?.avatar || "🎧",
      avatarUrl: profile?.avatar_url || null,
      isHost,
    }),
  });

  accessTokenResult.addGrant({
    roomJoin: true,
    room: roomId,
    canPublish: hasMicrophonePermission,
    canSubscribe: true,
    canPublishData: true,
    canPublishSources: isHost
      ? undefined
      : hasMicrophonePermission
        ? [TrackSource.MICROPHONE]
        : [],
  });

  return NextResponse.json({
    liveKitUrl,
    token: await accessTokenResult.toJwt(),
    roomName: room.title,
    roomDescription: room.description,
    coverUrl: room.cover_url,
    createdAt: room.created_at,
    hostId: room.host_id,
    hostName: hostProfile?.display_name || "DJ",
    hostAvatar: hostProfile?.avatar || "🎧",
    hostAvatarUrl: hostProfile?.avatar_url || null,
    isHost,
    likeCount: room.like_count,
    hasLiked: Boolean(existingLike),
  });
}
