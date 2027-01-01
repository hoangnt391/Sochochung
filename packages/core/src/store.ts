import { balances, billTotal, parseQuickEntry, shares, suggestedTransfers, type Bill, type MemberId, type ConfirmedPayment } from './index.ts';

export interface PaymentNotice {
  id: string;
  payerId: MemberId;
  recipientId: MemberId;
  amount: number;
  confirmedAmount: number;
  method: 'bank' | 'cash';
  status: 'pending' | 'confirmed' | 'rejected';
  createdAt: string;
  decidedAt?: string;
}
export interface GroupLedger {
  name: string;
  leaderId: MemberId;
  members: MemberId[];
  bills: Bill[];
  payments: PaymentNotice[];
}
export function demoLedger(): GroupLedger {
  return { name:'Nhà chung',leaderId:'An',members:['An','Bình','Chi'],bills:[
    {id:'bill-1',date:'2026-12-28',creatorId:'An',participants:['An','Bình','Chi'],items:[{name:'Trứng',quantity:1,unitPrice:35000},{name:'Rau xanh',quantity:1,unitPrice:25000},{name:'Thịt',quantity:1,unitPrice:90000}]},
    {id:'bill-2',date:'2026-12-28',creatorId:'Bình',participants:['An','Bình'],items:[{name:'Mì chính',quantity:1,unitPrice:55000},{name:'Cá hộp',quantity:1,unitPrice:35000}]},
    {id:'bill-3',date:'2026-12-28',creatorId:'Chi',participants:['Bình','Chi'],items:[{name:'Rau',quantity:1,unitPrice:20000},{name:'Cá',quantity:1,unitPrice:40000}]},
  ],payments:[] };
}
function requireMember(state:GroupLedger,id:MemberId) {
  if(!state.members.includes(id)) throw new Error('Tài khoản không thuộc nhóm');
}
function validMoney(n:number) {
  if(!Number.isSafeInteger(n)||n<=0) throw new Error('Số tiền thanh toán phải là số nguyên VNĐ dương');
}
export function fromQuickText(text:string,creatorId:string,participants:string[],date:string,id:string):Bill {
  const rows=parseQuickEntry(text);
  if(!rows.length||rows.some(x=>!x.name.trim()||x.amount===null||x.amount<=0)) throw new Error('Kiểm tra lại tên và số tiền của từng dòng');
  return {id,creatorId,participants,date,items:rows.map(x=>({name:x.note?`${x.name} · ${x.note}`:x.name,quantity:1,unitPrice:x.amount!}))};
}
export function insertBill(state:GroupLedger,actor:MemberId,bill:Bill):GroupLedger {
  requireMember(state,actor);
  if(bill.creatorId!==actor) throw new Error('Người thêm bill phải là người đã ứng tiền');
  if(state.bills.some(x=>x.id===bill.id)) throw new Error('Mã bill đã tồn tại');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(bill.date)) throw new Error('Ngày mua hàng không hợp lệ');
  Object.keys(shares(bill)).forEach(p=>requireMember(state,p));
  return {...state,bills:[...state.bills,bill]};
}
export function replaceBill(state:GroupLedger,actor:MemberId,bill:Bill):GroupLedger {
  if(actor!==state.leaderId) throw new Error('Chỉ trưởng nhóm được sửa hóa đơn đã lưu');
  if(!state.bills.some(x=>x.id===bill.id)) throw new Error('Bill không tồn tại');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(bill.date)) throw new Error('Ngày mua hàng không hợp lệ');
  Object.keys(shares(bill)).forEach(p=>requireMember(state,p));requireMember(state,bill.creatorId);
  return {...state,bills:state.bills.map(x=>x.id===bill.id?bill:x)};
}
export function deleteBill(state:GroupLedger,actor:MemberId,id:string):GroupLedger {
  if(actor!==state.leaderId) throw new Error('Chỉ trưởng nhóm được xóa hóa đơn đã lưu');
  if(!state.bills.some(x=>x.id===id)) throw new Error('Bill không tồn tại');
  return {...state,bills:state.bills.filter(x=>x.id!==id)};
}
export function ledgerBalance(state:GroupLedger):Record<string,number> {
  const confirmed:ConfirmedPayment[]=state.payments.filter(p=>p.status==='confirmed'&&p.confirmedAmount>0).map(p=>({id:p.id,payerId:p.payerId,recipientId:p.recipientId,confirmedAmount:p.confirmedAmount,status:'confirmed'}));
  return balances(state.members,state.bills,confirmed);
}
export function debtSuggestions(state:GroupLedger) { return suggestedTransfers(ledgerBalance(state)); }
export function createPayment(state:GroupLedger,actor:MemberId,input:{id:string,recipientId:string,amount:number,method:'bank'|'cash',createdAt:string}):GroupLedger {
  requireMember(state,actor);requireMember(state,input.recipientId);validMoney(input.amount);
  if(actor===input.recipientId) throw new Error('Không thể tự trả tiền cho mình');
  if(state.payments.some(p=>p.id===input.id)) throw new Error('Trùng mã giao dịch');
  const b=ledgerBalance(state);
  if(b[actor]>=0||b[input.recipientId]<=0) throw new Error('Không có công nợ phù hợp giữa hai bên');
  if(input.amount>Math.min(-b[actor],b[input.recipientId])) throw new Error('Số tiền vượt quá công nợ hiện tại');
  return {...state,payments:[...state.payments,{id:input.id,payerId:actor,recipientId:input.recipientId,amount:input.amount,method:input.method,confirmedAmount:0,status:'pending',createdAt:input.createdAt}]};
}
export function decidePayment(state:GroupLedger,actor:MemberId,paymentId:string,receivedAmount:number,decidedAt:string):GroupLedger {
  const current=state.payments.find(p=>p.id===paymentId);
  if(!current) throw new Error('Không tìm thấy giao dịch');
  if(actor!==current.recipientId) throw new Error('Chỉ bên nhận tiền được xác thực');
  if(current.status!=='pending') throw new Error('Giao dịch này đã được xử lý');
  if(!Number.isSafeInteger(receivedAmount)||receivedAmount<0||receivedAmount>current.amount) throw new Error('Số thực nhận không hợp lệ');
  if(receivedAmount>0){
    const b=ledgerBalance(state);
    if(receivedAmount>Math.min(-b[current.payerId],b[current.recipientId])) throw new Error('Số thực nhận vượt công nợ hiện tại');
  }
  return {...state,payments:state.payments.map(p=>p.id!==paymentId?p:{...p,status:receivedAmount>0?'confirmed':'rejected',confirmedAmount:receivedAmount,decidedAt})};
}
export function totalExpenses(state:GroupLedger):number{return state.bills.reduce((s,b)=>s+billTotal(b),0);}
