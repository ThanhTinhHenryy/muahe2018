import type { Metadata } from "next";
import AdminDashboard from "./admin-dashboard";

export const metadata: Metadata = {
  title: "Quản trị — muahe2018",
  description: "Trang quản lý phòng live, người dùng và tin nhắn cho quản trị viên.",
};

export default function AdminPage() {
  return <AdminDashboard />;
}
