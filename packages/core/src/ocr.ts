/** Extract likely items and prices from temporary OCR text; no image is persisted. */
export function receiptOcrToQuickEntry(ocrText:string):string {
 const rows:string[]=[];
 for(const raw of ocrText.split(/\r?\n/).slice(0,250)){
  const line=raw.replace(/[\t|]+/g,' ').replace(/\s{2,}/g,' ').trim();
  if(line.length<4||line.length>220)continue;
  if(/^(?:tổng|tong|cộng|cong|subtotal|total|grand total|thuế|thue|vat|tax|tiền mặt|tien mat|thanh toán|thanh toan|tiền thừa|tien thua|chiết khấu|chiet khau|khách hàng|khach hang|ngày|ngay|giờ|gio|điện thoại|dien thoai|sđt|địa chỉ|dia chi|mst|mã số thuế|ma so thue|cảm ơn|cam on|số hóa đơn|so hoa don)\b/i.test(line))continue;
  const m=line.match(/^(.*?)\s+(\d{1,3}(?:[.,\s]\d{3})+|\d{4,8})\s*(?:đ|₫|vnd|đồng)?\s*$/i);
  if(!m)continue;
  let name=m[1].replace(/^\d{1,3}[.\s)x-]+/,'').trim();
  if(!name||name.length>160||!/\p{L}/u.test(name))continue;
  if(/^(?:sl|số lượng|so luong|đơn giá|don gia|thành tiền|thanh tien)$/i.test(name))continue;
  const number=Number(m[2].replace(/[.,\s]/g,''));
  if(!Number.isSafeInteger(number)||number<100||number>100_000_000)continue;
  rows.push(name+' '+number+'đ');
  if(rows.length>=100)break;
 }
 return rows.join('\n');
}
