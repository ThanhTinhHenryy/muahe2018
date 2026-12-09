"use client";

import { useEffect } from "react";
import { useLiveRoomControls } from "@/app/live-room-context";

export default function RoomEntry({ roomId }: { roomId: string }) {
  const { activateRoom } = useLiveRoomControls();

  useEffect(() => {
    activateRoom(roomId);
  }, [activateRoom, roomId]);

  return null;
}
