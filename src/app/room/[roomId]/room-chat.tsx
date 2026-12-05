"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { getSupabaseClient } from "@/lib/supabase/client";

type ChatMessage = {
  id: number;
  room_id: string;
  user_id: string;
  content: string;
  created_at: string;
  profiles?:
    | {
        display_name: string;
        avatar: string;
        avatar_url: string | null;
      }
    | {
        display_name: string;
        avatar: string;
        avatar_url: string | null;
      }[]
    | null;
};

type RoomChatProps = {
  roomId: string;
  userId: string;
  displayName: string;
  avatar: string;
};

export default function RoomChat({ roomId, userId, displayName, avatar }: RoomChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [content, setContent] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    let active = true;

    void supabase
      .from("room_messages")
      .select("id, room_id, user_id, content, created_at, profiles(display_name, avatar, avatar_url)")
      .eq("room_id", roomId)
      .order("created_at", { ascending: true })
      .limit(100)
      .then(({ data, error: loadError }) => {
        if (!active) return;
        if (loadError) {
          setError("Chưa tải được chat. Hãy chạy supabase/schemas/06_chat.sql.");
          return;
        }
        const normalized = ((data || []) as unknown as ChatMessage[]).map((message) => ({
          ...message,
          profiles: Array.isArray(message.profiles) ? message.profiles[0] || null : message.profiles,
        }));
        setMessages(normalized);
      });

    const channel = supabase
      .channel(`room-chat:${roomId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "room_messages", filter: `room_id=eq.${roomId}` },
        async (payload) => {
          const inserted = payload.new as ChatMessage;
          const { data: sender } = await supabase
            .from("profiles")
            .select("display_name, avatar, avatar_url")
            .eq("id", inserted.user_id)
            .maybeSingle();
          if (!active) return;
          inserted.profiles = sender;
          setMessages((current) =>
            current.some((message) => message.id === inserted.id)
              ? current
              : [...current, inserted],
          );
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
  }, [messages]);

  async function handleSend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanContent = content.trim();
    if (!cleanContent || cleanContent.length > 500) return;

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSending(true);
    setError("");
    const { error: sendError } = await supabase.from("room_messages").insert({
      room_id: roomId,
      user_id: userId,
      content: cleanContent,
    });

    if (sendError) {
      setError(sendError.code === "42501" || sendError.code === "42P01"
        ? "Chat chưa được cấu hình. Chạy supabase/schemas/06_chat.sql trong SQL Editor."
        : "Không gửi được tin nhắn. Hãy thử lại.");
    } else {
      setContent("");
    }
    setSending(false);
  }

  return (
    <section className="room-chat-panel" aria-labelledby="room-chat-title">
      <header className="room-chat-header">
        <div>
          <p className="eyebrow">TRÒ CHUYỆN</p>
          <h2 id="room-chat-title">Tin nhắn phòng</h2>
        </div>
        <span className="chat-live-dot"><span />Realtime</span>
      </header>

      <div className="room-chat-messages" aria-live="polite">
        {messages.length === 0 ? (
          <div className="chat-empty">
            <span aria-hidden="true">💬</span>
            <p>Chưa có tin nhắn nào.</p>
            <small>Hãy gửi lời chào đầu tiên.</small>
          </div>
        ) : messages.map((message) => {
          const sender = Array.isArray(message.profiles)
            ? message.profiles[0] || null
            : message.profiles;
          const mine = message.user_id === userId;
          return (
            <article className={`chat-message${mine ? " is-mine" : ""}`} key={message.id}>
              {!mine && (
                sender?.avatar_url ? (
                  <Image className="chat-avatar" src={sender.avatar_url} alt="" width={34} height={34} unoptimized />
                ) : (
                  <span className="chat-avatar chat-avatar-emoji" aria-hidden="true">{sender?.avatar || "🎧"}</span>
                )
              )}
              <div className="chat-message-body">
                {!mine && <strong>{sender?.display_name || "Người tham gia"}</strong>}
                <p>{message.content}</p>
                <time dateTime={message.created_at}>{new Date(message.created_at).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}</time>
              </div>
            </article>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {error && <p className="chat-error" role="alert">{error}</p>}
      <form className="room-chat-form" onSubmit={handleSend}>
        <span className="chat-current-avatar" aria-hidden="true">{avatar}</span>
        <input
          aria-label="Nội dung tin nhắn"
          maxLength={500}
          onChange={(event) => setContent(event.target.value)}
          placeholder={`Nhắn với vai trò ${displayName}…`}
          value={content}
        />
        <button disabled={sending || !content.trim()} type="submit" aria-label="Gửi tin nhắn">↗</button>
      </form>
    </section>
  );
}
