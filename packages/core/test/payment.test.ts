import {test} from 'node:test';
import assert from 'node:assert/strict';
import {crc16,vietQr,parseVnd,pairLimit,dateVN,dateISO,qrContent} from '../src/payment.ts';
import {qrMatrix,qrPath} from '../src/paymentQr.ts';
test('CRC16 and VietQR static/dynamic payment payloads',()=>{
 assert.equal(crc16('123456789'),'29B1');
 const p=vietQr('970422','001234567890',50000,'SCC 0123456789ABCDEF0123456789ABCDEF');
 assert.ok(p.startsWith('000201010212'));
 assert.ok(p.includes('0006970422')&&p.includes('0112001234567890')&&p.includes('0208QRIBFTTA'));
 assert.ok(p.includes('540550000')&&p.includes('0825'+qrContent('SCC 0123456789ABCDEF0123456789ABCDEF')));
 assert.equal(p.slice(-4),crc16(p.slice(0,-4)));
 const staticQr=vietQr('970422','00012345');assert.ok(staticQr.startsWith('000201010211'));assert.ok(!staticQr.includes('5405'));
 assert.throws(()=>vietQr('123','12345'));assert.throws(()=>vietQr('970422','12345',-1));
 const m=qrMatrix('970422','001234567890',50000,'SCC EXAMPLE');assert.ok(m.length>=21);assert.equal(m.length,m[0].length);assert.ok(qrPath(m).startsWith('M4 4'));
});
test('repayment is limited to both outstanding balances',()=>{
 const balances=[{member_id:'a',balance_vnd:-120000},{member_id:'b',balance_vnd:80000},{member_id:'c',balance_vnd:40000}];
 assert.equal(pairLimit(balances,'a','b'),80000);assert.equal(pairLimit(balances,'b','a'),0);assert.equal(pairLimit(balances,'a','a'),0);
 assert.equal(parseVnd('50.000'),50000);assert.equal(parseVnd('50 000'),50000);assert.ok(Number.isNaN(parseVnd('50.5')));assert.ok(Number.isNaN(parseVnd('-10')));
 assert.equal(dateVN('2026-12-31'),'31/12/2026');assert.equal(dateISO('31/12/2026'),'2026-12-31');
});
