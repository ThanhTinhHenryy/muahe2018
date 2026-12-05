"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { getSupabaseClient } from "@/lib/supabase/client";

type Room = {
  id: string;
  host_id: string;
  title: string;
  description: string;
  cover_url?: string | null;
  created_at: string;
};

type RoomLobbyProps = {
  userId: string;
  displayName: string;
  avatar: string;
  onSignOut: () => void;
};

export default function RoomLobby({ userId, displayName, avatar, onSignOut }: RoomLobbyProps) {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [showCreateRoom, setShowCreateRoom] = useState(false);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState("");

  const filteredRooms = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    if (!keyword) return rooms;
    return rooms.filter((room) =>
      `${room.title} ${room.description}`.toLowerCase().includes(keyword),
    );
  }, [rooms, search]);

  const loadRooms = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const { data, error: loadError } = await supabase
      .from("rooms")
      .select("id, host_id, title, description, cover_url, created_at")
      .eq("is_live", true)
      .order("created_at", { ascending: false });

    if (loadError) {
      console.error("Room list failed:", loadError);
      setError(
        loadError.code === "42P01" || loadError.code === "42501"
          ? "Chưa có quyền truy cập danh sách phòng. Hãy chạy supabase/schemas/03_rooms.sql trong Supabase SQL Editor."
          : "Chưa tải được danh sách phòng. Hãy thử tải lại trang.",
      );
    } else {
      setRooms(data ?? []);
      setError("");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    const refreshRooms = async () => {
      if (!active) return;
      await loadRooms();
    };

    void refreshRooms();
    const timer = window.setInterval(() => void refreshRooms(), 15000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [loadRooms]);

  async function handleCreateRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const cleanTitle = title.trim();
    const cleanDescription = description.trim();

    if (cleanTitle.length < 2 || cleanTitle.length > 60) {
      setError("Tên phòng cần từ 2 đến 60 ký tự.");
      return;
    }
    if (cleanDescription.length > 240) {
      setError("Mô tả phòng không được quá 240 ký tự.");
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setError("Chưa kết nối Supabase. Hãy kiểm tra file .env.local.");
      return;
    }

    setCreating(true);
    const { data: room, error: createError } = await supabase.from("rooms").insert({
      host_id: userId,
      title: cleanTitle,
      description: cleanDescription,
    }).select("id").single();

    if (createError || !room) {
      console.error("Room creation failed:", createError);
      setError(
        createError?.code === "42P01" || createError?.code === "42501"
          ? "Chưa có quyền tạo phòng. Hãy chạy supabase/schemas/03_rooms.sql trong Supabase SQL Editor."
          : "Tạo phòng chưa thành công. Hãy thử lại sau ít phút.",
      );
      setCreating(false);
      return;
    }

    if (coverFile) {
      if (!coverFile.type.startsWith("image/") || coverFile.size > 5 * 1024 * 1024) {
        setError("Nền phòng cần là JPG, PNG hoặc WebP dưới 5MB.");
        setCreating(false);
        return;
      }

      const extension = coverFile.name.split(".").pop()?.toLowerCase() || "jpg";
      const path = `${room.id}/cover.${extension}`;
      const { error: uploadError } = await supabase.storage
        .from("room-covers")
        .upload(path, coverFile, { upsert: true, contentType: coverFile.type });

      if (uploadError) {
        console.error("Room cover upload failed:", uploadError);
        setError("Phòng đã tạo nhưng tải ảnh nền chưa thành công.");
        setCreating(false);
      } else {
        const { data } = supabase.storage.from("room-covers").getPublicUrl(path);
        const { error: updateError } = await supabase
          .from("rooms")
          .update({ cover_url: data.publicUrl })
          .eq("id", room.id);
        if (updateError) {
          console.error("Room cover update failed:", updateError);
        }
      }
    }

    setCreating(false);
    setCoverFile(null);
    setCoverPreview("");
    setTitle("");
    setDescription("");
    await loadRooms();
  }

  async function handleEndRoom(roomId: string) {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setError("");
    const { error: closeError } = await supabase
      .from("rooms")
      .update({ is_live: false })
      .eq("id", roomId);

    if (closeError) {
      console.error("Room close failed:", closeError);
      setError("Không thể kết thúc phòng. Vui lòng tải lại trang và thử lại.");
      return;
    }
    await loadRooms();
  }

  return (
    <main className="lobby-page lobby-page-redesign">
      <header className="lobby-header redesigned-header">
        <Link className="lobby-brand redesigned-brand" href="/" aria-label="muahe2018 - Trang chủ">
          <span className="lobby-brand-icon" aria-hidden="true">♫</span>
          <span>muahe<span className="brand-accent">2018</span></span>
        </Link>

        <label className="lobby-search">
          <span aria-hidden="true">⌕</span>
          <span className="sr-only">Tìm phòng live</span>
          <input
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Tìm phòng, chủ đề…"
            value={search}
          />
        </label>

        <div className="user-menu">
          <button className="notification-button" type="button" aria-label="Thông báo">◷</button>
          <span className="user-avatar" aria-hidden="true">{avatar}</span>
          <div className="user-details">
            <span className="user-name">{displayName}</span>
            <button className="text-button" onClick={onSignOut} type="button">Đăng xuất</button>
          </div>
        </div>
      </header>

      <section className="lobby-content redesigned-content" aria-labelledby="lobby-title">
        <div className="lobby-heading redesigned-heading">
          <div>
            <p className="eyebrow">KHÁM PHÁ NGAY</p>
            <h1 id="lobby-title">Không gian live <span>dành cho bạn</span></h1>
          </div>
          <button className="open-room-button" onClick={() => setShowCreateRoom(true)} type="button">
            <span aria-hidden="true">＋</span>
            Tạo phòng live
          </button>
        </div>

        {showCreateRoom && (
          <section className="create-room-panel" aria-labelledby="create-room-title">
            <div className="create-room-panel-heading">
              <div>
                <p className="eyebrow">PHÒNG MỚI</p>
                <h2 id="create-room-title">Tạo một không gian live</h2>
              </div>
              <button className="panel-close" onClick={() => setShowCreateRoom(false)} type="button" aria-label="Đóng">×</button>
            </div>
            <form className="room-form redesigned-room-form" onSubmit={handleCreateRoom}>
              <label className="field-label" htmlFor="room-title">Tên phòng</label>
              <input
                className="name-input"
                id="room-title"
                maxLength={60}
                minLength={2}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Ví dụ: Tám chuyện cuối tuần"
                required
                value={title}
              />
              <label className="field-label description-label" htmlFor="room-description">Mô tả <span>(không bắt buộc)</span></label>
              <textarea
                className="description-input"
                id="room-description"
                maxLength={240}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Phòng này mình sẽ nói về…"
                rows={3}
                value={description}
              />
              <label className="cover-upload-label" htmlFor="room-cover">
                <span>{coverPreview ? "Đổi ảnh nền phòng" : "Tải ảnh nền phòng"}</span>
                <input
                  accept="image/jpeg,image/png,image/webp"
                  id="room-cover"
                  onChange={(event) => {
                    const file = event.target.files?.[0] || null;
                    setCoverFile(file);
                    setCoverPreview(file ? URL.createObjectURL(file) : "");
                  }}
                  type="file"
                />
              </label>
              {coverPreview && <Image className="cover-preview" src={coverPreview} alt="Xem trước nền phòng" width={360} height={130} unoptimized />}
              <button className="primary-button create-room-button" disabled={creating} type="submit">
                {creating ? "Đang tạo phòng…" : "Bắt đầu phòng live"}
              </button>
            </form>
          </section>
        )}

        <section className="room-list-section redesigned-room-list" aria-labelledby="room-list-title">
          <div className="room-list-heading redesigned-list-heading">
            <div>
              <h2 id="room-list-title">Đang live</h2>
              <p className="card-subtitle">Tìm những cuộc trò chuyện đang diễn ra ngay lúc này.</p>
            </div>
            <div className="list-actions">
              <span className="live-count"><span aria-hidden="true" className="live-dot" />{rooms.length} phòng</span>
              <button className="refresh-button" onClick={() => void loadRooms()} type="button" aria-label="Làm mới danh sách phòng">↻</button>
            </div>
          </div>

          {loading ? (
            <div className="room-empty"><span className="muted">Đang tìm phòng live…</span></div>
          ) : filteredRooms.length === 0 ? (
            <div className="room-empty">
              <span className="empty-music" aria-hidden="true">♫</span>
              <strong>{search ? "Không tìm thấy phòng phù hợp" : "Chưa có phòng nào"}</strong>
              <span className="muted">{search ? "Thử từ khóa ngắn hơn nhé." : "Hãy tạo phòng đầu tiên để mọi người ghé nghe."}</span>
            </div>
          ) : (
            <div className="room-list redesigned-room-grid">
              {filteredRooms.map((room, index) => {
                const isHost = room.host_id === userId;
                return (
                  <article className={`featured-room-card room-theme-${index % 4}`} key={room.id}>
                    <div
                      className="featured-room-art"
                      style={room.cover_url ? { backgroundImage: `linear-gradient(180deg, rgb(35 28 22 / 8%), rgb(35 28 22 / 30%)), url("${room.cover_url}")`, backgroundSize: "cover", backgroundPosition: "center" } : undefined}
                      aria-hidden="true"
                    >
                      <span className="art-ring art-ring-one" />
                      <span className="art-ring art-ring-two" />
                      <div className="featured-avatar">{index % 2 === 0 ? avatar : "♫"}</div>
                      <span className="room-live-badge featured-live"><span aria-hidden="true" className="live-dot" />LIVE</span>
                    </div>
                    <div className="featured-room-content">
                      {isHost && <span className="host-badge">Phòng của bạn</span>}
                      <h3>{room.title}</h3>
                      <p className="room-description">{room.description || "Cuộc trò chuyện đang diễn ra."}</p>
                      <div className="room-card-footer redesigned-room-footer">
                        <span className="listener-count">♧ 0 người nghe</span>
                        {isHost ? (
                          <div className="host-room-actions">
                            <Link className="join-room-button" href={`/room/${room.id}`}>Phát live</Link>
                            <button className="end-room-button" onClick={() => void handleEndRoom(room.id)} type="button">Kết thúc</button>
                          </div>
                        ) : (
                          <Link className="join-room-button" href={`/room/${room.id}`}>Vào nghe</Link>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
        {error && <p className="error-message lobby-error" role="alert">{error}</p>}

        <nav className="mobile-bottom-nav" aria-label="Điều hướng chính">
          <button className="mobile-nav-item is-active" type="button" aria-label="Trang chủ"><span aria-hidden="true">⌂</span><small>Trang chủ</small></button>
          <button className="mobile-nav-create" onClick={() => setShowCreateRoom(true)} type="button" aria-label="Tạo phòng live"><span aria-hidden="true">＋</span></button>
          <button className="mobile-nav-item" type="button" aria-label="Tài khoản"><span aria-hidden="true">●</span><small>Tài khoản</small></button>
        </nav>
      </section>
    </main>
  );
}
