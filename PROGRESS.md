# PROGRESS

## Trạng thái hiện tại
- Giai đoạn đang làm: 6 - Chat realtime trong phòng
- Phần trăm hoàn thành ước lượng: 88%

## Đã hoàn thành
- [x] Khởi tạo Next.js App Router + TypeScript + Tailwind CSS + ESLint (package.json, src/app/)
- [x] Thêm mẫu biến môi trường và đảm bảo file môi trường thật được Git bỏ qua (.env.example, .gitignore)
- [x] Viết hướng dẫn cài đặt/chạy bằng tiếng Việt (README.md)
- [x] Đặt metadata tiếng Việt cho app (src/app/layout.tsx)
- [x] Thêm Supabase client phía trình duyệt dùng URL + anon key (src/lib/supabase/client.ts)
- [x] Làm form tên hiển thị, chọn emoji avatar và đăng nhập anonymous (src/app/profile-setup.tsx)
- [x] Thêm bảng hồ sơ và RLS để mỗi người chỉ truy cập hồ sơ của mình (supabase/schemas/02_profiles.sql)
- [x] Viết hướng dẫn tạo Supabase, bật Anonymous Auth và chạy schema (README.md)
- [x] Người dùng xác nhận đăng nhập thành công và hồ sơ hiển thị trên app.
- [x] Thêm bảng rooms, quyền RLS: đọc phòng live, chỉ host tạo/kết thúc phòng (supabase/schemas/03_rooms.sql)
- [x] Thêm sảnh tạo phòng, danh sách live và kết thúc phòng của host (src/app/room-lobby.tsx)
- [x] Hiển thị hồ sơ người dùng trong sảnh sau khi đăng nhập (src/app/profile-setup.tsx)
- [x] Cập nhật giao diện responsive và hướng dẫn schema (src/app/globals.css, README.md)
- [x] Người dùng xác nhận đã tạo được phòng trên Supabase.
- [x] Người dùng xác nhận các thao tác phòng đã hoạt động (phòng hiển thị và kết thúc được).

## Đang dở / lỗi đã biết
- [ ] Trang chủ đã redesign; đang chờ chạy thử giao diện mới trên desktop/mobile.
- [ ] Tài khoản email/mật khẩu đã thêm; đã thấy lỗi email rate limit và đang chờ người dùng đợi/thử lại hoặc tăng giới hạn Supabase.
- [ ] Chưa chạy supabase/schemas/04_media.sql để tạo bucket avatar/nền phòng.
- [ ] Chưa thử upload avatar hoặc ảnh nền thực tế.
- [ ] Chưa chạy supabase/schemas/06_chat.sql để tạo bảng chat/Realtime.
- [ ] Chưa thử gửi/nhận tin realtime bằng hai cửa sổ.
- [ ] Giai đoạn 5 xin mic vẫn để sau.
- [ ] Chat, reactions và quà ảo sẽ làm ở Giai đoạn 6.

## Bước tiếp theo
1. Chạy supabase/schemas/06_chat.sql trong Supabase SQL Editor để tạo bảng tin nhắn và bật Realtime publication.
2. Tải lại app, vào cùng một phòng bằng hai người dùng/cửa sổ và gửi tin.
3. Sau khi chat realtime chạy ổn, tiếp reactions/quà ảo hoặc Giai đoạn 5 xin mic theo thứ tự đã chốt.

## Quyết định đã chốt
- Dùng npm và thư mục src/ cho mã ứng dụng.
- Tên hiển thị của app là “muahe2018”, theo lựa chọn của người dùng.
- Đăng nhập demo dùng Supabase Anonymous Auth; hồ sơ hiển thị lưu ở bảng profiles.
- Avatar dùng bộ emoji dựng sẵn, không cần Storage/upload.
- Không thêm khóa bí mật thật vào repository; .env.example chỉ ghi tên biến.

## Cấu hình và lệnh cần nhớ
- Biến môi trường cần có về sau: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET
- Chạy local: npm run dev
- Kiểm tra: npm run lint; npm run build
- Deploy: Vercel (cấu hình biến môi trường tại Vercel khi đến giai đoạn deploy)

## Nhật ký
### 2026-12-05 (sửa schema chat realtime)
- SQL publication chat lỗi syntax ở `end;` dòng cuối; đã sửa thành `end if;` trong block PL/pgSQL rồi `end $$;`.
- Chạy lại toàn bộ supabase/schemas/06_chat.sql trong Supabase SQL Editor.

### 2026-12-05 (chat realtime)
- Thêm bảng room_messages, RLS gửi/đọc tin và Supabase Realtime publication trong supabase/schemas/06_chat.sql.
- Thêm RoomChat vào trang LiveKit với lịch sử 100 tin, subscription realtime, form gửi tin và cuộn tin mới.
- `npm run lint` và `npm run build` đều thành công; chờ chạy schema và thử hai cửa sổ.

### 2026-12-05 (upload avatar và nền live)
- Thêm schema media, hai bucket public avatars/room-covers và chính sách Storage theo owner/host.
- Thêm chọn/tải avatar trong form tài khoản và tải ảnh nền trong panel tạo phòng.
- Giới hạn ảnh JPG/PNG/WebP dưới 5MB.
- `npm run lint` và `npm run build` đều thành công; chờ chạy 04_media.sql và thử upload thật.

### 2026-12-05 (sửa thông báo lỗi tài khoản)
- Phân biệt email rate limit, Anonymous provider chưa bật, thiếu quyền RLS và xác nhận email.
- Bước hiện tại không sửa giới hạn; người dùng đợi hết cooldown hoặc dùng đăng nhập Anonymous.

### 2026-12-05 (redesign và tài khoản)
- Thiết kế lại trang chủ/sảnh live sáng ấm, thêm tìm kiếm, thẻ live, panel tạo phòng và bottom navigation mobile.
- Thêm tab đăng nhập/đăng ký bằng email-mật khẩu Supabase và nút chơi thử Anonymous.
- Lint và build production đều thành công sau thay đổi.
- Chưa làm upload avatar/nền live/chat; chờ xác nhận giao diện và luồng tài khoản mới.

### 2026-12-05 (hoàn tất Giai đoạn 4)
- Người dùng xác nhận đã nghe được audio LiveKit trong phòng.
- Chuyển sang Giai đoạn 5; chưa thao tác database hay LiveKit quyền mic cho phần xin lên mic.

### 2026-12-05 (sửa truy vấn phòng LiveKit)
- Phát hiện route token xác thực bằng access token nhưng truy vấn rooms không gửi bearer token sang Supabase.
- Đã dừng server dev cũ và khởi server mới trên cổng 3000 để tránh chạy bản cũ của route token.
- Dán Authorization bearer vào Supabase client server để RLS nhận đúng authenticated và người dùng tìm thấy phòng live.
- npm run lint và npm run build đều thành công sau sửa.

### 2026-12-05 (Giai đoạn 4 - token và phòng audio)
- Cài LiveKit server/client SDK và tạo route `/api/livekit/token` bằng secret chỉ nằm trên server.
- Route kiểm tra Supabase session, phòng đang live và cấp quyền phát micro chỉ cho host.
- Thêm trang `/room/[roomId]`, nút vào nghe, nút phát live và điều khiển micro của host.
- `npm run lint` và `npm run build` thành công; đang chờ kiểm tra kết nối audio hai thiết bị/trình duyệt.

### 2026-12-05 (hoàn tất Giai đoạn 3)
- Người dùng xác nhận đã tạo phòng; phòng xuất hiện trong danh sách và có thể kết thúc.
- Đánh dấu Giai đoạn 3 hoàn tất; bước tiếp theo là chuẩn bị LiveKit Cloud cho Giai đoạn 4.

### 2026-12-05 (xác nhận tạo phòng)
- Người dùng xác nhận đã tạo được phòng thành công trên Supabase.
- Cập nhật phần còn lại của Giai đoạn 3: kiểm tra phòng hiển thị và kết thúc phòng.

### 2026-12-05 (tách schema theo giai đoạn)
- Tách SQL gộp thành supabase/schemas/02_profiles.sql và supabase/schemas/03_rooms.sql để dễ chạy đúng phần.
- Cập nhật README ghi rõ từng file cần copy và thứ tự phụ thuộc.
- Đã xóa file schema gộp cũ để tránh nhầm lẫn; chạy Giai đoạn 3 thì dùng riêng 03_rooms.sql.

### 2026-12-05 (Giai đoạn 3 - đang làm)
- Người dùng xác nhận đăng nhập thành công; hồ sơ đã được lưu và hiện trên ứng dụng.
- Thêm bảng rooms, chính sách RLS, form tạo phòng, danh sách live và chức năng host kết thúc phòng.
- npm run lint và npm run build thành công.
- Chưa xác nhận thao tác tạo phòng thật; cần chạy supabase/schemas/03_rooms.sql trên Supabase trước khi thử.

### 2026-12-05 (sửa quyền Supabase)
- Điều tra lỗi Postgres 42501: role authenticated thiếu quyền SQL trên public.profiles; không phải lỗi bật Anonymous Auth.
- Thêm GRANT SELECT/INSERT/UPDATE cho authenticated; chính sách RLS tiếp tục giới hạn theo auth.uid().
- Các lệnh hồ sơ hiện nằm ở supabase/schemas/02_profiles.sql; người dùng đã chạy thành công.

### 2026-12-05 (Giai đoạn 2)
- Thêm form đăng nhập bằng tên + emoji avatar, tạo Anonymous Auth session và lưu hồ sơ.
- Thêm schema profiles với RLS; không dùng service-role key ở trình duyệt.
- Cập nhật README hướng dẫn tạo Supabase, bật Anonymous Sign-Ins và chạy schema.
- npm run lint và npm run build đều thành công; đã xem giao diện tại localhost:3000.
- Chưa xác thực với project thật vì người dùng chưa tạo Supabase; chờ cấu hình local để thử end-to-end.

### 2026-12-05 (cập nhật)
- Đọc lại PROGRESS.md và tiếp tục Giai đoạn 2 sau khi người dùng xác nhận.
- Thêm form đăng nhập bằng tên + emoji avatar, tạo Anonymous Auth session và lưu hồ sơ.
- Thêm schema profiles với RLS; không dùng service-role key ở trình duyệt.
- Chưa xác thực với project thật vì người dùng chưa tạo Supabase; chờ cấu hình local để thử end-to-end.

### 2026-12-05 (khởi tạo)
- Khởi tạo Next.js App Router, TypeScript, Tailwind CSS và ESLint.
- Thêm .env.example, giữ file .env.local bị Git bỏ qua.
- Thay hướng dẫn mặc định bằng hướng dẫn tiếng Việt và cập nhật metadata.
- Chưa kết nối dịch vụ bên ngoài; chờ người dùng chạy thử trước khi sang giai đoạn 2.