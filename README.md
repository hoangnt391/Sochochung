# Sổ Chợ Chung — Web + Android/iOS (online, database chung)

Source code: Next.js 16 + Expo React Native + TypeScript + Supabase PostgreSQL/Auth/Storage/Realtime. Mã nguồn nằm trên nhánh `dev/mobile-web-mvp`; không tự động merge vào `main`.

## Trạng thái cần hiểu rõ
- Mã Web/App đã dùng giao diện đăng nhập có xác thực Supabase và gọi API Supabase thật cho nhóm, kết bạn, bill, công nợ và thanh toán. **Không còn cửa vào bản demo nếu chưa có backend.**
- Bộ dữ liệu mẫu cũ đã được gỡ khỏi các màn hình chính. Dữ liệu thực nằm trong PostgreSQL khi Supabase được cấu hình.
- **Chưa có dự án Supabase và dịch vụ Web production đã được cấu hình cho repository này.** Nếu chưa cấu hình, các nút đăng ký/đăng nhập được khóa và APK production **không được phép build/phát hành**. Đây là chủ ý để tránh đưa ứng dụng giả hoạt động.
- Chức năng đọc chữ OCR từ ảnh hóa đơn và kiểm thử đăng nhập thực với SMTP/SMS chưa hoàn thiện (cần dịch vụ OCR và cấu hình của chủ dự án).

## Thiết lập Supabase thật (bắt buộc một lần)
1. Vào https://supabase.com/dashboard tạo **project mới** cho Sổ Chợ Chung.
2. Trong Supabase SQL Editor, thực thi các tập tin trong `supabase/migrations/` theo thứ tự tên:
   - `202612310001_core.sql`
   - `202612310002_realtime.sql`
   Các migration tạo bảng, RLS, RPC giao dịch, nhật ký, private Storage, bảng công nợ, realtime.
3. Authentication → Providers: bật Email, xác minh email. Cấu hình SMTP hợp lệ cho việc gửi email thật.
4. Authentication → URL Configuration: đặt **Site URL** thành domain Web đã deploy, thêm đúng redirect URL cho Web. Nếu dùng Phone OTP, cần bật nhà cung cấp SMS thật; không có thì dùng đăng ký/đăng nhập email.
5. Supabase → Project Connect/API: lấy **Project URL** và **Publishable Key** (chỉ dùng publishable/anon, KHÔNG dùng service_role hoặc secret key trong app).
6. Web: sao chép `apps/web/.env.example` thành `apps/web/.env.local`, điền URL/key như mẫu.
7. Android/iOS: dùng `apps/mobile/.env.example` thành `apps/mobile/.env`, điền URL/key và **build lại app**. Expo nhúng EXPO_PUBLIC_* vào bundle lúc build.
8. GitHub Settings → Secrets and variables → Actions → **Variables** tạo:
   - `SUPABASE_URL` = URL project thật
   - `SUPABASE_PUBLISHABLE_KEY` = Publishable Key project thật
   Workflow `Android APK Preview` chỉ build và upload APK khi hai biến được cung cấp.

*Không đưa mật khẩu, database URL, SMTP credentials, service_role key hay tệp .env thật lên GitHub public.* Chỉ publishable key được phép xuất hiện trong client; RLS chịu trách nhiệm kiểm soát dữ liệu.

## Chạy tại máy
Yêu cầu Node.js 22+ và mạng Internet để truy cập Supabase.
```bash
git clone https://github.com/hoangnt391/Sochochung.git
cd Sochochung
git checkout dev/mobile-web-mvp
npm install
npm test
npm run dev:web
# terminal khác:
npm run dev:mobile
```
Web: http://localhost:3000. Mobile: Expo Go phù hợp SDK 58 để chạy thử; Android APK được tạo qua GitHub Actions.

## Nghiệp vụ hiện có
- Đăng ký email/mật khẩu, xác minh email, đăng nhập SMS OTP khi cấu hình provider, ghi nhớ phiên đăng nhập; Android lưu token bằng Android Keystore/iOS Keychain.
- Tìm bạn qua email/SĐT **đã xác minh**, chỉ khi chủ tài khoản bật cho phép tìm kiếm. Gửi/nhận lời mời.
- Tạo nhóm, mời bạn đã kết bạn, xác nhận lời mời; nhóm có nhiều thành viên, trưởng nhóm.
- Nhập bill nhiều dòng, hỗ trợ tiền trước/sau tên món; người thêm bill là người ứng tiền; chọn độc lập người chia, chia dư chính xác 1đ.
- Cộng dồn công nợ mọi tháng/năm; xem số dư ròng; chốt kỳ không xóa nợ chưa trả.
- Thanh toán tiền mặt/chuyển khoản, cho phép thanh toán một phần; **chỉ đúng người nhận** mới xác nhận đã nhận; chống trừ tiền hai lần bằng RPC giao dịch và nhật ký.
- Lưu QR ngân hàng ở bucket private và hiển thị QR của người nhận có cùng nhóm; tải ảnh hóa đơn có quyền truy cập theo nhóm.
- Web responsive, Mobile giao diện riêng, cùng backend, cập nhật realtime + bổ sung đồng bộ lúc quay lại app.

## Tự động kiểm thử
- `npm test`: unit test logic tiền VNĐ, quyền, xác thực đầu vào.
- `Quality checks`: TypeScript Web/App + Next.js build.
- `PostgreSQL RLS Integration`: chạy migration trong PostgreSQL 16 và kiểm tra xác thực quyền nhóm, lời mời, bill, thanh toán đang chờ, trả một phần, chống xác nhận trùng, khóa kỳ.
- `Responsive E2E`: Playwright Chrome trên 320px, 390px, 768px, 1440px, kiểm tra form đăng nhập/đăng ký và **không lọt vào màn hình tài chính khi máy chủ chưa được cấu hình**.
- `Android APK Preview`: chỉ build APK ký để cài khi biến SUPABASE_URL/SUPABASE_PUBLISHABLE_KEY đã có và quy trình kiểm thử đạt.

## Giới hạn còn lại trước khi phát hành chính thức
Phải có Supabase project và domain Web thật để kiểm thử **E2E hai tài khoản trên hai thiết bị**, xác minh email/SMS, quét OCR ảnh hóa đơn; kiểm tra chính sách dữ liệu và chạy kiểm thử hiệu năng với nhiều nhóm. Kiểm thử SQL/local runner chưa thể thay thế kiểm thử trên Supabase đã deploy. Bản chưa cấu hình backend không phải bản phát hành thật.
