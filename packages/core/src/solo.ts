import type {SupabaseClient} from '@supabase/supabase-js';
import {quickItems} from './cloud.ts';

export type SoloGroup={id:string;owner_id:string;name:string;created_at:string};
export type SoloMember={id:string;group_id:string;name:string;created_at:string};
export type SoloBillItem={id:string;name:string;quantity:number;unit_price_vnd:number};
export type SoloBillShare={member_id:string;amount_vnd:number};
export type SoloBill={
 id:string;group_id:string;payer_id:string;purchased_at:string;shop:string;note:string;total_vnd:number;
 solo_bill_items:SoloBillItem[];solo_bill_shares:SoloBillShare[];
};
export type SoloBalance={member_id:string;balance_vnd:number};
export type SoloPayment={
 id:string;group_id:string;sender_id:string;receiver_id:string;amount_vnd:number;paid_on:string;
 method:'cash'|'bank';note:string;created_at:string
};
export type SoloPeriod={id:string;group_id:string;start_date:string;end_date:string;closed_at:string};
export const SOLO_PAGE_SIZE=40;
const unwrap=<T>(data:T|null,error:{message:string}|null):T=>{
 if(error)throw new Error(error.message);
 if(data===null)throw new Error('Máy chủ chưa trả về dữ liệu');
 return data;
};
export function validDate(date:string):boolean{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return false;
 const d=new Date(date+'T00:00:00.000Z');
 return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===date;
}
export function dateBefore(date:string):string{
 if(!validDate(date))throw new Error('Ngày không hợp lệ');
 const d=new Date(date+'T00:00:00.000Z');
 d.setUTCDate(d.getUTCDate()-1);
 return d.toISOString().slice(0,10);
}
export function validateDateRange(from:string,to:string){
 if(!validDate(from)||!validDate(to)||from>to)throw new Error('Khoảng ngày không hợp lệ');
}
export function money(n:number):string{return Number(n).toLocaleString('vi-VN')+'đ';}
export async function soloGroups(client:SupabaseClient):Promise<SoloGroup[]>{
 const {data,error}=await client.from('solo_groups').select('id,owner_id,name,created_at')
 .order('created_at',{ascending:false});
 return unwrap(data,error) as SoloGroup[];
}
export async function soloCreateGroup(client:SupabaseClient,name:string){
 if(!name.trim())throw new Error('Nhập tên nhóm');
 const {data,error}=await client.rpc('solo_create_group',{p_name:name.trim()});
 return unwrap(data,error) as string;
}
export async function soloDeleteGroup(client:SupabaseClient,groupId:string){
 const {error}=await client.rpc('solo_delete_group',{p_group:groupId});
 if(error)throw new Error(error.message);
}
export async function soloMembers(client:SupabaseClient,groupId:string):Promise<SoloMember[]>{
 const {data,error}=await client.from('solo_members').select('id,group_id,name,created_at')
 .eq('group_id',groupId).order('created_at',{ascending:true});
 return unwrap(data,error) as SoloMember[];
}
export async function soloAddMember(client:SupabaseClient,groupId:string,name:string){
 const {data,error}=await client.rpc('solo_add_member',{p_group:groupId,p_name:name.trim()});
 return unwrap(data,error) as string;
}
export async function soloRenameMember(client:SupabaseClient,memberId:string,name:string){
 const {error}=await client.rpc('solo_rename_member',{p_member:memberId,p_name:name.trim()});
 if(error)throw new Error(error.message);
}
export async function soloBills(client:SupabaseClient,groupId:string,page=0,from?:string,to?:string,payerId?:string):Promise<{rows:SoloBill[];hasMore:boolean}>{
 if(!Number.isSafeInteger(page)||page<0)throw new Error('Trang không hợp lệ');
 if(from&&to)validateDateRange(from,to);
 let query=client.from('solo_bills')
 .select('id,group_id,payer_id,purchased_at,shop,note,total_vnd,solo_bill_items(id,name,quantity,unit_price_vnd),solo_bill_shares(member_id,amount_vnd)')
 .eq('group_id',groupId).is('deleted_at',null);
 if(payerId)query=query.eq('payer_id',payerId);
 if(from)query=query.gte('purchased_at',from);
 if(to)query=query.lte('purchased_at',to);
 const {data,error}=await query.order('purchased_at',{ascending:false}).order('id',{ascending:false})
 .range(page*SOLO_PAGE_SIZE,(page+1)*SOLO_PAGE_SIZE);
 const rows=unwrap(data,error) as SoloBill[];
 return {rows:rows.slice(0,SOLO_PAGE_SIZE),hasMore:rows.length>SOLO_PAGE_SIZE};
}
export async function soloBillTotals(client:SupabaseClient,groupId:string,from:string,to:string,payerId?:string){
 validateDateRange(from,to);
 let total=0,count=0;
 const size=500;
 for(let offset=0;;offset+=size){
  let q=client.from('solo_bills').select('total_vnd').eq('group_id',groupId).is('deleted_at',null).gte('purchased_at',from).lte('purchased_at',to);
  if(payerId)q=q.eq('payer_id',payerId);
  const {data,error}=await q.order('id').range(offset,offset+size-1);
  const rows=unwrap(data,error) as {total_vnd:number}[];
  for(const row of rows)total+=Number(row.total_vnd);
  count+=rows.length;
  if(rows.length<size)return {total,count};
 }
}
export async function soloSaveBill(client:SupabaseClient,input:{
 groupId:string;payerId:string;participants:string[];raw:string;date:string;shop:string;note:string;id?:string;
}):Promise<string>{
 if(!validDate(input.date))throw new Error('Ngày mua không hợp lệ');
 if(!input.payerId||!input.participants.length)throw new Error('Chọn người ứng và người chịu tiền');
 if(new Set(input.participants).size!==input.participants.length)throw new Error('Người chia bị trùng');
 const {data,error}=await client.rpc('solo_save_bill',{
  p_group:input.groupId,p_payer:input.payerId,
  p_items:quickItems(input.raw),p_participants:input.participants,
  p_date:input.date,p_shop:input.shop.trim(),p_note:input.note.trim(),p_bill:input.id||null
 });
 return unwrap(data,error) as string;
}
export async function soloDeleteBill(client:SupabaseClient,billId:string){
 const {error}=await client.rpc('solo_remove_bill',{p_bill:billId});
 if(error)throw new Error(error.message);
}
export async function soloBalances(client:SupabaseClient,groupId:string,asOf?:string):Promise<SoloBalance[]>{
 if(asOf&&!validDate(asOf))throw new Error('Ngày tính công nợ không hợp lệ');
 const {data,error}=await client.rpc('solo_balances',{p_group:groupId,p_as_of:asOf||null});
 return unwrap(data,error) as SoloBalance[];
}
export async function soloPayments(client:SupabaseClient,groupId:string,from?:string,to?:string):Promise<SoloPayment[]>{
 let q=client.from('solo_payments').select('id,group_id,sender_id,receiver_id,amount_vnd,paid_on,method,note,created_at').eq('group_id',groupId);
 if(from)q=q.gte('paid_on',from);
 if(to)q=q.lte('paid_on',to);
 const {data,error}=await q.order('paid_on',{ascending:false}).order('created_at',{ascending:false}).limit(200);
 return unwrap(data,error) as SoloPayment[];
}
export async function soloPay(client:SupabaseClient,input:{
 groupId:string;senderId:string;receiverId:string;amount:number;date:string;method:'cash'|'bank';note:string;
}):Promise<string>{
 if(!validDate(input.date))throw new Error('Ngày thanh toán không hợp lệ');
 if(!Number.isSafeInteger(input.amount)||input.amount<=0)throw new Error('Nhập số tiền nguyên VNĐ lớn hơn 0');
 const {data,error}=await client.rpc('solo_record_payment',{
  p_group:input.groupId,p_sender:input.senderId,p_receiver:input.receiverId,
  p_amount:input.amount,p_date:input.date,p_method:input.method,p_note:input.note.trim()
 });
 return unwrap(data,error) as string;
}
export async function soloPeriods(client:SupabaseClient,groupId:string):Promise<SoloPeriod[]>{
 const {data,error}=await client.from('solo_periods').select('id,group_id,start_date,end_date,closed_at')
 .eq('group_id',groupId).order('end_date',{ascending:false}).limit(100);
 return unwrap(data,error) as SoloPeriod[];
}
export async function soloClose(client:SupabaseClient,groupId:string,from:string,to:string){
 validateDateRange(from,to);
 const {data,error}=await client.rpc('solo_close_period',{p_group:groupId,p_start:from,p_end:to});
 return unwrap(data,error) as string;
}
export function sumBalance(balances:SoloBalance[]):number{
 return balances.reduce((n,x)=>n+Number(x.balance_vnd),0);
}
export function outstanding(balances:SoloBalance[]):{debt:number;credit:number}{
 let debt=0,credit=0;
 for(const b of balances){if(b.balance_vnd<0)debt-=Number(b.balance_vnd);else credit+=Number(b.balance_vnd);}
 return {debt,credit};
}