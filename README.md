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
	- Trang cá nhân, theo dõi, bài đăng và quà ảo: `supabase/schemas/08_profiles_gifts.sql` — thêm bio, ID, ảnh bìa, follow/unfollow, bài đăng có ảnh, tim, bình luận, quà realtime và quyền tìm/đọc hồ sơ của người dùng đã đăng nhập; chạy sau schema 02, 03, 04, 06 và 07. Chạy lại file này nếu ô tìm kiếm chỉ thấy tài khoản của mình.
7. Chạy ứng dụng: `npm run dev`, rồi mở `http://localhost:3000`.

Không gửi khóa qua chat và không đưa `.env.local` lên Git. Chỉ dùng anon/publishable key ở trình duyệt; không đưa service-role key vào code client.

## Kiểm tra

- `npm run lint` — kiểm tra quy tắc code.
- `npm run build` — tạo bản build production.

## Cấu hình dịch vụ

Các tên biến được liệt kê trong `.env.example`. `SUPABASE_SERVICE_ROLE_KEY` và `LIVEKIT_API_SECRET` chỉ được dùng phía server; tuyệt đối không đổi thành biến `NEXT_PUBLIC_*`.

## Đăng nhập demo

Người dùng có thể đăng ký hoặc đăng nhập bằng email/mật khẩu. Hồ sơ tên hiển thị và avatar được lưu vào bảng `profiles`. Có thể giữ nút “Chơi thử không tài khoản” để tạo phiên Supabase Anonymous; phiên này sẽ mất khi đăng xuất hoặc xóa dữ liệu trình duyệt. Row Level Security chỉ cho phép người dùng đọc hoặc sửa hồ sơ của chính mình.

## Phòng live (Giai đoạn 3)

Người dùng đã đăng nhập có thể tạo phòng (tên và mô tả), xem danh sách phòng đang live và kết thúc phòng của mình. Danh sách tự làm mới mỗi 15 giây. RLS chỉ cho phép chủ phòng tạo hoặc kết thúc phòng.

## Audio LiveKit (Giai đoạn 4)

Sau khi đặt `LIVEKIT_URL`, `LIVEKIT_API_KEY` và `LIVEKIT_API_SECRET` trong `.env.local`, tải lại app và bấm `Phát live` nếu bạn là host hoặc `Vào nghe phòng` nếu là người nghe. Route `/api/livekit/token` xác thực session Supabase, kiểm tra phòng đang live và chỉ cấp quyền phát micro cho host. Chỉ giữ `LIVEKIT_API_SECRET` phía server; không thêm tiền tố `NEXT_PUBLIC_` cho secret.

## Quản lý phòng live

Chủ phòng có thể bổ nhiệm/gỡ quản lý trong danh sách thành viên. Chủ phòng và quản lý được cấm chat hoặc kick thành viên; không ai ngoài chủ phòng có thể cấm chat hay kick chủ phòng. Các thao tác được lưu thành thông báo realtime để mọi người trong phòng cùng thấy. Cần chạy `supabase/schemas/07_room_features.sql` và cấu hình `SUPABASE_SERVICE_ROLE_KEY` cùng các biến LiveKit ở server.

Trong phòng live, dùng nút thu nhỏ để tiếp tục nghe khi quay về sảnh hoặc mở trang cá nhân/tìm kiếm; mini-player có nút quay lại live và rời phòng. Trang `/admin` hỗ trợ tìm tài khoản, mở hồ sơ, đổi tên, khóa/mở khóa và xóa account; cần cấu hình `SUPABASE_SERVICE_ROLE_KEY`.

## Cấu trúc chính

- `src/app/` — trang và layout của Next.js App Router.
- `public/` — tài nguyên tĩnh.
- `src/lib/supabase/client.ts` — khởi tạo Supabase client phía trình duyệt bằng public key.
- `src/app/profile-setup.tsx` — đăng ký/đăng nhập email-mật khẩu, anonymous demo và chọn emoji avatar.
- `src/app/room-lobby.tsx` — tạo phòng và xem danh sách phòng live.
- `src/app/api/livekit/token/route.ts` — xác thực người dùng và tạo LiveKit access token phía server.
- `src/app/room/[roomId]/` — giao diện phòng audio, bật micro cho host và chỉ nghe cho listener.
- `supabase/schemas/02_profiles.sql` — SQL của Giai đoạn 2 (hồ sơ).
- `supabase/schemas/03_rooms.sql` — SQL của Giai đoạn 3 (phòng; phụ thuộc Giai đoạn 2).
- `supabase/schemas/04_media.sql` — SQL upload avatar và ảnh nền; giới hạn ảnh 5MB, JPG/PNG/WebP.
- `supabase/schemas/06_chat.sql` — SQL chat realtime trong phòng.
- `.env.example` — danh sách tên biến môi trường mẫu, không chứa giá trị khóa.
