export type MemberId = string;
export interface Item { name: string; quantity: number; unitPrice: number }
export interface Bill { id: string; creatorId: MemberId; participants: MemberId[]; items: Item[]; date: string; note?: string; store?: string; receiptUri?: string }
export interface ConfirmedPayment { id: string; payerId: MemberId; recipientId: MemberId; confirmedAmount: number; status: 'confirmed' }
export interface Transfer { from: MemberId; to: MemberId; amount: number }
export interface ParsedLine { original: string; name: string; amount: number | null; note: string }
function vnd(value: number): void { if (!Number.isSafeInteger(value) || value < 0) throw Error('Số tiền phải là số nguyên VNĐ không âm'); }
function ids(values: string[]): void { if(values.some(x=>!x.trim())||new Set(values).size!==values.length) throw Error('Danh sách thành viên không hợp lệ'); }
export function parseQuickEntry(text: string): ParsedLine[] {
 return text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean).map(original=>{
  const m=/(?:^|\s)(\d+(?:[.,]\d+)*)\s*(k|nghìn|ngàn|đ|đồng|vnd)(?=\s|$)/i.exec(original);
  if(!m) return {original,name:original,amount:null,note:''};
  const isK=['k','nghìn','ngàn'].includes(m[2].toLowerCase());
  const amount=isK?Math.round(Number(m[1].replace(',','.'))*1000):Number(m[1].replace(/[.,]/g,''));
  const before=original.slice(0,m.index).trim(),after=original.slice(m.index+m[0].length).trim();
  return {original,name:before||after,note:before?after:'',amount:Number.isSafeInteger(amount)&&amount>=0?amount:null};
 });
}
export function billTotal(bill:Bill):number {
 const total=bill.items.reduce((s,i)=>{
  if(!i.name.trim()||!Number.isSafeInteger(i.quantity)||i.quantity<=0) throw Error('Món hàng không hợp lệ');
  vnd(i.unitPrice);const amount=i.quantity*i.unitPrice;vnd(amount);return s+amount;
 },0);vnd(total);return total;
}
export function shares(bill:Bill):Record<MemberId,number> {
 ids(bill.participants);if(!bill.participants.length) throw Error('Cần ít nhất một người chia bill');
 const t=billTotal(bill),q=Math.floor(t/bill.participants.length),r=t%bill.participants.length;
 return Object.fromEntries(bill.participants.map((p,i)=>[p,q+(i<r?1:0)]));
}
export function balances(members:MemberId[],bills:Bill[],payments:ConfirmedPayment[]=[]):Record<MemberId,number>{
 ids(members);const result=Object.fromEntries(members.map(x=>[x,0])) as Record<string,number>;
 const check=(id:string)=>{if(!(id in result))throw Error('Thành viên ngoài nhóm: '+id);};
 const seenBills=new Set<string>();
 for(const b of bills){
  if(seenBills.has(b.id))throw Error('Trùng mã bill');seenBills.add(b.id);check(b.creatorId);
  result[b.creatorId]+=billTotal(b);
  for(const [p,amount] of Object.entries(shares(b))){check(p);result[p]-=amount;}
 }
 const seenPayments=new Set<string>();
 for(const p of payments){
  if(seenPayments.has(p.id))throw Error('Trùng mã thanh toán');seenPayments.add(p.id);
  check(p.payerId);check(p.recipientId);if(p.payerId===p.recipientId)throw Error('Không thể tự thanh toán');
  vnd(p.confirmedAmount);result[p.payerId]+=p.confirmedAmount;result[p.recipientId]-=p.confirmedAmount;
 }
 if(Object.values(result).reduce((a,b)=>a+b,0)!==0)throw Error('Công nợ không cân đối');
 return result;
}
export function suggestedTransfers(ledger:Record<MemberId,number>):Transfer[]{
 const creditors=Object.entries(ledger).filter(([,n])=>n>0).map(([id,n])=>({id,n}));
 const debtors=Object.entries(ledger).filter(([,n])=>n<0).map(([id,n])=>({id,n:-n}));
 const result:Transfer[]=[];let i=0,j=0;
 while(i<debtors.length&&j<creditors.length){
  const amount=Math.min(debtors[i].n,creditors[j].n);
  result.push({from:debtors[i].id,to:creditors[j].id,amount});
  debtors[i].n-=amount;creditors[j].n-=amount;
  if(debtors[i].n===0)i++;if(creditors[j].n===0)j++;
 }
 return result;
}