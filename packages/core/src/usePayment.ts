import {useCallback,useEffect,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {SoloMember,SoloBalance} from './solo.ts';
import {validDate} from './solo.ts';
import {type BankAccount,type PaymentBill,listBankAccounts,saveBankAccount,deleteBankAccount,listPaymentBills,createPaymentBill,confirmPaymentBill,cancelPaymentBill,pairLimit,parseVnd,todayISO} from './payment.ts';
export type PanelProps={client:SupabaseClient;groupId:string;members:SoloMember[]};
export type PaymentProps=PanelProps&{balances:SoloBalance[];refresh:()=>Promise<void>;openAccounts:()=>void;uuid:()=>string};
const errorText=(e:unknown)=>e instanceof Error?e.message:'Không thể thực hiện thao tác.';
function useTask(){
 const lock=useRef(false);const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 async function run(fn:()=>Promise<void>,message=''){
  if(lock.current)return;lock.current=true;setBusy(true);setError('');setMessage('');
  try{await fn();setMessage(message);}catch(e){setError(errorText(e));}finally{lock.current=false;setBusy(false);}
 }
 return {busy,error,message,run,setError};
}
function useAccountList({client,groupId,members}:PanelProps){
 const key=members.filter(m=>m.group_id===groupId).map(m=>m.id).sort().join(',');
 const [accounts,setAccounts]=useState<BankAccount[]>([]),[loading,setLoading]=useState(true),[loadError,setLoadError]=useState('');
 const refresh=useCallback(async()=>{
  setLoading(true);setLoadError('');
  try{setAccounts(await listBankAccounts(client,key?key.split(','):[]));}
  catch(e){setLoadError(errorText(e));throw e;}finally{setLoading(false);}
 },[client,key]);
 useEffect(()=>{void refresh().catch(()=>{});},[refresh]);
 // Never expose accounts belonging to a different group, even during an async refresh.
 const ids=new Set(key.split(','));
 return {accounts:accounts.filter(a=>ids.has(a.member_id)),refresh,loading,loadError};
}
const empty=(member=''):Omit<BankAccount,'id'>=>({member_id:member,bank_bin:'',bank_name:'',account_number:'',account_name:'',is_default:false});
export function useBankPanel(props:PanelProps){
 const list=useAccountList(props),task=useTask();
 const members=props.members.filter(m=>m.group_id===props.groupId);
 const [draft,setDraft]=useState(empty()),[editing,setEditing]=useState<string|null>(null),[selected,setSelected]=useState<string|null>(null);
 const member=members.some(m=>m.id===draft.member_id)?draft.member_id:members[0]?.id||'';
 const accounts=list.accounts.filter(a=>a.member_id===member);
 const update=(field:keyof Omit<BankAccount,'id'>,value:string|boolean)=>setDraft(d=>({...d,member_id:member,[field]:value}));
 const selectMember=(id:string)=>{setDraft(empty(id));setEditing(null);setSelected(null);};
 const reset=()=>{setDraft(empty(member));setEditing(null);};
 const edit=(a:BankAccount)=>{setDraft(a);setEditing(a.id);setSelected(null);};
 const save=()=>task.run(async()=>{await saveBankAccount(props.client,{...draft,member_id:member},editing);reset();await list.refresh();},'Đã lưu tài khoản ngân hàng.');
 const remove=(id:string)=>task.run(async()=>{await deleteBankAccount(props.client,id);if(editing===id)reset();if(selected===id)setSelected(null);await list.refresh();},'Đã xóa tài khoản.');
 return {...list,...task,members,member,accounts,draft,editing,selected,setSelected,update,selectMember,reset,edit,save,remove};
}
export function usePaymentPanel(props:PaymentProps){
 const {client,groupId,balances,uuid}=props;
 const list=useAccountList(props),task=useTask();
 const members=props.members.filter(m=>m.group_id===groupId);
 const ids=new Set(members.map(m=>m.id));
 const current=balances.filter(b=>ids.has(b.member_id));
 const name=(id:string)=>members.find(m=>m.id===id)?.name||id.slice(0,8);
 const debtors=current.filter(b=>Number(b.balance_vnd)<0),creditors=current.filter(b=>Number(b.balance_vnd)>0);
 const [sender,setSender]=useState(''),[receiver,setReceiver]=useState(''),[mode,setMode]=useState<'full'|'partial'>('full'),[method,setMethod]=useState<'bank'|'cash'>('bank');
 const [amount,setAmount]=useState(''),[note,setNote]=useState(''),[bankId,setBankId]=useState(''),[paidDate,setPaidDate]=useState(todayISO);
 const [bills,setBills]=useState<PaymentBill[]>([]),[selected,setSelected]=useState<string|null>(null),[loading,setLoading]=useState(true),[loadError,setLoadError]=useState('');
 const request=useRef<{key:string;id:string}|null>(null);
 const refreshBills=useCallback(async()=>{
  setLoading(true);setLoadError('');
  try{setBills(await listPaymentBills(client,groupId));}
  catch(e){setLoadError(errorText(e));throw e;}finally{setLoading(false);}
 },[client,groupId]);
 useEffect(()=>{void refreshBills().catch(()=>{});},[refreshBills]);
 const receiverAccounts=list.accounts.filter(a=>a.member_id===receiver);
 const currentBank=receiverAccounts.find(a=>a.id===bankId)||receiverAccounts.find(a=>a.is_default)||receiverAccounts[0];
 const limit=pairLimit(current,sender,receiver);
 const value=mode==='full'?limit:parseVnd(amount);
 const canCreate=!loading&&!loadError&&!task.busy&&limit>0&&Number.isSafeInteger(value)&&value>0&&value<=limit&&(method==='cash'||(!list.loading&&!list.loadError&&!!currentBank&&currentBank.account_number.length<=19));
 const create=()=>task.run(async()=>{
  if(!canCreate)throw Error('Kiểm tra lại số tiền và người nhận.');
  const args={group:groupId,sender,receiver,mode,amount:value,method,bank:method==='bank'?currentBank!.id:null,note:note.trim()};
  const key=JSON.stringify({...args,amount:mode==='full'?null:value});
  if(request.current?.key!==key)request.current={key,id:uuid()};
  const id=await createPaymentBill(client,{id:request.current.id,...args});
  setSelected(id);await refreshBills();request.current=null;setAmount('');setNote('');
 },'Đã lập phiếu. Công nợ chưa thay đổi.');
 const active=bills.find(b=>b.id===selected)||null;
 const confirm=()=>task.run(async()=>{
  if(!active||active.status!=='pending')return;
  if(!validDate(paidDate)||paidDate>todayISO())throw Error('Ngày nhận tiền không hợp lệ.');
  await confirmPaymentBill(client,active.id,paidDate);
  await Promise.all([refreshBills(),props.refresh()]);
 },'Đã xác nhận nhận tiền và cập nhật công nợ.');
 const cancel=()=>task.run(async()=>{if(!active||active.status!=='pending')return;await cancelPaymentBill(client,active.id);await refreshBills();},'Đã hủy phiếu. Công nợ không thay đổi.');
 return {...task,loading,loadError,accountError:list.loadError,accountsLoading:list.loading,refreshBills,refreshAccounts:list.refresh,
  name,debtors,creditors,sender,setSender,receiver,setReceiver:(v:string)=>{setReceiver(v);setBankId('');},mode,setMode,method,setMethod,amount,setAmount,note,setNote,paidDate,setPaidDate,
  receiverAccounts,currentBank,setBankId,limit,value,canCreate,create,bills,active,setSelected,confirm,cancel};
}
