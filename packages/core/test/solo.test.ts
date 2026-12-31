import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {validDate,dateBefore,validateDateRange,outstanding,sumBalance} from '../src/solo.ts';
test('Lọc/chốt kỳ lương theo ngày tùy chọn, không phụ thuộc tháng',()=>{
 assert.equal(validDate('2026-12-31'),true);
 assert.equal(validDate('2026-02-30'),false);
 assert.equal(dateBefore('2027-01-01'),'2026-12-31');
 assert.equal(dateBefore('2026-03-01'),'2026-02-28');
 assert.doesNotThrow(()=>validateDateRange('2026-12-22','2027-01-18'));
 assert.throws(()=>validateDateRange('2027-01-18','2026-12-22'),/Khoảng ngày/);
});
test('Tổng nợ của nhóm bằng tổng người chờ nhận, tiền lẻ không bị xóa',()=>{
 const balances=[{member_id:'Mẹ',balance_vnd:50001},{member_id:'Con',balance_vnd:-30000},{member_id:'Bố',balance_vnd:-20001}];
 assert.deepEqual(outstanding(balances),{debt:50001,credit:50001});
 assert.equal(sumBalance(balances),0);
});