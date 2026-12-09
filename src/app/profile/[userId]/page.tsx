import ProfilePage from "./profile-page";

export const instant = false;

type ProfileRouteProps = {
  params: Promise<{ userId: string }>;
};

export default async function ProfileRoute({ params }: ProfileRouteProps) {
  const { userId } = await params;
  return <ProfilePage userId={userId} />;
}
