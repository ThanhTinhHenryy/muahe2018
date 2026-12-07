import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  createAdminSessionToken,
  getAdminCredentials,
  hasAdminSessionSecret,
} from "@/lib/admin/auth";

function safeMatch(a: string, b: string) {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    username?: string;
    password?: string;
  } | null;

  const username = body?.username?.trim() || "";
  const password = body?.password || "";
  const expected = getAdminCredentials();
  if (!expected || !hasAdminSessionSecret()) {
    return NextResponse.json(
      { error: "Chưa cấu hình ADMIN_USERNAME, ADMIN_PASSWORD và secret ký phiên admin." },
      { status: 503 },
    );
  }

  if (!safeMatch(username, expected.username) || !safeMatch(password, expected.password)) {
    return NextResponse.json(
      { error: "Tài khoản hoặc mật khẩu admin không đúng." },
      { status: 401 },
    );
  }

  const token = createAdminSessionToken(expected.username);
  const response = NextResponse.json({ ok: true, username: expected.username });
  response.cookies.set(ADMIN_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 12,
  });
  return response;
}
