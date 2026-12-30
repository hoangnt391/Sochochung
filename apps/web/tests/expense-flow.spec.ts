import { test, expect } from '@playwright/test';

// The page renders server HTML first; wait until React has restored persisted demo data
// and attached the button handlers before performing user actions.
async function ready(page: import('@playwright/test').Page) {
  page.on('pageerror',error=>console.log('BROWSER PAGE ERROR:',error.message,error.stack?.slice(0,1400)));
  page.on('console',message=>{if(message.type()==='error')console.log('BROWSER CONSOLE ERROR:',message.text().slice(0,1200));});
  page.on('response',response=>{if(response.status()>=400)console.log('HTTP ERROR',response.status(),response.url());});
  await page.goto('/');
  try {
    await expect(page.locator('main[data-ready="true"]')).toBeVisible({timeout:15000});
  } catch(error) {
    console.log('HYDRATION DIAGNOSTIC:',page.url(),(await page.locator('body').innerText()).slice(0,600));
    console.log('READY ATTR:',await page.locator('main').first().getAttribute('data-ready'));
    throw error;
  }
}
const navigation=(page:import('@playwright/test').Page,name:string)=>
  page.locator('button:visible').filter({hasText:name}).first();

test('giao diện responsive không tràn ngang ở điện thoại, tablet và desktop',async ({page})=>{
  await ready(page);
  await expect(page.getByRole('heading',{name:'Trang chủ'})).toBeVisible();
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(2);
  await navigation(page,'Đi chợ').click();
  await expect(page.getByRole('heading',{name:'Danh sách bill'})).toBeVisible();
  const overflowBills=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
  expect(overflowBills).toBeLessThanOrEqual(2);
});
test('nhập nhanh nhiều dòng, cộng tiền 145.000đ, giữ bill sau tải lại',async ({page})=>{
  await ready(page);
  await navigation(page,'Thêm bill').click();
  await expect(page.getByRole('heading',{name:'Thêm bill mới'})).toBeVisible();
  await page.getByLabel('Nhập tự do, mỗi dòng một khoản').fill('60k trả\n35k trứng\n5k hành hoa\n10k mắm tôm\n15k đậu\n20k tương ớt');
  await expect(page.getByText('145.000đ').first()).toBeVisible();
  // A payer is not automatically a beneficiary: explicitly select at least one member.
  await page.getByRole('checkbox').first().check();
  await page.getByRole('button',{name:'Lưu bill mới'}).click();
  await expect(page.getByRole('heading',{name:'Danh sách bill'})).toBeVisible();
  await expect(page.getByText('145.000đ').first()).toBeVisible();
  await page.reload();
  await expect(page.locator('main[data-ready="true"]')).toBeVisible();
  await navigation(page,'Đi chợ').click();
  await expect(page.getByText('145.000đ').first()).toBeVisible();
});
test('thành viên khác không thể bấm sửa hoặc xóa bill đã lưu',async ({page})=>{
  await ready(page);
  await page.getByRole('button',{name:'Mở trang cá nhân'}).click();
  await expect(page.getByRole('heading',{name:'Trang cá nhân'})).toBeVisible();
  await page.getByRole('button',{name:'Bình',exact:true}).click();
  await navigation(page,'Đi chợ').click();
  await page.locator('tbody tr').first().click();
  await expect(page.getByText('Chỉ trưởng nhóm được sửa hoặc xóa bill đã lưu.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Sửa bill'})).toHaveCount(0);
});

test('màn hình đăng nhập và đăng ký hiển thị trên Web demo, không tạo tài khoản giả',async ({page})=>{
  await ready(page);
  await page.getByRole('button',{name:'Đăng ký / Đăng nhập'}).click();
  await expect(page.getByRole('heading',{name:'Đăng nhập'})).toBeVisible();
  await expect(page.getByText('Chưa kết nối máy chủ tài khoản.')).toBeVisible();
  await page.getByRole('button',{name:'Đăng ký',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Tạo tài khoản'})).toBeVisible();
  await expect(page.getByLabel('Xác nhận mật khẩu')).toBeVisible();
  await expect(page.getByRole('button',{name:'Tạo tài khoản'})).toBeDisabled();
  await page.getByRole('button',{name:'Vào bản demo không cần tài khoản'}).click();
  await expect(page.getByRole('heading',{name:'Trang chủ'})).toBeVisible();
});
