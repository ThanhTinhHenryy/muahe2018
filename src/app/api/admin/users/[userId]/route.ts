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
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) {
    return NextResponse.json({ error: "Mã tài khoản không hợp lệ." }, { status: 400 });
  }
  const body = (await request.json().catch(() => null)) as {
    display_name?: string;
    is_banned?: boolean;
  } | null;
  if (typeof body?.is_banned === "boolean") {
    const { error: banError } = await supabase.auth.admin.updateUserById(userId, {
      ban_duration: body.is_banned ? "876000h" : "none",
    });
    if (banError) {
      return NextResponse.json({ error: banError.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, is_banned: body.is_banned });
  }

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
