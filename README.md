# Sổ Chợ Chung — Web + Android/iOS (online, database chung)

Source code: Next.js 16 + Expo React Native + TypeScript + Supabase PostgreSQL/Auth/Storage/Realtime. Mã nguồn nằm trên nhánh `dev/mobile-web-mvp`; không tự động merge vào `main`.

## Trạng thái cần hiểu rõ
- Mã Web/App đã dùng giao diện đăng nhập có xác thực Supabase và gọi API Supabase thật cho nhóm, kết bạn, bill, công nợ và thanh toán. **Không còn cửa vào bản demo nếu chưa có backend.**
- Bộ dữ liệu mẫu cũ đã được gỡ khỏi các màn hình chính. Dữ liệu thực nằm trong PostgreSQL khi Supabase được cấu hình.
- **Supabase project đã được tạo: `tpjdecdtfuiinbpvmpno`.** Project URL và publishable key có trong các file `.env.example`; tuy nhiên **chưa xác nhận đã chạy migrations trên database thật**, chưa cấu hình host Web production hay bộ ký APK. Nếu chưa cấu hình backend tại runtime, các nút đăng ký/đăng nhập được khóa. Không phát hành APK khi backend chưa hoạt động.
- OCR hóa đơn đã được tích hợp vào màn hình tạo bill: Android/iOS nhận dạng chữ trên thiết bị qua ML Kit/Vision; Web nhận dạng trong trình duyệt qua Tesseract.js. Ảnh hóa đơn mới không được upload lên Supabase, chỉ lưu các dòng món/giá sau khi người dùng kiểm tra và bấm lưu. Chưa hoàn tất kiểm thử camera thực trên APK và hai tài khoản xác minh SMS/SMTP.

## Thiết lập Supabase thật (bắt buộc một lần)
1. Sử dụng Supabase project hiện có `tpjdecdtfuiinbpvmpno`, **không tạo project mới**.
2. Với database mới và trống, trong Supabase SQL Editor chạy **một lần** toàn bộ file `supabase/setup_new_project.sql` (đã được người dùng báo là chạy xong, và CI live xác nhận 13 bảng private có phản hồi). File này chứa đủ 4 migration theo đúng thứ tự và nằm trong một transaction để tự rollback nếu lỗi. Nếu database đã chạy một phần thì không dùng file này: quản lý các file riêng trong `supabase/migrations/` bằng Supabase CLI và kiểm tra trạng thái migration trước.
   Các migration tạo bảng, RLS, RPC giao dịch, nhật ký, private Storage, bảng công nợ, realtime và kiểm tra bằng chứng chuyển khoản.
3. Authentication → Providers: bật Email, xác minh email. Cấu hình SMTP hợp lệ cho việc gửi email thật.
4. Authentication → URL Configuration: đặt **Site URL** thành domain Web đã deploy, thêm đúng redirect URL cho Web. Nếu dùng Phone OTP, cần bật nhà cung cấp SMS thật; không có thì dùng đăng ký/đăng nhập email.
5. Supabase → Project Connect/API: lấy **Project URL** và **Publishable Key** (chỉ dùng publishable/anon, KHÔNG dùng service_role hoặc secret key trong app).
6. Web: sao chép `apps/web/.env.example` thành `apps/web/.env.local`, điền URL/key như mẫu.
7. Android/iOS: dùng `apps/mobile/.env.example` thành `apps/mobile/.env`, điền URL/key và **build lại app**. Expo nhúng EXPO_PUBLIC_* vào bundle lúc build.
8. GitHub Settings → Secrets and variables → Actions → **Variables** tạo:
   - `SUPABASE_URL` = URL project thật
   - `SUPABASE_PUBLISHABLE_KEY` = Publishable Key project thật
   Workflow `Android Release APK` được chạy **thủ công sau khi AutoTest xanh** và chỉ upload APK khi hai biến được cung cấp cùng bộ khóa ký ổn định.

*Không đưa mật khẩu, database URL, SMTP credentials, service_role key hay tệp .env thật lên GitHub public.* Chỉ publishable key được phép xuất hiện trong client; RLS chịu trách nhiệm kiểm soát dữ liệu.


## Ký APK để các bản cập nhật cài đè được lên nhau
GitHub Actions Secrets bắt buộc cho phát hành Android:
- `ANDROID_KEYSTORE_BASE64`: bản mã Base64 của keystore .jks **do chủ sở hữu giữ kín**
- `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`: thông tin mật của chính keystore đó

Tạo keystore một lần duy nhất trên máy bảo mật bằng `keytool -genkeypair -keystore sochochung-release.jks -alias sochochung -keyalg RSA -keysize 3072 -validity 10000`. Mã hóa Base64 file keystore để điền vào GitHub Secrets (không gửi file/chuỗi mật vào chat, không commit lên GitHub). Sao lưu .jks và mật khẩu ở nơi riêng an toàn. Nếu mất khóa sẽ không cập nhật cài đè được trên bản đã ký bằng khóa cũ. Khi phát hành bản mới, tăng `android.versionCode` trong `apps/mobile/app.json` rồi build lại với **cùng** signing key.

Gói ứng dụng thật dùng `vn.sochochung.app`, tách biệt `vn.sochochung.preview` của bản demo cũ.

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
- **Quét trực tiếp bằng camera:** nút 'Chụp hóa đơn' trên Android/iOS xin quyền camera khi bấm, OCR hoàn toàn trên thiết bị, xóa ảnh chụp khỏi cache ứng dụng sau quét (best effort), không upload/lưu ảnh hóa đơn mới. Web dùng camera sau của điện thoại hoặc file input và OCR trong trình duyệt. Người dùng kiểm tra/sửa chữ và giá trước khi lưu. Lưu ý ứng dụng không quản lý bản sao do ứng dụng camera/OS tự tạo ở bên ngoài app.
- **Tải theo trang** 40 hóa đơn và lọc ngày/tháng ngay tại Supabase, tránh lấy toàn bộ lịch sử; realtime gom các sự kiện trước khi tải lại và giảm tần suất polling. Công nợ tính trên toàn bộ lịch sử qua RPC nhóm.
- Cộng dồn công nợ mọi tháng/năm; xem số dư ròng; chốt kỳ không xóa nợ chưa trả.
- Thanh toán tiền mặt/chuyển khoản, cho phép thanh toán một phần; **chỉ đúng người nhận** mới xác nhận đã nhận; chống trừ tiền hai lần bằng RPC giao dịch và nhật ký.
- Lưu QR ngân hàng ở bucket private và hiển thị QR của người nhận có cùng nhóm; tải ảnh hóa đơn có quyền truy cập theo nhóm.
- Web responsive, Mobile giao diện riêng, cùng backend, cập nhật realtime + bổ sung đồng bộ lúc quay lại app.

## Tự động kiểm thử
- `npm test`: unit test logic tiền VNĐ, quyền, xác thực đầu vào.
- `Quality checks`: TypeScript Web/App + Next.js build.
- `PostgreSQL RLS Integration`: chạy migration trong PostgreSQL 16 và kiểm tra xác thực quyền nhóm, lời mời, bill, thanh toán đang chờ, trả một phần, chống xác nhận trùng, khóa kỳ.
- `Responsive E2E`: Playwright Chrome trên 320px, 390px, 768px, 1440px, kiểm tra form đăng nhập/đăng ký và **không lọt vào màn hình tài chính khi máy chủ chưa được cấu hình**.
- `Android Release APK`: nhấn Run workflow khi đã cấu hình URL/key Supabase, cơ sở dữ liệu thật, máy chủ email/SMS và bộ signing key ổn định; CI chạy thêm unit/type/build trước khi biên dịch APK. Không tự tạo khóa ký mới theo từng lần build.

## Giới hạn còn lại trước khi phát hành chính thức
Phải có Supabase project và domain Web thật để kiểm thử **E2E hai tài khoản trên hai thiết bị**, xác minh email/SMS, quét OCR ảnh hóa đơn trên thiết bị vật lý; kiểm tra chính sách dữ liệu và chạy kiểm thử hiệu năng với nhiều nhóm. Kiểm thử SQL/local runner chưa thể thay thế kiểm thử trên Supabase đã deploy. Bản chưa cấu hình backend không phải bản phát hành thật.

## Quyền riêng tư và gói miễn phí
- **Ảnh quét hóa đơn mới:** không lưu lên Supabase Storage, không gửi đến máy chủ OCR; Android/iOS xử lý cục bộ và cố xóa file cache bằng File.delete() trong `finally`; Web dùng Tesseract.js trong trình duyệt (tải mô hình OCR nhưng không upload ảnh). Chỉ sau khi chủ tài khoản nhấn Lưu mới ghi tên món, giá, tổng và chia tiền lên database.
- **Ảnh QR ngân hàng và chứng từ chuyển khoản:** vẫn lưu **riêng tư** trong Supabase Storage theo chủ sở hữu/nhóm vì đây là dữ liệu cần xem lại; khác với ảnh quét hóa đơn. Nếu muốn bỏ lưu chứng từ chuyển khoản, cần thay đổi nghiệp vụ xác nhận thanh toán.
- **Màn hình hóa đơn:** chỉ tải 40 bill mỗi trang; không đưa 500 hoặc nhiều nghìn bill xuống RAM cùng lúc. Các chỉ số chi tiêu trên giao diện tương ứng trang đang hiển thị, không đại diện tổng lịch sử; số dư nợ do `group_balances` tính toàn kỳ. Cần truy vấn tổng hợp riêng nếu muốn thống kê chi toàn kỳ.
- **Còn phải kiểm chứng:** hiệu năng khi có hàng nghìn bill và nhiều phiên đăng nhập; giải phóng ảnh cache ngoài ứng dụng phụ thuộc chính sách hệ điều hành.
