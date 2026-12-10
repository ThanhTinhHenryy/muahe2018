"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  CheckIcon,
  CloseIcon,
  HomeIcon,
  LogOutIcon,
  MessageIcon,
  RadioIcon,
  RefreshIcon,
  SearchIcon,
  ShieldIcon,
  TrashIcon,
  UsersIcon,
} from "@/components/icons";

type AdminRoom = {
  id: string;
  host_id: string;
  title: string;
  description: string;
  cover_url: string | null;
  is_live: boolean;
  created_at: string;
};

type AdminProfile = {
  id: string;
  display_name: string;
  username?: string | null;
  avatar: string;
  avatar_url: string | null;
  updated_at: string;
  is_banned: boolean;
};

type AdminMessage = {
  id: number;
  room_id: string;
  user_id: string;
  content: string;
  created_at: string;
};

type OverviewResponse = {
  authenticated?: boolean;
  username?: string;
  needsServiceRole?: boolean;
  stats?: {
    totalRooms: number;
    liveRooms: number;
    totalUsers: number;
    totalMessages: number;
  };
  rooms?: AdminRoom[];
  profiles?: AdminProfile[];
  messages?: AdminMessage[];
  error?: string;
};

export default function AdminDashboard() {
  const [checking, setChecking] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [adminName, setAdminName] = useState("");
  const [needsServiceRole, setNeedsServiceRole] = useState(false);

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState("");

  const [tab, setTab] = useState<"rooms" | "users" | "messages">("rooms");
  const [roomFilter, setRoomFilter] = useState<"all" | "live" | "ended">("all");
  const [search, setSearch] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [actionError, setActionError] = useState("");
  const [busyKey, setBusyKey] = useState("");
  const [confirmKey, setConfirmKey] = useState("");

  const [editingUserId, setEditingUserId] = useState("");
  const [editingName, setEditingName] = useState("");

  const [stats, setStats] = useState({
    totalRooms: 0,
    liveRooms: 0,
    totalUsers: 0,
    totalMessages: 0,
  });
  const [rooms, setRooms] = useState<AdminRoom[]>([]);
  const [profiles, setProfiles] = useState<AdminProfile[]>([]);
  const [messages, setMessages] = useState<AdminMessage[]>([]);

  const applyOverviewData = useCallback((data: OverviewResponse) => {
    setActionError("");
    setAuthenticated(true);
    setAdminName(data.username || "admin");
    setNeedsServiceRole(Boolean(data.needsServiceRole));
    setStats(
      data.stats ?? {
        totalRooms: 0,
        liveRooms: 0,
        totalUsers: 0,
        totalMessages: 0,
      },
    );
    setRooms(data.rooms ?? []);
    setProfiles(data.profiles ?? []);
    setMessages(data.messages ?? []);
  }, []);

  const loadOverview = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/overview", { cache: "no-store" });
      if (response.status === 401) {
        setAuthenticated(false);
        return;
      }

      const data = (await response.json()) as OverviewResponse;
      if (!response.ok) {
        setActionError(data.error || "Không tải được dữ liệu quản trị.");
      } else {
        applyOverviewData(data);
      }
    } catch {
      setActionError("Không kết nối được tới máy chủ.");
    } finally {
      setChecking(false);
      setRefreshing(false);
    }
  }, [applyOverviewData]);

  useEffect(() => {
    let active = true;
    void fetch("/api/admin/overview", { cache: "no-store" })
      .then(async (response) => {
        if (!active) return;
        if (response.status === 401) {
          setAuthenticated(false);
          return;
        }
        const data = (await response.json()) as OverviewResponse;
        if (!active) return;
        if (!response.ok) {
          setActionError(data.error || "Không tải được dữ liệu quản trị.");
        } else {
          applyOverviewData(data);
        }
      })
      .catch(() => {
        if (active) setActionError("Không kết nối được tới máy chủ.");
      })
      .finally(() => {
        if (active) {
          setChecking(false);
          setRefreshing(false);
        }
      });

    return () => {
      active = false;
    };
  }, [applyOverviewData]);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoginError("");
    setLoginLoading(true);
    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = (await response.json()) as { error?: string; username?: string };
      if (!response.ok) {
        setLoginError(data.error || "Đăng nhập thất bại.");
      } else {
        setPassword("");
        setAuthenticated(true);
        setAdminName(data.username || username.trim() || "admin");
        setChecking(true);
        await loadOverview();
      }
    } catch {
      setLoginError("Không gửi được yêu cầu đăng nhập.");
    } finally {
      setLoginLoading(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/admin/logout", { method: "POST" });
    setAuthenticated(false);
    setRooms([]);
    setProfiles([]);
    setMessages([]);
  }

  const profileMap = useMemo(() => {
    const map = new Map<string, AdminProfile>();
    for (const p of profiles) map.set(p.id, p);
    return map;
  }, [profiles]);

  const roomMap = useMemo(() => {
    const map = new Map<string, AdminRoom>();
    for (const r of rooms) map.set(r.id, r);
    return map;
  }, [rooms]);

  const roomCountByHost = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of rooms) {
      counts.set(r.host_id, (counts.get(r.host_id) ?? 0) + 1);
    }
    return counts;
  }, [rooms]);

  const filteredRooms = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rooms.filter((room) => {
      if (roomFilter === "live" && !room.is_live) return false;
      if (roomFilter === "ended" && room.is_live) return false;
      if (!q) return true;
      const hostName = profileMap.get(room.host_id)?.display_name || "";
      return `${room.title} ${room.description} ${hostName}`.toLowerCase().includes(q);
    });
  }, [rooms, roomFilter, search, profileMap]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter((user) =>
      `${user.display_name} ${user.username || ""} ${user.id}`.toLowerCase().includes(q),
    );
  }, [profiles, search]);

  const filteredMessages = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter((msg) => {
      const sender = profileMap.get(msg.user_id)?.display_name || "";
      const roomTitle = roomMap.get(msg.room_id)?.title || "";
      return `${msg.content} ${sender} ${roomTitle}`.toLowerCase().includes(q);
    });
  }, [messages, search, profileMap, roomMap]);

  async function toggleRoomLive(room: AdminRoom) {
    const key = `room-toggle-${room.id}`;
    setBusyKey(key);
    setActionError("");
    const response = await fetch(`/api/admin/rooms/${room.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_live: !room.is_live }),
    });
    if (!response.ok) {
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      setActionError(data.error || "Không cập nhật được trạng thái phòng.");
    } else {
      await loadOverview();
    }
    setBusyKey("");
  }

  async function deleteRoom(roomId: string) {
    const key = `room-del-${roomId}`;
    setBusyKey(key);
    setActionError("");
    const response = await fetch(`/api/admin/rooms/${roomId}`, { method: "DELETE" });
    if (!response.ok) {
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      setActionError(data.error || "Không xóa được phòng.");
    } else {
      setConfirmKey("");
      await loadOverview();
    }
    setBusyKey("");
  }

  async function saveUserName(userId: string) {
    const clean = editingName.trim();
    if (clean.length < 2 || clean.length > 30) {
      setActionError("Tên hiển thị cần từ 2 đến 30 ký tự.");
      return;
    }
    setBusyKey(`user-save-${userId}`);
    setActionError("");
    const response = await fetch(`/api/admin/users/${userId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ display_name: clean }),
    });
    if (!response.ok) {
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      setActionError(data.error || "Không đổi được tên người dùng.");
    } else {
      setEditingUserId("");
      setEditingName("");
      await loadOverview();
    }
    setBusyKey("");
  }

  async function deleteUser(userId: string) {
    const key = `user-del-${userId}`;
    setBusyKey(key);
    setActionError("");
    const response = await fetch(`/api/admin/users/${userId}`, { method: "DELETE" });
    if (!response.ok) {
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      setActionError(data.error || "Không xóa được tài khoản.");
    } else {
      setConfirmKey("");
      await loadOverview();
    }
    setBusyKey("");
  }

  async function toggleUserBan(user: AdminProfile) {
    if (!user.is_banned && !window.confirm(`Khóa tài khoản ${user.display_name}? Người dùng sẽ không thể đăng nhập cho đến khi được mở khóa.`)) {
      return;
    }
    const key = `user-ban-${user.id}`;
    setBusyKey(key);
    setActionError("");
    const response = await fetch(`/api/admin/users/${user.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_banned: !user.is_banned }),
    });
    if (!response.ok) {
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      setActionError(data.error || "Không cập nhật được trạng thái tài khoản.");
    } else {
      await loadOverview();
    }
    setBusyKey("");
  }

  async function deleteMessage(messageId: number) {
    const key = `msg-del-${messageId}`;
    setBusyKey(key);
    setActionError("");
    const response = await fetch(`/api/admin/messages/${messageId}`, { method: "DELETE" });
    if (!response.ok) {
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      setActionError(data.error || "Không xóa được tin nhắn.");
    } else {
      await loadOverview();
    }
    setBusyKey("");
  }

  if (checking) {
    return (
      <main className="studio-auth-shell">
        <div className="studio-loading">
          <span className="studio-pulse-dot" aria-hidden="true" />
          <p>Đang kiểm tra phiên quản trị…</p>
        </div>
      </main>
    );
  }

  if (!authenticated) {
    return (
      <main className="studio-auth-shell">
        <section className="studio-auth-card" aria-labelledby="admin-login-title">
          <header className="studio-auth-head">
            <div className="studio-brand-row">
              <span className="studio-brand-badge" aria-hidden="true">
                <ShieldIcon width={17} height={17} />
              </span>
              <span className="studio-brand-name">muahe2018 · Admin</span>
            </div>
            <h1 id="admin-login-title">Đăng nhập quản trị</h1>
            <p className="studio-auth-sub">
              Khu vực quản lý phòng live, tài khoản và nội dung chat.
            </p>
          </header>

          <form className="studio-form admin-login-form" onSubmit={handleLogin}>
            <label className="studio-field">
              <span>Tài khoản</span>
              <input
                autoComplete="username"
                onChange={(event) => setUsername(event.target.value)}
                placeholder="admin"
                required
                value={username}
              />
            </label>

            <label className="studio-field">
              <span>Mật khẩu</span>
              <input
                autoComplete="current-password"
                onChange={(event) => setPassword(event.target.value)}
                placeholder="••••••••"
                required
                type="password"
                value={password}
              />
            </label>

            <button className="studio-primary-btn" disabled={loginLoading} type="submit">
              {loginLoading ? "Đang xác thực…" : "Đăng nhập Admin"}
            </button>
          </form>

          {loginError && (
            <p className="studio-error-box" role="alert">
              {loginError}
            </p>
          )}

          <div className="admin-login-footer">
            <Link href="/">← Quay về sảnh chính</Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="admin-shell">
      <header className="studio-topbar">
        <div className="studio-topbar-inner">
          <div className="studio-brand-row">
            <span className="studio-brand-badge" aria-hidden="true">
              <ShieldIcon width={17} height={17} />
            </span>
            <span className="studio-brand-name">muahe2018</span>
            <span className="admin-role-tag">Admin</span>
          </div>

          <div className="studio-topbar-right admin-topbar-right">
            <button
              className={`studio-icon-square${refreshing ? " is-spinning" : ""}`}
              onClick={() => {
                setRefreshing(true);
                void loadOverview();
              }}
              type="button"
              title="Làm mới dữ liệu"
              aria-label="Làm mới dữ liệu"
            >
              <RefreshIcon width={16} height={16} />
            </button>
            <Link className="admin-home-link" href="/">
              <HomeIcon width={15} height={15} />
              <span>Sảnh</span>
            </Link>
            <div className="studio-user-chip">
              <span className="studio-user-name">{adminName}</span>
              <button
                className="studio-signout-btn"
                onClick={() => void handleLogout()}
                type="button"
                title="Đăng xuất admin"
                aria-label="Đăng xuất admin"
              >
                <LogOutIcon width={15} height={15} />
              </button>
            </div>
          </div>
        </div>
      </header>

      <section className="admin-main">
        {needsServiceRole && (
          <div className="studio-banner-note admin-setup-banner">
            Chưa cấu hình <code>SUPABASE_SERVICE_ROLE_KEY</code> trong <code>.env.local</code>.
            Thêm key <strong>service_role</strong> từ Supabase Dashboard → Project Settings → API
            rồi khởi động lại server để thao tác toàn bộ phòng, người dùng và tin nhắn.
          </div>
        )}

        {actionError && (
          <p className="studio-error-box admin-action-error" role="alert">
            {actionError}
          </p>
        )}

        <div className="admin-stats-grid">
          <div className="admin-stat-card">
            <span className="admin-stat-label">
              <RadioIcon width={15} height={15} />
              Đang phát live
            </span>
            <strong>{stats.liveRooms}</strong>
          </div>
          <div className="admin-stat-card">
            <span className="admin-stat-label">
              <RadioIcon width={15} height={15} />
              Tổng số phòng
            </span>
            <strong>{stats.totalRooms}</strong>
          </div>
          <div className="admin-stat-card">
            <span className="admin-stat-label">
              <UsersIcon width={15} height={15} />
              Tài khoản
            </span>
            <strong>{stats.totalUsers}</strong>
          </div>
          <div className="admin-stat-card">
            <span className="admin-stat-label">
              <MessageIcon width={15} height={15} />
              Tin nhắn chat
            </span>
            <strong>{stats.totalMessages}</strong>
          </div>
        </div>

        <div className="admin-toolbar">
          <div className="admin-tabs" role="tablist" aria-label="Danh mục quản lý">
            <button
              className={tab === "rooms" ? "is-active" : ""}
              onClick={() => {
                setTab("rooms");
                setConfirmKey("");
              }}
              type="button"
              role="tab"
              aria-selected={tab === "rooms"}
            >
              Phòng ({rooms.length})
            </button>
            <button
              className={tab === "users" ? "is-active" : ""}
              onClick={() => {
                setTab("users");
                setConfirmKey("");
              }}
              type="button"
              role="tab"
              aria-selected={tab === "users"}
            >
              Người dùng ({profiles.length})
            </button>
            <button
              className={tab === "messages" ? "is-active" : ""}
              onClick={() => {
                setTab("messages");
                setConfirmKey("");
              }}
              type="button"
              role="tab"
              aria-selected={tab === "messages"}
            >
              Tin nhắn ({messages.length})
            </button>
          </div>

          <div className="admin-toolbar-right">
            {tab === "rooms" && (
              <div className="admin-filter-pills">
                <button
                  className={roomFilter === "all" ? "is-active" : ""}
                  onClick={() => setRoomFilter("all")}
                  type="button"
                >
                  Tất cả
                </button>
                <button
                  className={roomFilter === "live" ? "is-active" : ""}
                  onClick={() => setRoomFilter("live")}
                  type="button"
                >
                  Đang live
                </button>
                <button
                  className={roomFilter === "ended" ? "is-active" : ""}
                  onClick={() => setRoomFilter("ended")}
                  type="button"
                >
                  Đã tắt
                </button>
              </div>
            )}

            <label className="studio-search admin-search">
              <SearchIcon width={15} height={15} aria-hidden="true" />
              <input
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Tìm kiếm…"
                value={search}
              />
            </label>
          </div>
        </div>

        {tab === "rooms" && (
          <div className="admin-list">
            {filteredRooms.length === 0 ? (
              <div className="admin-empty">Không có phòng nào phù hợp.</div>
            ) : (
              filteredRooms.map((room) => {
                const host = profileMap.get(room.host_id);
                const delKey = `room-del-${room.id}`;
                return (
                  <article className="admin-row-card" key={room.id}>
                    <div
                      className="admin-room-thumb"
                    >
                      {room.cover_url && (
                        <Image
                          className="admin-room-thumb-image"
                          src={room.cover_url}
                          alt=""
                          fill
                          sizes="68px"
                        />
                      )}
                      {!room.cover_url && <RadioIcon width={18} height={18} />}
                    </div>

                    <div className="admin-row-info">
                      <div className="admin-row-title">
                        <strong>{room.title}</strong>
                        <span className={`admin-status-badge ${room.is_live ? "is-live" : "is-ended"}`}>
                          {room.is_live ? "LIVE" : "Đã tắt"}
                        </span>
                      </div>
                      <p className="admin-row-sub">
                        Host: <span>{host?.display_name || room.host_id.slice(0, 8)}</span> ·{" "}
                        {new Date(room.created_at).toLocaleString("vi-VN")}
                      </p>
                      {room.description && <p className="admin-row-desc">{room.description}</p>}
                    </div>

                    <div className="admin-row-actions">
                      {room.is_live && (
                        <Link className="admin-btn-secondary" href={`/room/${room.id}`}>
                          Vào xem
                        </Link>
                      )}
                      <button
                        className="admin-btn-secondary"
                        disabled={busyKey === `room-toggle-${room.id}`}
                        onClick={() => void toggleRoomLive(room)}
                        type="button"
                      >
                        {room.is_live ? "Kết thúc" : "Mở lại"}
                      </button>

                      {confirmKey === delKey ? (
                        <div className="admin-confirm-group">
                          <button
                            className="admin-btn-danger"
                            disabled={busyKey === delKey}
                            onClick={() => void deleteRoom(room.id)}
                            type="button"
                          >
                            Xác nhận xóa
                          </button>
                          <button
                            className="admin-icon-btn"
                            onClick={() => setConfirmKey("")}
                            type="button"
                            aria-label="Hủy"
                          >
                            <CloseIcon width={14} height={14} />
                          </button>
                        </div>
                      ) : (
                        <button
                          className="admin-icon-btn is-danger"
                          onClick={() => setConfirmKey(delKey)}
                          type="button"
                          title="Xóa phòng"
                          aria-label="Xóa phòng"
                        >
                          <TrashIcon width={15} height={15} />
                        </button>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>
        )}

        {tab === "users" && (
          <div className="admin-list">
            {filteredUsers.length === 0 ? (
              <div className="admin-empty">Không có tài khoản nào phù hợp.</div>
            ) : (
              filteredUsers.map((user) => {
                const delKey = `user-del-${user.id}`;
                const isEditing = editingUserId === user.id;
                return (
                  <article className="admin-row-card" key={user.id}>
                    {user.avatar_url ? (
                      <Image
                        className="admin-user-avatar"
                        src={user.avatar_url}
                        alt={user.display_name}
                        width={42}
                        height={42}
                      />
                    ) : (
                      <span className="admin-user-avatar is-emoji" aria-hidden="true">
                        {user.avatar || "🎧"}
                      </span>
                    )}

                    <div className="admin-row-info">
                      {isEditing ? (
                        <div className="admin-inline-edit">
                          <input
                            maxLength={30}
                            minLength={2}
                            onChange={(event) => setEditingName(event.target.value)}
                            value={editingName}
                          />
                          <button
                            className="admin-icon-btn is-ok"
                            disabled={busyKey === `user-save-${user.id}`}
                            onClick={() => void saveUserName(user.id)}
                            type="button"
                            aria-label="Lưu tên"
                          >
                            <CheckIcon width={14} height={14} />
                          </button>
                          <button
                            className="admin-icon-btn"
                            onClick={() => setEditingUserId("")}
                            type="button"
                            aria-label="Hủy"
                          >
                            <CloseIcon width={14} height={14} />
                          </button>
                        </div>
                      ) : (
                        <div className="admin-row-title">
                          <strong>{user.display_name}</strong>
                          {user.is_banned && <span className="admin-status-badge is-ended">Đã khóa</span>}
                          <span className="admin-id-pill">{user.id.slice(0, 8)}</span>
                        </div>
                      )}
                      {user.username && !isEditing && (
                        <p className="admin-row-sub">@{user.username}</p>
                      )}
                      <p className="admin-row-sub">
                        Đã tạo {roomCountByHost.get(user.id) ?? 0} phòng · Cập nhật{" "}
                        {new Date(user.updated_at).toLocaleString("vi-VN")}
                      </p>
                    </div>

                    <div className="admin-row-actions">
                      {!isEditing && (
                        <Link className="admin-btn-secondary" href={`/profile/${user.id}`}>
                          Hồ sơ
                        </Link>
                      )}
                      {!isEditing && (
                        <button
                          className="admin-btn-secondary"
                          onClick={() => {
                            setEditingUserId(user.id);
                            setEditingName(user.display_name);
                          }}
                          type="button"
                        >
                          Đổi tên
                        </button>
                      )}
                      {!isEditing && (
                        <button
                          className={user.is_banned ? "admin-btn-secondary" : "admin-btn-danger"}
                          disabled={busyKey === `user-ban-${user.id}`}
                          onClick={() => void toggleUserBan(user)}
                          type="button"
                        >
                          {busyKey === `user-ban-${user.id}`
                            ? "Đang lưu…"
                            : user.is_banned
                              ? "Mở khóa"
                              : "Khóa tài khoản"}
                        </button>
                      )}

                      {confirmKey === delKey ? (
                        <div className="admin-confirm-group">
                          <button
                            className="admin-btn-danger"
                            disabled={busyKey === delKey}
                            onClick={() => void deleteUser(user.id)}
                            type="button"
                          >
                            Xóa tài khoản
                          </button>
                          <button
                            className="admin-icon-btn"
                            onClick={() => setConfirmKey("")}
                            type="button"
                            aria-label="Hủy"
                          >
                            <CloseIcon width={14} height={14} />
                          </button>
                        </div>
                      ) : (
                        <button
                          className="admin-icon-btn is-danger"
                          onClick={() => setConfirmKey(delKey)}
                          type="button"
                          title="Xóa tài khoản"
                          aria-label="Xóa tài khoản"
                        >
                          <TrashIcon width={15} height={15} />
                        </button>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>
        )}

        {tab === "messages" && (
          <div className="admin-list">
            {filteredMessages.length === 0 ? (
              <div className="admin-empty">Chưa có tin nhắn nào khớp bộ lọc.</div>
            ) : (
              filteredMessages.map((msg) => {
                const sender = profileMap.get(msg.user_id);
                const room = roomMap.get(msg.room_id);
                const delKey = `msg-del-${msg.id}`;
                return (
                  <article className="admin-row-card" key={msg.id}>
                    {sender?.avatar_url ? (
                      <Image
                        className="admin-user-avatar"
                        src={sender.avatar_url}
                        alt={sender.display_name}
                        width={42}
                        height={42}
                      />
                    ) : (
                      <span className="admin-user-avatar is-emoji" aria-hidden="true">
                        {sender?.avatar || "🎧"}
                      </span>
                    )}

                    <div className="admin-row-info">
                      <div className="admin-row-title">
                        <strong>{sender?.display_name || msg.user_id.slice(0, 8)}</strong>
                        <span className="admin-id-pill">
                          {room?.title || msg.room_id.slice(0, 8)}
                        </span>
                      </div>
                      <p className="admin-row-desc">{msg.content}</p>
                      <p className="admin-row-sub">
                        {new Date(msg.created_at).toLocaleString("vi-VN")}
                      </p>
                    </div>

                    <div className="admin-row-actions">
                      <button
                        className="admin-icon-btn is-danger"
                        disabled={busyKey === delKey}
                        onClick={() => void deleteMessage(msg.id)}
                        type="button"
                        title="Xóa tin nhắn"
                        aria-label="Xóa tin nhắn"
                      >
                        <TrashIcon width={15} height={15} />
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        )}
      </section>
    </main>
  );
}
