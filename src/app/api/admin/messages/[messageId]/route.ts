import { NextResponse, type NextRequest } from "next/server";
import { getAdminSupabase, requireAdminSession } from "@/lib/admin/auth";

type RouteContext = {
  params: Promise<{ messageId: string }>;
};

export async function DELETE(request: NextRequest, context: RouteContext) {
  const session = requireAdminSession(request);
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập admin." }, { status: 401 });
  }

  const supabase = getAdminSupabase();
  if (!supabase) {
    return NextResponse.json({ error: "Thiếu SUPABASE_SERVICE_ROLE_KEY." }, { status: 500 });
  }

  const { messageId } = await context.params;
  const numericId = Number(messageId);
  if (!Number.isFinite(numericId)) {
    return NextResponse.json({ error: "Mã tin nhắn không hợp lệ." }, { status: 400 });
  }

  const { error } = await supabase.from("room_messages").delete().eq("id", numericId);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
