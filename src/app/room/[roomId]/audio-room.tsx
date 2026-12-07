"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  LiveKitRoom,
  RoomAudioRenderer,
  StartAudio,
  TrackToggle,
  useParticipants,
  useRoomContext,
} from "@livekit/components-react";
import "@livekit/components-styles";
import { RoomEvent, Track, type RemoteParticipant } from "livekit-client";
import { getSupabaseClient } from "@/lib/supabase/client";
import {
  CheckIcon,
  ChevronDownIcon,
  ClockIcon,
  CloseIcon,
  HeadphonesIcon,
  HeartIcon,
  MenuIcon,
  RadioIcon,
  UsersIcon,
} from "@/components/icons";
import RoomChat, { type RoomNotice } from "./room-chat";

type AudioRoomProps = {
  roomId: string;
};

type RoomSessionInfo = {
  token: string;
  liveKitUrl: string;
  roomName: string;
  roomDescription: string;
  coverUrl: string | null;
  createdAt: string;
  hostId: string;
  hostName: string;
  hostAvatar: string;
  hostAvatarUrl: string | null;
  isHost: boolean;
  likeCount: number;
  hasLiked: boolean;
};

type ParticipantMeta = {
  avatar?: string;
  avatarUrl?: string | null;
  isHost?: boolean;
};

type FloatingHeart = {
  id: number;
  offset: number;
  sway: number;
};

function parseMetadata(raw?: string): ParticipantMeta {
  if (!raw) return {};
  try {
    return JSON.parse(raw) as ParticipantMeta;
  } catch {
    return {};
  }
}

function formatElapsed(createdAt: string, nowMs: number): string {
  const startMs = createdAt ? new Date(createdAt).getTime() : nowMs;
  const totalSeconds = Math.max(0, Math.floor((nowMs - startMs) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

function AvatarCircle({
  avatarUrl,
  avatar,
  alt,
  className,
}: {
  avatarUrl?: string | null;
  avatar?: string;
  alt: string;
  className: string;
}) {
  if (avatarUrl) {
    return (
      <Image
        className={className}
        src={avatarUrl}
        alt={alt}
        width={48}
        height={48}
        unoptimized
      />
    );
  }
  return (
    <span className={`${className} spoon-avatar-emoji`} aria-hidden="true">
      {avatar || "🎧"}
    </span>
  );
}

function SpoonRoomStage({
  roomId,
  room,
  userId,
  displayName,
  avatar,
  avatarUrl,
  onStartLeaving,
}: {
  roomId: string;
  room: RoomSessionInfo;
  userId: string;
  displayName: string;
  avatar: string;
  avatarUrl: string | null;
  onStartLeaving: () => void;
}) {
  const router = useRouter();
  const lkRoom = useRoomContext();
  const participants = useParticipants();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [showMembers, setShowMembers] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [likeCount, setLikeCount] = useState(room.likeCount);
  const [hasLiked, setHasLiked] = useState(room.hasLiked);
  const [liking, setLiking] = useState(false);
  const [floatingHearts, setFloatingHearts] = useState<FloatingHeart[]>([]);
  const [notices, setNotices] = useState<RoomNotice[]>([]);
  const [bannedUserIds, setBannedUserIds] = useState<string[]>([]);
  const [moderatorIds, setModeratorIds] = useState<string[]>([]);
  const [moderatingUserId, setModeratingUserId] = useState("");
  const [moderationError, setModerationError] = useState("");
  const noticeCounterRef = useRef(0);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!lkRoom) return;

    function pushNotice(notice: Omit<RoomNotice, "id" | "createdAt">) {
      noticeCounterRef.current += 1;
      const item: RoomNotice = {
        ...notice,
        id: `notice-${Date.now()}-${noticeCounterRef.current}`,
        createdAt: new Date().toISOString(),
      };
      setNotices((current) => [...current.slice(-49), item]);
    }

    function handleConnected() {
      pushNotice({
        type: "join",
        userId,
        name: displayName,
        avatar,
        avatarUrl,
        isDj: room.isHost,
      });
    }

    function handleParticipantConnected(participant: RemoteParticipant) {
      const meta = parseMetadata(participant.metadata);
      pushNotice({
        type: "join",
        userId: participant.identity,
        name: participant.name || "Người nghe",
        avatar: meta.avatar || "🎧",
        avatarUrl: meta.avatarUrl ?? null,
        isDj: Boolean(meta.isHost || participant.identity === room.hostId),
      });
    }

    function handleParticipantDisconnected(participant: RemoteParticipant) {
      const meta = parseMetadata(participant.metadata);
      pushNotice({
        type: "leave",
        userId: participant.identity,
        name: participant.name || "Người nghe",
        avatar: meta.avatar || "🎧",
        avatarUrl: meta.avatarUrl ?? null,
        isDj: Boolean(meta.isHost || participant.identity === room.hostId),
      });
    }

    lkRoom
      .on(RoomEvent.Connected, handleConnected)
      .on(RoomEvent.ParticipantConnected, handleParticipantConnected)
      .on(RoomEvent.ParticipantDisconnected, handleParticipantDisconnected);

    return () => {
      lkRoom
        .off(RoomEvent.Connected, handleConnected)
        .off(RoomEvent.ParticipantConnected, handleParticipantConnected)
        .off(RoomEvent.ParticipantDisconnected, handleParticipantDisconnected);
    };
  }, [lkRoom, userId, displayName, avatar, avatarUrl, room.hostId, room.isHost]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    let active = true;
    void (async () => {
      try {
        const { data, error: loadError } = await supabase
          .from("room_chat_bans")
          .select("user_id")
          .eq("room_id", roomId);
        if (!active) return;
        if (loadError) {
          setModerationError("Chưa cấu hình quản lý chat. Chạy supabase/schemas/07_room_features.sql.");
          return;
        }
        setBannedUserIds((data ?? []).map((ban) => ban.user_id));
      } catch {
        if (active) setModerationError("Không tải được trạng thái cấm chat.");
      }

      const { data: moderators, error: moderatorError } = await supabase
        .from("room_moderators")
        .select("user_id")
        .eq("room_id", roomId);
      if (!active) return;
      if (moderatorError) {
        setModerationError("Chưa cấu hình quản lý phòng. Chạy supabase/schemas/07_room_features.sql.");
        return;
      }
      setModeratorIds((moderators ?? []).map((moderator) => moderator.user_id));
    })();

    const channel = supabase
      .channel(`room-chat-bans:${roomId}:${userId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "room_chat_bans", filter: `room_id=eq.${roomId}` },
        (payload) => {
          const targetUserId = (payload.new as { user_id?: string }).user_id;
          if (targetUserId) {
            setBannedUserIds((current) =>
              current.includes(targetUserId) ? current : [...current, targetUserId],
            );
          }
        },
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "room_chat_bans", filter: `room_id=eq.${roomId}` },
        (payload) => {
          const targetUserId = (payload.old as { user_id?: string }).user_id;
          if (targetUserId) {
            setBannedUserIds((current) => current.filter((id) => id !== targetUserId));
          }
        },
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "room_moderators", filter: `room_id=eq.${roomId}` },
        (payload) => {
          const targetUserId = (payload.new as { user_id?: string }).user_id;
          if (targetUserId) {
            setModeratorIds((current) =>
              current.includes(targetUserId) ? current : [...current, targetUserId],
            );
          }
        },
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "room_moderators", filter: `room_id=eq.${roomId}` },
        (payload) => {
          const targetUserId = (payload.old as { user_id?: string }).user_id;
          if (targetUserId) setModeratorIds((current) => current.filter((id) => id !== targetUserId));
        },
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [roomId, userId]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    let active = true;
    type RoomEvent = {
      id: number;
      event_type: RoomNotice["type"];
      actor_name: string;
      target_id: string | null;
      target_name: string;
      created_at: string;
    };
    function toNotice(event: RoomEvent): RoomNotice {
      return {
        id: `event-${event.id}`,
        type: event.event_type,
        userId: event.target_id || "",
        name: event.target_name,
        avatar: "🎧",
        avatarUrl: null,
        isDj: false,
        createdAt: event.created_at,
        actorName: event.actor_name,
        targetName: event.target_name,
      };
    }

    void supabase
      .from("room_events")
      .select("id, event_type, actor_name, target_id, target_name, created_at")
      .eq("room_id", roomId)
      .order("created_at", { ascending: false })
      .limit(50)
      .then(({ data, error: eventsError }) => {
        if (!active) return;
        if (eventsError) {
          setModerationError("Chưa cấu hình thông báo trong phòng. Chạy supabase/schemas/07_room_features.sql.");
          return;
        }
        const loadedNotices = (data ?? []).reverse().map((event) => toNotice(event as RoomEvent));
        setNotices((current) => {
          const merged = new Map(current.map((notice) => [notice.id, notice]));
          loadedNotices.forEach((notice) => merged.set(notice.id, notice));
          return [...merged.values()]
            .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
            .slice(-50);
        });
      });

    const channel = supabase
      .channel(`room-events:${roomId}:${userId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "room_events", filter: `room_id=eq.${roomId}` },
        (payload) => {
          const notice = toNotice(payload.new as RoomEvent);
          setNotices((current) =>
            current.some((item) => item.id === notice.id)
              ? current
              : [...current.slice(-49), notice],
          );
        },
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [roomId, userId]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel(`room-like-count:${roomId}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "rooms", filter: `id=eq.${roomId}` },
        (payload) => {
          const count = (payload.new as { like_count?: number }).like_count;
          if (typeof count === "number") setLikeCount(count);
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [roomId]);

  const parsedParticipants = useMemo(
    () =>
      participants.map((participant) => ({
        identity: participant.identity,
        name: participant.name || "Người nghe",
        isSpeaking: participant.isSpeaking,
        meta: parseMetadata(participant.metadata),
      })),
    [participants],
  );

  const liveHost = parsedParticipants.find(
    (participant) => participant.meta.isHost || participant.identity === room.hostId,
  );
  const featuredGuest = parsedParticipants.find(
    (participant) => !participant.meta.isHost && participant.identity !== room.hostId,
  );

  const resolvedHostName = liveHost?.name || room.hostName;
  const resolvedHostAvatar = liveHost?.meta.avatar || room.hostAvatar;
  const resolvedHostAvatarUrl = liveHost?.meta.avatarUrl || room.hostAvatarUrl;

  const participantProfiles = useMemo(() => {
    const map: Record<string, { display_name: string; avatar: string; avatar_url: string | null }> = {};
    if (room.hostId) {
      map[room.hostId] = {
        display_name: resolvedHostName,
        avatar: resolvedHostAvatar,
        avatar_url: resolvedHostAvatarUrl,
      };
    }
    for (const participant of parsedParticipants) {
      map[participant.identity] = {
        display_name: participant.name,
        avatar: participant.meta.avatar || "🎧",
        avatar_url: participant.meta.avatarUrl ?? null,
      };
    }
    return map;
  }, [parsedParticipants, room.hostId, resolvedHostName, resolvedHostAvatar, resolvedHostAvatarUrl]);

  const isModerator = moderatorIds.includes(userId);
  const canModerate = room.isHost || isModerator;

  function showFloatingHeart() {
    const id = Date.now() + Math.random();
    const offset = Math.round((Math.random() - 0.5) * 30);
    const sway = Math.round((Math.random() - 0.5) * 36);
    setFloatingHearts((current) => [...current.slice(-12), { id, offset, sway }]);
    window.setTimeout(() => {
      setFloatingHearts((current) => current.filter((item) => item.id !== id));
    }, 1500);
  }

  async function handleLikeRoom() {
    if (hasLiked || liking) return;
    const supabase = getSupabaseClient();
    if (!supabase) {
      setModerationError("Chưa kết nối Supabase. Hãy kiểm tra file .env.local.");
      return;
    }

    setLiking(true);
    setModerationError("");
    try {
      const { error: likeError } = await supabase.from("room_likes").insert({
        room_id: roomId,
        user_id: userId,
      });
      if (likeError) {
        if (likeError.code === "23505") {
          setHasLiked(true);
          const { data } = await supabase
            .from("rooms")
            .select("like_count")
            .eq("id", roomId)
            .maybeSingle();
          if (typeof data?.like_count === "number") setLikeCount(data.like_count);
        } else {
          setModerationError("Chưa thể tim phòng. Hãy chạy supabase/schemas/07_room_features.sql.");
        }
      } else {
        setHasLiked(true);
        setLikeCount((current) => current + 1);
        showFloatingHeart();
      }
    } catch {
      setModerationError("Không kết nối được để tim phòng. Hãy thử lại.");
    } finally {
      setLiking(false);
    }
  }

  async function handleToggleChatBan(targetUserId: string) {
    if (!canModerate || targetUserId === room.hostId || targetUserId === userId || moderatingUserId) return;
    const supabase = getSupabaseClient();
    if (!supabase) {
      setModerationError("Chưa kết nối Supabase. Hãy kiểm tra file .env.local.");
      return;
    }

    setModeratingUserId(targetUserId);
    setModerationError("");
    const isBanned = bannedUserIds.includes(targetUserId);
    try {
      const { data, error: sessionError } = await supabase.auth.getSession();
      const accessToken = data.session?.access_token;
      if (sessionError || !accessToken) {
        setModerationError("Phiên đăng nhập hết hạn. Hãy đăng nhập lại.");
        return;
      }
      const response = await fetch("/api/livekit/manage", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ roomId, targetUserId, action: isBanned ? "unban" : "ban" }),
      });
      const result = (await response.json()) as { error?: string; warning?: string };
      if (!response.ok) {
        setModerationError(result.error || "Không cập nhật được quyền chat.");
        return;
      }
      setBannedUserIds((current) =>
        isBanned
          ? current.filter((id) => id !== targetUserId)
          : current.includes(targetUserId)
            ? current
            : [...current, targetUserId],
      );
      if (result.warning) setModerationError(result.warning);
    } catch {
      setModerationError("Không kết nối được để cập nhật quyền chat.");
    } finally {
      setModeratingUserId("");
    }
  }

  async function handleToggleModerator(targetUserId: string) {
    if (!room.isHost || targetUserId === room.hostId || targetUserId === userId || moderatingUserId) return;
    const supabase = getSupabaseClient();
    if (!supabase) {
      setModerationError("Chưa kết nối Supabase. Hãy kiểm tra file .env.local.");
      return;
    }

    setModeratingUserId(targetUserId);
    setModerationError("");
    const isModeratorTarget = moderatorIds.includes(targetUserId);
    try {
      const { data, error: sessionError } = await supabase.auth.getSession();
      const accessToken = data.session?.access_token;
      if (sessionError || !accessToken) {
        setModerationError("Phiên đăng nhập hết hạn. Hãy đăng nhập lại.");
        return;
      }
      const response = await fetch("/api/livekit/manage", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          roomId,
          targetUserId,
          action: isModeratorTarget ? "demote" : "promote",
        }),
      });
      const result = (await response.json()) as { error?: string; warning?: string };
      if (!response.ok) {
        setModerationError(result.error || "Không cập nhật được quyền quản lý.");
        return;
      }
      setModeratorIds((current) =>
        isModeratorTarget
          ? current.filter((id) => id !== targetUserId)
          : current.includes(targetUserId)
            ? current
            : [...current, targetUserId],
      );
      if (result.warning) setModerationError(result.warning);
    } catch {
      setModerationError("Không kết nối được để cập nhật quyền quản lý.");
    } finally {
      setModeratingUserId("");
    }
  }

  async function handleKickParticipant(targetUserId: string) {
    if (!canModerate || targetUserId === room.hostId || targetUserId === userId || moderatingUserId) return;
    const supabase = getSupabaseClient();
    if (!supabase) {
      setModerationError("Chưa kết nối Supabase. Hãy kiểm tra file .env.local.");
      return;
    }

    setModeratingUserId(targetUserId);
    setModerationError("");
    try {
      const { data, error: sessionError } = await supabase.auth.getSession();
      const accessToken = data.session?.access_token;
      if (sessionError || !accessToken) {
        setModerationError("Phiên đăng nhập hết hạn. Hãy đăng nhập lại.");
        return;
      }
      const response = await fetch("/api/livekit/kick", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ roomId, targetUserId }),
      });
      const result = (await response.json()) as { error?: string; warning?: string };
      if (!response.ok) {
        setModerationError(result.error || "Không thể mời người nghe ra khỏi phòng.");
      } else if (result.warning) {
        setModerationError(result.warning);
      }
    } catch {
      setModerationError("Không kết nối được để kick người nghe. Hãy thử lại.");
    } finally {
      setModeratingUserId("");
    }
  }

  async function handleLeaveRoom() {
    if (leaving) return;
    setLeaving(true);
    onStartLeaving();
    try {
      await lkRoom?.disconnect();
    } catch {
      // Ignore disconnect error on exit
    }
    router.push("/");
  }

  return (
    <main className="spoon-room-shell">
      {room.coverUrl && (
        <div
          className="spoon-ambient-backdrop"
          style={{ backgroundImage: `url("${room.coverUrl}")` }}
          aria-hidden="true"
        />
      )}

      <section className={`spoon-stage${leaving ? " is-leaving" : ""}`} aria-label={room.roomName}>
        <div className="spoon-stage-media" aria-hidden="true">
          {room.coverUrl ? (
            <Image
              className="spoon-stage-cover"
              src={room.coverUrl}
              alt=""
              fill
              priority
              unoptimized
            />
          ) : (
            <div className="spoon-stage-fallback">
              <span className="spoon-stage-glow" />
              <span className="spoon-stage-note">
                <RadioIcon width={56} height={56} />
              </span>
            </div>
          )}
          <div className="spoon-stage-scrim" />
        </div>

        <header className="spoon-top-area">
          <div className="spoon-top-bar">
            <div className="spoon-host-pill">
              <AvatarCircle
                avatar={resolvedHostAvatar}
                avatarUrl={resolvedHostAvatarUrl}
                alt={resolvedHostName}
                className="spoon-host-avatar"
              />
              <div className="spoon-host-meta">
                <h1>{room.roomName}</h1>
                <p>{resolvedHostName}</p>
              </div>
              <span className="spoon-verified-mark" aria-hidden="true">
                <CheckIcon width={13} height={13} />
              </span>
            </div>

            <div className="spoon-top-actions">
              <button
                className="spoon-count-pill"
                onClick={() => setShowMembers((open) => !open)}
                type="button"
                aria-expanded={showMembers}
                aria-label="Xem người đang trong phòng"
              >
                <UsersIcon width={14} height={14} aria-hidden="true" />
                <span>{participants.length}</span>
              </button>
              <button
                className="spoon-close-button"
                disabled={leaving}
                onClick={() => void handleLeaveRoom()}
                type="button"
                aria-label="Rời phòng live"
              >
                <ChevronDownIcon width={18} height={18} />
              </button>
            </div>
          </div>

          <div className="spoon-stats-row">
            <span className="spoon-pill spoon-pill-orange">
              <span className="spoon-live-dot" aria-hidden="true" />
              LIVE
            </span>
            <span className="spoon-pill">
              <ClockIcon width={12} height={12} aria-hidden="true" />
              {formatElapsed(room.createdAt, nowMs)}
            </span>
            <span className="spoon-pill">
              <HeartIcon filled width={12} height={12} aria-hidden="true" />
              {likeCount}
            </span>
            <span className="spoon-pill spoon-pill-role">
              {room.isHost ? "DJ" : isModerator ? "Quản lý" : "Người nghe"}
            </span>
          </div>
        </header>

        {featuredGuest && (
          <aside
            className={`spoon-guest-card${featuredGuest.isSpeaking ? " is-speaking" : ""}`}
            aria-label="Người tham gia nổi bật"
          >
            <AvatarCircle
              avatar={featuredGuest.meta.avatar}
              avatarUrl={featuredGuest.meta.avatarUrl}
              alt={featuredGuest.name}
              className="spoon-guest-avatar"
            />
            <span className="spoon-guest-name">{featuredGuest.name}</span>
          </aside>
        )}

        {showMembers && (
          <aside className="spoon-members-popover" aria-label="Thông tin phòng và thành viên">
            <div className="spoon-members-head">
              <div>
                <strong>{room.roomName}</strong>
                {room.roomDescription && <p>{room.roomDescription}</p>}
              </div>
              <button onClick={() => setShowMembers(false)} type="button" aria-label="Đóng">
                <CloseIcon width={14} height={14} />
              </button>
            </div>
            {moderationError && (
              <p className="spoon-member-error" role="alert">
                {moderationError}
              </p>
            )}
            <div className="spoon-members-list">
              {parsedParticipants.map((participant) => {
                const isDj = participant.meta.isHost || participant.identity === room.hostId;
                const isManager = moderatorIds.includes(participant.identity);
                const isChatBanned = bannedUserIds.includes(participant.identity);
                return (
                  <div className="spoon-member-row" key={participant.identity}>
                    <AvatarCircle
                      avatar={participant.meta.avatar}
                      avatarUrl={participant.meta.avatarUrl}
                      alt={participant.name}
                      className="spoon-member-avatar"
                    />
                    <span className="spoon-member-name">{participant.name}</span>
                    {isDj && <span className="spoon-dj-badge">DJ</span>}
                    {isManager && !isDj && <span className="spoon-manager-badge">Quản lý</span>}
                    {!isDj && (
                      <div className="spoon-member-actions">
                        {room.isHost && participant.identity !== userId && (
                          <button
                            className="spoon-member-action"
                            disabled={moderatingUserId === participant.identity}
                            onClick={() => void handleToggleModerator(participant.identity)}
                            type="button"
                          >
                            {isManager ? "Gỡ quản lý" : "Bổ nhiệm"}
                          </button>
                        )}
                        {canModerate && participant.identity !== userId && (
                          <>
                            <button
                              className="spoon-member-action"
                              disabled={moderatingUserId === participant.identity}
                              onClick={() => void handleToggleChatBan(participant.identity)}
                              type="button"
                            >
                              {isChatBanned ? "Gỡ cấm" : "Cấm chat"}
                            </button>
                            <button
                              className="spoon-member-action is-danger"
                              disabled={moderatingUserId === participant.identity}
                              onClick={() => void handleKickParticipant(participant.identity)}
                              type="button"
                            >
                              Kick
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </aside>
        )}

        <div className="spoon-floating-hearts" aria-hidden="true">
          {floatingHearts.map((heart) => (
            <span
              className="spoon-floating-heart"
              key={heart.id}
              style={{
                marginRight: `${heart.offset}px`,
                ["--spoon-sway" as string]: `${heart.sway}px`,
              }}
            >
              <HeartIcon filled width={22} height={22} />
            </span>
          ))}
        </div>

        <div className="spoon-chat-overlay">
          <div className="spoon-start-audio-wrap">
            <StartAudio className="spoon-start-audio-btn" label="Bật âm thanh phòng" />
          </div>

          <RoomChat
            roomId={roomId}
            userId={userId}
            displayName={displayName}
            avatar={avatar}
            avatarUrl={avatarUrl}
            hostId={room.hostId}
            participantProfiles={participantProfiles}
            notices={notices}
            bannedUserIds={bannedUserIds}
            leftAction={
              <button
                className="spoon-dock-icon-btn"
                onClick={() => setShowMembers((open) => !open)}
                type="button"
                aria-label="Danh sách người trong phòng"
              >
                <MenuIcon width={18} height={18} />
              </button>
            }
            rightActions={
              <div className="spoon-dock-actions">
                {room.isHost ? (
                  <TrackToggle
                    className="spoon-mic-toggle"
                    source={Track.Source.Microphone}
                    showIcon
                    title="Bật/tắt micro"
                  />
                ) : (
                  <span
                    className="spoon-dock-icon-btn is-listener"
                    title="Chế độ người nghe · chỉ DJ phát mic"
                    aria-label="Chế độ người nghe"
                  >
                    <HeadphonesIcon width={18} height={18} />
                  </span>
                )}
                <button
                  className={`spoon-dock-icon-btn is-heart${hasLiked ? " is-liked" : ""}`}
                  disabled={hasLiked || liking}
                  onClick={() => void handleLikeRoom()}
                  type="button"
                  aria-label={hasLiked ? "Bạn đã tim phòng" : "Tim phòng"}
                  aria-pressed={hasLiked}
                  title={hasLiked ? "Bạn đã tim phòng này" : "Tim phòng"}
                >
                  <HeartIcon filled={hasLiked} width={18} height={18} />
                </button>
              </div>
            }
          />
        </div>

        <RoomAudioRenderer />
      </section>
    </main>
  );
}

export default function AudioRoom({ roomId }: AudioRoomProps) {
  const [room, setRoom] = useState<RoomSessionInfo | null>(null);
  const [displayName, setDisplayName] = useState("Người nghe");
  const [avatar, setAvatar] = useState("🎧");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [userId, setUserId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reconnectKey, setReconnectKey] = useState(0);
  const intentionalLeaveRef = useRef(false);

  useEffect(() => {
    let active = true;
    intentionalLeaveRef.current = false;

    async function connect() {
      await Promise.resolve();
      if (!active) return;
      setError("");
      setLoading(true);

      const supabase = getSupabaseClient();
      if (!supabase) {
        if (!active) return;
        setError("Thiếu cấu hình Supabase.");
        setLoading(false);
        return;
      }

      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      const session = sessionData.session;
      if (!active) return;
      if (sessionError || !session) {
        setError("Bạn cần đăng nhập trước khi vào phòng.");
        setLoading(false);
        return;
      }

      setUserId(session.user.id);
      const { data: profile } = await supabase
        .from("profiles")
        .select("display_name, avatar, avatar_url")
        .eq("id", session.user.id)
        .maybeSingle();
      if (!active) return;
      if (profile?.display_name) setDisplayName(profile.display_name);
      if (profile?.avatar) setAvatar(profile.avatar);
      if (profile?.avatar_url) setAvatarUrl(profile.avatar_url);

      const response = await fetch("/api/livekit/token", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ roomId }),
      });
      const data = (await response.json()) as Partial<RoomSessionInfo> & { error?: string };

      if (!active) return;
      if (!response.ok || !data.token || !data.liveKitUrl) {
        setError(data.error || "Không thể kết nối phòng audio.");
        setLoading(false);
        return;
      }

      setRoom({
        token: data.token,
        liveKitUrl: data.liveKitUrl,
        roomName: data.roomName || "Phòng live",
        roomDescription: data.roomDescription || "",
        coverUrl: data.coverUrl || null,
        createdAt: data.createdAt || new Date().toISOString(),
        hostId: data.hostId || "",
        hostName: data.hostName || "DJ",
        hostAvatar: data.hostAvatar || "🎧",
        hostAvatarUrl: data.hostAvatarUrl || null,
        isHost: Boolean(data.isHost),
        likeCount: typeof data.likeCount === "number" ? data.likeCount : 0,
        hasLiked: Boolean(data.hasLiked),
      });
      setLoading(false);
    }

    void connect();
    return () => {
      active = false;
      intentionalLeaveRef.current = true;
      setRoom(null);
    };
  }, [roomId, reconnectKey]);

  if (loading) {
    return (
      <main className="spoon-room-shell">
        <div className="spoon-status-card">
          <span className="spoon-status-dot" aria-hidden="true" />
          <p>Đang kết nối phòng live…</p>
        </div>
      </main>
    );
  }

  if (error || !room) {
    return (
      <main className="spoon-room-shell">
        <section className="spoon-status-card">
          <p className="spoon-status-error" role="alert">{error || "Không tìm thấy phòng."}</p>
          <div className="spoon-status-actions">
            <button
              className="spoon-retry-btn"
              onClick={() => setReconnectKey((value) => value + 1)}
              type="button"
            >
              Tham gia lại
            </button>
            <Link className="spoon-status-back" href="/">← Quay về danh sách phòng</Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <LiveKitRoom
      key={`${roomId}-${reconnectKey}-${room.token.slice(-12)}`}
      audio={room.isHost}
      onDisconnected={() => {
        if (intentionalLeaveRef.current) return;
        setError("Đã ngắt kết nối khỏi phòng live.");
      }}
      serverUrl={room.liveKitUrl}
      token={room.token}
      video={false}
      data-lk-theme="default"
    >
      <SpoonRoomStage
        roomId={roomId}
        room={room}
        userId={userId}
        displayName={displayName}
        avatar={avatar}
        avatarUrl={avatarUrl}
        onStartLeaving={() => {
          intentionalLeaveRef.current = true;
        }}
      />
    </LiveKitRoom>
  );
}
