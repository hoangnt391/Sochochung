import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {receiptOcrToQuickEntry} from '../src/ocr.ts';
import {parseQuickEntry} from '../src/index.ts';
test('OCR ignores totals, taxes, and extracts item lines for review',()=>{
 const text=receiptOcrToQuickEntry('CỬA HÀNG\nTrứng gà 35.000\nRau muống 15,000 đ\nTỔNG TIỀN 50.000\nVAT 3.000\nTiền mặt 50.000');
 assert.equal(text,'Trứng gà 35000đ\nRau muống 15000đ');
 assert.deepEqual(parseQuickEntry(text).map(v=>v.amount),[35000,15000]);
});
test('OCR never saves short prices or total lines',()=>{
 assert.equal(receiptOcrToQuickEntry('Ngày 12/12/2026\nTổng 123.000\nRau 10\nCoca 20000'),'Coca 20000đ');
 assert.equal(receiptOcrToQuickEntry('nonsense'),'');
});
