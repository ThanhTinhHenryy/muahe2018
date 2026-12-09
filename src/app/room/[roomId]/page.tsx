import RoomEntry from "./room-entry";

export const instant = false;

type RoomPageProps = {
  params: Promise<{ roomId: string }>;
};

export default async function RoomPage({ params }: RoomPageProps) {
  const { roomId } = await params;
  return <RoomEntry roomId={roomId} />;
}
