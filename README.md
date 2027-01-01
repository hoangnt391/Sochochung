# Sổ Chợ Chung — một người quản lý Web + Android

Mã nguồn chính thức của bản thử nghiệm trên nhánh **dev/mobile-web-mvp**; nhánh \`main\` không được thay đổi.
- Web: https://hoangnt391.github.io/Sochochung/
- Android: GitHub Actions → **Android QA APK (real backend)**.
- Backend: Supabase \`tpjdecdtfuiinbpvmpno\`; đăng nhập một tài khoản bằng email/mật khẩu, mọi thành viên chỉ là tên ảo.

## Trước khi dùng chế độ mới: một lần nâng cấp Supabase
Dự án Supabase đã chạy SQL 001–004. **Không chạy lại \`setup_new_project.sql\`** trên dự án hiện có.

1. Vào Supabase SQL Editor ở \`https://supabase.com/dashboard/project/tpjdecdtfuiinbpvmpno/sql/new\`.
2. Sao chép toàn bộ file **\`supabase/migrations/202612310005_solo_owner.sql\`** rồi chạy **Run** một lần.
3. File sẽ thêm các bảng \`solo_*\`, phân quyền theo tài khoản chủ và tự sao chép các nhóm, thành viên, hóa đơn chưa xóa, khoản thanh toán đã xác nhận từ sơ đồ cũ. **Không xóa dữ liệu cũ.** Các thanh toán cũ đang chờ xác nhận không được sao chép.
4. Mở Web hoặc APK mới rồi đăng nhập tài khoản chủ. Các thành viên khác không cần tài khoản. Nếu Web hiện lỗi \`solo_groups\` hoặc \`schema cache\`, SQL 005 chưa được áp dụng.

Bộ kiểm tra triển khai \`scripts/verify-supabase-live.mjs\` sẽ chặn bản build mới nếu 7 bảng solo chưa hoạt động, tránh phát hành Web/APK hỏng.

## Giảm bước xác minh
**Không cần xác minh số điện thoại, email, hay mời tham gia cho các thành viên nhóm**, vì họ không đăng nhập. Chỉ chủ quản lý cần một tài khoản Supabase Auth có mật khẩu để bảo vệ dữ liệu trên Web công khai.

Nếu chủ ứng dụng muốn đăng ký mà không cần email xác minh:
- Supabase → Authentication → Providers → Email: tắt **Confirm email** (tên hiển thị có thể thay đổi theo giao diện). Chỉ làm nếu chủ chấp nhận giảm mức bảo vệ khi đăng ký.
- Tạo và đăng nhập tài khoản chủ **một lần**.
- Supabase → Authentication → Settings / Signups: tắt **Allow new users to sign up** sau khi tạo xong tài khoản chủ. Như vậy người ngoài không tự đăng ký được.
- **Không xóa phần đăng nhập** hoặc tắt RLS. Web được chia sẻ công khai nhưng dữ liệu thu chi phải được bảo vệ.

Thao tác trên dashboard Supabase yêu cầu quyền quản trị tài khoản, không thực hiện được bằng Publishable Key. Không gửi bất kỳ mật khẩu hoặc service_role key nào qua chat.

## Công thức tính
- Mỗi đơn: chọn **người ứng tiền** và những người chịu tiền; chia đều, phần dư phân bổ theo danh sách, không làm mất một đồng.
- Số dư từng người = **tiền đã ứng − phần chịu chi + tiền đã trả − tiền đã nhận**.
- Âm là còn nợ; dương là chờ nhận. Chỉ chủ tài khoản ghi nhận khoản trả (tiền mặt/chuyển khoản), người trả và người nhận; tiền thực trả chỉ được trừ khi khoản nợ và khoản phải nhận khớp.
- Trả một phần không xóa dư nợ. Ví dụ nợ 100.000đ, trả 40.000đ → còn nợ 60.000đ qua mọi kỳ.
- Chọn **bắt đầu / kết thúc** của một kỳ lương bất kỳ, kể cả đi qua đầu tháng/năm. Hiển thị **đầu kỳ, phát sinh ròng, cuối kỳ** cho từng thành viên.
- Chốt kỳ sẽ khóa cập nhật/xóa hóa đơn và ghi thanh toán thuộc hoặc trước ngày đã chốt; không đặt số dư về 0. Kỳ tiếp theo tự mang số dư cũ sang.
- Hóa đơn lọc từ/đến ngày, phân trang 40 đơn; lịch sử vẫn được lưu, công nợ tính toàn bộ các đơn.
- Xóa nhóm là **ẩn an toàn** (\`deleted_at\`), không xóa vĩnh viễn dữ liệu tài chính nhằm tránh thao tác nhầm.
- Nhóm lịch sử từ chế độ nhiều tài khoản được sao chép vào bảng solo nếu tồn tại tại thời điểm chạy migration 005; sau đó giao diện mới dùng bảng solo, không ghi song song dữ liệu cũ.

## Ảnh hóa đơn và dung lượng miễn phí
- Bấm chụp hóa đơn ngay từ Web/Android, app xin quyền camera khi cần.
- OCR trên thiết bị: Android qua \`expo-text-extractor\`; Web dùng \`tesseract.js\`.
- Ảnh hóa đơn mới **không được upload** lên Supabase Storage. Android cố xóa tệp chụp tạm sau khi nhận chữ (tùy hệ điều hành). Chỉ lưu tên món và giá tiền **sau khi chủ kiểm tra, nhấn Lưu**.
- Không bắt các thành viên mở Web/Android, nên giảm lưu lượng đăng nhập, đồng bộ và lượng dữ liệu. Không tự động tải lại mỗi 30 giây, nhưng có nút Cập nhật và tải lại khi mở app Android.

## Kiểm thử, phát hành và an toàn
- \`npm test\`: quy tắc tiền và ngày lương.
- \`Quality checks\`: kiểm tra TypeScript Web/Android và build Web.
- \`PostgreSQL RLS Integration\`: kiểm thử migrate, owner-only RLS, chia tiền lẻ, trả một phần, chuyển nợ sang kỳ sau và khóa kỳ đã chốt.
- \`Responsive E2E\`: màn hình chưa kết nối, form auth, tràn giao diện.
- \`Supabase Live Backend\`: xác minh có schema thật, không làm lộ dữ liệu cho chưa đăng nhập.
- \`Web static site (GitHub Pages)\`: build triển khai Web miễn phí. Trước khi publish cần có schema solo.
- \`Android QA APK (real backend)\`: build APK tự cài có ký QA, kết nối Supabase thật. QA không thay thế bản production ký keystore cố định. Để phát hành APK update cài đè, giữ nguyên khóa ký \`ANDROID_KEYSTORE_*\` trong GitHub Secrets và tăng \`android.versionCode\`.
- Tính năng camera/OCR cần thử trực tiếp trên điện thoại trước khi công bố rộng rãi.

Đừng commit service_role key, mật khẩu email, database password hoặc file signing key lên repository. Public Supabase publishable key chỉ an toàn khi RLS được cấu hình đúng.
