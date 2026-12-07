import { NextResponse, type NextRequest } from "next/server";
import { getAdminSupabase, requireAdminSession } from "@/lib/admin/auth";

export async function GET(request: NextRequest) {
  const session = requireAdminSession(request);
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập admin." }, { status: 401 });
  }

  const supabase = getAdminSupabase();
  if (!supabase) {
    return NextResponse.json({
      authenticated: true,
      username: session.username,
      needsServiceRole: true,
      stats: { totalRooms: 0, liveRooms: 0, totalUsers: 0, totalMessages: 0 },
      rooms: [],
      profiles: [],
      messages: [],
    });
  }

  const [roomsRes, profilesRes, messagesRes, msgCountRes] = await Promise.all([
    supabase
      .from("rooms")
      .select("id, host_id, title, description, cover_url, is_live, created_at")
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("profiles")
      .select("id, display_name, avatar, avatar_url, updated_at")
      .order("updated_at", { ascending: false })
      .limit(300),
    supabase
      .from("room_messages")
      .select("id, room_id, user_id, content, created_at")
      .order("created_at", { ascending: false })
      .limit(150),
    supabase.from("room_messages").select("id", { count: "exact", head: true }),
  ]);

  if (roomsRes.error || profilesRes.error) {
    return NextResponse.json(
      {
        error:
          roomsRes.error?.message ||
          profilesRes.error?.message ||
          "Không đọc được dữ liệu quản trị từ Supabase.",
      },
      { status: 500 },
    );
  }

  const rooms = roomsRes.data ?? [];
  const profiles = profilesRes.data ?? [];
  const messages = messagesRes.error ? [] : (messagesRes.data ?? []);

  return NextResponse.json({
    authenticated: true,
    username: session.username,
    needsServiceRole: false,
    stats: {
      totalRooms: rooms.length,
      liveRooms: rooms.filter((r) => r.is_live).length,
      totalUsers: profiles.length,
      totalMessages: msgCountRes.count ?? messages.length,
    },
    rooms,
    profiles,
    messages,
  });
}
