"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { BellIcon } from "./icons";
import { getSupabaseClient } from "@/lib/supabase/client";

type NotificationActor = {
  id: string;
  display_name: string;
  username: string;
  avatar: string;
  avatar_url: string | null;
};

type ProfileNotification = {
  id: number;
  actor_id: string;
  activity_type: "follow" | "post_like" | "post_comment";
  post_id: number | null;
  message: string | null;
  created_at: string;
  read_at: string | null;
  actor: NotificationActor | NotificationActor[] | null;
};

function normalizeActor(
  actor: ProfileNotification["actor"],
): NotificationActor | null {
  return Array.isArray(actor) ? actor[0] || null : actor;
}

function notificationHref(notification: ProfileNotification, userId: string) {
  if (notification.activity_type === "follow") {
    return `/profile/${notification.actor_id}`;
  }
  return `/profile/${userId}#post-${notification.post_id}`;
}

function notificationCopy(type: ProfileNotification["activity_type"]) {
  if (type === "follow") return "đã theo dõi bạn";
  if (type === "post_like") return "đã thích bài viết của bạn";
  return "đã bình luận về bài viết của bạn";
}

export default function NotificationsCenter({ userId }: { userId: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState<ProfileNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const knownNotificationIdsRef = useRef(new Set<number>());
  const loadingNotificationsRef = useRef(false);

  const loadUnreadCount = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    try {
      const { count, error: countError } = await supabase
        .from("profile_notifications")
        .select("id", { count: "exact", head: true })
        .eq("recipient_id", userId)
        .is("read_at", null);
      if (countError) {
        setError("Chưa tải được thông báo. Hãy chạy supabase/schemas/09_profile_notifications.sql.");
        return;
      }
      setUnreadCount(count ?? 0);
      setError("");
    } catch {
      setError("Chưa tải được thông báo. Hãy chạy supabase/schemas/09_profile_notifications.sql.");
    }
  }, [userId]);

  const loadNotifications = useCallback(async () => {
    if (loadingNotificationsRef.current) return;
    const supabase = getSupabaseClient();
    if (!supabase) {
      setError("Chưa kết nối Supabase để tải thông báo.");
      return;
    }
    loadingNotificationsRef.current = true;
    setLoading(true);
    try {
      const [{ data, error: listError }, { count, error: countError }] = await Promise.all([
        supabase
          .from("profile_notifications")
          .select("id, actor_id, activity_type, post_id, message, created_at, read_at, actor:profiles!profile_notifications_actor_id_fkey(id, display_name, username, avatar, avatar_url)")
          .eq("recipient_id", userId)
          .order("created_at", { ascending: false })
          .limit(30),
        supabase
          .from("profile_notifications")
          .select("id", { count: "exact", head: true })
          .eq("recipient_id", userId)
          .is("read_at", null),
      ]);

      if (listError || countError) {
        setError("Chưa tải được thông báo. Hãy chạy supabase/schemas/09_profile_notifications.sql.");
      } else {
        const loadedNotifications = (data ?? []) as unknown as ProfileNotification[];
        loadedNotifications.forEach((item) => knownNotificationIdsRef.current.add(item.id));
        setNotifications((current) => {
          const merged = new Map(loadedNotifications.map((item) => [item.id, item]));
          current.forEach((item) => {
            if (!merged.has(item.id)) merged.set(item.id, item);
          });
          return [...merged.values()]
            .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
            .slice(0, 30);
        });
        setUnreadCount(Math.max(
          count ?? 0,
          loadedNotifications.filter((item) => !item.read_at).length,
        ));
        setError("");
      }
    } catch {
      setError("Không kết nối được để tải thông báo. Hãy thử lại.");
    } finally {
      loadingNotificationsRef.current = false;
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    let active = true;
    const countTimer = window.setTimeout(() => void loadUnreadCount(), 0);
    const channel = supabase
      .channel(`profile-notifications:${userId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "profile_notifications",
          filter: `recipient_id=eq.${userId}`,
        },
        async (payload) => {
          const inserted = payload.new as ProfileNotification;
          let actor: NotificationActor | null = null;
          let actorError: { message: string } | null = null;
          try {
            const result = await supabase
              .from("profiles")
              .select("id, display_name, username, avatar, avatar_url")
              .eq("id", inserted.actor_id)
              .maybeSingle();
            actor = result.data;
            actorError = result.error;
          } catch {
            actorError = { message: "Failed to fetch notification sender." };
          }
          if (!active) return;
          if (actorError) {
            setError("Không tải được hồ sơ của người gửi thông báo.");
            void loadUnreadCount();
            return;
          }
          const notification = { ...inserted, actor };
          if (knownNotificationIdsRef.current.has(notification.id)) return;
          knownNotificationIdsRef.current.add(notification.id);
          setNotifications((current) =>
            [notification, ...current].slice(0, 30),
          );
          if (!notification.read_at) setUnreadCount((count) => count + 1);
        },
      )
      .subscribe();

    return () => {
      active = false;
      window.clearTimeout(countTimer);
      void supabase.removeChannel(channel);
    };
  }, [userId, loadUnreadCount]);

  async function markAsRead(notification: ProfileNotification) {
    if (notification.read_at) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const readAt = new Date().toISOString();
    try {
      const { data, error: updateError } = await supabase
        .from("profile_notifications")
        .update({ read_at: readAt })
        .eq("id", notification.id)
        .eq("recipient_id", userId)
        .is("read_at", null)
        .select("id")
        .maybeSingle();
      if (updateError) {
        setError("Không thể cập nhật trạng thái thông báo.");
        return;
      }
      if (!data) return;
    } catch {
      setError("Không thể cập nhật trạng thái thông báo.");
      return;
    }
    setNotifications((current) =>
      current.map((item) => item.id === notification.id ? { ...item, read_at: readAt } : item),
    );
    setUnreadCount((count) => Math.max(0, count - 1));
  }

  async function markAllAsRead() {
    const supabase = getSupabaseClient();
    if (!supabase || unreadCount === 0) return;
    const readAt = new Date().toISOString();
    try {
      const { error: updateError } = await supabase
        .from("profile_notifications")
        .update({ read_at: readAt })
        .eq("recipient_id", userId)
        .is("read_at", null);
      if (updateError) {
        setError("Không thể cập nhật trạng thái thông báo.");
        return;
      }
    } catch {
      setError("Không thể cập nhật trạng thái thông báo.");
      return;
    }
    setNotifications((current) =>
      current.map((item) => item.read_at ? item : { ...item, read_at: readAt }),
    );
    setUnreadCount(0);
  }

  function toggleOpen() {
    const nextIsOpen = !isOpen;
    setIsOpen(nextIsOpen);
    if (nextIsOpen) void loadNotifications();
  }

  return (
    <div className="notification-center">
      <button
        className="notification-trigger"
        type="button"
        aria-label={`Thông báo${unreadCount ? `, ${unreadCount} chưa đọc` : ""}`}
        aria-expanded={isOpen}
        onClick={toggleOpen}
      >
        <BellIcon width={18} height={18} />
        {unreadCount > 0 && (
          <span className="notification-count">{unreadCount > 99 ? "99+" : unreadCount}</span>
        )}
      </button>

      {isOpen && (
        <section className="notification-panel" aria-label="Thông báo cá nhân">
          <header className="notification-panel-head">
            <h2>Thông báo</h2>
            {unreadCount > 0 && (
              <button type="button" onClick={() => void markAllAsRead()}>
                Đánh dấu đã đọc
              </button>
            )}
          </header>
          {error && <p className="notification-error" role="alert">{error}</p>}
          {loading ? (
            <p className="notification-empty">Đang tải thông báo…</p>
          ) : notifications.length === 0 ? (
            <p className="notification-empty">Chưa có thông báo mới.</p>
          ) : (
            <div className="notification-list">
              {notifications.map((notification) => {
                const actor = normalizeActor(notification.actor);
                return (
                  <Link
                    className={`notification-item${notification.read_at ? "" : " is-unread"}`}
                    href={notificationHref(notification, userId)}
                    key={notification.id}
                    onClick={() => {
                      void markAsRead(notification);
                      setIsOpen(false);
                    }}
                  >
                    {actor?.avatar_url ? (
                      <Image
                        className="notification-avatar"
                        src={actor.avatar_url}
                        alt=""
                        width={38}
                        height={38}
                      />
                    ) : (
                      <span className="notification-avatar is-emoji" aria-hidden="true">
                        {actor?.avatar || "🎧"}
                      </span>
                    )}
                    <span className="notification-copy">
                      <span>
                        <strong>{actor?.display_name || "Người dùng"}</strong>{" "}
                        {notificationCopy(notification.activity_type)}
                      </span>
                      {notification.message && (
                        <small className="notification-message">{notification.message}</small>
                      )}
                      <time dateTime={notification.created_at}>
                        {new Date(notification.created_at).toLocaleString("vi-VN", {
                          day: "numeric",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </time>
                    </span>
                    {!notification.read_at && <span className="notification-unread-dot" aria-label="Chưa đọc" />}
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
