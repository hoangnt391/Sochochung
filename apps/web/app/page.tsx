'use client';
import {useCallback,useEffect,useMemo,useRef,useState,type ChangeEvent} from 'react';
import {authClient} from '../lib/supabase';
import {compressImage} from '../lib/images';
import {normalizeVietnamesePhone,isValidEmail} from '../../../packages/core/src/auth';
import {useAuthIdentity} from './components/AuthGate';
import {parseQuickEntry} from '../../../packages/core/src/index';
import {receiptOcrToQuickEntry} from '../../../packages/core/src/ocr';
import {
 myProfile,saveProfile,findContact,listFriendRequests,listFriends,requestFriend,respondFriend,
 listGroups,createGroup,listMembers,inviteFriend,listGroupInvites,respondGroupInvite,
 listBills,BILL_PAGE_SIZE,quickItems,saveCloudBill,deleteCloudBill,closeMonth,
 listBalances,transfersOf,listPayments,reportPayment,decideCloudPayment,
 uploadBankQr,getBankQr,uploadReceipt,getReceiptUrl,
 type Profile,type Member,type Group,type FriendRequest,type GroupInvite,type CloudBill,type CloudPayment,type Balance
} from '../../../packages/core/src/cloud';

type Tab='home'|'bills'|'new'|'debt'|'friends'|'profile';
const format=(n:number)=>Number(n).toLocaleString('vi-VN')+'đ';
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const initialRaw='';
const tabs:[Tab,string][]=[['home','⌂ Trang chủ'],['bills','▤ Hóa đơn'],['new','＋ Thêm bill'],['debt','⇄ Công nợ'],['friends','♧ Bạn bè & Nhóm'],['profile','⚙ Cá nhân']];
export default function Home(){
 const {userId,email,logout}=useAuthIdentity();
 const client=authClient!;
 const [tab,setTab]=useState<Tab>('home');
 const [groups,setGroups]=useState<Group[]>([]);
 const [groupId,setGroupId]=useState('');
 const [members,setMembers]=useState<Member[]>([]);
 const [bills,setBills]=useState<CloudBill[]>([]);
 const [billPage,setBillPage]=useState(0);
 const [hasMoreBills,setHasMoreBills]=useState(false);
 const lastLedgerRequest=useRef(0);
 const [balances,setBalances]=useState<Balance[]>([]);
 const [payments,setPayments]=useState<CloudPayment[]>([]);
 const [friends,setFriends]=useState<Member[]>([]);
 const [friendRequests,setFriendRequests]=useState<FriendRequest[]>([]);
 const [groupInvites,setGroupInvites]=useState<GroupInvite[]>([]);
 const [profile,setProfile]=useState<Profile|null>(null);
 const [newGroup,setNewGroup]=useState('');
 const [search,setSearch]=useState('');
 const [found,setFound]=useState<{id:string;display_name:string}[]>([]);
 const [selectedBill,setSelectedBill]=useState<string|null>(null);
 const [editId,setEditId]=useState<string|null>(null);
 const [shop,setShop]=useState('');
 const [date,setDate]=useState(today());
 const [raw,setRaw]=useState(initialRaw);
 const [note,setNote]=useState('');
 const [shareWith,setShareWith]=useState<string[]>([]);
 const [scanning,setScanning]=useState(false);
 const [filter,setFilter]=useState<'all'|'day'|'month'>('all');
 const [payTo,setPayTo]=useState('');
 const [payMoney,setPayMoney]=useState('');
 const [paymentProof,setPaymentProof]=useState<File|null>(null);
 const [paymentMode,setPaymentMode]=useState<'bank'|'cash'>('bank');
 const [confirmation,setConfirmation]=useState<Record<string,string>>({});
 const [bankQr,setBankQr]=useState<{url:string;bankName:string;holderName:string}|null>(null);
 const [qrFile,setQrFile]=useState<File|null>(null);
 const [bankName,setBankName]=useState('');
 const [bankHolder,setBankHolder]=useState('');
 const [name,setName]=useState('');
 const [discoverable,setDiscoverable]=useState(false);
 const [contactPhone,setContactPhone]=useState('');
 const [phoneOtp,setPhoneOtp]=useState('');
 const [newEmail,setNewEmail]=useState('');
 const [phoneVerified,setPhoneVerified]=useState(false);
 const [loading,setLoading]=useState(false);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [issue,setIssue]=useState(false);
 const active=groups.find(g=>g.id===groupId);
 const isOwner=active?.owner_id===userId;
 const memberName=(id:string)=>members.find(m=>m.user_id===id)?.name||friends.find(m=>m.user_id===id)?.name||id.slice(0,8);
 const parsed=useMemo(()=>parseQuickEntry(raw),[raw]);
 const parsedTotal=parsed.reduce((n,x)=>n+(x.amount??0),0);
 const visibleBills=bills.filter(b=>filter==='all'||filter==='day'&&b.purchased_at===today()||filter==='month'&&b.purchased_at.slice(0,7)===today().slice(0,7));
 const balancesMap=new Map(balances.map(x=>[x.user_id,Number(x.balance_vnd)]));
 const suggested=transfersOf(balances);
 const due=suggested.filter(x=>x.from===userId);
 const openPayment=due.find(x=>x.to===payTo)||due[0];
 const hasGroup=Boolean(groupId);
 const messageBox=(text:string,error=false)=>{setMessage(text);setIssue(error);};
 const run=async(task:()=>Promise<void>,success?:string)=>{
  if(busy)return;
  setBusy(true);messageBox('');
  try{await task();if(success)messageBox(success);}
  catch(e){messageBox(e instanceof Error?e.message:'Không thực hiện được, vui lòng thử lại.',true);}
  finally{setBusy(false);}
 };
 const refreshPeople=useCallback(async()=>{
  const [g,f,r,inv]=await Promise.all([listGroups(client),listFriends(client,userId),listFriendRequests(client),listGroupInvites(client,userId)]);
  setGroups(g);setFriends(f);setFriendRequests(r);setGroupInvites(inv);
  setGroupId(previous=>g.some(x=>x.id===previous)?previous:(g[0]?.id||''));
 },[client,userId]);
 const refreshLedger=useCallback(async(id:string)=>{
  if(!id)return;
  const request=++lastLedgerRequest.current;
  const [m,b,bal,p]=await Promise.all([listMembers(client,id),listBills(client,id,billPage,filter,today()),listBalances(client,id),listPayments(client,id)]);
  if(request!==lastLedgerRequest.current)return; // Avoid stale async responses after group/page changes.
  setMembers(m);setBills(b.slice(0,BILL_PAGE_SIZE));setHasMoreBills(b.length>BILL_PAGE_SIZE);setBalances(bal);setPayments(p);
 },[client,billPage,filter]);
 useEffect(()=>{let active=true;(async()=>{
  try{
   const [p,g,f,r,inv]=await Promise.all([myProfile(client,userId),listGroups(client),listFriends(client,userId),listFriendRequests(client),listGroupInvites(client,userId)]);
   if(!active)return;setProfile(p);setName(p.display_name);setDiscoverable(p.discoverable);
   setGroups(g);setFriends(f);setFriendRequests(r);setGroupInvites(inv);setGroupId(g[0]?.id||'');
   const {data:authUser}=await client.auth.getUser();
   if(active&&authUser.user){
     setContactPhone(authUser.user.phone||'');
     setPhoneVerified(Boolean(authUser.user.phone_confirmed_at));
   }
  }catch(e){if(active)messageBox(e instanceof Error?e.message:'Không tải được tài khoản',true);}
  finally{if(active)setLoading(false);}
 })();return()=>{active=false;};},[client,userId]);
 useEffect(()=>{
  if(!groupId){lastLedgerRequest.current++;setBills([]);setBalances([]);setPayments([]);setMembers([]);setHasMoreBills(false);return;}
  let mounted=true;
  refreshLedger(groupId).catch(e=>{if(mounted)messageBox(e instanceof Error?e.message:'Không tải được nhóm',true);});
  // Realtime, with a fallback refresh on reconnect in case a device missed events.
  let debounce:ReturnType<typeof setTimeout>|undefined;
  const schedule=()=>{if(debounce)clearTimeout(debounce);debounce=setTimeout(()=>{void refreshLedger(groupId).catch(()=>{});},750);};
  const ch=client.channel('group-'+groupId)
   .on('postgres_changes',{event:'*',schema:'public',table:'bills',filter:'group_id=eq.'+groupId},schedule)
   .on('postgres_changes',{event:'*',schema:'public',table:'payments',filter:'group_id=eq.'+groupId},schedule)
   .on('postgres_changes',{event:'*',schema:'public',table:'group_members',filter:'group_id=eq.'+groupId},schedule)
   .subscribe();
  const onOnline=()=>schedule();
  const onVisible=()=>{if(!document.hidden)schedule();};
  window.addEventListener('online',onOnline);
  document.addEventListener('visibilitychange',onVisible);
  const ticker=window.setInterval(()=>{if(!document.hidden)schedule();},120000);
  return()=>{mounted=false;if(debounce)clearTimeout(debounce);window.removeEventListener('online',onOnline);document.removeEventListener('visibilitychange',onVisible);window.clearInterval(ticker);void client.removeChannel(ch);};
 },[client,groupId,refreshLedger]);
 useEffect(()=>{const receiver=payTo||due[0]?.to;if(!receiver){setBankQr(null);return;}let mounted=true;
  getBankQr(client,receiver).then(x=>{if(mounted)setBankQr(x);}).catch(()=>{if(mounted)setBankQr(null);});
  return()=>{mounted=false;};
 },[client,payTo,groupId,balances]);
 const changeTab=(next:Tab)=>{if(next==='home')setBillPage(0);setTab(next);messageBox('');};
 const clearBill=()=>{setEditId(null);setShop('');setDate(today());setNote('');setRaw('');setShareWith([]);changeTab('new');};
 const editBill=(b:CloudBill)=>{
  if(!isOwner){messageBox('Chỉ trưởng nhóm được sửa bill.',true);return;}
  setEditId(b.id);setShop(b.shop);setDate(b.purchased_at);setNote(b.note);
  setRaw(b.bill_items.map(x=>x.name+' '+x.unit_price_vnd+'đ').join('\n'));
  setShareWith(b.bill_shares.map(x=>x.user_id));changeTab('new');
 };
 const scanReceipt=async(file:File|null)=>{
  if(!file)return;
  if(busy||scanning)return;
  if(!file.type.startsWith('image/')||file.size>20_000_000){messageBox('Chọn ảnh JPEG/PNG nhỏ hơn 20 MB.',true);return;}
  setScanning(true);messageBox('');
  let worker:import('tesseract.js').Worker|null=null;
  try{
   // Runs OCR in the browser. Only OCR language/model assets are downloaded, not the photo.
   const {createWorker}=await import('tesseract.js');
   worker=await createWorker('vie+eng',1,{cacheMethod:'none'});
   const result=await worker.recognize(file);
   const extracted=receiptOcrToQuickEntry(result.data.text);
   if(!extracted)throw new Error('Không nhận dạng được tên món và giá tiền. Hãy chụp rõ hơn hoặc nhập tay.');
   setRaw(previous=>previous.trim()?previous.trim()+'\n'+extracted:extracted);
   setTab('new');messageBox('Đã quét xong. Ảnh không được lưu; hãy kiểm tra tên món và số tiền trước khi lưu.');
  }catch(e){messageBox(e instanceof Error?e.message:'Không quét được ảnh.',true);}
  finally{if(worker)await worker.terminate();setScanning(false);}
 };
 const saveBill=()=>void run(async()=>{
  if(!active)throw Error('Hãy tạo/chọn một nhóm.');
  quickItems(raw);
  // Only text, prices and shares are stored; never upload the photographed receipt.
  await saveCloudBill(client,{groupId,raw,participants:shareWith,shop,note,date,id:editId||undefined});
  await refreshLedger(groupId);setEditId(null);setTab('bills');
 },editId?'Đã cập nhật bill và tính lại công nợ.':'Đã lưu bill lên máy chủ.');
 const confirmPayment=(id:string,amount:number)=>void run(async()=>{
  await decideCloudPayment(client,id,amount);await refreshLedger(groupId);
 },'Đã xác nhận. Công nợ cập nhật trên mọi thiết bị.');
 const doFind=()=>void run(async()=>{setFound(await findContact(client,search));});
 const doCreateGroup=()=>void run(async()=>{
  const id=await createGroup(client,newGroup);setNewGroup('');await refreshPeople();setGroupId(id);
 },'Đã tạo nhóm thành công.');
 const uploadQr=()=>void run(async()=>{
  if(!qrFile)throw Error('Hãy chọn ảnh QR ngân hàng.');
  await uploadBankQr(client,userId,await compressImage(qrFile),'jpg',bankName,bankHolder);
  setQrFile(null);
 },'Mã QR ngân hàng đã được lưu lên bộ nhớ riêng tư.');
 const selectedGroupName=active?.name||'Chưa có nhóm';
 const totalPaid=bills.reduce((sum,b)=>sum+Number(b.total_vnd),0);
 const rows=(left:string,right:string,highlight=false)=><div className="line"><span>{left}</span><b className={highlight?'positive':''}>{right}</b></div>;
 return <main className="shell">
  <aside className="sidebar"><div className="logo">🛒 Sổ Chợ Chung</div><p className="sideline">Tài khoản trực tuyến</p>
   <nav aria-label="Điều hướng">{tabs.map(([key,label])=><button className={'navItem '+(tab===key?'active':'')} key={key} onClick={()=>key==='new'?clearBill():changeTab(key)}>{label}</button>)}</nav>
   <div className="sidefoot">{email}<div>Nhóm: <b>{selectedGroupName}</b></div></div>
  </aside>
  <div className="workspace">
  <header className="topbar"><div><div className="breadcrumbs">Sổ Chợ Chung / {selectedGroupName}</div><h1>{tabs.find(x=>x[0]===tab)?.[1]}</h1></div>
   <button className="round" onClick={()=>changeTab('profile')} aria-label="Trang cá nhân">{(profile?.display_name||'T').slice(0,1)}</button></header>
  <div className="content">
   {message&&<div role={issue?'alert':'status'} className={'alert '+(issue?'authError':'authSuccess')}>{message}<button onClick={()=>messageBox('')}>×</button></div>}
   {loading&&<p>Đang tải dữ liệu từ máy chủ...</p>}
   <div className="toolbar"><label className="smallLabel">Nhóm đang xem
    <select className="groupSelect" value={groupId} onChange={e=>{setBillPage(0);setGroupId(e.target.value);}}>
     <option value="">Chọn nhóm</option>{groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}
    </select></label>
    <button className="soft" onClick={()=>void refreshLedger(groupId)}>↻ Cập nhật</button>
   </div>
   {!hasGroup&&tab!=='friends'&&tab!=='profile'&&<section className="panel">
     <h2>Bắt đầu sử dụng</h2><p>Bạn chưa có nhóm. Hãy tạo nhóm hoặc chấp nhận lời mời để ghi hóa đơn thật.</p>
     <button className="primary" onClick={()=>changeTab('friends')}>Tạo nhóm / xem lời mời</button></section>}
   {tab==='home'&&hasGroup&&<>
    <section className="hero"><div>Chi của các hóa đơn đang hiển thị</div><strong>{format(totalPaid)}</strong>
      <div className="heroGrid"><div>Số hóa đơn đã tải<b>{bills.length}</b></div><div>Số dư của bạn<b>{format(Math.abs(balancesMap.get(userId)||0))} {(balancesMap.get(userId)||0)>=0?'được nhận':'cần trả'}</b></div></div>
    </section><div className="actions"><button className="primary" onClick={clearBill}>＋ Thêm bill</button><button className="soft" onClick={()=>changeTab('debt')}>Xem công nợ</button></div>
    <h2>Hóa đơn gần đây</h2>{bills.slice(0,5).map(b=><button className="billcard" key={b.id} onClick={()=>{setSelectedBill(b.id);changeTab('bills');}}><span><b>{b.shop||'Đi chợ'}</b><small>{b.purchased_at} · {memberName(b.payer_id)}</small></span><strong>{format(Number(b.total_vnd))}</strong></button>)}
    {!bills.length&&<p className="hint">Chưa có hóa đơn. Nhập các khoản mua đầu tiên để bắt đầu cộng dồn công nợ.</p>}
   </>}
   {tab==='bills'&&hasGroup&&<>
    <div className="toolbar"><div className="chips">{(['all','day','month'] as const).map((value,i)=><button key={value} className={'chip '+(filter===value?'selected':'')} onClick={()=>{setBillPage(0);setFilter(value);}}>{['Tất cả','Hôm nay','Tháng này'][i]}</button>)}</div><button className="primary" onClick={clearBill}>＋ Thêm bill</button></div>
    <div className="stat">Tổng bill của trang đang xem <strong>{format(visibleBills.reduce((s,b)=>s+Number(b.total_vnd),0))}</strong> · {visibleBills.length} bill · Trang {billPage+1}</div>
    <div className="tablewrap"><table><thead><tr><th>Ngày mua</th><th>Cửa hàng</th><th>Người ứng</th><th>Người chia</th><th className="right">Tổng tiền</th></tr></thead><tbody>
    {visibleBills.map(b=><tr key={b.id} className="clickrow" onClick={()=>setSelectedBill(selectedBill===b.id?null:b.id)}><td>{b.purchased_at}</td><td>{b.shop||'Đi chợ'}</td><td>{memberName(b.payer_id)}</td><td>{b.bill_shares.map(x=>memberName(x.user_id)).join(', ')}</td><td className="right"><b>{format(Number(b.total_vnd))}</b></td></tr>)}
    </tbody></table></div>
    <div className="actions" aria-label="Phân trang hóa đơn">
      <button className="soft" disabled={billPage===0} onClick={()=>setBillPage(p=>Math.max(0,p-1))}>← Trang trước</button>
      <span>Trang {billPage+1} · {BILL_PAGE_SIZE} hóa đơn/trang</span>
      <button className="soft" disabled={!hasMoreBills} onClick={()=>setBillPage(p=>p+1)}>Trang sau →</button>
    </div>
    {visibleBills.filter(b=>b.id===selectedBill).map(b=><section key={b.id} className="panel"><h2>Chi tiết bill</h2>
     {b.bill_items.map(i=><div key={i.id}>{rows(i.name+' × '+i.quantity,format(i.quantity*Number(i.unit_price_vnd)))}</div>)}
     {rows('TỔNG',format(Number(b.total_vnd)),true)}
     {b.bill_shares.map(x=><div key={x.user_id}>{rows('Chia cho '+memberName(x.user_id),format(Number(x.amount_vnd)))}</div>)}
     {b.note&&<p>Ghi chú: {b.note}</p>}
     {b.receipt_path&&<button className="soft" onClick={()=>void run(async()=>{window.open(await getReceiptUrl(client,b.receipt_path!), '_blank','noopener,noreferrer');})}>Xem ảnh hóa đơn</button>}
     {isOwner&&<div className="actions"><button className="soft" onClick={()=>editBill(b)}>Sửa bill</button><button className="danger" onClick={()=>{if(window.confirm('Xóa bill này khỏi sổ công nợ?'))void run(async()=>{await deleteCloudBill(client,b.id);await refreshLedger(groupId);setSelectedBill(null);},'Đã xóa bill, giữ lịch sử kiểm toán.');}}>Xóa bill</button></div>}
    </section>)}
   </>}
   {tab==='new'&&hasGroup&&<div className="editor">
    <section className="panel"><h2>{editId?'Sửa bill (trưởng nhóm)':'Thêm hóa đơn mới'}</h2><p className="hint">Người thêm bill tự động là người ứng tiền. Không bắt buộc tích chính người mua vào danh sách chia.</p>
     <div className="grid2"><label>Cửa hàng<input value={shop} onChange={e=>setShop(e.target.value)} placeholder="VD: Chợ sáng"/></label>
      <label>Ngày mua<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label></div>
     <label>Nhập nhanh nhiều dòng<textarea rows={8} value={raw} onChange={e=>setRaw(e.target.value)} placeholder={'60k chả\n35k trứng\nBánh cuốn + mì tôm 100k a Hội'}/></label>
     <label>Ghi chú<textarea rows={3} value={note} onChange={e=>setNote(e.target.value)}/></label>
     <label>📷 Chụp hóa đơn, nhận dạng chữ (không lưu ảnh)
       <input type="file" accept="image/*" capture="environment" disabled={scanning} onChange={e=>{const file=e.target.files?.[0]||null;e.target.value='';void scanReceipt(file);}}/>
     </label>
     <p className="hint">{scanning?'Đang nhận dạng chữ ngay trên thiết bị…':'Chụp trực tiếp bằng camera sau hoặc chọn ảnh trên máy tính. Chỉ tên món và số tiền được đưa vào form để duyệt; không tải ảnh hóa đơn lên máy chủ.'}</p>
     <h2>Những người chịu tiền</h2>
     <div className="checkboxes">{members.map(m=><label key={m.user_id}><input type="checkbox" checked={shareWith.includes(m.user_id)} onChange={e=>setShareWith(prev=>e.target.checked?[...prev,m.user_id]:prev.filter(id=>id!==m.user_id))}/>{m.name}{m.user_id===userId?' (bạn)':''}</label>)}</div>
    </section><section className="panel"><h2>Kiểm tra trước khi lưu</h2>
      {parsed.map((x,i)=><div className="line" key={i}><span>{x.name||'Thiếu tên'}</span><strong>{x.amount===null?'Chưa nhận dạng':format(x.amount)}</strong></div>)}
      {rows('Tổng bill',format(parsedTotal),true)}
      <p className="hint">Số người được chọn: {shareWith.length}. Phần dư được chia chính xác đến 1đ.</p>
      <button className="primary full" disabled={busy||!shareWith.length||!parsed.length||parsed.some(x=>x.amount===null)} onClick={saveBill}>{busy?'Đang lưu...':editId?'Lưu chỉnh sửa':'Lưu bill lên máy chủ'}</button>
    </section></div>}
   {tab==='debt'&&hasGroup&&<>
    <section className="hero"><div>Số dư công nợ của bạn · Cộng dồn không giới hạn tháng</div>
     <strong>{format(Math.abs(balancesMap.get(userId)||0))}</strong><div>{(balancesMap.get(userId)||0)<0?'Bạn cần thanh toán':(balancesMap.get(userId)||0)>0?'Bạn được nhận lại':'Đã hết nợ'}</div>
    </section><div className="splitCols"><section><h2>Công nợ từng người</h2><div className="panel">{balances.map(b=><div key={b.user_id}>{rows(memberName(b.user_id),(Number(b.balance_vnd)>=0?'+':'−')+format(Math.abs(Number(b.balance_vnd))))}</div>)}</div>
      <h2>Đề xuất bù trừ</h2>{suggested.map((x,i)=><div className="billcard" key={i}>{memberName(x.from)+' → '+memberName(x.to)}<b>{format(x.amount)}</b></div>)}</section>
      <section><h2>Báo đã thanh toán</h2><div className="panel">{due.length?
       <><label>Người nhận<select value={payTo||due[0].to} onChange={e=>{setPayTo(e.target.value);setBankQr(null);}}>{due.map(x=><option key={x.to} value={x.to}>{memberName(x.to)} · {format(x.amount)}</option>)}</select></label>
        <div className="chips"><button className={'chip '+(paymentMode==='bank'?'selected':'')} onClick={()=>setPaymentMode('bank')}>Chuyển khoản</button><button className={'chip '+(paymentMode==='cash'?'selected':'')} onClick={()=>setPaymentMode('cash')}>Tiền mặt</button></div>
        {paymentMode==='bank'&&(bankQr?<><img className="qr" src={bankQr.url} alt="Mã QR nhận chuyển khoản"/><p>{bankQr.bankName} · {bankQr.holderName}</p></>:<p className="hint">Người nhận chưa thiết lập QR ngân hàng, hoặc QR đang được tải. Không tự tạo mã QR.</p>)}
        <label>Số tiền (đ, để trống = toàn bộ)<input inputMode="numeric" value={payMoney} onChange={e=>setPayMoney(e.target.value)} placeholder={String(openPayment?.amount||0)}/></label>
        <button className="primary full" disabled={busy} onClick={()=>void run(async()=>{
         if(!openPayment)throw Error('Không có khoản nợ.');
         const money=payMoney.trim()?Number(payMoney.replace(/[.,\s]/g,'')):openPayment.amount;
         const proof=paymentProof?await uploadReceipt(client,groupId,userId,await compressImage(paymentProof),'jpg'):null;
         await reportPayment(client,groupId,openPayment.to,money,paymentMode,proof);
         setPayMoney('');setPaymentProof(null);await refreshLedger(groupId);
        },'Đã gửi thông báo. Chỉ khi bên nhận xác thực thì công nợ mới giảm.')}>Báo đã trả tiền</button></>:<p className="hint">Hiện bạn không còn khoản phải trả.</p>}</div>
       <h2>Chờ bạn xác nhận tiền đã nhận</h2>
       {payments.filter(p=>p.receiver_id===userId&&p.status==='pending').map(p=><div className="panel" key={p.id}>
        {rows('Từ '+memberName(p.sender_id),format(Number(p.amount_vnd)))}
        {p.proof_path&&<button className="soft" onClick={()=>void run(async()=>{window.open(await getReceiptUrl(client,p.proof_path!), '_blank','noopener,noreferrer');})}>Xem chứng từ chuyển khoản</button>}
        <label>Thực nhận (có thể trả một phần)<input type="number" min={0} max={Number(p.amount_vnd)} value={confirmation[p.id]??String(p.amount_vnd)} onChange={e=>setConfirmation(prev=>({...prev,[p.id]:e.target.value}))}/></label>
        <div className="actions"><button className="primary" onClick={()=>confirmPayment(p.id,Number(confirmation[p.id]??p.amount_vnd))}>Đã nhận</button><button className="danger" onClick={()=>confirmPayment(p.id,0)}>Từ chối</button></div></div>)}
       {payments.filter(p=>p.sender_id===userId&&p.status==='pending').map(p=><p className="hint" key={p.id}>⏳ Chờ {memberName(p.receiver_id)} xác nhận {format(Number(p.amount_vnd))}</p>)}</section></div>
    <h2>Lịch sử thanh toán</h2><div className="tablewrap"><table><thead><tr><th>Người trả</th><th>Người nhận</th><th>Hình thức</th><th>Trạng thái</th><th className="right">Đã xác nhận</th></tr></thead><tbody>
     {payments.map(p=><tr key={p.id}><td>{memberName(p.sender_id)}</td><td>{memberName(p.receiver_id)}</td><td>{p.method==='bank'?'Chuyển khoản':'Tiền mặt'}</td><td>{p.status==='pending'?'Chờ xác nhận':p.status==='confirmed'?'Đã nhận':'Từ chối'}</td><td className="right">{format(Number(p.confirmed_vnd))}</td></tr>)}</tbody></table></div>
   </>}
   {tab==='friends'&&<>
    <h2>Tạo nhóm đi chợ</h2><div className="panel"><label>Tên nhóm<input value={newGroup} maxLength={100} onChange={e=>setNewGroup(e.target.value)} placeholder="Nhóm nhà chung"/></label>
     <button className="primary" disabled={busy||!newGroup.trim()} onClick={doCreateGroup}>Tạo nhóm</button></div>
    <h2>Nhóm của bạn</h2><div className="members">{groups.map(g=><button className={'chip '+(groupId===g.id?'selected':'')} key={g.id} onClick={()=>setGroupId(g.id)}>{g.name}{g.owner_id===userId?' · Trưởng nhóm':''}</button>)}</div>
    <h2>Tìm bạn bằng Gmail / số điện thoại đã xác minh</h2><div className="panel"><label>Email hoặc số điện thoại<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="example@gmail.com hoặc +849xxxxxxx"/></label>
     <button className="primary" disabled={!search.trim()||busy} onClick={doFind}>Tìm tài khoản</button>
     {found.map(f=><div key={f.id} className="line"><span>{f.display_name}</span><button className="soft" onClick={()=>void run(async()=>{await requestFriend(client,f.id);await refreshPeople();},'Đã gửi lời mời kết bạn.')}>Kết bạn</button></div>)}</div>
    <h2>Lời mời kết bạn</h2>{friendRequests.filter(f=>f.status==='pending'&&f.receiver_id===userId).map(f=><div className="billcard" key={f.id}><span>Yêu cầu từ {f.sender_id.slice(0,8)}…</span><div className="actions"><button className="primary" onClick={()=>void run(async()=>{await respondFriend(client,f.id,true);await refreshPeople();},'Đã kết bạn.')}>Đồng ý</button><button className="danger" onClick={()=>void run(async()=>{await respondFriend(client,f.id,false);await refreshPeople();})}>Từ chối</button></div></div>)}
    <h2>Bạn bè</h2>{friends.map(f=><div className="billcard" key={f.user_id}><span>{f.name}</span>{active&&isOwner&&!members.some(m=>m.user_id===f.user_id)&&<button className="soft" onClick={()=>void run(async()=>{await inviteFriend(client,groupId,f.user_id);},'Đã gửi lời mời vào nhóm.')}>Mời vào {active.name}</button>}</div>)}
    <h2>Lời mời tham gia nhóm</h2>{groupInvites.map(inv=><div className="billcard" key={inv.id}><span>Nhóm {inv.group_id.slice(0,8)}…</span><div className="actions"><button className="primary" onClick={()=>void run(async()=>{await respondGroupInvite(client,inv.id,true);await refreshPeople();},'Đã tham gia nhóm.')}>Tham gia</button><button className="danger" onClick={()=>void run(async()=>{await respondGroupInvite(client,inv.id,false);await refreshPeople();})}>Từ chối</button></div></div>)}
    {active&&<><h2>Thành viên nhóm {active.name}</h2><div className="panel">{members.map(m=><div key={m.user_id}>{rows(m.name,m.user_id===active.owner_id?'Trưởng nhóm':'Thành viên')}</div>)}</div>
    {isOwner&&<div className="panel"><h2>Chốt sổ tháng</h2><p className="hint">Chỉ khóa bill kỳ đã chốt; công nợ chưa trả vẫn giữ nguyên.</p><button className="danger" onClick={()=>{const month=today().slice(0,7);if(window.confirm('Chốt kỳ '+month+'?'))void run(async()=>{await closeMonth(client,groupId,month);},'Đã chốt kỳ '+month);}}>Chốt tháng này</button></div>}</>}
   </>}
   {tab==='profile'&&<>
    <section className="panel"><h2>Hồ sơ của bạn</h2><p>Email đăng nhập: <b>{email||'Số điện thoại'}</b></p>
     <label>Tên hiển thị<input maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label>
     <label>Số điện thoại xác minh<input type="tel" placeholder="09xxxxxxxx" value={contactPhone} onChange={e=>{setContactPhone(e.target.value);setPhoneVerified(false);}}/></label>
     <p className="hint">{phoneVerified?'Đã xác minh số điện thoại.':'Muốn tìm bạn qua số điện thoại, cần xác minh bằng mã SMS.'}</p>
     <div className="actions"><button className="soft" disabled={busy} onClick={()=>void run(async()=>{
       const formatted=normalizeVietnamesePhone(contactPhone);
       if(!formatted)throw new Error('Số điện thoại Việt Nam không hợp lệ.');
       const {error}=await client.auth.updateUser({phone:formatted});
       if(error)throw error;
     },'Đã yêu cầu xác minh số điện thoại. Kiểm tra tin nhắn SMS.')}>Gửi SMS xác minh số điện thoại</button></div>
     <label>Mã OTP số điện thoại<input inputMode="numeric" value={phoneOtp} onChange={e=>setPhoneOtp(e.target.value)} placeholder="Mã trong tin nhắn"/></label>
     <button className="soft" disabled={busy||!phoneOtp.trim()} onClick={()=>void run(async()=>{
       const formatted=normalizeVietnamesePhone(contactPhone);
       if(!formatted||!/^\d{4,8}$/.test(phoneOtp))throw Error('Số điện thoại hoặc mã OTP không hợp lệ.');
       const {error}=await client.auth.verifyOtp({phone:formatted,token:phoneOtp,type:'phone_change'});
       if(error)throw error;
       setPhoneOtp('');setPhoneVerified(true);
     },'Đã xác minh số điện thoại.')}>Xác nhận số điện thoại</button>
     <label>Đổi địa chỉ Gmail/Email<input type="email" value={newEmail} onChange={e=>setNewEmail(e.target.value)} placeholder="Email mới"/></label>
     <button className="soft" disabled={busy||!newEmail.trim()} onClick={()=>void run(async()=>{
       if(!isValidEmail(newEmail))throw Error('Địa chỉ email không hợp lệ.');
       const {error}=await client.auth.updateUser({email:newEmail.trim().toLowerCase()});
       if(error)throw error;
       setNewEmail('');
     },'Đã gửi yêu cầu đổi email. Xác minh email theo hướng dẫn trước khi dùng địa chỉ mới.')}>Gửi xác minh email mới</button>
     <label className="checkboxLabel"><input type="checkbox" checked={discoverable} onChange={e=>setDiscoverable(e.target.checked)}/> Cho phép tìm và kết bạn qua email/số điện thoại đã xác minh</label>
     <button className="primary" onClick={()=>void run(async()=>{await saveProfile(client,userId,name,discoverable);setProfile(await myProfile(client,userId));},'Đã cập nhật hồ sơ.')}>Lưu hồ sơ</button>
    </section><section className="panel"><h2>QR ngân hàng nhận tiền</h2>
     <p className="hint">Chỉ người cùng nhóm mới được xem mã QR đã tải, thông qua liên kết ảnh tạm thời.</p>
     <label>Ngân hàng<input value={bankName} onChange={e=>setBankName(e.target.value)} placeholder="Tên ngân hàng"/></label>
     <label>Tên chủ tài khoản<input value={bankHolder} onChange={e=>setBankHolder(e.target.value)} placeholder="Tên nhận tiền"/></label>
     <label>Chọn ảnh QR<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setQrFile(e.target.files?.[0]||null)}/></label>
     <button className="primary" disabled={busy||!qrFile} onClick={uploadQr}>Lưu QR ngân hàng</button>
    </section><button className="danger" onClick={()=>void logout()}>Đăng xuất</button>
   </>}
  </div>
  <nav className="bottom" aria-label="Điều hướng dưới">{tabs.slice(0,5).map(([key,label])=><button key={key} className={tab===key?'selected':''} onClick={()=>key==='new'?clearBill():changeTab(key)}>{label}</button>)}</nav>
  </div>
 </main>;
}
