'use client';

import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {authClient} from '../lib/supabase';
import {useAuthIdentity} from './components/AuthGate';
import {parseQuickEntry} from '../../../packages/core/src/index';
import {receiptOcrToQuickEntry} from '../../../packages/core/src/ocr';
import {
 type SoloGroup,type SoloMember,type SoloBill,type SoloBalance,type SoloPayment,type SoloPeriod,
 SOLO_PAGE_SIZE,validDate,dateBefore,validateDateRange,money,
 soloGroups,soloCreateGroup,soloDeleteGroup,soloMembers,soloAddMember,soloRenameMember,
 soloBills,soloSaveBill,soloDeleteBill,soloBalances,soloPayments,soloPay,soloPeriods,soloClose,outstanding
} from '../../../packages/core/src/solo';

type Tab='home'|'bills'|'new'|'debt'|'groups';
const tabs:[Tab,string][]=[
 ['home','⌂ Tổng quan'],['bills','▤ Hóa đơn'],['new','＋ Thêm đơn'],['debt','⇄ Công nợ'],['groups','♧ Nhóm & Thành viên']
];
const localDate=()=>{
 const d=new Date();
 return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
};
const displayDate=(v:string)=>v.split('-').reverse().join('/');
const startMonth=()=>localDate().slice(0,7)+'-01';
type Preview={start:string;end:string;opening:SoloBalance[];ending:SoloBalance[]};
export default function Home(){
 const {userId,email,logout}=useAuthIdentity();
 const client=authClient!;
 const [tab,setTab]=useState<Tab>('home');
 const [groups,setGroups]=useState<SoloGroup[]>([]);
 const [groupId,setGroupId]=useState('');
 const [members,setMembers]=useState<SoloMember[]>([]);
 const [bills,setBills]=useState<SoloBill[]>([]);
 const [hasMore,setHasMore]=useState(false);
 const [balances,setBalances]=useState<SoloBalance[]>([]);
 const [payments,setPayments]=useState<SoloPayment[]>([]);
 const [periods,setPeriods]=useState<SoloPeriod[]>([]);
 const [loaded,setLoaded]=useState(false);
 const [working,setWorking]=useState(false);
 const [scanning,setScanning]=useState(false);
 const [message,setMessage]=useState('');
 const [error,setError]=useState(false);
 const [groupName,setGroupName]=useState('');
 const [memberName,setMemberName]=useState('');
 const [page,setPage]=useState(0);
 const [filterFrom,setFilterFrom]=useState('');
 const [filterTo,setFilterTo]=useState('');
 const [queryFrom,setQueryFrom]=useState('');
 const [queryTo,setQueryTo]=useState('');
 const [selectedBill,setSelectedBill]=useState<string|null>(null);
 const [billId,setBillId]=useState<string|null>(null);
 const [payer,setPayer]=useState('');
 const [participants,setParticipants]=useState<string[]>([]);
 const [date,setDate]=useState(localDate());
 const [shop,setShop]=useState('');
 const [raw,setRaw]=useState('');
 const [note,setNote]=useState('');
 const [sender,setSender]=useState('');
 const [receiver,setReceiver]=useState('');
 const [amount,setAmount]=useState('');
 const [paidDate,setPaidDate]=useState(localDate());
 const [method,setMethod]=useState<'cash'|'bank'>('cash');
 const [paymentNote,setPaymentNote]=useState('');
 const [rangeStart,setRangeStart]=useState(startMonth());
 const [rangeEnd,setRangeEnd]=useState(localDate());
 const [preview,setPreview]=useState<Preview|null>(null);
 const [periodBills,setPeriodBills]=useState<SoloBill[]>([]);
 const [periodError,setPeriodError]=useState('');
 const [periodLoading,setPeriodLoading]=useState(false);
 const [periodPage,setPeriodPage]=useState(0);
 const [periodMore,setPeriodMore]=useState(false);
 const requestRef=useRef(0);
 useEffect(()=>{setPeriodPage(0);},[groupId,rangeStart,rangeEnd]);
 useEffect(()=>{
  if(tab!=='debt'||!groupId)return;
  let live=true;setPeriodLoading(true);setPeriodError('');setPeriodBills([]);
  soloBills(client,groupId,periodPage,rangeStart,rangeEnd).then(r=>{if(live){setPeriodBills(r.rows);setPeriodMore(r.hasMore);}}).catch(e=>{if(live)setPeriodError(e instanceof Error?e.message:'Không tải được hóa đơn');}).finally(()=>{if(live)setPeriodLoading(false);});
  return ()=>{live=false;};
 },[client,tab,groupId,periodPage,rangeStart,rangeEnd,bills]);
 const active=groups.find(g=>g.id===groupId);
 const names=useCallback((id:string)=>members.find(m=>m.id===id)?.name||id.slice(0,8),[members]);
 const bMap=useMemo(()=>new Map(balances.map(b=>[b.member_id,Number(b.balance_vnd)])),[balances]);
 const totals=outstanding(balances);
 const parsed=useMemo(()=>parseQuickEntry(raw),[raw]);
 const total=parsed.reduce((sum,i)=>sum+(i.amount||0),0);
 const show=(text:string,bad=false)=>{setMessage(text);setError(bad);};
 const run=async(fn:()=>Promise<void>,success='')=>{
  if(working)return;
  setWorking(true);show('');
  try{await fn();if(success)show(success);}
  catch(e){const t=e instanceof Error?e.message:'Có lỗi xảy ra';show(t.includes('solo_')||t.includes('schema cache')||t.includes('Could not find the table')||t.includes('PGRST')?'Cơ sở dữ liệu chưa nâng cấp lên chế độ một người. Cần chạy migration 005 trong Supabase. Chi tiết: '+t:t,true);}
  finally{setWorking(false);}
 };
 const refreshGroups=useCallback(async()=>{
  const gs=await soloGroups(client);
  setGroups(gs);
  setGroupId(previous=>gs.some(g=>g.id===previous)?previous:(gs[0]?.id||''));
 },[client]);
 const refresh=useCallback(async(id:string,pg=page,from=queryFrom,to=queryTo)=>{
  if(!id)return;
  const ticket=++requestRef.current;
  const [m,b,bal,p,closed]=await Promise.all([
   soloMembers(client,id),soloBills(client,id,pg,from||undefined,to||undefined),
   soloBalances(client,id),soloPayments(client,id),soloPeriods(client,id)
  ]);
  if(ticket!==requestRef.current)return;
  setMembers(m);setBills(b.rows);setHasMore(b.hasMore);
  setBalances(bal);setPayments(p);setPeriods(closed);
 },[client,page,queryFrom,queryTo]);
 useEffect(()=>{
  refreshGroups().catch(e=>show(e instanceof Error?e.message:'Không kết nối được Supabase',true))
  .finally(()=>setLoaded(true));
 },[refreshGroups]);
 useEffect(()=>{
  if(!groupId){requestRef.current++;setMembers([]);setBills([]);setBalances([]);setPayments([]);setPeriods([]);setPreview(null);return;}
  refresh(groupId).catch(e=>show(e instanceof Error?e.message:'Không tải được dữ liệu. Hãy kiểm tra migration 005.',true));
 },[groupId,refresh]);
 const selectGroup=(id:string)=>{setPage(0);setSelectedBill(null);setPreview(null);setGroupId(id);};
 const newBill=()=>{setBillId(null);setRaw('');setShop('');setNote('');setDate(localDate());setPayer(members[0]?.id||'');setParticipants(members.map(m=>m.id));setTab('new');};
 const editBill=(bill:SoloBill)=>{
  setBillId(bill.id);setRaw(bill.solo_bill_items.map(i=>i.name+' '+i.quantity*i.unit_price_vnd+'đ').join('\n'));
  setShop(bill.shop);setNote(bill.note);setDate(bill.purchased_at);setPayer(bill.payer_id);
  setParticipants(bill.solo_bill_shares.map(s=>s.member_id));setTab('new');
 };
 const scanReceipt=async(file:File|null)=>{
  if(!file||scanning)return;
  if(!file.type.startsWith('image/')){show('Chỉ hỗ trợ ảnh.',true);return;}
  setScanning(true);
  let worker:import('tesseract.js').Worker|null=null;
  try{
   const {createWorker}=await import('tesseract.js');
   worker=await createWorker('vie+eng',1,{cacheMethod:'none'});
   const scanned=await worker.recognize(file);
   const extracted=receiptOcrToQuickEntry(scanned.data.text);
   if(!extracted)throw Error('Không tìm thấy tên món và giá. Hãy nhập tay hoặc chụp rõ hơn.');
   setRaw(old=>old.trim()?old.trim()+'\n'+extracted:extracted);
   show('Đã nhận dạng. Ảnh không tải lên máy chủ. Kiểm tra lại từng dòng trước khi lưu.');
  }catch(e){show(e instanceof Error?e.message:'Không đọc được hóa đơn',true);}
  finally{if(worker)await worker.terminate();setScanning(false);}
 };
 const refreshAfter=async()=>{await refreshGroups();if(groupId)await refresh(groupId);};
 const submitBill=()=>void run(async()=>{
  if(!groupId)throw Error('Hãy tạo nhóm trước');
  const result=await soloSaveBill(client,{groupId,payerId:payer,participants,raw,date,shop,note,id:billId||undefined});
  setBillId(null);setSelectedBill(result);setTab('bills');setPage(0);
  await refresh(groupId,0);
 },'Hóa đơn đã lưu. Công nợ cập nhật tự động.');
 const recordPayment=()=>void run(async()=>{
  const n=Number(amount.replace(/[\s.,]/g,''));
  await soloPay(client,{groupId,senderId:sender,receiverId:receiver,amount:n,date:paidDate,method,note:paymentNote});
  setAmount('');setPaymentNote('');await refresh(groupId);
 },'Đã ghi thanh toán. Nếu trả thiếu, số nợ còn lại được cộng dồn sang kỳ sau.');
 const seePeriod=async()=>{
  if(!groupId)return;
  validateDateRange(rangeStart,rangeEnd);
  const [opening,ending]=await Promise.all([
   soloBalances(client,groupId,dateBefore(rangeStart)),soloBalances(client,groupId,rangeEnd)
  ]);
  setPreview({start:rangeStart,end:rangeEnd,opening,ending});
 };
 const previewMap=new Map(preview?.opening.map(b=>[b.member_id,Number(b.balance_vnd)])||[]);
 const previewEnd=new Map(preview?.ending.map(b=>[b.member_id,Number(b.balance_vnd)])||[]);
 const closePeriod=()=>void run(async()=>{
  validateDateRange(rangeStart,rangeEnd);
  if(!window.confirm('Chốt công nợ từ '+displayDate(rangeStart)+' đến '+displayDate(rangeEnd)+'? Hóa đơn và thanh toán trước ngày chốt sẽ bị khóa. Nợ chưa trả vẫn chuyển sang kỳ sau.'))return;
  await soloClose(client,groupId,rangeStart,rangeEnd);
  await refresh(groupId);await seePeriod();
 },'Đã chốt kỳ. Nợ chưa trả vẫn giữ nguyên.');
 const inputDate=(label:string,value:string,set:(v:string)=>void)=><label>{label}<input type="date" value={value} onChange={e=>set(e.target.value)}/><small>{displayDate(value)}</small></label>;
 const title=tabs.find(t=>t[0]===tab)?.[1];
 const debtors=balances.filter(b=>Number(b.balance_vnd)<0);
 const creditors=balances.filter(b=>Number(b.balance_vnd)>0);
 return <main className="shell">
  <aside className="sidebar">
   <div className="logo">🛒 Sổ Chợ Chung</div>
   <p className="sideline">Sổ riêng tư · Một người quản lý</p>
   <nav>{tabs.map(([t,label])=><button className={'navItem '+(t===tab?'active':'')} key={t} onClick={()=>{if(t==='new')newBill();else setTab(t);}}>{label}</button>)}</nav>
   <div className="sidefoot">{email||userId.slice(0,8)}<div>Nhóm: <b>{active?.name||'Chưa có'}</b></div><button className="soft" onClick={()=>void logout()}>Đăng xuất</button></div>
  </aside>
  <div className="workspace">
   <header className="topbar"><div><div className="breadcrumbs">Sổ Chợ Chung / {active?.name||'Tạo nhóm'}</div><h1>{title}</h1></div>
    <button className="round" aria-label="Đăng xuất" onClick={()=>void logout()}>↪</button></header>
   <div className="content">
    {message&&<div role={error?'alert':'status'} className={'alert '+(error?'authError':'authSuccess')}>{message}<button onClick={()=>show('')}>×</button></div>}
    {!loaded&&<p className="hint">Đang tải sổ...</p>}
    <div className="toolbar">
     <label className="smallLabel">Nhóm đang quản lý
      <select className="groupSelect" value={groupId} onChange={e=>selectGroup(e.target.value)}>
       <option value="">Chọn nhóm</option>{groups.map(g=><option value={g.id} key={g.id}>{g.name}</option>)}
      </select>
     </label>
     <div className="actions"><button className="soft" disabled={!groupId} onClick={()=>void run(()=>refresh(groupId))}>↻ Cập nhật</button>
      <button className="primary" onClick={()=>setTab('groups')}>Quản lý nhóm</button></div>
    </div>
    {!groupId&&tab!=='groups'&&<section className="panel"><h2>Chưa có nhóm</h2>
     <p>Tạo nhóm và đặt tên các thành viên. Họ không phải đăng ký hay truy cập ứng dụng.</p>
     <button className="primary" onClick={()=>setTab('groups')}>Tạo nhóm đầu tiên</button></section>}
    {tab==='groups'&&<>
      <div className="panel"><h2>Tạo nhóm mới</h2><div className="grid2">
       <label>Tên nhóm<input value={groupName} maxLength={100} placeholder="Nhóm gia đình, nhà trọ..." onChange={e=>setGroupName(e.target.value)}/></label>
       <div className="actions"><button className="primary" disabled={working||!groupName.trim()} onClick={()=>void run(async()=>{
        const id=await soloCreateGroup(client,groupName);setGroupName('');await refreshGroups();selectGroup(id);
       },'Đã tạo nhóm mới.')}>＋ Tạo nhóm</button></div>
      </div></div>
      <div className="panel"><h2>Nhóm của mày</h2>
       {groups.map(g=><div className="line" key={g.id}><span><b>{g.name}</b>{g.id===groupId?' · Đang chọn':''}</span>
        <div className="actions"><button className="soft" onClick={()=>selectGroup(g.id)}>Mở nhóm</button>
        <button className="danger" disabled={working} onClick={()=>{if(window.confirm('Ẩn nhóm "'+g.name+'" khỏi ứng dụng? Dữ liệu vẫn được giữ trong máy chủ để tránh mất sổ.'))
         void run(async()=>{await soloDeleteGroup(client,g.id);await refreshGroups();},'Đã ẩn nhóm.');}}>Xóa nhóm</button></div></div>)}
       {!groups.length&&<p className="hint">Chưa có nhóm nào.</p>}
      </div>
      {groupId&&<div className="panel"><h2>Thành viên ảo · Không cần tài khoản</h2>
       <div className="grid2"><label>Tên thành viên mới<input maxLength={100} value={memberName} onChange={e=>setMemberName(e.target.value)} placeholder="Ví dụ: Bố, Mẹ, Anh Hùng..."/></label>
        <div className="actions"><button className="primary" disabled={working||!memberName.trim()} onClick={()=>void run(async()=>{
         await soloAddMember(client,groupId,memberName);setMemberName('');await refresh(groupId);
        },'Đã thêm thành viên.')}>＋ Thêm người</button></div>
       </div>
       {members.map(m=><div className="line" key={m.id}><span>{m.name}</span>
        <button className="soft" onClick={()=>{const next=window.prompt('Tên mới cho '+m.name,m.name);
         if(next&&next.trim()!==m.name)void run(async()=>{await soloRenameMember(client,m.id,next);await refresh(groupId);},'Đã đổi tên.');}}>Đổi tên</button>
       </div>)}
       <p className="hint">Thành viên là tên do mày tự nhập. Không đăng nhập, không gửi lời mời, không có kết nối Realtime từ các thành viên.</p>
      </div>}
    </>}
    {tab==='home'&&groupId&&<>
     <section className="hero"><div>Công nợ nhóm · tính cả các kỳ trước</div>
      <strong>{money(totals.debt)}</strong>
      <div className="heroGrid"><div>Chưa thanh toán<b>{debtors.length} người</b></div><div>Người cần nhận<b>{creditors.length} người</b></div><div>Hóa đơn đang xem<b>{bills.length}</b></div></div>
     </section>
     <div className="actions"><button className="primary" onClick={newBill}>＋ Thêm hóa đơn</button>
      <button className="soft" onClick={()=>setTab('debt')}>Xem và thu công nợ</button></div>
     <h2>Công nợ hiện tại</h2>
     {members.map(m=><div className="billcard" key={m.id}><span><b>{m.name}</b></span>
      <strong className={(bMap.get(m.id)||0)<0?'negative':'positive'}>
       {(bMap.get(m.id)||0)<0?'Cần trả ':'Được nhận '}{money(Math.abs(bMap.get(m.id)||0))}</strong></div>)}
     <h2>Hóa đơn gần đây</h2>
     {bills.slice(0,5).map(b=><button className="billcard" key={b.id} onClick={()=>{setSelectedBill(b.id);setTab('bills');}}>
      <span><b>{b.shop||'Đi chợ'}</b><small>{displayDate(b.purchased_at)} · {names(b.payer_id)} ứng tiền</small></span>
      <strong>{money(b.total_vnd)}</strong></button>)}
    </>}
    {tab==='bills'&&groupId&&<>
     <div className="panel"><h2>Lọc hóa đơn theo khoảng ngày</h2>
      <div className="grid2">{inputDate('Từ ngày',filterFrom,setFilterFrom)}{inputDate('Đến ngày',filterTo,setFilterTo)}</div>
      <div className="actions"><button className="primary" onClick={()=>{
       try{if(filterFrom&&filterTo)validateDateRange(filterFrom,filterTo);setPage(0);setQueryFrom(filterFrom);setQueryTo(filterTo);}
       catch(e){show(e instanceof Error?e.message:'Ngày không hợp lệ',true);}
      }}>Áp dụng lọc</button><button className="soft" onClick={()=>{setFilterFrom('');setFilterTo('');setQueryFrom('');setQueryTo('');setPage(0);}}>Xem tất cả</button></div>
      <p className="hint">Có thể xem từng ngày, một tuần hoặc khoảng ngày nhận lương tùy chọn.</p>
     </div>
     <div className="toolbar"><h2>Danh sách hóa đơn · Trang {page+1}</h2><button className="primary" onClick={newBill}>＋ Thêm hóa đơn</button></div>
     {bills.map(b=><section className="panel" key={b.id}><button className="billcard" onClick={()=>setSelectedBill(old=>old===b.id?null:b.id)}>
      <span><b>{b.shop||'Đi chợ'}</b><small>{displayDate(b.purchased_at)} · {names(b.payer_id)} trả trước · {b.solo_bill_shares.map(x=>names(x.member_id)).join(', ')}</small></span>
      <strong>{money(b.total_vnd)}</strong></button>
      {selectedBill===b.id&&<>
       {b.solo_bill_items.map(i=><div className="line" key={i.id}><span>{i.name} × {i.quantity}</span><b>{money(i.quantity*Number(i.unit_price_vnd))}</b></div>)}
       {b.solo_bill_shares.map(x=><div className="line" key={x.member_id}><span>Phần {names(x.member_id)}</span><b>{money(x.amount_vnd)}</b></div>)}
       {b.note&&<p className="hint">{b.note}</p>}
       <div className="actions"><button className="soft" onClick={()=>editBill(b)}>Sửa hóa đơn</button>
        <button className="danger" onClick={()=>{if(window.confirm('Xóa hóa đơn này?'))void run(async()=>{await soloDeleteBill(client,b.id);setSelectedBill(null);await refresh(groupId);},'Đã xóa hóa đơn.');}}>Xóa</button></div>
      </>}
     </section>)}
     {!bills.length&&<div className="panel">Không có hóa đơn trong khoảng thời gian này.</div>}
     <div className="actions"><button className="soft" disabled={page===0} onClick={()=>setPage(p=>Math.max(0,p-1))}>← Trang trước</button>
      <b>Trang {page+1}</b><button className="soft" disabled={!hasMore} onClick={()=>setPage(p=>p+1)}>Trang sau →</button></div>
     <p className="hint">{SOLO_PAGE_SIZE} hóa đơn mỗi trang. Số dư công nợ được tính trên toàn bộ lịch sử, không chỉ các đơn đang hiển thị.</p>
    </>}
    {tab==='new'&&groupId&&<div className="editor"><section className="panel"><h2>{billId?'Sửa hóa đơn':'Thêm hóa đơn'}</h2>
      {inputDate('Ngày mua',date,setDate)}
      <label>Cửa hàng / nơi mua<input value={shop} onChange={e=>setShop(e.target.value)} placeholder="Chợ sáng"/></label>
      <label>Ai ứng tiền?<select value={payer} onChange={e=>setPayer(e.target.value)}>
       <option value="">Chọn người ứng</option>{members.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
      <label>Danh sách món (mỗi dòng một món)<textarea rows={8} value={raw} onChange={e=>setRaw(e.target.value)}
       placeholder={'35k trứng\n25k rau\nThịt gà 120k'}/></label>
      <label>📷 Chụp ảnh để lấy chữ (không lưu ảnh)<input type="file" accept="image/*" capture="environment"
       disabled={scanning} onChange={e=>{const f=e.target.files?.[0]||null;e.target.value='';void scanReceipt(f);}}/></label>
      {scanning&&<p className="hint">Đang đọc chữ trên thiết bị…</p>}
      <label>Ghi chú<textarea rows={2} value={note} onChange={e=>setNote(e.target.value)}/></label>
      <h2>Những người chịu tiền</h2>
      <div className="checkboxes">{members.map(m=><label key={m.id}><input type="checkbox"
       checked={participants.includes(m.id)} onChange={e=>setParticipants(old=>e.target.checked?[...old,m.id]:old.filter(x=>x!==m.id))}/>{m.name}</label>)}</div>
     </section><section className="panel"><h2>Xem lại trước khi lưu</h2>
      {parsed.map((r,i)=><div className="line" key={i}><span>{r.name||'Chưa nhận dạng'}</span><b>{r.amount===null?'Thiếu giá':money(r.amount)}</b></div>)}
      <div className="line big"><span>Tổng</span><b>{money(total)}</b></div>
      <p className="hint">Chỉ tên món, tiền và người chia được lưu. Thành viên không cần mở ứng dụng.</p>
      <button className="primary full" disabled={working||!payer||!participants.length||!parsed.length||parsed.some(r=>r.amount===null)}
       onClick={submitBill}>{working?'Đang lưu…':billId?'Lưu sửa hóa đơn':'Lưu hóa đơn'}</button>
      <button className="soft full" onClick={()=>setTab('bills')}>Quay lại danh sách</button>
     </section></div>}
    {tab==='debt'&&groupId&&<>
     <section className="hero"><div>Tổng nợ còn tồn · cộng dồn các kỳ</div>
      <strong>{money(totals.debt)}</strong><div className="heroGrid">
       <div>Người còn nợ<b>{debtors.length}</b></div><div>Người chờ nhận<b>{creditors.length}</b></div></div>
     </section>
     <div className="splitCols"><div className="panel"><h2>Công nợ từng thành viên</h2>
      {members.map(m=><div className="line" key={m.id}><span>{m.name}</span><b className={(bMap.get(m.id)||0)<0?'negative':'positive'}>
       {(bMap.get(m.id)||0)<0?'−':'+'}{money(Math.abs(bMap.get(m.id)||0))}</b></div>)}
      <p className="hint">Số âm là cần trả, số dương là được nhận. Tổng hai phía cân bằng.</p>
     </div>
     <div className="panel"><h2>Ghi nhận thanh toán</h2>
      <p className="hint">Mày ghi thay mọi người, không cần SMS, chờ xác nhận hay truy cập tài khoản của họ.</p>
      <label>Ai trả tiền?<select value={sender} onChange={e=>setSender(e.target.value)}>
       <option value="">Chọn người còn nợ</option>{debtors.map(b=><option key={b.member_id} value={b.member_id}>{names(b.member_id)} · nợ {money(-b.balance_vnd)}</option>)}</select></label>
      <label>Trả cho ai?<select value={receiver} onChange={e=>setReceiver(e.target.value)}>
       <option value="">Chọn người cần nhận</option>{creditors.map(b=><option key={b.member_id} value={b.member_id}>{names(b.member_id)} · nhận {money(b.balance_vnd)}</option>)}</select></label>
      <label>Số tiền đã trả (VNĐ)<input inputMode="numeric" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="Ví dụ 50000"/></label>
      {inputDate('Ngày thanh toán',paidDate,setPaidDate)}
      <label>Hình thức<select value={method} onChange={e=>setMethod(e.target.value as 'cash'|'bank')}>
       <option value="cash">Tiền mặt</option><option value="bank">Chuyển khoản</option></select></label>
      <label>Ghi chú<input value={paymentNote} maxLength={500} onChange={e=>setPaymentNote(e.target.value)}/></label>
      <button className="primary full" disabled={working||!sender||!receiver||!amount.trim()} onClick={recordPayment}>Xác nhận đã thanh toán</button>
      <p className="hint">Nếu trả thiếu, hệ thống chỉ trừ phần đã trả; số còn lại tự chuyển sang kỳ sau.</p>
     </div></div>
     <section className="panel"><h2>Xem và chốt công nợ theo ngày nhận lương</h2>
      <div className="grid2">{inputDate('Từ ngày',rangeStart,setRangeStart)}{inputDate('Đến ngày',rangeEnd,setRangeEnd)}</div>
      <div className="actions"><button className="soft" onClick={()=>void run(seePeriod)}>Xem công nợ kỳ này</button>
       <button className="primary" disabled={working} onClick={closePeriod}>Chốt kỳ ngày đã chọn</button></div>
      {preview&&<><h2>Kỳ {displayDate(preview.start)} → {displayDate(preview.end)}</h2>
       <div className="tablewrap"><table><thead><tr><th>Thành viên</th><th className="right">Đầu kỳ</th><th className="right">Phát sinh ròng</th><th className="right">Cuối kỳ</th></tr></thead><tbody>
       {members.map(m=>{const opening=previewMap.get(m.id)||0,ending=previewEnd.get(m.id)||0;
        return <tr key={m.id}><td>{m.name}</td><td className="right">{money(opening)}</td>
         <td className="right">{money(ending-opening)}</td><td className="right"><b>{money(ending)}</b></td></tr>;})}
       </tbody></table></div>
       <p className="hint">Số dư cuối kỳ gồm cả dư đầu kỳ. Không xóa nợ khi chốt. Kỳ sau bắt đầu với số dư này.</p></>}
      <h2>Các kỳ đã chốt</h2>
      {periods.map(p=><div className="line" key={p.id}><span>{displayDate(p.start_date)} → {displayDate(p.end_date)}</span>
       <button className="soft" onClick={()=>{setRangeStart(p.start_date);setRangeEnd(p.end_date);
        void run(async()=>{const [opening,ending]=await Promise.all([
         soloBalances(client,groupId,dateBefore(p.start_date)),soloBalances(client,groupId,p.end_date)
        ]);setPreview({start:p.start_date,end:p.end_date,opening,ending});});}}>Xem sổ kỳ</button></div>)}
      {!periods.length&&<p className="hint">Chưa chốt kỳ nào. Mày có thể chọn 22/12–18/01 hoặc bất kỳ ngày nào.</p>}
     </section>
     <section className="panel"><h2>Chi tiết chi tiêu trong kỳ</h2>
      <p className="hint">{displayDate(rangeStart)} – {displayDate(rangeEnd)}</p>
      {periodLoading?<p>Đang tải…</p>:periodError?<p role="alert">{periodError}</p>:<>
      <div className="tablewrap"><table style={{minWidth:560}}><thead><tr><th>Ngày chi</th><th>Người chi</th><th>Số tiền (nội dung)</th><th>Nhận chia</th></tr></thead><tbody>
      {[...periodBills].reverse().map(b=><tr key={b.id}><td style={{whiteSpace:'nowrap'}}>{displayDate(b.purchased_at)}</td><td>{names(b.payer_id)}</td><td><b>{money(b.total_vnd)}</b><div>({b.solo_bill_items.map(i=>i.name).join(', ')})</div></td><td>{b.solo_bill_shares.map(x=>names(x.member_id)).join(', ')}</td></tr>)}
      <tr><td colSpan={2}><b>Tổng trang</b></td><td><b>{money(periodBills.reduce((n,b)=>n+Number(b.total_vnd),0))}</b></td><td/></tr></tbody></table></div>
      {!periodBills.length&&<p>Không có hóa đơn trong kỳ.</p>}
      <div className="actions"><button className="soft" disabled={!periodPage} onClick={()=>setPeriodPage(p=>p-1)}>Trang trước</button><span>Trang {periodPage+1}</span><button className="soft" disabled={!periodMore} onClick={()=>setPeriodPage(p=>p+1)}>Trang sau</button></div></>}
     </section>
     <section className="panel"><h2>Nhật ký thanh toán</h2>
      {payments.map(p=><div className="line" key={p.id}><span><b>{names(p.sender_id)} → {names(p.receiver_id)}</b>
       <small style={{display:'block'}}>{displayDate(p.paid_on)} · {p.method==='cash'?'Tiền mặt':'Chuyển khoản'} {p.note&&'· '+p.note}</small></span>
       <b>{money(p.amount_vnd)}</b></div>)}
      {!payments.length&&<p className="hint">Chưa có khoản thanh toán.</p>}
     </section>
    </>}
   </div>
  </div>
  <nav className="bottom">{tabs.map(([t,label])=><button key={t} className={tab===t?'selected':''}
   onClick={()=>t==='new'?newBill():setTab(t)}>{label}</button>)}</nav>
 </main>;
}
