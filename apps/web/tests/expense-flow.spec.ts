import { test, expect } from '@playwright/test';
test('giao diện không tràn ngang ở điện thoại/tablet/desktop', async ({page})=>{
 await page.goto('/');
 await expect(page.getByText('Sổ Chợ Chung').first()).toBeVisible();
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
 expect(overflow).toBeLessThanOrEqual(2);
});
test('tạo bill bằng ghi tay và tự cộng tiền',async ({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:/Thêm bill/}).first().click();
 await page.getByLabel('Nhập tự do, mỗi dòng một khoản').fill('60k trả\n35k trứng\n5k hành hoa\n10k mắm tôm\n15k đậu\n20k tương ớt');
 await expect(page.getByText('145.000đ').first()).toBeVisible();
 await page.getByRole('button',{name:'Lưu bill mới'}).click();
 await expect(page.getByText('145.000đ').first()).toBeVisible();
 await page.reload();
 await page.getByRole('button',{name:/Đi chợ/}).first().click();
 await expect(page.getByText('145.000đ').first()).toBeVisible();
});
test('thành viên không có nút sửa/xóa bill',async ({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'Mở trang cá nhân'}).click();
 await page.getByRole('button',{name:'Bình',exact:true}).click();
 await page.getByRole('button',{name:/Đi chợ/}).first().click();
 await page.locator('tbody tr').first().click();
 await expect(page.getByText('Chỉ trưởng nhóm được sửa hoặc xóa bill đã lưu.')).toBeVisible();
 await expect(page.getByRole('button',{name:'Sửa bill'})).toHaveCount(0);
});
