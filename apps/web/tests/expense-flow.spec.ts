import {test,expect} from '@playwright/test';

// In CI no Supabase credentials are present. The app must fail CLOSED instead of exposing
// a fake offline login or unauthenticated financial data.
test('không lộ dữ liệu khi chưa cấu hình máy chủ và không tràn ngang',async({page})=>{
 await page.goto('/');
 await expect(page.getByRole('heading',{name:'Đăng nhập'})).toBeVisible();
 await expect(page.getByText('Chưa kết nối máy chủ tài khoản.')).toBeVisible();
 await expect(page.getByRole('button',{name:'Đăng nhập',exact:true}).last()).toBeDisabled();
 await expect(page.getByText('Tổng chi nhóm')).toHaveCount(0);
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
 expect(overflow).toBeLessThanOrEqual(2);
});
test('form đăng ký xác nhận mật khẩu và không tạo tài khoản giả',async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'Tạo tài khoản chủ',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Tạo tài khoản'})).toBeVisible();
 await expect(page.getByLabel('Email / Gmail')).toBeVisible();
 await expect(page.getByLabel('Xác nhận mật khẩu')).toBeVisible();
 await expect(page.locator('form').getByRole('button',{name:'Tạo tài khoản',exact:true})).toBeDisabled();
});
test('quên mật khẩu và chế độ một tài khoản chủ',async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'Quên mật khẩu?'}).click();
 await expect(page.getByRole('heading',{name:'Quên mật khẩu'})).toBeVisible();
 await page.getByRole('button',{name:'Quay về đăng nhập'}).click();
 await expect(page.getByRole('heading',{name:'Đăng nhập'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Đăng nhập bằng SMS'})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Đăng nhập',exact:true}).last()).toBeDisabled();
});

test.afterEach(async({page})=>{
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
});
