"use client";

import { useCallback, useMemo, useState, type ReactNode } from "react";
import AudioRoom from "./room/[roomId]/audio-room";
import { LiveRoomContext } from "./live-room-context";

export default function LiveRoomProvider({ children }: { children: ReactNode }) {
  const [roomId, setRoomId] = useState<string | null>(null);
  const [minimized, setMinimizedState] = useState(false);

  const activateRoom = useCallback((nextRoomId: string) => {
    setRoomId(nextRoomId);
    setMinimizedState(false);
  }, []);
  const setMinimized = useCallback((nextMinimized: boolean) => {
    setMinimizedState(nextMinimized);
  }, []);
  const clearRoom = useCallback(() => {
    setRoomId(null);
    setMinimizedState(false);
  }, []);
  const controls = useMemo(
    () => ({ roomId, minimized, activateRoom, setMinimized, clearRoom }),
    [roomId, minimized, activateRoom, setMinimized, clearRoom],
  );

  return (
    <LiveRoomContext.Provider value={controls}>
      {children}
      {roomId && (
        <div className={`persistent-live-room${minimized ? " is-minimized" : ""}`}>
          <AudioRoom roomId={roomId} />
        </div>
      )}
    </LiveRoomContext.Provider>
  );
}
