import type {SupabaseClient} from '@supabase/supabase-js';
import type {SoloBalance} from './solo.ts';

export type BankAccount={id:string;member_id:string;bank_bin:string;bank_name:string;account_number:string;account_name:string;is_default:boolean};
export type PaymentBill={id:string;group_id:string;sender_id:string;receiver_id:string;bank_account_id:string|null;debt_before_vnd:number;amount_vnd:number;payment_mode:'full'|'partial';method:'bank'|'cash';status:'pending'|'confirmed'|'cancelled';bank_bin:string|null;bank_name:string|null;account_number:string|null;account_name:string|null;transfer_content:string;note:string;created_at:string;confirmed_at:string|null};
export const BANKS=[
 ['970422','MB Bank'],['970436','Vietcombank'],['970415','VietinBank'],['970418','BIDV'],['970405','Agribank'],
 ['970407','Techcombank'],['970416','ACB'],['970432','VPBank'],['970423','TPBank'],['970403','Sacombank'],
 ['970437','HDBank'],['970441','VIB'],['970448','OCB'],['970426','MSB'],['970443','SHB'],['970431','Eximbank']
] as const;
export function dateVN(value:string){return /^\d{4}-\d{2}-\d{2}$/.test(value)?value.split('-').reverse().join('/'):value;}
export function dateISO(value:string){return /^\d{2}\/\d{2}\/\d{4}$/.test(value)?value.split('/').reverse().join('-'):value;}
export function todayISO(){return new Date(Date.now()+7*3600*1000).toISOString().slice(0,10);}
export function stampVN(value:string){return dateVN(new Date(new Date(value).getTime()+7*3600*1000).toISOString().slice(0,10));}
export function pairLimit(balances:SoloBalance[],sender:string,receiver:string){
 if(!sender||!receiver||sender===receiver)return 0;
 return Math.max(0,Math.min(-Number(balances.find(b=>b.member_id===sender)?.balance_vnd||0),Number(balances.find(b=>b.member_id===receiver)?.balance_vnd||0)));
}
export function parseVnd(value:string){return /^\d+(?:[., ]\d{3})*$/.test(value.trim())?Number(value.replace(/[., ]/g,'')):NaN;}
export function validateBank(bin:string,account:string){
 if(!/^\d{6}$/.test(bin)||!/^\d{4,19}$/.test(account))throw Error('Mã BIN gồm 6 chữ số và số tài khoản gồm 4–19 chữ số.');
}
function tlv(id:string,value:string){
 if(value.length>99||!/^[\x20-\x7E]+$/.test(value))throw Error('Dữ liệu QR không hợp lệ');
 return id+String(value.length).padStart(2,'0')+value;
}
export function crc16(s:string){
 let crc=0xffff;
 for(let i=0;i<s.length;i++){
  crc^=s.charCodeAt(i)<<8;
  for(let j=0;j<8;j++)crc=((crc&0x8000)?(crc<<1)^0x1021:crc<<1)&0xffff;
 }
 return crc.toString(16).toUpperCase().padStart(4,'0');
}
// VietQR NAPAS transfer to account: ID 38, QRIBFTTA, VND, CRC-16/CCITT-FALSE.
// Transaction purpose is limited to 25 ASCII characters by the standard.
export const qrContent=(value:string)=>value.slice(0,25);
export function vietQr(bin:string,account:string,amount?:number,content=''){
 validateBank(bin,account);
 if(amount!==undefined&&(!Number.isSafeInteger(amount)||amount<=0||String(amount).length>13))throw Error('Số tiền QR không hợp lệ');
 const body=tlv('00','01')+tlv('01',amount===undefined?'11':'12')+tlv('38',tlv('00','A000000727')+tlv('01',tlv('00',bin)+tlv('01',account))+tlv('02','QRIBFTTA'))+
 tlv('53','704')+(amount===undefined?'':tlv('54',String(amount)))+tlv('58','VN')+(content?tlv('62',tlv('08',qrContent(content))):'')+'6304';
 return body+crc16(body);
}
function check(error:{message:string}|null){if(error)throw Error(error.message);}
export async function listBankAccounts(c:SupabaseClient,ids:string[]){
 if(!ids.length)return [];
 const {data,error}=await c.from('solo_bank_accounts').select('id,member_id,bank_bin,bank_name,account_number,account_name,is_default').in('member_id',ids).order('is_default',{ascending:false});
 check(error);return (data||[]) as BankAccount[];
}
export async function saveBankAccount(c:SupabaseClient,a:Omit<BankAccount,'id'>,id:string|null){
 validateBank(a.bank_bin,a.account_number);
 if(!a.bank_name.trim()||!a.account_name.trim())throw Error('Nhập tên ngân hàng và tên chủ tài khoản');
 const {error}=await c.rpc('solo_save_bank_account',{p_member:a.member_id,p_bank_bin:a.bank_bin,p_bank_name:a.bank_name.trim(),p_account_number:a.account_number,p_account_name:a.account_name.trim(),p_default:a.is_default,p_account:id});check(error);
}
export async function deleteBankAccount(c:SupabaseClient,id:string){const {error}=await c.rpc('solo_delete_bank_account',{p_account:id});check(error);}
export async function listPaymentBills(c:SupabaseClient,group:string){
 const [pending,history]=await Promise.all([
 c.from('solo_payment_bills').select('*').eq('group_id',group).eq('status','pending').order('created_at',{ascending:false}),
 c.from('solo_payment_bills').select('*').eq('group_id',group).neq('status','pending').order('created_at',{ascending:false}).limit(40)]);
 check(pending.error);check(history.error);
 return [...(pending.data||[]),...(history.data||[])] as PaymentBill[];
}
export async function createPaymentBill(c:SupabaseClient,args:{id:string;group:string;sender:string;receiver:string;mode:'full'|'partial';amount:number;method:'bank'|'cash';bank:string|null;note:string}){
 const {data,error}=await c.rpc('solo_create_payment_bill',{p_bill:args.id,p_group:args.group,p_sender:args.sender,p_receiver:args.receiver,p_mode:args.mode,p_amount:args.mode==='partial'?args.amount:null,p_method:args.method,p_bank_account:args.bank,p_note:args.note});check(error);return data as string;
}
export async function confirmPaymentBill(c:SupabaseClient,id:string,date:string){
 const {error}=await c.rpc('solo_confirm_payment_bill',{p_bill:id,p_paid_on:date});check(error);
}
export async function cancelPaymentBill(c:SupabaseClient,id:string){
 const {error}=await c.rpc('solo_cancel_payment_bill',{p_bill:id});check(error);
}
export const billStatus={pending:'Chờ thanh toán',confirmed:'Đã nhận tiền',cancelled:'Đã hủy'} as const;
