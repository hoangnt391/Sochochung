import type {SupabaseClient} from '@supabase/supabase-js';
import {parseQuickEntry} from './index.ts';
import {normalizeVietnamesePhone} from './auth.ts';

export type Uid=string;
export type Member={user_id:Uid;name:string};
export type Group={id:string;name:string;owner_id:Uid;created_at:string};
export type Profile={id:Uid;display_name:string;discoverable:boolean};
export type FriendRequest={id:string;sender_id:Uid;receiver_id:Uid;status:string;created_at:string};
export type GroupInvite={id:string;group_id:string;recipient_id:string;invited_by:string;status:string;created_at:string};
export type CloudBillItem={id:string;name:string;quantity:number;unit_price_vnd:number};
export type CloudBill={id:string;group_id:string;payer_id:Uid;shop:string;note:string;purchased_at:string;total_vnd:number;receipt_path?:string|null;created_at:string;deleted_at:string|null;bill_items:CloudBillItem[];bill_shares:{user_id:Uid;amount_vnd:number}[]};
export type CloudPayment={id:string;group_id:string;sender_id:Uid;receiver_id:Uid;amount_vnd:number;confirmed_vnd:number;method:'bank'|'cash';status:'pending'|'confirmed'|'rejected';created_at:string;proof_path:string|null};
export type Balance={user_id:Uid;balance_vnd:number};
function unwrap<T>(data:T|null,error:{message:string}|null):T {
 if(error)throw new Error(error.message);
 if(data===null)throw new Error('Máy chủ không trả về dữ liệu.');
 return data;
}
export async function myProfile(client:SupabaseClient,id:Uid):Promise<Profile>{
 const {data,error}=await client.from('profiles').select('id,display_name,discoverable').eq('id',id).single();
 return unwrap(data,error) as Profile;
}
export async function saveProfile(client:SupabaseClient,id:Uid,name:string,discoverable:boolean){
 const value=name.trim();
 if(value.length<1||value.length>80)throw new Error('Tên cần từ 1 đến 80 ký tự.');
 const {error}=await client.from('profiles').update({display_name:value,discoverable}).eq('id',id);
 if(error)throw new Error(error.message);
}
export async function findContact(client:SupabaseClient,contact:string):Promise<Pick<Profile,'id'|'display_name'>[]>{
 const {data,error}=await client.rpc('find_user_by_contact',{p_contact:normalizeVietnamesePhone(contact)||contact.trim()});
 return (unwrap(data,error) as {user_id:string;display_name:string}[]).map(x=>({id:x.user_id,display_name:x.display_name}));
}
export async function listFriendRequests(client:SupabaseClient):Promise<FriendRequest[]>{
 const {data,error}=await client.from('friend_requests').select('id,sender_id,receiver_id,status,created_at').order('created_at',{ascending:false});
 return unwrap(data,error) as FriendRequest[];
}
export async function listFriends(client:SupabaseClient,me:Uid):Promise<Member[]>{
 const {data,error}=await client.from('friendships').select('user_low,user_high').or('user_low.eq.'+me+',user_high.eq.'+me);
 const rows=unwrap(data,error) as {user_low:string;user_high:string}[];
 const ids=rows.map(x=>x.user_low===me?x.user_high:x.user_low);
 if(!ids.length)return [];
 const {data:p,error:e}=await client.from('profiles').select('id,display_name').in('id',ids);
 return (unwrap(p,e) as {id:string;display_name:string}[]).map(x=>({user_id:x.id,name:x.display_name}));
}
export async function requestFriend(client:SupabaseClient,id:Uid){
 const {data,error}=await client.rpc('request_friend',{p_recipient:id});
 return unwrap(data,error) as string;
}
export async function respondFriend(client:SupabaseClient,id:string,accept:boolean){
 const {error}=await client.rpc('respond_friend',{p_request:id,p_accept:accept});
 if(error)throw new Error(error.message);
}
export async function listGroups(client:SupabaseClient):Promise<Group[]>{
 const {data:rows,error}=await client.from('group_members').select('group_id').order('joined_at',{ascending:false});
 const ids=(unwrap(rows,error) as {group_id:string}[]).map(x=>x.group_id);
 if(!ids.length)return [];
 const {data,error:e}=await client.from('groups').select('id,name,owner_id,created_at').in('id',ids);
 return unwrap(data,e) as Group[];
}
export async function createGroup(client:SupabaseClient,name:string):Promise<string>{
 const {data,error}=await client.rpc('create_group',{p_name:name.trim()});
 return unwrap(data,error) as string;
}
export async function listMembers(client:SupabaseClient,groupId:string):Promise<Member[]>{
 const {data,error}=await client.from('group_members').select('user_id').eq('group_id',groupId);
 const ids=(unwrap(data,error) as {user_id:string}[]).map(x=>x.user_id);
 if(!ids.length)return [];
 const {data:p,error:e}=await client.from('profiles').select('id,display_name').in('id',ids);
 const names=new Map((unwrap(p,e) as {id:string;display_name:string}[]).map(x=>[x.id,x.display_name]));
 return ids.map(id=>({user_id:id,name:names.get(id)||'Thành viên'}));
}
export async function inviteFriend(client:SupabaseClient,groupId:string,friendId:string){
 const {data,error}=await client.rpc('invite_group_member',{p_group:groupId,p_friend:friendId});
 return unwrap(data,error) as string;
}
export async function listGroupInvites(client:SupabaseClient,id:Uid):Promise<GroupInvite[]>{
 const {data,error}=await client.from('group_invites').select('id,group_id,recipient_id,invited_by,status,created_at')
 .eq('recipient_id',id).eq('status','pending').order('created_at',{ascending:false});
 return unwrap(data,error) as GroupInvite[];
}
export async function respondGroupInvite(client:SupabaseClient,id:string,accept:boolean){
 const {error}=await client.rpc('respond_group_invite',{p_invite:id,p_accept:accept});
 if(error)throw new Error(error.message);
}
export const BILL_PAGE_SIZE=40;
export type BillPeriod='all'|'day'|'month';
// Fetch only one page (+1 sentinel row) even when the group has years of history.
// The balances RPC still calculates money across every historical bill.
export async function listBills(client:SupabaseClient,groupId:string,page=0,period:BillPeriod='all',referenceDate?:string):Promise<CloudBill[]>{
 if(!Number.isSafeInteger(page)||page<0)throw new Error('Trang hóa đơn không hợp lệ.');
 let query=client.from('bills').select('id,group_id,payer_id,shop,note,purchased_at,total_vnd,receipt_path,created_at,deleted_at,bill_items(id,name,quantity,unit_price_vnd),bill_shares(user_id,amount_vnd)')
 .eq('group_id',groupId).is('deleted_at',null);
 if(period!=='all'){
  if(!referenceDate||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(referenceDate))throw new Error('Ngày lọc hóa đơn không hợp lệ.');
  if(period==='day')query=query.eq('purchased_at',referenceDate);
  else{
   const [year,month]=referenceDate.split('-').map(Number);
   const start=`${year}-${String(month).padStart(2,'0')}-01`;
   const end=month===12?`${year+1}-01-01`:`${year}-${String(month+1).padStart(2,'0')}-01`;
   query=query.gte('purchased_at',start).lt('purchased_at',end);
  }
 }
 const {data,error}=await query.order('purchased_at',{ascending:false}).order('created_at',{ascending:false}).order('id',{ascending:false})
 .range(page*BILL_PAGE_SIZE,(page+1)*BILL_PAGE_SIZE);
 return unwrap(data,error) as CloudBill[];
}
export function quickItems(raw:string):{name:string;qty:number;price:number}[]{
 const parsed=parseQuickEntry(raw);
 if(parsed.length<1||parsed.length>100||parsed.some(x=>!x.name.trim()||x.amount===null||!Number.isSafeInteger(x.amount)||x.amount<=0)) {
  throw new Error('Kiểm tra tên và số tiền của từng món trước khi lưu.');
 }
 return parsed.map(x=>({name:x.note?x.name+' · '+x.note:x.name,qty:1,price:x.amount!}));
}
export async function saveCloudBill(client:SupabaseClient,input:{groupId:string;raw:string;participants:Uid[];shop:string;note:string;date:string;id?:string;receiptPath?:string|null}){
 if(input.participants.length===0)throw new Error('Phải chọn ít nhất một người chia tiền.');
 const {data,error}=await client.rpc('save_bill',{
  p_group:input.groupId,p_items:quickItems(input.raw),p_participants:input.participants,
  p_shop:input.shop,p_note:input.note,p_date:input.date,
  p_bill:input.id??null,p_receipt:input.receiptPath??null
 });
 return unwrap(data,error) as string;
}
export async function deleteCloudBill(client:SupabaseClient,id:string){
 const {error}=await client.rpc('remove_bill',{p_bill:id});if(error)throw new Error(error.message);
}
export async function closeMonth(client:SupabaseClient,group:string,month:string){
 const {error}=await client.rpc('close_group_month',{p_group:group,p_month:month+'-01'});
 if(error)throw new Error(error.message);
}
export async function listBalances(client:SupabaseClient,groupId:string):Promise<Balance[]>{
 const {data,error}=await client.rpc('group_balances',{p_group:groupId});
 return unwrap(data,error) as Balance[];
}
export function transfersOf(balances:Balance[]):{from:Uid;to:Uid;amount:number}[]{
 const debtors=balances.filter(b=>b.balance_vnd<0).map(b=>({id:b.user_id,n:-b.balance_vnd}));
 const creditors=balances.filter(b=>b.balance_vnd>0).map(b=>({id:b.user_id,n:b.balance_vnd}));
 const out:{from:Uid;to:Uid;amount:number}[]=[];let i=0,j=0;
 while(i<debtors.length&&j<creditors.length){
  const amount=Math.min(debtors[i].n,creditors[j].n);
  if(amount<=0)break;
  out.push({from:debtors[i].id,to:creditors[j].id,amount});
  debtors[i].n-=amount;creditors[j].n-=amount;
  if(!debtors[i].n)i++;if(!creditors[j].n)j++;
 }
 return out;
}
export async function listPayments(client:SupabaseClient,groupId:string):Promise<CloudPayment[]>{
 const {data,error}=await client.from('payments').select('id,group_id,sender_id,receiver_id,amount_vnd,confirmed_vnd,method,status,created_at,proof_path')
 .eq('group_id',groupId).order('created_at',{ascending:false}).limit(300);
 return unwrap(data,error) as CloudPayment[];
}
export async function reportPayment(client:SupabaseClient,group:string,receiver:string,amount:number,method:'bank'|'cash',proof?:string|null){
 if(!Number.isSafeInteger(amount)||amount<=0)throw new Error('Số tiền phải là số nguyên VNĐ dương.');
 const {data,error}=await client.rpc('report_payment',{p_group:group,p_recipient:receiver,p_amount:amount,p_method:method,p_proof:proof??null});
 return unwrap(data,error) as string;
}
export async function decideCloudPayment(client:SupabaseClient,id:string,received:number){
 if(!Number.isSafeInteger(received)||received<0)throw new Error('Số thực nhận không hợp lệ.');
 const {error}=await client.rpc('decide_payment',{p_payment:id,p_received:received});
 if(error)throw new Error(error.message);
}
export async function uploadBankQr(client:SupabaseClient,me:Uid,blob:ArrayBuffer,fileExt='png',bankName='',holderName=''){
 const safeExt=['png','jpg','jpeg','webp'].includes(fileExt)?fileExt:'png';
 if(blob.byteLength>1_500_000)throw new Error('Ảnh QR cần nhỏ hơn 1,5 MB sau khi nén.');
 const path=me+'/'+String(Date.now())+'-'+Math.random().toString(36).slice(2,14)+'.'+safeExt;
 const {error}=await client.storage.from('bank-qr').upload(path,blob,{contentType:'image/'+(safeExt==='jpg'?'jpeg':safeExt),upsert:false});
 if(error)throw new Error(error.message);
 const {error:saveError}=await client.from('bank_qrs').upsert({user_id:me,bank_name:bankName,holder_name:holderName,qr_path:path,updated_at:new Date().toISOString()});
 if(saveError)throw new Error(saveError.message);
 return path;
}
export async function getBankQr(client:SupabaseClient,userId:Uid):Promise<{url:string;bankName:string;holderName:string}|null>{
 const {data,error}=await client.from('bank_qrs').select('qr_path,bank_name,holder_name').eq('user_id',userId).maybeSingle();
 if(error)throw new Error(error.message);
 if(!data)return null;
 const signed=await client.storage.from('bank-qr').createSignedUrl(data.qr_path,600);
 if(signed.error)throw new Error(signed.error.message);
 return {url:signed.data.signedUrl,bankName:data.bank_name,holderName:data.holder_name};
}
export async function uploadReceipt(client:SupabaseClient,group:Uid,me:Uid,blob:ArrayBuffer,ext='jpg'){
 if(blob.byteLength>1_500_000)throw new Error('Ảnh cần nhỏ hơn 1,5 MB sau khi nén để tiết kiệm dung lượng.');
 const safe=['jpg','jpeg','png','webp'].includes(ext)?ext:'jpg';
 const path=group+'/'+me+'/'+String(Date.now())+'-'+Math.random().toString(36).slice(2,14)+'.'+safe;
 const {error}=await client.storage.from('receipts').upload(path,blob,{contentType:'image/'+(safe==='jpg'?'jpeg':safe),upsert:false});
 if(error)throw new Error(error.message);
 return path;
}
export async function getReceiptUrl(client:SupabaseClient,path:string){
 const {data,error}=await client.storage.from('receipts').createSignedUrl(path,600);
 if(error)throw new Error(error.message);
 return data.signedUrl;
}
