"use client";

import {
  ChangeEvent,
  FormEvent,
  ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Image from "next/image";
import { getSupabaseClient } from "@/lib/supabase/client";
import {
  CloseIcon,
  HeadphonesIcon,
  MessageIcon,
  SendIcon,
  TrashIcon,
} from "@/components/icons";

export type RoomNotice = {
  id: string;
  type:
    | "join"
    | "leave"
    | "chat_banned"
    | "chat_unbanned"
    | "kicked"
    | "manager_added"
    | "manager_removed"
    | "mic_up"
    | "mic_down";
  userId: string;
  name: string;
  avatar: string;
  avatarUrl: string | null;
  isDj: boolean;
  createdAt: string;
  actorId?: string;
  actorName?: string;
  targetName?: string;
};

type SenderProfile = {
  display_name: string;
  avatar: string;
  avatar_url: string | null;
};

type ChatMessage = {
  id: number;
  room_id: string;
  user_id: string;
  content: string;
  image_path: string | null;
  created_at: string;
  profiles?: SenderProfile | SenderProfile[] | null;
};

type MessageGroupEntry = {
  kind: "messages";
  key: string;
  userId: string;
  senderName: string;
  avatar: string;
  avatarUrl: string | null;
  isDj: boolean;
  isMine: boolean;
  items: ChatMessage[];
};

type NoticeEntry = {
  kind: "notice";
  key: string;
  notice: RoomNotice;
};

type TimelineEntry = MessageGroupEntry | NoticeEntry;

type RoomChatProps = {
  roomId: string;
  userId: string;
  displayName: string;
  avatar: string;
  avatarUrl?: string | null;
  hostId?: string;
  participantProfiles?: Record<string, SenderProfile>;
  bannedUserIds?: string[];
  notices?: RoomNotice[];
  leftAction?: ReactNode;
  rightActions?: ReactNode;
  onOpenProfile?: (userId: string) => void;
};

function normalizeProfile(raw: ChatMessage["profiles"]): SenderProfile | null {
  if (!raw) return null;
  return Array.isArray(raw) ? raw[0] || null : raw;
}

function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const messagesById = new Map(current.map((message) => [message.id, message]));
  incoming.forEach((message) => messagesById.set(message.id, message));
  return [...messagesById.values()]
    .sort(
      (a, b) =>
        new Date(a.created_at).getTime() - new Date(b.created_at).getTime() || a.id - b.id,
    )
    .slice(-100);
}

export default function RoomChat({
  roomId,
  userId,
  displayName,
  avatar,
  avatarUrl = null,
  hostId = "",
  participantProfiles = {},
  bannedUserIds = [],
  notices = [],
  leftAction,
  rightActions,
  onOpenProfile,
}: RoomChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [content, setContent] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState("");
  const [deletingMessageIds, setDeletingMessageIds] = useState<Set<number>>(new Set());
  const messageInputRef = useRef<HTMLInputElement>(null);
  const chatFormRef = useRef<HTMLFormElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const participantProfilesRef = useRef(participantProfiles);
  const isChatBanned = bannedUserIds.includes(userId);

  useEffect(() => {
    participantProfilesRef.current = participantProfiles;
  }, [participantProfiles]);

  useEffect(() => {
    if (!isChatBanned && window.matchMedia("(pointer: fine)").matches) {
      messageInputRef.current?.focus({ preventScroll: true });
    }
  }, [isChatBanned]);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    let active = true;

    void supabase
      .from("room_messages")
      .select("id, room_id, user_id, content, image_path, created_at, profiles(display_name, avatar, avatar_url)")
      .eq("room_id", roomId)
      .order("created_at", { ascending: false })
      .limit(100)
      .then(({ data, error: loadError }) => {
        if (!active) return;
        if (loadError) {
          setError("Chưa tải được chat. Hãy chạy supabase/schemas/06_chat.sql.");
          return;
        }
        const normalized = ((data || []) as unknown as ChatMessage[]).reverse().map((message) => ({
          ...message,
          profiles: normalizeProfile(message.profiles),
        }));
        setMessages((current) => mergeMessages(current, normalized));
      });

    const channel = supabase
      .channel(`room-chat:${roomId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "room_messages", filter: `room_id=eq.${roomId}` },
        async (payload) => {
          const inserted = payload.new as ChatMessage;
          let sender: SenderProfile | null =
            participantProfilesRef.current[inserted.user_id] || null;
          if (!sender) {
            const { data, error: profileError } = await supabase
              .from("profiles")
              .select("display_name, avatar, avatar_url")
              .eq("id", inserted.user_id)
              .maybeSingle();
            if (profileError) {
              console.error("Failed to load chat sender profile:", profileError);
            }
            sender = data;
          }
          if (!active) return;
          inserted.profiles = sender;
          setMessages((current) => mergeMessages(current, [inserted]));
        },
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "room_messages" },
        (payload) => {
          const deletedId = Number(payload.old.id);
          if (!Number.isFinite(deletedId)) return;
          setMessages((current) => current.filter((message) => message.id !== deletedId));
        },
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [roomId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, notices]);

  const timeline = useMemo<TimelineEntry[]>(() => {
    const events: Array<
      | { kind: "message"; time: number; order: number; message: ChatMessage }
      | { kind: "notice"; time: number; order: number; notice: RoomNotice }
    > = [
      ...messages.map((message, index) => ({
        kind: "message" as const,
        time: new Date(message.created_at).getTime(),
        order: index,
        message,
      })),
      ...notices.map((notice, index) => ({
        kind: "notice" as const,
        time: new Date(notice.createdAt).getTime(),
        order: messages.length + index,
        notice,
      })),
    ];

    events.sort((a, b) => (a.time === b.time ? a.order - b.order : a.time - b.time));

    const entries: TimelineEntry[] = [];

    for (const event of events) {
      if (event.kind === "notice") {
        entries.push({
          kind: "notice",
          key: event.notice.id,
          notice: event.notice,
        });
        continue;
      }

      const { message } = event;
      const profile = normalizeProfile(message.profiles) || participantProfiles[message.user_id] || null;
      const isMine = message.user_id === userId;
      const senderName = profile?.display_name || (isMine ? displayName : "Người nghe");
      const senderAvatar = profile?.avatar || (isMine ? avatar : "🎧");
      const senderAvatarUrl = profile?.avatar_url ?? (isMine ? avatarUrl : null);
      const isDj = Boolean(hostId && message.user_id === hostId);

      const previous = entries[entries.length - 1];
      if (previous && previous.kind === "messages" && previous.userId === message.user_id) {
        previous.items.push(message);
      } else {
        entries.push({
          kind: "messages",
          key: `${message.user_id}-${message.id}`,
          userId: message.user_id,
          senderName,
          avatar: senderAvatar,
          avatarUrl: senderAvatarUrl,
          isDj,
          isMine,
          items: [message],
        });
      }
    }

    return entries;
  }, [messages, notices, userId, displayName, avatar, avatarUrl, hostId, participantProfiles]);

  function clearSelectedImage() {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = null;
    setImagePreview("");
    setImageFile(null);
    if (imageInputRef.current) imageInputRef.current.value = "";
  }

  function handleImageChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] || null;
    if (!file) return;

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Chỉ nhận ảnh JPG, PNG hoặc WebP.");
      clearSelectedImage();
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Ảnh gửi trong chat tối đa 5MB.");
      clearSelectedImage();
      return;
    }

    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = URL.createObjectURL(file);
    setImagePreview(previewUrlRef.current);
    setImageFile(file);
    setError("");
  }

  async function handleSend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const shouldRestoreFocus = chatFormRef.current?.contains(document.activeElement) ?? false;
    const cleanContent = content.trim();
    if (isChatBanned) {
      setError("Chủ phòng hoặc quản lý đã cấm bạn gửi tin nhắn trong phòng này.");
      return;
    }
    if ((!cleanContent && !imageFile) || cleanContent.length > 500) return;

    const supabase = getSupabaseClient();
    if (!supabase) {
      setError("Chưa kết nối Supabase. Hãy kiểm tra file .env.local.");
      return;
    }

    setSending(true);
    setError("");
    let imagePath: string | null = null;

    try {
      if (imageFile) {
        const extension =
          imageFile.type === "image/jpeg" ? "jpg" : imageFile.type === "image/png" ? "png" : "webp";
        imagePath = `${roomId}/${userId}/${crypto.randomUUID()}.${extension}`;
        const { error: uploadError } = await supabase.storage
          .from("room-chat-images")
          .upload(imagePath, imageFile, { contentType: imageFile.type, upsert: false });

        if (uploadError) {
          setError(
            uploadError.message.includes("Bucket not found")
              ? "Ảnh chat chưa được cấu hình. Hãy chạy supabase/schemas/07_room_features.sql."
              : "Không tải ảnh lên được. Hãy thử lại.",
          );
          return;
        }
      }

      const { error: sendError } = await supabase.from("room_messages").insert({
        room_id: roomId,
        user_id: userId,
        content: cleanContent,
        image_path: imagePath,
      });

      if (sendError) {
        if (imagePath) {
          const { error: cleanupError } = await supabase.storage
            .from("room-chat-images")
            .remove([imagePath]);
          if (cleanupError) console.error("Failed to remove an unsent chat image:", cleanupError);
        }
        setError(
          isChatBanned
            ? "Chủ phòng hoặc quản lý đã cấm bạn gửi tin nhắn trong phòng này."
            : sendError.code === "42501" || sendError.code === "42P01"
              ? "Chat chưa được cấu hình. Chạy supabase/schemas/06_chat.sql và 07_room_features.sql."
              : "Không gửi được tin nhắn. Hãy thử lại.",
        );
        return;
      }

      setContent("");
      clearSelectedImage();
    } catch {
      if (imagePath) {
        const { error: cleanupError } = await supabase.storage
          .from("room-chat-images")
          .remove([imagePath]);
        if (cleanupError) console.error("Failed to remove a chat image after a network error:", cleanupError);
      }
      setError("Không kết nối được để gửi tin nhắn. Hãy thử lại.");
    } finally {
      setSending(false);
      if (shouldRestoreFocus) {
        requestAnimationFrame(() => {
          const activeElement = document.activeElement;
          if (
            !isChatBanned &&
            (activeElement === document.body || chatFormRef.current?.contains(activeElement))
          ) {
            messageInputRef.current?.focus({ preventScroll: true });
          }
        });
      }
    }
  }

  async function handleDeleteMessage(message: ChatMessage) {
    if (!((userId === hostId) || message.user_id === userId) || !window.confirm("Xóa tin nhắn này khỏi phòng?")) return;
    const supabase = getSupabaseClient();
    if (!supabase) {
      setError("Chưa kết nối Supabase. Hãy thử lại.");
      return;
    }

    setDeletingMessageIds((current) => new Set(current).add(message.id));
    setError("");
    try {
      const { error: deleteError } = await supabase
        .from("room_messages")
        .delete()
        .eq("id", message.id)
        .eq("room_id", roomId);
      if (deleteError) {
        setError("Không xóa được tin nhắn. Hãy kiểm tra quyền chủ phòng và chạy 07_room_features.sql.");
        return;
      }

      setMessages((current) => current.filter((item) => item.id !== message.id));
      if (message.image_path) {
        const { error: imageDeleteError } = await supabase.storage
          .from("room-chat-images")
          .remove([message.image_path]);
        if (imageDeleteError) {
          setError("Tin nhắn đã xóa nhưng ảnh đính kèm chưa được dọn khỏi kho lưu trữ.");
        }
      }
    } catch {
      setError("Không kết nối được để xóa tin nhắn. Hãy thử lại.");
    } finally {
      setDeletingMessageIds((current) => {
        const next = new Set(current);
        next.delete(message.id);
        return next;
      });
    }
  }

  return (
    <section className="spoon-chat-panel" aria-label="Trò chuyện trong phòng">
      <div className="spoon-chat-feed" aria-live="polite">
        <div className="spoon-chat-spacer" />
        {timeline.length === 0 ? (
          <div className="spoon-chat-empty">
            <p>Phòng vừa mở · Hãy gửi lời chào đầu tiên!</p>
          </div>
        ) : (
          timeline.map((entry) => {
            if (entry.kind === "notice") {
              const { notice } = entry;
              const isJoin = notice.type === "join";
              const isPresence = isJoin || notice.type === "leave";
              const isSelfMicDown = notice.type === "mic_down" && notice.actorId === notice.userId;
              const activityText: Record<Exclude<RoomNotice["type"], "join" | "leave">, string> = {
                chat_banned: "đã cấm chat",
                chat_unbanned: "đã gỡ cấm chat cho",
                kicked: "đã mời ra khỏi phòng",
                manager_added: "đã bổ nhiệm làm quản lý",
                manager_removed: "đã gỡ quyền quản lý của",
                mic_up: "đã mời lên mic",
                mic_down: "đã mời xuống mic",
              };
              return (
                <div
                  className={`spoon-presence-pill ${
                    isPresence ? (isJoin ? "is-join" : "is-leave") : "is-moderation"
                  }`}
                  key={entry.key}
                >
                  <span className="spoon-presence-dot" aria-hidden="true" />
                  {isPresence &&
                    (notice.avatarUrl ? (
                      <Image
                        className="spoon-presence-avatar"
                        src={notice.avatarUrl}
                        alt=""
                        width={20}
                        height={20}
                      />
                    ) : (
                      <span className="spoon-presence-emoji" aria-hidden="true">
                        {notice.avatar}
                      </span>
                    ))}
                  {isPresence && notice.isDj && <span className="spoon-dj-badge is-compact">DJ</span>}
                  <span className="spoon-presence-text">
                    {isPresence ? (
                      <>
                        <strong>{notice.name}</strong> {isJoin ? "đã vào phòng" : "đã rời phòng"}
                      </>
                    ) : isSelfMicDown ? (
                      <>
                        <strong>{notice.name}</strong> đã tự xuống mic
                      </>
                    ) : (
                      <>
                        <strong>{notice.actorName || "Quản lý"}</strong>{" "}
                        {activityText[notice.type as Exclude<RoomNotice["type"], "join" | "leave">]}{" "}
                        <strong>{notice.targetName || notice.name}</strong>
                      </>
                    )}
                  </span>
                </div>
              );
            }

            return (
              <article className="spoon-chat-group" key={entry.key}>
                <div className="spoon-chat-sender-row">
                  <button
                    className="spoon-chat-profile-link"
                    type="button"
                    onClick={() => onOpenProfile?.(entry.userId)}
                    title="Xem hồ sơ"
                  >
                    {entry.avatarUrl ? (
                      <Image
                        className="spoon-chat-avatar"
                        src={entry.avatarUrl}
                        alt=""
                        width={32}
                        height={32}
                      />
                    ) : (
                      <span className="spoon-chat-avatar spoon-chat-avatar-emoji" aria-hidden="true">
                        {entry.avatar}
                      </span>
                    )}
                  </button>
                  {entry.isDj && (
                    <span className="spoon-dj-badge">
                      <HeadphonesIcon width={10} height={10} aria-hidden="true" />
                      DJ
                    </span>
                  )}
                  <strong className={`spoon-chat-name${entry.isMine ? " is-mine" : ""}`}>
                    {entry.senderName}
                  </strong>
                </div>

                <div className="spoon-chat-bubbles">
                  {entry.items.map((item) => {
                    const imageUrl = item.image_path
                      ? getSupabaseClient()?.storage
                          .from("room-chat-images")
                          .getPublicUrl(item.image_path).data.publicUrl
                      : null;
                    return (
                      <div className="spoon-chat-bubble" key={item.id}>
                        {item.content && <p>{item.content}</p>}
                        {imageUrl && (
                          <Image
                            className="spoon-chat-message-image"
                            src={imageUrl}
                            alt="Ảnh được gửi trong chat"
                            width={260}
                            height={220}
                          />
                        )}
                        <time dateTime={item.created_at}>
                          {new Date(item.created_at).toLocaleTimeString("vi-VN", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </time>
                        {(userId === hostId || item.user_id === userId) && (
                          <button
                            aria-label="Xóa tin nhắn"
                            className="spoon-chat-delete-btn"
                            disabled={deletingMessageIds.has(item.id)}
                            onClick={() => void handleDeleteMessage(item)}
                            title="Xóa tin nhắn"
                            type="button"
                          >
                            <TrashIcon width={13} height={13} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </article>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {error && (
        <p className="spoon-chat-error" role="alert">
          {error}
        </p>
      )}

      {isChatBanned && (
        <p className="spoon-chat-error" role="status">
          Chủ phòng hoặc quản lý đã cấm bạn gửi tin nhắn trong phòng này.
        </p>
      )}

      {imagePreview && (
        <div className="spoon-chat-image-preview">
          <Image src={imagePreview} alt="Ảnh chờ gửi" width={48} height={40} unoptimized />
          <span>Ảnh chờ gửi</span>
          <button onClick={clearSelectedImage} type="button" aria-label="Bỏ ảnh đã chọn">
            <CloseIcon width={13} height={13} />
          </button>
        </div>
      )}

      <div className="spoon-bottom-dock">
        {leftAction}
        <form className="spoon-chat-input-pill" onSubmit={handleSend} ref={chatFormRef}>
          <span className="spoon-chat-input-icon" aria-hidden="true">
            <MessageIcon width={16} height={16} />
          </span>
          <input
            aria-label="Nội dung tin nhắn"
            maxLength={500}
            onChange={(event) => setContent(event.target.value)}
            placeholder={isChatBanned ? "Bạn đang bị cấm chat trong phòng này" : "Nhập tin nhắn…"}
            disabled={isChatBanned || sending}
            ref={messageInputRef}
            value={content}
          />
          <input
            accept="image/jpeg,image/png,image/webp"
            className="spoon-chat-hidden-file"
            id={`room-chat-image-${roomId}`}
            onChange={handleImageChange}
            ref={imageInputRef}
            type="file"
          />
          <button
            className="spoon-chat-send-btn"
            disabled={sending || isChatBanned || (!content.trim() && !imageFile)}
            type="submit"
            aria-label="Gửi tin nhắn"
          >
            <SendIcon width={14} height={14} />
          </button>
        </form>
        {rightActions}
      </div>
    </section>
  );
}
