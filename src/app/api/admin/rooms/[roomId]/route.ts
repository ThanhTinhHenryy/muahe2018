import { NextResponse, type NextRequest } from "next/server";
import { getAdminSupabase, requireAdminSession } from "@/lib/admin/auth";

type RouteContext = {
  params: Promise<{ roomId: string }>;
};

export async function PATCH(request: NextRequest, context: RouteContext) {
  const session = requireAdminSession(request);
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập admin." }, { status: 401 });
  }

  const supabase = getAdminSupabase();
  if (!supabase) {
    return NextResponse.json({ error: "Thiếu SUPABASE_SERVICE_ROLE_KEY." }, { status: 500 });
  }

  const { roomId } = await context.params;
  const body = (await request.json().catch(() => null)) as { is_live?: boolean } | null;
  if (typeof body?.is_live !== "boolean") {
    return NextResponse.json({ error: "Thiếu trạng thái is_live." }, { status: 400 });
  }

  const { error } = await supabase
    .from("rooms")
    .update({ is_live: body.is_live })
    .eq("id", roomId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const session = requireAdminSession(request);
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập admin." }, { status: 401 });
  }

  const supabase = getAdminSupabase();
  if (!supabase) {
    return NextResponse.json({ error: "Thiếu SUPABASE_SERVICE_ROLE_KEY." }, { status: 500 });
  }

  const { roomId } = await context.params;
  const { error } = await supabase.from("rooms").delete().eq("id", roomId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
