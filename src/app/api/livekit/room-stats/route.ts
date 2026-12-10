import { createClient } from "@supabase/supabase-js";
import { RoomServiceClient } from "livekit-server-sdk";
import { NextResponse } from "next/server";

type RoomStatsRequest = {
  roomIds?: string[];
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  const liveKitUrl = process.env.LIVEKIT_URL;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!apiKey || !apiSecret || !liveKitUrl || !supabaseUrl || !supabaseAnonKey) {
    return NextResponse.json({ error: "Thiếu cấu hình LiveKit hoặc Supabase phía server." }, { status: 500 });
  }

  const authorization = request.headers.get("authorization");
  const accessToken = authorization?.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length)
    : null;
  if (!accessToken) {
    return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  }

  const body = await request.json().catch(() => null) as RoomStatsRequest | null;
  const roomIds = body?.roomIds;
  if (
    !Array.isArray(roomIds) ||
    roomIds.length > 100 ||
    roomIds.some((roomId) => typeof roomId !== "string" || !uuidPattern.test(roomId))
  ) {
    return NextResponse.json({ error: "Danh sách phòng không hợp lệ." }, { status: 400 });
  }
  if (roomIds.length === 0) return NextResponse.json({ counts: {} });

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: authData, error: authError } = await supabase.auth.getUser(accessToken);
  if (authError || !authData.user) {
    return NextResponse.json({ error: "Phiên đăng nhập không hợp lệ." }, { status: 401 });
  }

  const { data: liveRooms, error: roomError } = await supabase
    .from("rooms")
    .select("id")
    .eq("is_live", true)
    .in("id", roomIds);
  if (roomError) {
    return NextResponse.json({ error: "Không tải được danh sách phòng live." }, { status: 500 });
  }

  const liveRoomIds = (liveRooms ?? []).map((room) => room.id);
  if (liveRoomIds.length === 0) return NextResponse.json({ counts: {} });

  try {
    const host = new URL(liveKitUrl);
    if (host.protocol === "wss:") host.protocol = "https:";
    else if (host.protocol === "ws:") host.protocol = "http:";
    if (host.protocol !== "https:" && host.protocol !== "http:") {
      return NextResponse.json({ error: "Địa chỉ LiveKit không hợp lệ." }, { status: 500 });
    }

    const roomService = new RoomServiceClient(host.toString(), apiKey, apiSecret);
    const activeRooms = await roomService.listRooms(liveRoomIds);
    const counts = Object.fromEntries(
      activeRooms.map((room) => [room.name, room.numParticipants]),
    ) as Record<string, number>;
    return NextResponse.json({ counts });
  } catch (error) {
    console.error("Failed to load LiveKit room participant counts:", error);
    return NextResponse.json({ error: "Không tải được số người đang nghe live." }, { status: 502 });
  }
}
