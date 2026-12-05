"use client";

import { useEffect, useState, type FormEvent } from "react";
import Image from "next/image";
import type { User } from "@supabase/supabase-js";
import { getSupabaseClient } from "@/lib/supabase/client";
import RoomLobby from "./room-lobby";

const AVATARS = ["🎧", "🌻", "🐱", "🐼", "🦊", "🐸", "🐰", "🐻", "🐳", "🌈"];

type Profile = {
  display_name: string;
  avatar: string;
  avatar_url?: string | null;
};

export default function ProfileSetup() {
  const [user, setUser] = useState<User | null>(null);
  const [hasProfile, setHasProfile] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authMode, setAuthMode] = useState<"login" | "register">("register");
  const [avatar, setAvatar] = useState(AVATARS[0]);
  const [avatarUrl, setAvatarUrl] = useState("");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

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
      const authResult = authMode === "register"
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

      const profile: Profile = { display_name: name, avatar, avatar_url: uploadedAvatarUrl || avatarUrl || null };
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
          const { error: createProfileError } = await supabase.from("profiles").upsert({
            id: currentUser.id,
            display_name: name,
            avatar,
            avatar_url: uploadedAvatarUrl || avatarUrl || null,
            updated_at: new Date().toISOString(),
          });
          if (createProfileError) throw createProfileError;
          setDisplayName(name);
          setAvatar(avatar);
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

      if (message.includes("email rate limit exceeded") || authError.status === 429) {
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

  async function handleAvatarFile(file: File | undefined) {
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
      .upload(path, avatarFile, { upsert: true, contentType: avatarFile.type });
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
    setError("");
  }

  if (loading) {
    return <main className="screen-center"><p className="muted">Đang kiểm tra phiên đăng nhập…</p></main>;
  }

  if (user && hasProfile) {
    return (
      <RoomLobby
        avatar={avatar}
        displayName={displayName}
        onSignOut={handleSignOut}
        userId={user.id}
      />
    );
  }

  return (
    <main className="screen-center">
      <section className="profile-card" aria-labelledby="page-title">
        <div className="brand-mark" aria-hidden="true">♪</div>
        <p className="eyebrow">PHÒNG LIVE AUDIO CỦA BẠN</p>
        <h1 id="page-title">Chào mừng đến <span>muahe2018</span></h1>
        <p className="intro">Chọn một cái tên và avatar để mọi người nhận ra bạn khi vào phòng.</p>

        <div className="auth-tabs" role="tablist" aria-label="Chọn chế độ tài khoản">
          <button className={authMode === "login" ? "is-active" : ""} onClick={() => setAuthMode("login")} type="button" role="tab" aria-selected={authMode === "login"}>Đăng nhập</button>
          <button className={authMode === "register" ? "is-active" : ""} onClick={() => setAuthMode("register")} type="button" role="tab" aria-selected={authMode === "register"}>Đăng ký</button>
        </div>

        <form className="profile-form auth-profile-form" onSubmit={handleSubmit}>
            {authMode === "register" && (
              <>
                <label className="field-label" htmlFor="display-name">Tên hiển thị</label>
            <input
              autoComplete="nickname"
              className="name-input"
              id="display-name"
              maxLength={30}
              minLength={2}
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder="Ví dụ: Mùa Hè"
              required
              value={displayName}
            />

            <fieldset className="avatar-picker">
              <legend className="field-label">Chọn avatar</legend>
              <div className="avatar-grid">
                {AVATARS.map((option) => (
                  <button
                    aria-label={`Chọn avatar ${option}`}
                    aria-pressed={avatar === option}
                    className={`avatar-option${avatar === option ? " is-selected" : ""}`}
                    key={option}
                    onClick={() => setAvatar(option)}
                    type="button"
                  >
                    {option}
                  </button>
                ))}
              </div>
              </fieldset>

              <label className="avatar-upload-label" htmlFor="avatar-upload">
                <span>Tải ảnh đại diện</span>
                <input
                  accept="image/jpeg,image/png,image/webp"
                  id="avatar-upload"
                  onChange={(event) => void handleAvatarFile(event.target.files?.[0])}
                  type="file"
                />
              </label>
              {avatarUrl && <Image className="uploaded-avatar-preview" src={avatarUrl} alt="Ảnh đại diện đã tải lên" width={70} height={70} unoptimized />}
              </>
            )}

            {authMode === "login" && (
              <p className="auth-login-note">Nhập email và mật khẩu đã đăng ký để vào sảnh live.</p>
            )}

            <label className="field-label" htmlFor="auth-email">Email</label>
            <input
              autoComplete="email"
              className="name-input auth-input"
              id="auth-email"
              onChange={(event) => setEmail(event.target.value)}
              placeholder="ten@example.com"
              required
              type="email"
              value={email}
            />

            <label className="field-label auth-password-label" htmlFor="auth-password">Mật khẩu</label>
            <input
              autoComplete={authMode === "register" ? "new-password" : "current-password"}
              className="name-input auth-input"
              id="auth-password"
              minLength={6}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Ít nhất 6 ký tự"
              required
              type="password"
              value={password}
            />

            <button className="primary-button" disabled={saving} type="submit">
              {saving ? "Đang xử lý…" : authMode === "register" ? "Tạo tài khoản" : "Đăng nhập"}
              <span aria-hidden="true">→</span>
            </button>

            {authMode === "register" && (
              <button className="anonymous-button" disabled={saving} onClick={handleAnonymous} type="button">Chơi thử không tài khoản</button>
            )}
        </form>

        {!configured && <p className="setup-note">Đang chờ cấu hình Supabase. Bạn vẫn có thể xem giao diện; đăng nhập sẽ hoạt động sau khi thêm biến môi trường.</p>}
        {error && <p className="error-message" role="alert">{error}</p>}
        <p className="privacy-note">Tài khoản bảo lưu · Demo miễn phí</p>
      </section>
    </main>
  );
}
