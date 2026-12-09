"use client";

import { createContext, useContext } from "react";

export type LiveRoomControls = {
  roomId: string | null;
  minimized: boolean;
  activateRoom: (roomId: string) => void;
  setMinimized: (minimized: boolean) => void;
  clearRoom: () => void;
};

export const LiveRoomContext = createContext<LiveRoomControls | null>(null);

export function useLiveRoomControls() {
  const context = useContext(LiveRoomContext);
  if (!context) {
    throw new Error("LiveRoomControls must be used inside LiveRoomProvider.");
  }
  return context;
}
