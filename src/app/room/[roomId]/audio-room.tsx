"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  LiveKitRoom,
  RoomAudioRenderer,
  StartAudio,
  TrackToggle,
  useParticipants,
} from "@livekit/components-react";
import "@livekit/components-styles";
import { Track } from "livekit-client";
import { getSupabaseClient } from "@/lib/supabase/client";
import RoomChat from "./room-chat";

type AudioRoomProps = {
  roomId: string;
};

function RoomControls({ isHost, displayName }: { isHost: boolean; displayName: string }) {
  const participants = useParticipants();

  return (
    <div className="audio-room-controls">
      <div className="participant-strip">
        <p className="participant-title">Đang trong phòng · {participants.length}</p>
        <div className="participant-avatars">
          {participants.slice(0, 8).map((participant) => {
            let metadata: { avatar?: string; isHost?: boolean } = {};
            try {
              metadata = participant.metadata ? JSON.parse(participant.metadata) : {};
            } catch {
              metadata = {};
            }
            return (
              <div className="participant-avatar-wrap" key={participant.identity} title={participant.name || participant.identity}>
                <span className="participant-avatar" aria-hidden="true">{metadata.avatar || "🎧"}</span>
                {metadata.isHost && <span className="participant-host">HOST</span>}
              </div>
            );
          })}
        </div>
      </div>
      {isHost ? (
        <div className="mic-control">
          <TrackToggle
            className="mic-button"
            source={Track.Source.Microphone}
            showIcon
          />
          <p>Bật/tắt micro của bạn</p>
        </div>
      ) : (
        <div className="listener-control">
          <span aria-hidden="true">🎧</span>
          <p>Chế độ người nghe · bạn không thể phát mic</p>
        </div>
      )}
      <p className="audio-display-name">Đang vào bằng tên {displayName}</p>
    </div>
  );
}

export default function AudioRoom({ roomId }: AudioRoomProps) {
  const [token, setToken] = useState("");
  const [liveKitUrl, setLiveKitUrl] = useState("");
  const [roomName, setRoomName] = useState("Phòng live");
  const [isHost, setIsHost] = useState(false);
  const [displayName, setDisplayName] = useState("Người nghe");
  const [avatar, setAvatar] = useState("🎧");
  const [userId, setUserId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function connect() {
      const supabase = getSupabaseClient();
      if (!supabase) {
        setError("Thiếu cấu hình Supabase.");
        setLoading(false);
        return;
      }

      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      const session = sessionData.session;
      if (sessionError || !session) {
        setError("Bạn cần đăng nhập trước khi vào phòng.");
        setLoading(false);
        return;
      }

      setUserId(session.user.id);
      const { data: profile } = await supabase
        .from("profiles")
        .select("display_name, avatar")
        .eq("id", session.user.id)
        .maybeSingle();
      if (profile?.display_name) setDisplayName(profile.display_name);
      if (profile?.avatar) setAvatar(profile.avatar);

      const response = await fetch("/api/livekit/token", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ roomId }),
      });
      const data = await response.json() as {
        token?: string;
        liveKitUrl?: string;
        roomName?: string;
        isHost?: boolean;
        error?: string;
      };

      if (!active) return;
      if (!response.ok || !data.token || !data.liveKitUrl) {
        setError(data.error || "Không thể kết nối phòng audio.");
        setLoading(false);
        return;
      }

      setToken(data.token);
      setLiveKitUrl(data.liveKitUrl);
      setRoomName(data.roomName || "Phòng live");
      setIsHost(Boolean(data.isHost));
      setLoading(false);
    }

    void connect();
    return () => {
      active = false;
    };
  }, [roomId]);

  if (loading) {
    return <main className="audio-room-page"><p className="muted">Đang kết nối phòng live…</p></main>;
  }

  if (error) {
    return (
      <main className="audio-room-page">
        <section className="audio-room-card">
          <p className="error-message" role="alert">{error}</p>
          <Link className="audio-back-link" href="/">← Quay về danh sách phòng</Link>
        </section>
      </main>
    );
  }

  return (
    <LiveKitRoom
      audio={isHost}
      onDisconnected={() => setError("Đã ngắt kết nối khỏi phòng live.")}
      serverUrl={liveKitUrl}
      token={token}
      video={false}
      data-lk-theme="default"
    >
      <main className="audio-room-page">
        <section className="audio-room-card">
          <header className="audio-room-header">
            <div>
              <p className="room-live-badge"><span aria-hidden="true" className="live-dot" />LIVE AUDIO</p>
              <h1>{roomName}</h1>
            </div>
            <Link className="audio-back-button" href="/" aria-label="Thoát phòng">×</Link>
          </header>
          <div className="audio-room-layout">
            <div>
              <RoomControls isHost={isHost} displayName={displayName} />
              <RoomAudioRenderer />
            </div>
            {userId && (
              <RoomChat
                roomId={roomId}
                userId={userId}
                displayName={displayName}
                avatar={avatar}
              />
            )}
          </div>
          <StartAudio label="Bật âm thanh phòng" />
        </section>
      </main>
    </LiveKitRoom>
  );
}
