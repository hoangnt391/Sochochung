# Sổ Chợ Chung

Ứng dụng quản lý đi chợ và công nợ nhóm trên **Web + Android/iOS**.

> Trạng thái: đang phát triển. Chưa có hệ thống đăng nhập, đồng bộ hoặc thanh toán hoạt động thực tế.

## Công nghệ chốt
- TypeScript dùng chung quy tắc nghiệp vụ
- Next.js + React cho Web responsive
- React Native + Expo cho Android/iOS
- Supabase Auth/Storage/Realtime + PostgreSQL; phân quyền trên máy chủ
- Kiểm thử tự động trước khi merge và sau mỗi push

## Nghiệp vụ bắt buộc
1. Mỗi ngày nhiều bill, mỗi bill nhiều món và ghi chú; nhập nhanh nhiều dòng như `60k chả\n35k trứng` hoặc chụp hóa đơn (OCR phải kiểm tra trước khi lưu).
2. Tài khoản **tạo bill = người đã ứng toàn bộ tiền**; danh sách người chịu tiền là checkbox độc lập và có thể không có người mua.
3. Tổng bill chia đều cho người được chọn; xử lý số dư lẻ theo VNĐ nguyên.
4. Công nợ bù trừ xuyên ngày, tháng và năm. Lọc kỳ báo cáo không tự xóa công nợ.
5. Thanh toán chuyển khoản / tiền mặt (toàn phần hoặc một phần), chỉ khấu trừ khi **người nhận** xác nhận; mã giao dịch không được ghi hai lần.
6. Thành viên được tạo và xem bill; chỉ trưởng nhóm sửa/xóa bill đã lưu và chốt sổ; mọi thay đổi có nhật ký.
7. Kết bạn bằng email/điện thoại đã xác minh (có quyền riêng tư), nhiều nhóm; QR ngân hàng người nhận được hiển thị ở màn hình chuyển khoản.
8. Hai ứng dụng dùng chung tài khoản/dữ liệu, đồng bộ khi có mạng và có xử lý lỗi/kết nối lại.

## Hướng dẫn dự án
Mã nguồn nền tảng và các bài kiểm thử nằm trên nhánh phát triển để duyệt và gộp vào `main`. Không commit `.env`, khóa dịch vụ, chứng từ thật hoặc dữ liệu cá nhân.

Các thư mục (khi hoàn chỉnh): `apps/web`, `apps/mobile`, `packages/core`, `supabase/migrations`, `tests`.

## Kiểm thử
Các bài kiểm thử nghiệp vụ độc lập được chạy trong GitHub Actions sau mỗi pull request / push; mở rộng thêm E2E Web, kiểm tra responsive và kiểm thử quyền truy cập khi phần giao diện/backend được triển khai.
