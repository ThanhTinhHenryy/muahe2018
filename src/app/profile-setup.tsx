"use client";

import { useEffect, useState, type FormEvent } from "react";
import Image from "next/image";
import type { User } from "@supabase/supabase-js";
import { getSupabaseClient } from "@/lib/supabase/client";
import { ImageIcon, RadioIcon } from "@/components/icons";
import RoomLobby from "./room-lobby";

const AVATARS = ["🎧", "🌻", "🐱", "🐼", "🦊", "🐸", "🐰", "🐻", "🐳", "🌈"];

type Profile = {
  display_name: string;
  username: string;
  avatar: string;
  avatar_url?: string | null;
};

function createUsername(displayName: string, userId: string) {
  const base =
    displayName
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, "")
      .slice(0, 19) || "user";
  const idSuffix = userId.replace(/-/g, "").slice(0, 12).toLowerCase();
  return `${base}_${idSuffix}`;
}

export default function ProfileSetup() {
  const [user, setUser] = useState<User | null>(null);
  const [hasProfile, setHasProfile] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [avatar, setAvatar] = useState(AVATARS[0]);
  const [avatarUrl, setAvatarUrl] = useState("");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(
    Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const configured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    let active = true;
    void supabase.auth.getSession().then(async ({ data, error: sessionError }) => {
      if (!active) return;
      if (sessionError) setError("Không thể kiểm tra phiên đăng nhập. Hãy tải lại trang.");

      const currentUser = data.session?.user ?? null;
      setUser(currentUser);
      if (currentUser) {
        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select("display_name, avatar, avatar_url")
          .eq("id", currentUser.id)
          .maybeSingle();

        if (!active) return;
        if (profileError) {
          setError("Chưa đọc được hồ sơ. Hãy kiểm tra đã chạy schema Supabase trong README.");
        } else if (profile) {
          setDisplayName(profile.display_name);
          setAvatar(profile.avatar);
          setAvatarUrl(profile.avatar_url || "");
          setHasProfile(true);
        }
      }
      if (active) setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const name = displayName.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (authMode === "register" && (name.length < 2 || name.length > 30)) {
      setError("Tên hiển thị cần từ 2 đến 30 ký tự.");
      return;
    }
    if (!cleanEmail.includes("@")) {
      setError("Hãy nhập địa chỉ email hợp lệ.");
      return;
    }
    if (password.length < 6) {
      setError("Mật khẩu cần ít nhất 6 ký tự.");
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setError("Thiếu cấu hình Supabase. Hãy điền URL và anon key trong file .env.local rồi khởi động lại app.");
      return;
    }

    setSaving(true);
    try {
      const authResult =
        authMode === "register"
          ? await supabase.auth.signUp({ email: cleanEmail, password })
          : await supabase.auth.signInWithPassword({ email: cleanEmail, password });

      if (authResult.error) throw authResult.error;
      if (authMode === "register" && !authResult.data.session) {
        throw new Error("Email confirmation is enabled");
      }
      const currentUser = authResult.data.user;
      if (!currentUser) throw new Error("Không tạo được phiên người dùng.");

      const uploadedAvatarUrl = await uploadAvatar(currentUser.id);
      if (uploadedAvatarUrl) setAvatarUrl(uploadedAvatarUrl);

      const profile: Profile = {
        display_name: name,
        username: createUsername(name, currentUser.id),
        avatar,
        avatar_url: uploadedAvatarUrl || avatarUrl || null,
      };
      if (authMode === "register") {
        const { error: saveError } = await supabase.from("profiles").upsert({
          id: currentUser.id,
          ...profile,
          updated_at: new Date().toISOString(),
        });
        if (saveError) throw saveError;
      }

      setUser(currentUser);
      setHasProfile(authMode === "register");
      setDisplayName(name);
      setPassword("");

      if (authMode === "login") {
        const { data: profileData, error: profileError } = await supabase
          .from("profiles")
          .select("display_name, avatar, avatar_url")
          .eq("id", currentUser.id)
          .maybeSingle();
        if (profileError) throw profileError;
        if (!profileData) {
          const fallbackName = name.length >= 2 ? name : cleanEmail.split("@")[0].slice(0, 30) || "Người nghe";
          const { error: createProfileError } = await supabase.from("profiles").upsert({
            id: currentUser.id,
            display_name: fallbackName,
            username: createUsername(fallbackName, currentUser.id),
            avatar,
            avatar_url: uploadedAvatarUrl || avatarUrl || null,
            updated_at: new Date().toISOString(),
          });
          if (createProfileError) throw createProfileError;
          setDisplayName(fallbackName);
        } else {
          setDisplayName(profileData.display_name);
          setAvatar(profileData.avatar);
          setAvatarUrl(profileData.avatar_url || "");
        }
        setHasProfile(true);
      }
    } catch (caughtError) {
      console.error("Profile setup failed:", caughtError);
      const authError = caughtError as { code?: string; message?: string; status?: number };
      const message = authError.message?.toLowerCase() || "";

      if (authError.code === "invalid_credentials" || message.includes("invalid login credentials")) {
        setError("Email hoặc mật khẩu không đúng, hoặc tài khoản chưa được đăng ký trong Supabase.");
      } else if (message.includes("email rate limit exceeded") || authError.status === 429) {
        setError("Supabase đang giới hạn gửi email đăng ký tạm thời. Đợi vài phút rồi thử lại hoặc dùng tính năng Chơi thử không tài khoản.");
      } else if (message.includes("anonymous") || message.includes("anonymous provider")) {
        setError("Anonymous Sign-Ins chưa được bật. Bật Authentication → Providers → Anonymous trong Supabase.");
      } else if (authError.code === "42501") {
        setError("Supabase chưa cấp quyền cho bảng hồ sơ. Chạy supabase/schemas/02_profiles.sql trong SQL Editor.");
      } else if (message.includes("email not confirmed") || message.includes("confirmation")) {
        setError("Xác nhận email đang bật. Tắt Confirm email trong Supabase để đăng ký demo đăng nhập ngay.");
      } else {
        setError(authError.message || "Chưa thể tạo tài khoản. Kiểm tra Email Provider và bảng profiles trong Supabase.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleAnonymous() {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setError("Thiếu cấu hình Supabase.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const name = displayName.trim() || "Người nghe";
      const { data, error: authError } = await supabase.auth.signInAnonymously();
      if (authError) throw authError;
      const currentUser = data.user;
      if (!currentUser) throw new Error("Không tạo được phiên người dùng.");

      const uploadedAvatarUrl = await uploadAvatar(currentUser.id);
      if (uploadedAvatarUrl) setAvatarUrl(uploadedAvatarUrl);

      const { error: saveError } = await supabase.from("profiles").upsert({
        id: currentUser.id,
        display_name: name,
        username: createUsername(name, currentUser.id),
        avatar,
        avatar_url: uploadedAvatarUrl || avatarUrl || null,
        updated_at: new Date().toISOString(),
      });
      if (saveError) throw saveError;

      setUser(currentUser);
      setDisplayName(name);
      setHasProfile(true);
    } catch (caughtError) {
      console.error("Anonymous setup failed:", caughtError);
      const authError = caughtError as { message?: string; status?: number };
      const message = authError.message?.toLowerCase() || "";
      if (message.includes("anonymous") || authError.status === 403) {
        setError("Anonymous Sign-Ins chưa được bật. Vào Supabase Authentication → Providers → Anonymous và bật công tắc.");
      } else {
        setError("Không thể tạo tài khoản demo. Kiểm tra Anonymous Sign-Ins trong Supabase.");
      }
    } finally {
      setSaving(false);
    }
  }

  function handleAvatarFile(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 5 * 1024 * 1024) {
      setError("Chọn ảnh JPG, PNG hoặc WebP dưới 5MB.");
      return;
    }
    setAvatarFile(file);
    setAvatarUrl(URL.createObjectURL(file));
    setError("");
  }

  async function uploadAvatar(userId: string) {
    if (!avatarFile) return "";
    const supabase = getSupabaseClient();
    if (!supabase) return "";

    const extension = avatarFile.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = `${userId}/avatar.${extension}`;
    const { error: uploadError } = await supabase.storage
      .from("avatars")
      .upload(path, avatarFile, {
        upsert: true,
        contentType: avatarFile.type,
        cacheControl: "60",
      });
    if (uploadError) throw uploadError;

    const { data } = supabase.storage.from("avatars").getPublicUrl(path);
    return data.publicUrl;
  }

  async function handleSignOut() {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    await supabase.auth.signOut();
    setUser(null);
    setHasProfile(false);
    setDisplayName("");
    setAvatar(AVATARS[0]);
    setAvatarUrl("");
    setAvatarFile(null);
    setError("");
  }

  if (loading) {
    return (
      <main className="studio-auth-shell">
        <div className="studio-loading">
          <span className="studio-pulse-dot" aria-hidden="true" />
          <p>Đang tải…</p>
        </div>
      </main>
    );
  }

  if (user && hasProfile) {
    return (
      <RoomLobby
        avatar={avatar}
        avatarUrl={avatarUrl || null}
        displayName={displayName}
        onSignOut={handleSignOut}
        userId={user.id}
      />
    );
  }

  return (
    <main className="studio-auth-shell">
      <section className="studio-auth-card" aria-labelledby="page-title">
        <header className="studio-auth-head">
          <div className="studio-brand-row">
            <span className="studio-brand-badge" aria-hidden="true">
              <RadioIcon width={18} height={18} />
            </span>
            <span className="studio-brand-name">muahe2018</span>
          </div>
          <h1 id="page-title">
            {authMode === "login" ? "Đăng nhập" : "Tạo tài khoản"}
          </h1>
          <p className="studio-auth-sub">
            {authMode === "login"
              ? "Vào sảnh để nghe và trò chuyện cùng mọi người."
              : "Chọn tên hiển thị và ảnh đại diện của bạn."}
          </p>
        </header>

        <div className="studio-tabs" role="tablist" aria-label="Chế độ tài khoản">
          <button
            className={authMode === "login" ? "is-active" : ""}
            onClick={() => {
              setAuthMode("login");
              setError("");
            }}
            type="button"
            role="tab"
            aria-selected={authMode === "login"}
          >
            Đăng nhập
          </button>
          <button
            className={authMode === "register" ? "is-active" : ""}
            onClick={() => {
              setAuthMode("register");
              setError("");
            }}
            type="button"
            role="tab"
            aria-selected={authMode === "register"}
          >
            Đăng ký
          </button>
        </div>

        <form className="studio-form" onSubmit={handleSubmit}>
          {authMode === "register" && (
            <>
              <div className="studio-avatar-row">
                <div className="studio-avatar-preview">
                  {avatarUrl ? (
                    <Image
                      src={avatarUrl}
                      alt="Ảnh đại diện"
                      width={56}
                      height={56}
                      unoptimized={avatarUrl.startsWith("blob:")}
                    />
                  ) : (
                    <span aria-hidden="true">{avatar}</span>
                  )}
                </div>
                <label className="studio-upload-chip" htmlFor="avatar-upload">
                  <ImageIcon width={15} height={15} />
                  <span>{avatarUrl ? "Đổi ảnh" : "Tải ảnh lên"}</span>
                  <input
                    accept="image/jpeg,image/png,image/webp"
                    id="avatar-upload"
                    onChange={(event) => handleAvatarFile(event.target.files?.[0])}
                    type="file"
                  />
                </label>
              </div>

              <div className="studio-emoji-strip" role="group" aria-label="Chọn biểu tượng">
                {AVATARS.map((option) => (
                  <button
                    aria-label={`Chọn avatar ${option}`}
                    aria-pressed={avatar === option && !avatarUrl}
                    className={`studio-emoji-chip${avatar === option ? " is-selected" : ""}`}
                    key={option}
                    onClick={() => {
                      setAvatar(option);
                      setAvatarFile(null);
                      setAvatarUrl("");
                    }}
                    type="button"
                  >
                    {option}
                  </button>
                ))}
              </div>

              <label className="studio-field">
                <span>Tên hiển thị</span>
                <input
                  autoComplete="nickname"
                  maxLength={30}
                  minLength={2}
                  onChange={(event) => setDisplayName(event.target.value)}
                  placeholder="Ví dụ: Mùa Hè"
                  required
                  value={displayName}
                />
              </label>
            </>
          )}

          <label className="studio-field">
            <span>Email</span>
            <input
              autoComplete="email"
              onChange={(event) => setEmail(event.target.value)}
              placeholder="ten@example.com"
              required
              type="email"
              value={email}
            />
          </label>

          <label className="studio-field">
            <span>Mật khẩu</span>
            <input
              autoComplete={authMode === "register" ? "new-password" : "current-password"}
              minLength={6}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Ít nhất 6 ký tự"
              required
              type="password"
              value={password}
            />
          </label>

          <button className="studio-primary-btn" disabled={saving} type="submit">
            {saving ? "Đang xử lý…" : authMode === "register" ? "Tạo tài khoản" : "Vào sảnh"}
          </button>

          <button
            className="studio-ghost-btn"
            disabled={saving}
            onClick={handleAnonymous}
            type="button"
          >
            Vào nhanh không cần tài khoản
          </button>
        </form>

        {!configured && (
          <p className="studio-banner-note">
            Thiếu cấu hình Supabase trong .env.local. Điền biến môi trường để kích hoạt đăng nhập.
          </p>
        )}
        {error && (
          <p className="studio-error-box" role="alert">
            {error}
          </p>
        )}
      </section>
    </main>
  );
}
