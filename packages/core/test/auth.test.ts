import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeEmail,isValidEmail,validatePassword,normalizeVietnamesePhone,safeAuthError} from '../src/auth.ts';
test('email chuẩn hóa và kiểm tra hợp lệ',()=>{
 assert.equal(normalizeEmail('  EXAMPLE@GMAIL.com  '),'example@gmail.com');
 assert.equal(isValidEmail('A@b.vn'),true);
 assert.equal(isValidEmail('x@'),false);
 assert.equal(isValidEmail('abc'),false);
});
test('mật khẩu tối thiểu 8 ký tự; không bao giờ ghi mật khẩu vào log',()=>{
 assert.match(validatePassword('1234567')||'',/8/);
 assert.equal(validatePassword('some-very-strong-password'),null);
 assert.match(validatePassword('x'.repeat(129))||'',/dài/);
});
test('chuẩn hóa số điện thoại Việt Nam trước khi gửi SMS',()=>{
 assert.equal(normalizeVietnamesePhone('0912 345 678'),'+84912345678');
 assert.equal(normalizeVietnamesePhone('+84 912 345 678'),'+84912345678');
 assert.equal(normalizeVietnamesePhone('1234'),null);
});
test('thông báo xác thực không tiết lộ lỗi nội bộ',()=>{
 assert.equal(safeAuthError('Invalid login credentials'),'Email hoặc mật khẩu không chính xác.');
 assert.equal(safeAuthError('Email not confirmed'),'Vui lòng xác minh địa chỉ email trước khi đăng nhập.');
 assert.equal(safeAuthError('Failed to fetch'),'Không kết nối được máy chủ. Kiểm tra Internet và thử lại.');
 assert.match(safeAuthError('Message delivery timed out. Please try again.'),/dịch vụ gửi email|Dịch vụ gửi email/i);
 assert.match(safeAuthError('Email address not authorized'),/SMTP/);
 assert.match(safeAuthError('context deadline exceeded'),/SMTP/);
 assert.match(safeAuthError('SMS provider not configured'),/SMS/);
 assert.equal(safeAuthError('secret token ABC123'),'Không thể xác thực tài khoản. Vui lòng thử lại.');
});
