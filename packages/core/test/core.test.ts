import test from 'node:test';
import assert from 'node:assert/strict';
import {parseQuickEntry,billTotal,shares,balances,suggestedTransfers,type Bill} from '../src/index.ts';
const members=['An','Bình','Chi'];
const bill=(id:string,creatorId:string,amount:number,participants:string[]):Bill=>({id,creatorId,date:'2026-12-28',participants,items:[{name:'Đi chợ',quantity:1,unitPrice:amount}]});
test('sáu dòng ghi nhanh tổng 145.000đ',()=>{
 const data=parseQuickEntry('60k trả\n35k trứng\n5k hành hoa\n10k mắm tôm\n15k đậu\n20k tương ớt');
 assert.equal(data.reduce((s,x)=>s+(x.amount||0),0),145000);
 assert.deepEqual(data.map(x=>x.name),['trả','trứng','hành hoa','mắm tôm','đậu','tương ớt']);
});
test('nhận diện giá đứng sau tên món, giữ ghi chú',()=>{
 assert.deepEqual(parseQuickEntry('Bánh cuốn + mì tôm 100k a Hội')[0],{original:'Bánh cuốn + mì tôm 100k a Hội',name:'Bánh cuốn + mì tôm',note:'a Hội',amount:100000});
 assert.equal(parseQuickEntry('trứng 35k')[0].amount,35000);
 assert.equal(parseQuickEntry('100.000đ rau')[0].amount,100000);
});
test('mua hộ: người mua không bị ép chịu tiền, chia dư đến đồng',()=>{
 const b=bill('1','An',100001,['Bình','Chi']);
 assert.equal(billTotal(b),100001);
 assert.deepEqual(shares(b),{'Bình':50001,'Chi':50000});
 assert.deepEqual(balances(members,[b]),{'An':100001,'Bình':-50001,'Chi':-50000});
});
test('cộng dồn nhiều bill và xác nhận trả một phần',()=>{
 const b=[bill('1','An',150000,members),bill('2','Bình',90000,['An','Bình']),bill('3','Chi',60000,['Bình','Chi'])];
 assert.deepEqual(balances(members,b),{'An':55000,'Bình':-35000,'Chi':-20000});
 assert.deepEqual(suggestedTransfers(balances(members,b)),[{from:'Bình',to:'An',amount:35000},{from:'Chi',to:'An',amount:20000}]);
 assert.deepEqual(balances(members,b,[{id:'pay-1',payerId:'Bình',recipientId:'An',confirmedAmount:20000,status:'confirmed'}]),{'An':35000,'Bình':-15000,'Chi':-20000});
});
test('chưa xác thực không trừ nợ; không nhận mã thanh toán trùng',()=>{
 const b=bill('1','An',100000,['Bình']);
 assert.equal(balances(members,[b])['Bình'],-100000);
 const p={id:'p1',payerId:'Bình',recipientId:'An',confirmedAmount:50000,status:'confirmed' as const};
 assert.throws(()=>balances(members,[b],[p,p]),/Trùng mã/);
});
test('chặn bill sai số tiền, người chia trống và tài khoản ngoài nhóm',()=>{
 assert.throws(()=>shares(bill('1','An',1000,[])),/ít nhất/);
 assert.throws(()=>billTotal(bill('1','An',1.5,['Bình'])),/số nguyên/);
 assert.throws(()=>balances(members,[bill('1','Ngoài nhóm',1000,['Bình'])]),/ngoài nhóm/);
});