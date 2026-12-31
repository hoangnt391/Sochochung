// Shared input validation for authentication. Never store raw passwords in app state beyond the form.
export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}
export function isValidEmail(value: string): boolean {
  const email = normalizeEmail(value);
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}
export function validatePassword(password: string): string | null {
  if (password.length < 8) return 'Mật khẩu phải có ít nhất 8 ký tự.';
  if (password.length > 128) return 'Mật khẩu quá dài.';
  return null;
}
export function normalizeVietnamesePhone(input: string): string | null {
  const phone = input.replace(/[\s().-]/g, '');
  if (/^0[35789]\d{8}$/.test(phone)) return '+84' + phone.slice(1);
  if (/^\+84[35789]\d{8}$/.test(phone)) return phone;
  return null;
}
export function safeAuthError(message: string): string {
  const text = message.toLowerCase();
  if (/invalid login credentials|invalid credentials/.test(text)) return 'Email hoặc mật khẩu không chính xác.';
  if (/email not confirmed/.test(text)) return 'Vui lòng xác minh địa chỉ email trước khi đăng nhập.';
  if (/email address not authorized|email not authorized|email_address_not_authorized/.test(text)) return 'Máy chủ chưa cấu hình dịch vụ gửi email cho người dùng ngoài nhóm quản trị. Chủ ứng dụng cần bật SMTP riêng trong Supabase.';
  if (/message delivery timed out|smtp|error sending (?:confirmation|recovery|magic)|sending (?:confirmation|recovery) email|request_timeout|deadline exceeded|mailer/.test(text)) return 'Dịch vụ gửi email xác minh đang lỗi hoặc phản hồi chậm. Không gửi liên tục; chủ ứng dụng cần kiểm tra Supabase Authentication Logs và cấu hình SMTP.';
  if (/email.*provider.*disabled|email provider is disabled/.test(text)) return 'Đăng nhập email chưa được bật trong Supabase.';
  if (/sms provider|sms.*not configured|phone provider is disabled/.test(text)) return 'Chưa cấu hình nhà cung cấp SMS trong Supabase. Hãy dùng email hoặc yêu cầu chủ ứng dụng bật SMS.';
  if (/email rate limit|rate limit|over_email_send_rate_limit/.test(text)) return 'Thử quá nhiều lần, vui lòng thử lại sau.';
  if (/user already registered/.test(text)) return 'Email này đã có tài khoản. Hãy thử đăng nhập.';
  if (/weak password|password should be/.test(text)) return 'Mật khẩu chưa đủ mạnh, hãy chọn mật khẩu khác.';
  if (/network|failed to fetch|fetch failed/.test(text)) return 'Không kết nối được máy chủ. Kiểm tra Internet và thử lại.';
  if (/invalid otp|token has expired|otp expired/.test(text)) return 'Mã xác thực sai hoặc đã hết hạn.';
  return 'Không thể xác thực tài khoản. Vui lòng thử lại.';
}
