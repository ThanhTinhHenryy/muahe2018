import { NextResponse, type NextRequest } from "next/server";
import { getAdminSupabase, requireAdminSession } from "@/lib/admin/auth";

type RouteContext = {
  params: Promise<{ userId: string }>;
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

  const { userId } = await context.params;
  const body = (await request.json().catch(() => null)) as { display_name?: string } | null;
  const name = body?.display_name?.trim() || "";
  if (name.length < 2 || name.length > 30) {
    return NextResponse.json({ error: "Tên hiển thị cần từ 2 đến 30 ký tự." }, { status: 400 });
  }

  const { error } = await supabase
    .from("profiles")
    .update({ display_name: name, updated_at: new Date().toISOString() })
    .eq("id", userId);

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

  const { userId } = await context.params;
  const { error } = await supabase.auth.admin.deleteUser(userId);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
