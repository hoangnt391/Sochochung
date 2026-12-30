# Sổ Chợ Chung — Web + Mobile

> **Bản kiểm thử 0.1 (MVP demo), KHÔNG PHẢI sản phẩm hoàn chỉnh.**
> Hai giao diện hiện hoạt động ở **chế độ dữ liệu mẫu lưu cục bộ trên từng thiết bị**; chưa có đăng nhập thật, đồng bộ Web/App, OCR thực tế, gửi tiền ngân hàng hay backend Supabase.

## Đã có gì?
- `apps/web`: Next.js responsive, màn hình trang chủ, danh sách bill, nhập nhanh nhiều dòng, tích người chia, công nợ, trả tiền, xác nhận và giao diện QR ngân hàng.
- `apps/mobile`: Expo React Native chạy Android/iOS, các luồng tương tự Web và lưu dữ liệu demo bằng AsyncStorage.
- `packages/core`: TypeScript dùng chung, tính tiền nguyên VNĐ, xử lý dòng `60k trả`, `35k trứng`, nhóm món có giá chung, chia đều có phần dư, bù trừ nhiều tháng, quyền trưởng nhóm và xác nhận thanh toán của bên nhận.
- `packages/core/test`: unit tests kiểm tra phép tính và phân quyền.
- `.github/workflows`: chất lượng mã, kiểm tra responsive trên 320/390/768/1440px bằng Playwright và build thử APK Android trên GitHub Actions.

## Chạy Web trên máy tính
Yêu cầu Node.js 22+.

```bash
git clone https://github.com/hoangnt391/Sochochung.git
cd Sochochung
git checkout dev/mobile-web-mvp
npm install
npm run dev:web
```
Mở http://localhost:3000. Dữ liệu sẽ được lưu riêng trong localStorage trình duyệt đó.

## Chạy App trên điện thoại bằng Expo (chưa cần file APK)
```bash
npm install
npm run dev:mobile
```
Trên điện thoại cài Expo Go tương thích Expo SDK 58, sau đó quét mã QR do Expo CLI hiển thị. Điện thoại và máy tính phải truy cập được nhau trong mạng LAN, hoặc cấu hình tunnel với Expo.

## Tải APK thử nghiệm từ GitHub
1. Mở [Android APK Preview — Actions](https://github.com/hoangnt391/Sochochung/actions/workflows/android-apk.yml).
2. Chọn lần chạy thành công trên nhánh `dev/mobile-web-mvp`, hoặc chọn **Run workflow** rồi chọn nhánh này.
3. Ở cuối trang lần chạy, mở mục **Artifacts**, tải `sochochung-android-preview-...` về điện thoại, giải nén để lấy file `.apk`.
4. Bấm file APK và cấp quyền **Cài đặt ứng dụng từ nguồn này** theo hướng dẫn của Android. Đây là bản build ký thử nghiệm, không đưa lên Play Store và không dùng cho thanh toán thật.

**Lưu ý:** nếu workflow còn trạng thái *queued*, *in progress* hoặc *failed* thì chưa có APK để tải. Chỉ báo đã phát hành file khi GitHub Actions có artifact thành công.

## Kiểm thử
```bash
npm test
npm run check:mobile
npm run check:web
npm run build:web
npm run test:e2e --workspace sochochung-web
```
Trước khi chạy E2E lần đầu: `cd apps/web && npx playwright install chromium`.

## Quy tắc nghiệp vụ
1. Người thêm bill là người ứng tiền, nhưng có thể không được tích chọn trong danh sách người chịu tiền.
2. Tổng tiền bill chỉ chia cho các thành viên được tích chọn; số tiền nguyên VNĐ, không thất thoát đồng lẻ.
3. Một ngày có thể có nhiều bill, lọc ngày/tháng/năm không làm công nợ biến mất.
4. Tiền mặt/chuyển khoản chỉ khấu trừ khi đúng **bên nhận** xác nhận, có thể xác nhận một phần.
5. Thành viên thêm bill mới; chỉ trưởng nhóm sửa/xóa bill đã lưu. Quy tắc này hiện được kiểm tra trong **core demo**, chưa có phân quyền bảo mật trên server.
6. QR ngân hàng do người nhận thiết lập; bản test chỉ lưu ảnh QR trên máy, không xác minh thông tin ngân hàng.

## Cần có trước khi sử dụng thật
- Dựng Supabase project, migration PostgreSQL, RLS phân quyền, API server và đăng nhập xác minh email/SĐT.
- Thay local demo storage bằng backend dùng chung, đồng bộ có phiên bản, chống cập nhật xung đột, nhật ký bất biến.
- OCR ảnh hóa đơn và storage an toàn; quyền riêng tư hồ sơ, QR/ảnh chứng từ.
- Kiểm thử E2E nhiều tài khoản thật và bảo mật quyền nhóm; build release chính thức có khóa ký riêng.
- Không commit token/khóa hoặc `.env` thật; repo public.

Mã nguồn được làm từng commit/feature trên nhánh `dev/mobile-web-mvp` để xem lại trước khi merge `main`.
