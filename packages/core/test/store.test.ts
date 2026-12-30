import test from 'node:test';
import assert from 'node:assert/strict';
import { demoLedger, fromQuickText, insertBill, replaceBill, deleteBill, ledgerBalance, debtSuggestions, createPayment, decidePayment } from '../src/store.ts';

test('mua hộ từ nhập nhanh, không tính tiền người mua khi không được tích',()=>{
  const bill=fromQuickText('60k trả\n35k trứng\n5k hành hoa\n10k mắm tôm\n15k đậu\n20k tương ớt','An',['Bình','Chi'],'2026-12-29','new-1');
  const state=insertBill(demoLedger(),'An',bill);
  assert.equal(bill.items.reduce((s,x)=>s+x.unitPrice,0),145000);
  assert.deepEqual(bill.participants,['Bình','Chi']);
  assert.equal(ledgerBalance(state).An,200000);
  assert.deepEqual(state.bills.length,4);
});
test('chỉ trưởng nhóm được sửa/xóa bill đã lưu',()=>{
  const state=demoLedger(),b={...state.bills[0],items:[{name:'Thịt',quantity:1,unitPrice:10000}]};
  assert.throws(()=>replaceBill(state,'Bình',b),/trưởng nhóm/);
  assert.throws(()=>deleteBill(state,'Chi',b.id),/trưởng nhóm/);
  assert.equal(replaceBill(state,'An',b).bills[0].items[0].unitPrice,10000);
  assert.equal(deleteBill(state,'An',b.id).bills.length,2);
});
test('không tạo bill nhân danh người mua khác, không trùng ID',()=>{
  const state=demoLedger(),b=fromQuickText('100k cá','An',['Chi'],'2026-12-28','bill-1');
  assert.throws(()=>insertBill(state,'Bình',b),/người đã ứng/);
  assert.throws(()=>insertBill(state,'An',b),/đã tồn tại/);
});
test('thanh toán ở trạng thái chờ không trừ công nợ',()=>{
 const state=demoLedger();
 const pending=createPayment(state,'Bình',{id:'tx1',recipientId:'An',amount:20000,method:'bank',createdAt:'2026-12-30T00:00:00Z'});
 assert.deepEqual(ledgerBalance(pending),{An:55000,Bình:-35000,Chi:-20000});
 assert.equal(pending.payments[0].status,'pending');
 assert.throws(()=>decidePayment(pending,'Bình','tx1',20000,'now'),/bên nhận/);
 const confirmed=decidePayment(pending,'An','tx1',20000,'now');
 assert.deepEqual(ledgerBalance(confirmed),{An:35000,Bình:-15000,Chi:-20000});
 assert.throws(()=>decidePayment(confirmed,'An','tx1',20000,'now'),/đã được xử lý/);
});
test('trả một phần, từ chối, vượt công nợ và mã trùng',()=>{
 const state=demoLedger();
 assert.throws(()=>createPayment(state,'Bình',{id:'p1',recipientId:'An',amount:100000,method:'cash',createdAt:'now'}),/vượt quá/);
 const pending=createPayment(state,'Bình',{id:'p1',recipientId:'An',amount:30000,method:'cash',createdAt:'now'});
 assert.throws(()=>createPayment(pending,'Bình',{id:'p1',recipientId:'An',amount:10000,method:'cash',createdAt:'now'}),/Trùng/);
 const partial=decidePayment(pending,'An','p1',10000,'now');
 assert.equal(ledgerBalance(partial).Bình,-25000);
 const pending2=createPayment(partial,'Bình',{id:'p2',recipientId:'An',amount:5000,method:'cash',createdAt:'now'});
 const rejected=decidePayment(pending2,'An','p2',0,'now');
 assert.equal(ledgerBalance(rejected).Bình,-25000);
});
test('tổng các đề xuất chuyển tiền luôn bằng tổng tiền âm',()=>{
 const state=demoLedger(),suggested=debtSuggestions(state);
 assert.equal(suggested.reduce((sum,x)=>sum+x.amount,0),55000);
 assert.equal(suggested.length,2);
});
