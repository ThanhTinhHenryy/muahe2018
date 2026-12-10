# muahe2018

Ứng dụng demo phòng live audio, xây dựng bằng Next.js App Router, TypeScript, Tailwind CSS và Supabase.

## Yêu cầu

- Node.js phiên bản LTS (khuyến nghị 20.9 trở lên)
- npm

## Cài đặt và chạy

1. Cài thư viện: `npm install`.
2. Tạo một project trên [Supabase](https://supabase.com/dashboard).
3. Trong Supabase, vào **Authentication → Sign In / Providers** và bật **Anonymous Sign-Ins**. Với đăng ký email/mật khẩu demo, vào **Authentication → Providers → Email** hoặc **Authentication → Sign In / Providers**, tắt **Confirm email** để tài khoản vào thẳng app.
4. Vào **Project Settings → API** để lấy Project URL và anon/public key.
5. Tạo file `.env.local` ở thư mục gốc từ `.env.example`, rồi điền `NEXT_PUBLIC_SUPABASE_URL` và `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
6. Chạy schema theo đúng giai đoạn, mỗi lần mở file tương ứng rồi copy toàn bộ vào **SQL Editor**:
	- Giai đoạn 2: `supabase/schemas/02_profiles.sql` — tạo bảng hồ sơ.
	- Giai đoạn 3: `supabase/schemas/03_rooms.sql` — tạo bảng phòng; chỉ chạy sau schema Giai đoạn 2.
	- Upload media: `supabase/schemas/04_media.sql` — thêm ảnh avatar/nền phòng và Storage bucket.
	- Chat phòng: `supabase/schemas/06_chat.sql` — tạo chat realtime; chạy sau schema Giai đoạn 2 và 3.
	- Tính năng phòng: `supabase/schemas/07_room_features.sql` — lượt thích, cấm chat, quản lý phòng và thông báo realtime; chạy sau các schema 02, 03, 04 và 06.
	- Trang cá nhân và quà ảo: `supabase/schemas/08_profiles_gifts.sql` — thêm bio, ID, ảnh bìa, follow/unfollow, bài đăng có ảnh, tim, bình luận, quà realtime và quyền đọc hồ sơ; chạy sau schema 02, 03, 04, 06 và 07.
	- Thông báo cá nhân: `supabase/schemas/09_profile_notifications.sql` — lưu thông báo follow, tim và bình luận; đồng thời giới hạn quà chỉ được gửi cho chủ phòng live. Chạy sau schema 08. Người đã cài 08 cần chạy thêm file 09 để cập nhật quyền quà.
	- Yêu cầu lên mic: `supabase/schemas/10_room_mic_requests.sql` — tạo hàng chờ để chủ live đồng ý hoặc từ chối yêu cầu. Chạy sau schema 09.
7. Chạy ứng dụng: `npm run dev`, rồi mở `http://localhost:3000`.

Không gửi khóa qua chat và không đưa `.env.local` lên Git. Chỉ dùng anon/publishable key ở trình duyệt; không đưa service-role key vào code client.

## Kiểm tra

- `npm run lint` — kiểm tra quy tắc code.
- `npm run build` — tạo bản build production.

## Cấu hình dịch vụ

Các tên biến được liệt kê trong `.env.example`. `SUPABASE_SERVICE_ROLE_KEY` và `LIVEKIT_API_SECRET` chỉ được dùng phía server; tuyệt đối không đổi thành biến `NEXT_PUBLIC_*`.

## Hiệu năng ảnh

Ảnh công khai trong Supabase Storage được tối ưu bằng `next/image` khi `NEXT_PUBLIC_SUPABASE_URL` dùng HTTPS. Các môi trường Supabase local dùng HTTP sẽ giữ chế độ tải ảnh trực tiếp để tương thích với địa chỉ nội bộ.

## Đăng nhập demo

Người dùng có thể đăng ký hoặc đăng nhập bằng email/mật khẩu. Hồ sơ tên hiển thị và avatar được lưu vào bảng `profiles`. Có thể giữ nút “Chơi thử không tài khoản” để tạo phiên Supabase Anonymous; phiên này sẽ mất khi đăng xuất hoặc xóa dữ liệu trình duyệt. Row Level Security giới hạn việc sửa hồ sơ vào chính chủ sở hữu; người dùng đã đăng nhập có thể xem hồ sơ công khai.

## Phòng live (Giai đoạn 3)

Người dùng đã đăng nhập có thể tạo phòng (tên và mô tả), xem danh sách phòng đang live và kết thúc phòng của mình. Thẻ live hiển thị lượt tim và số người tham gia lấy từ LiveKit. Danh sách làm mới mỗi 30 giây khi tab đang mở và tạm dừng khi chuyển sang tab khác.

## Audio LiveKit (Giai đoạn 4)

Sau khi đặt `LIVEKIT_URL`, `LIVEKIT_API_KEY` và `LIVEKIT_API_SECRET` trong `.env.local`, tải lại app và bấm `Phát live` nếu bạn là host hoặc `Vào nghe phòng` nếu là người nghe. Route `/api/livekit/token` xác thực session Supabase, kiểm tra phòng đang live và chỉ cấp quyền phát micro cho host. Chỉ giữ `LIVEKIT_API_SECRET` phía server; không thêm tiền tố `NEXT_PUBLIC_` cho secret.

## Quản lý phòng live

Người nghe có thể gửi yêu cầu lên mic; chủ live duyệt hoặc từ chối trong hàng chờ thành viên. Chủ phòng cũng có thể cấp hoặc thu quyền lên mic trực tiếp; người được cấp quyền tự bật/tắt micro. Chủ phòng có thể bổ nhiệm/gỡ quản lý trong danh sách thành viên. Chủ phòng và quản lý được cấm chat hoặc kick thành viên; không ai ngoài chủ phòng có thể cấm chat hay kick chủ phòng. Các thao tác được lưu thành thông báo realtime để mọi người trong phòng cùng thấy. Quà chỉ có trong live và người nghe chỉ có thể gửi quà cho chủ live. Cần chạy `supabase/schemas/07_room_features.sql`, `08_profiles_gifts.sql`, `09_profile_notifications.sql`, `10_room_mic_requests.sql` và cấu hình `SUPABASE_SERVICE_ROLE_KEY` cùng các biến LiveKit ở server.

Thông báo cá nhân realtime xuất hiện ở sảnh và thanh trên trang cá nhân khi có người theo dõi, thích bài viết hoặc bình luận bài viết của bạn. Mở chuông để xem, đánh dấu từng thông báo hoặc đánh dấu tất cả đã đọc.

Trong phòng live, dùng nút thu nhỏ để tiếp tục nghe khi quay về sảnh hoặc mở trang cá nhân/tìm kiếm; mini-player có nút quay lại live và rời phòng. Trang `/admin` hỗ trợ tìm tài khoản, mở hồ sơ, đổi tên, khóa/mở khóa và xóa account; cần cấu hình `SUPABASE_SERVICE_ROLE_KEY`.

## Cấu trúc chính

- `src/app/` — trang và layout của Next.js App Router.
- `public/` — tài nguyên tĩnh.
- `src/lib/supabase/client.ts` — khởi tạo Supabase client phía trình duyệt bằng public key.
- `src/app/profile-setup.tsx` — đăng ký/đăng nhập email-mật khẩu, anonymous demo và chọn emoji avatar.
- `src/app/room-lobby.tsx` — tạo phòng và xem danh sách phòng live.
- `src/app/api/livekit/token/route.ts` — xác thực người dùng và tạo LiveKit access token phía server.
- `src/app/api/livekit/room-stats/route.ts` — xác thực người dùng và lấy số người trong các live room từ LiveKit.
- `src/components/notifications-center.tsx` — chuông thông báo cá nhân realtime.
- `src/app/room/[roomId]/` — giao diện phòng audio, host điều khiển quyền lên mic và người nghe tự bật/tắt mic khi được cấp quyền.
- `supabase/schemas/02_profiles.sql` — SQL của Giai đoạn 2 (hồ sơ).
- `supabase/schemas/03_rooms.sql` — SQL của Giai đoạn 3 (phòng; phụ thuộc Giai đoạn 2).
- `supabase/schemas/04_media.sql` — SQL upload avatar và ảnh nền; giới hạn ảnh 5MB, JPG/PNG/WebP.
- `supabase/schemas/06_chat.sql` — SQL chat realtime trong phòng.
- `supabase/schemas/09_profile_notifications.sql` — SQL thông báo cá nhân và giới hạn quà cho chủ live.
- `.env.example` — danh sách tên biến môi trường mẫu, không chứa giá trị khóa.
