import { AccessToken } from "livekit-server-sdk";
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
    .select("id, host_id, title, is_live")
    .eq("id", roomId)
    .eq("is_live", true)
    .maybeSingle();

  if (roomError || !room) {
    return NextResponse.json({ error: "Phòng không tồn tại hoặc đã kết thúc." }, { status: 404 });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, avatar")
    .eq("id", userId)
    .maybeSingle();

  const isHost = room.host_id === userId;
  const displayName = profile?.display_name || "Người nghe";
  const accessTokenResult = new AccessToken(apiKey, apiSecret, {
    identity: userId,
    name: displayName,
    metadata: JSON.stringify({ avatar: profile?.avatar || "🎧", isHost }),
  });

  accessTokenResult.addGrant({
    roomJoin: true,
    room: roomId,
    canPublish: isHost,
    canSubscribe: true,
    canPublishData: true,
  });

  return NextResponse.json({
    liveKitUrl,
    token: await accessTokenResult.toJwt(),
    roomName: room.title,
    isHost,
  });
}
