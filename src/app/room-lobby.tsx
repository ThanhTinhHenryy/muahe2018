"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { getSupabaseClient } from "@/lib/supabase/client";
import {
  CloseIcon,
  HeadphonesIcon,
  HeartIcon,
  ImageIcon,
  LogOutIcon,
  PlusIcon,
  RadioIcon,
  RefreshIcon,
  SearchIcon,
  UsersIcon,
} from "@/components/icons";
import MobileAppNav from "@/components/mobile-app-nav";
import NotificationsCenter from "@/components/notifications-center";

type Room = {
  id: string;
  host_id: string;
  title: string;
  description: string;
  cover_url?: string | null;
  created_at: string;
  like_count: number;
  participant_count: number | null;
};

type SearchProfile = {
  id: string;
  display_name: string;
  username: string;
  avatar: string;
  avatar_url: string | null;
};

type RoomLobbyProps = {
  userId: string;
  displayName: string;
  avatar: string;
  avatarUrl?: string | null;
  onSignOut: () => void;
};

export default function RoomLobby({
  userId,
  displayName,
  avatar,
  avatarUrl = null,
  onSignOut,
}: RoomLobbyProps) {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [showCreateRoom, setShowCreateRoom] = useState(false);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState("");
  const [likedRoomIds, setLikedRoomIds] = useState<Set<string>>(new Set());
  const [likingRoomId, setLikingRoomId] = useState("");
  const [userResults, setUserResults] = useState<SearchProfile[]>([]);
  const [searchingUsers, setSearchingUsers] = useState(false);
  const [userSearchError, setUserSearchError] = useState("");
  const loadingRoomsRef = useRef(false);
  const likedRoomIdsFetchedRef = useRef(new Set<string>());

  const filteredRooms = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    if (!keyword) return rooms;
    return rooms.filter((room) =>
      `${room.title} ${room.description}`.toLowerCase().includes(keyword),
    );
  }, [rooms, search]);

  const loadRooms = useCallback(async (manual = false) => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setError("Thiếu cấu hình Supabase.");
      setLoading(false);
      setRefreshing(false);
      return;
    }
    if (loadingRoomsRef.current) return;

    loadingRoomsRef.current = true;
    if (manual) setRefreshing(true);
    try {
      const { data, error: loadError } = await supabase
        .from("rooms")
        .select("id, host_id, title, description, cover_url, created_at, like_count")
        .eq("is_live", true)
        .order("created_at", { ascending: false });

      if (loadError) {
        console.error("Room list failed:", loadError);
        setError(
          loadError.code === "42P01" || loadError.code === "42501" || loadError.code === "42703"
            ? "Chưa cấu hình đầy đủ phòng live. Hãy chạy supabase/schemas/03_rooms.sql và 07_room_features.sql trong Supabase SQL Editor."
            : "Chưa tải được danh sách phòng. Hãy thử tải lại trang.",
        );
        return;
      }

      const liveRooms = data ?? [];
      setRooms((current) =>
        liveRooms.map((room) => ({
          ...room,
          participant_count: current.find((item) => item.id === room.id)?.participant_count ?? null,
        })),
      );
      if (liveRooms.length === 0) {
        setError("");
        return;
      }

      const roomIds = liveRooms.map((room) => room.id);
      const roomIdsNeedingLikes = roomIds.filter((roomId) => !likedRoomIdsFetchedRef.current.has(roomId));
      const [likeResult, sessionResult] = await Promise.all([
        roomIdsNeedingLikes.length
          ? supabase
              .from("room_likes")
              .select("room_id")
              .eq("user_id", userId)
              .in("room_id", roomIdsNeedingLikes)
          : Promise.resolve({ data: [], error: null }),
        supabase.auth.getSession(),
      ]);

      let nextError = "";
      if (likeResult.error) {
        nextError = "Chưa bật chức năng tim phòng. Hãy chạy supabase/schemas/07_room_features.sql.";
      } else if (roomIdsNeedingLikes.length > 0) {
        setLikedRoomIds((current) => new Set([
          ...current,
          ...(likeResult.data ?? []).map((like) => like.room_id),
        ]));
        roomIdsNeedingLikes.forEach((roomId) => likedRoomIdsFetchedRef.current.add(roomId));
      }

      const accessToken = sessionResult.data.session?.access_token;
      if (!sessionResult.error && accessToken) {
        const statsResponse = await fetch("/api/livekit/room-stats", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ roomIds }),
        });
        if (statsResponse.ok) {
          const stats = await statsResponse.json() as { counts?: Record<string, number> };
          setRooms((current) =>
            current.map((room) => ({
              ...room,
              participant_count: stats.counts?.[room.id] ?? 0,
            })),
          );
        } else {
          console.error("Room participant counts failed:", await statsResponse.text());
          nextError ||= "Chưa tải được số người đang nghe live.";
        }
      } else {
        nextError ||= "Không xác thực được để tải số người đang nghe live.";
      }
      setError(nextError);
    } catch (caughtError) {
      console.error("Room list refresh failed:", caughtError);
      setError("Chưa tải được danh sách phòng. Hãy thử tải lại trang.");
    } finally {
      loadingRoomsRef.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, [userId]);

  useEffect(() => {
    const keyword = search.trim();
    if (keyword.length < 2) {
      return;
    }
    let active = true;
    const timer = window.setTimeout(async () => {
      const supabase = getSupabaseClient();
      if (!supabase) {
        setSearchingUsers(false);
        setUserSearchError("Chưa kết nối Supabase để tìm người dùng.");
        return;
      }

      const escapeLikePattern = (value: string) => value.replace(/[\\%_]/g, "\\$&");
      const namePattern = `%${escapeLikePattern(keyword)}%`;
      const usernameKeyword = keyword.replace(/^@/, "");
      const usernamePattern = `%${escapeLikePattern(usernameKeyword)}%`;
      const selectProfiles = () =>
        supabase.from("profiles").select("id, display_name, username, avatar, avatar_url");
      const queries = [
        selectProfiles().ilike("display_name", namePattern).limit(8),
        selectProfiles().ilike("username", usernamePattern).limit(8),
      ];
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(keyword)) {
        queries.push(selectProfiles().eq("id", keyword).limit(8));
      }
      const results = await Promise.all(queries);
      if (!active) return;

      const failedSearch = results.find((result) => result.error);
      if (failedSearch?.error) {
        console.error("User search failed:", failedSearch.error);
        setUserResults([]);
        setUserSearchError("Không thể tìm người dùng lúc này. Hãy thử lại.");
        setSearchingUsers(false);
        return;
      }

      const uniqueProfiles = new Map<string, SearchProfile>();
      for (const result of results) {
        for (const profile of result.data ?? []) {
          uniqueProfiles.set(profile.id, profile);
        }
      }
      setUserResults([...uniqueProfiles.values()].slice(0, 8));
      setUserSearchError("");
      setSearchingUsers(false);
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [search]);

  async function handleLikeRoom(roomId: string) {
    if (likedRoomIds.has(roomId) || likingRoomId) return;

    const supabase = getSupabaseClient();
    if (!supabase) {
      setError("Chưa kết nối Supabase. Hãy kiểm tra file .env.local.");
      return;
    }

    setLikingRoomId(roomId);
    setError("");
    try {
      const { error: likeError } = await supabase.from("room_likes").insert({
        room_id: roomId,
        user_id: userId,
      });

      if (likeError) {
        if (likeError.code === "23505") {
          setLikedRoomIds((current) => new Set(current).add(roomId));
          await loadRooms(false);
        } else {
          setError(
            likeError.code === "42P01" || likeError.code === "42501"
              ? "Chưa bật chức năng tim phòng. Hãy chạy supabase/schemas/07_room_features.sql."
              : "Chưa thể thả tim phòng. Hãy thử lại.",
          );
        }
      } else {
        setLikedRoomIds((current) => new Set(current).add(roomId));
        setRooms((current) =>
          current.map((room) =>
            room.id === roomId ? { ...room, like_count: room.like_count + 1 } : room,
          ),
        );
      }
    } catch {
      setError("Không kết nối được để tim phòng. Hãy thử lại.");
    } finally {
      setLikingRoomId("");
    }
  }

  useEffect(() => {
    let active = true;
    const refreshRooms = async () => {
      if (!active || document.visibilityState !== "visible") return;
      await loadRooms(false);
    };

    void refreshRooms();
    const timer = window.setInterval(() => void refreshRooms(), 30000);
    document.addEventListener("visibilitychange", refreshRooms);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshRooms);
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
    const { data: room, error: createError } = await supabase
      .from("rooms")
      .insert({
        host_id: userId,
        title: cleanTitle,
        description: cleanDescription,
      })
      .select("id")
      .single();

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
        .upload(path, coverFile, {
          upsert: true,
          contentType: coverFile.type,
          cacheControl: "60",
        });

      if (uploadError) {
        console.error("Room cover upload failed:", uploadError);
        setError("Phòng đã tạo nhưng tải ảnh nền chưa thành công.");
        setCreating(false);
        return;
      }

      const { data } = supabase.storage.from("room-covers").getPublicUrl(path);
      const { error: updateError } = await supabase
        .from("rooms")
        .update({ cover_url: data.publicUrl })
        .eq("id", room.id);
      if (updateError) {
        console.error("Room cover update failed:", updateError);
      }
    }

    setCreating(false);
    setCoverFile(null);
    setCoverPreview("");
    setTitle("");
    setDescription("");
    setShowCreateRoom(false);
    await loadRooms(false);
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
    await loadRooms(false);
  }

  return (
    <main className="studio-lobby-shell">
      <header className="studio-topbar">
        <div className="studio-topbar-inner">
          <Link className="studio-brand-row" href="/" aria-label="muahe2018 - Trang chủ">
            <span className="studio-brand-badge" aria-hidden="true">
              <RadioIcon width={17} height={17} />
            </span>
            <span className="studio-brand-name">muahe2018</span>
          </Link>

          <label className="studio-search">
            <SearchIcon width={15} height={15} aria-hidden="true" />
            <span className="sr-only">Tìm phòng live hoặc người dùng</span>
            <input
              onChange={(event) => {
                const value = event.target.value;
                setSearch(value);
                setUserSearchError("");
                if (value.trim().length < 2) {
                  setUserResults([]);
                  setSearchingUsers(false);
                } else {
                  setSearchingUsers(true);
                }
              }}
              placeholder="Tìm phòng, tên, @username hoặc ID…"
              value={search}
            />
            {search.trim().length >= 2 && (
              <div className="studio-user-search-results" aria-label="Kết quả người dùng">
                <span className="studio-user-search-title">Người dùng</span>
                {userSearchError ? (
                  <p>{userSearchError}</p>
                ) : searchingUsers ? (
                  <p>Đang tìm…</p>
                ) : userResults.length === 0 ? (
                  <p>Không tìm thấy người dùng.</p>
                ) : (
                  userResults.map((item) => (
                    <Link
                      className="studio-user-search-row"
                      href={`/profile/${item.id}`}
                      key={item.id}
                      onClick={() => setSearch("")}
                    >
                      {item.avatar_url ? (
                        <Image src={item.avatar_url} alt="" width={38} height={38} />
                      ) : (
                        <span>{item.avatar || "🎧"}</span>
                      )}
                      <span>
                        <strong>{item.display_name}</strong>
                        <small>@{item.username}</small>
                      </span>
                    </Link>
                  ))
                )}
              </div>
            )}
          </label>

          <div className="studio-topbar-right">
            <button
              className="studio-open-btn"
              onClick={() => setShowCreateRoom(true)}
              type="button"
            >
              <PlusIcon width={15} height={15} />
              <span>Mở phòng</span>
            </button>
            <NotificationsCenter userId={userId} />

            <div className="studio-user-chip">
              <Link className="studio-profile-link" href={`/profile/${userId}`} title="Mở trang cá nhân">
              {avatarUrl ? (
                <Image
                  className="studio-user-avatar"
                  src={avatarUrl}
                  alt={displayName}
                  width={32}
                  height={32}
                />
              ) : (
                <span className="studio-user-avatar is-emoji" aria-hidden="true">
                  {avatar}
                </span>
              )}
              <span className="studio-user-name">{displayName}</span>
              </Link>
              <button
                className="studio-signout-btn"
                onClick={onSignOut}
                type="button"
                title="Đăng xuất"
                aria-label="Đăng xuất"
              >
                <LogOutIcon width={15} height={15} />
              </button>
            </div>
          </div>
        </div>
      </header>

      <section className="studio-lobby-main" aria-labelledby="room-list-title">
        <div className="studio-section-head">
          <div>
            <h1 id="room-list-title">Đang phát trực tiếp</h1>
            <p>Chọn một phòng để nghe hoặc mở phòng nói chuyện riêng.</p>
          </div>

          <div className="studio-section-actions">
            <span className="studio-live-counter">
              <span className="spoon-live-dot" aria-hidden="true" />
              {rooms.length} phòng
            </span>
            <button
              className={`studio-icon-square${refreshing ? " is-spinning" : ""}`}
              onClick={() => void loadRooms(true)}
              type="button"
              aria-label="Làm mới danh sách phòng"
              title="Làm mới"
            >
              <RefreshIcon width={16} height={16} />
            </button>
          </div>
        </div>

        {error && (
          <p className="studio-error-box studio-lobby-error" role="alert">
            {error}
          </p>
        )}

        {loading ? (
          <div className="studio-empty-state">
            <span className="studio-pulse-dot" aria-hidden="true" />
            <p>Đang tải danh sách phòng…</p>
          </div>
        ) : filteredRooms.length === 0 ? (
          <div className="studio-empty-state">
            <span className="studio-empty-icon" aria-hidden="true">
              <HeadphonesIcon width={26} height={26} />
            </span>
            <strong>{search ? "Không thấy phòng nào khớp" : "Chưa có phòng nào đang phát"}</strong>
            <p>
              {search
                ? "Thử tìm với từ khóa khác nhé."
                : "Bấm Mở phòng để bắt đầu buổi trò chuyện đầu tiên."}
            </p>
            {!search && (
              <button
                className="studio-open-btn"
                onClick={() => setShowCreateRoom(true)}
                type="button"
              >
                <PlusIcon width={15} height={15} />
                <span>Mở phòng ngay</span>
              </button>
            )}
          </div>
        ) : (
          <div className="studio-room-grid">
            {filteredRooms.map((room, index) => {
              const isHost = room.host_id === userId;
              return (
                <article className={`studio-room-card tone-${index % 4}`} key={room.id}>
                  <Link className="studio-room-cover-link" href={`/room/${room.id}`}>
                    <div
                      className="studio-room-cover"
                    >
                      {room.cover_url && (
                        <Image
                          className="studio-room-cover-image"
                          src={room.cover_url}
                          alt=""
                          fill
                          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                        />
                      )}
                      {!room.cover_url && (
                        <span className="studio-cover-mark" aria-hidden="true">
                          <RadioIcon width={28} height={28} />
                        </span>
                      )}
                      <div className="studio-cover-overlay" />
                      <span className="studio-card-live">
                        <span className="spoon-live-dot" aria-hidden="true" />
                        LIVE
                      </span>
                      {isHost && <span className="studio-card-mine">Phòng của bạn</span>}
                    </div>
                  </Link>

                  <div className="studio-room-body">
                    <h3>{room.title}</h3>
                    <p>{room.description || "Đang trò chuyện trực tiếp."}</p>

                    <div className="studio-room-actions">
                    <span
                      className="studio-room-listeners"
                      aria-label={`${room.participant_count ?? "Chưa rõ"} người đang ở trong live`}
                      title="Số người đang ở trong live"
                    >
                      <UsersIcon width={15} height={15} />
                      <span>{room.participant_count ?? "—"}</span>
                    </span>
                      {isHost ? (
                        <>
                          <Link className="studio-join-btn" href={`/room/${room.id}`}>
                            Vào phòng
                          </Link>
                          <button
                            className="studio-end-btn"
                            onClick={() => void handleEndRoom(room.id)}
                            type="button"
                          >
                            Kết thúc
                          </button>
                        </>
                      ) : (
                        <Link className="studio-join-btn is-full" href={`/room/${room.id}`}>
                          <HeadphonesIcon width={14} height={14} />
                          <span>Nghe ngay</span>
                        </Link>
                      )}
                      <button
                        aria-label={`Tim phòng, hiện có ${room.like_count} lượt tim`}
                        aria-pressed={likedRoomIds.has(room.id)}
                        className={`studio-like-btn${likedRoomIds.has(room.id) ? " is-liked" : ""}`}
                        disabled={likedRoomIds.has(room.id) || Boolean(likingRoomId)}
                        onClick={() => void handleLikeRoom(room.id)}
                        title={likedRoomIds.has(room.id) ? "Bạn đã tim phòng này" : "Tim phòng"}
                        type="button"
                      >
                        <HeartIcon filled={likedRoomIds.has(room.id)} width={15} height={15} />
                        <span>{room.like_count}</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {showCreateRoom && (
        <div
          className="studio-modal-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) setShowCreateRoom(false);
          }}
        >
          <section
            className="studio-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-room-title"
          >
            <div className="studio-modal-head">
              <h2 id="create-room-title">Mở phòng live mới</h2>
              <button
                className="studio-icon-square"
                onClick={() => setShowCreateRoom(false)}
                type="button"
                aria-label="Đóng"
              >
                <CloseIcon width={16} height={16} />
              </button>
            </div>

            <form className="studio-form" onSubmit={handleCreateRoom}>
              <label className="studio-field">
                <span>Tên phòng</span>
                <input
                  id="room-title"
                  maxLength={60}
                  minLength={2}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Ví dụ: Tám chuyện khuya"
                  required
                  value={title}
                />
              </label>

              <label className="studio-field">
                <span>Mô tả ngắn (không bắt buộc)</span>
                <textarea
                  id="room-description"
                  maxLength={240}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="Hôm nay nói chuyện gì…"
                  rows={3}
                  value={description}
                />
              </label>

              <label className="studio-cover-picker" htmlFor="room-cover">
                {coverPreview ? (
                  <Image
                    className="studio-cover-preview"
                    src={coverPreview}
                    alt="Xem trước ảnh nền"
                    width={420}
                    height={150}
                    unoptimized={coverPreview.startsWith("blob:")}
                  />
                ) : (
                  <div className="studio-cover-placeholder">
                    <ImageIcon width={18} height={18} />
                    <span>Chọn ảnh nền phòng (JPG, PNG, WebP · tối đa 5MB)</span>
                  </div>
                )}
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

              <button className="studio-primary-btn" disabled={creating} type="submit">
                {creating ? "Đang tạo phòng…" : "Bắt đầu phát live"}
              </button>
            </form>
          </section>
        </div>
      )}

      <MobileAppNav
        active="lobby"
        profileHref={`/profile/${userId}`}
        onHomeClick={() => {
          window.scrollTo({ top: 0, behavior: "smooth" });
          void loadRooms(true);
        }}
        onAction={() => setShowCreateRoom(true)}
        actionLabel="Mở phòng live"
      />
    </main>
  );
}
