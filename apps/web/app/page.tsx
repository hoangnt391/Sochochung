'use client';
import { useAuthIdentity } from './components/AuthGate';
import { useEffect, useMemo, useState } from 'react';
import { parseQuickEntry, billTotal, type Bill } from '../../../packages/core/src/index';
import { createPayment, decidePayment, deleteBill, demoLedger, fromQuickText, insertBill, ledgerBalance, replaceBill, debtSuggestions, totalExpenses, type GroupLedger } from '../../../packages/core/src/store';
type Page='home'|'bills'|'new'|'debt'|'group'|'profile';
const format=(n:number)=>Math.round(n).toLocaleString('vi-VN')+'đ';
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const storagePrefix='sochochung.web.demo.v3';
export default function Home(){
 const {userId,email,configured,logout,openLogin}=useAuthIdentity();
 const storage=storagePrefix+'.'+userId;
 const [state,setState]=useState<GroupLedger>(demoLedger());
 const [ready,setReady]=useState(false);
 const [actor,setActor]=useState('An');
 const [page,setPage]=useState<Page>('home');
 const [filter,setFilter]=useState<'day'|'month'|'all'>('all');
 const [raw,setRaw]=useState('60k trả\n35k trứng\n5k hành hoa\n10k mắm tôm\n15k đậu\n20k tương ớt');
 const [note,setNote]=useState('');
 const [shop,setShop]=useState('Chợ dân sinh');
 const [date,setDate]=useState(today());
 const [people,setPeople]=useState<string[]>([]);
 const [active,setActive]=useState<string|null>(null);
 const [editing,setEditing]=useState<string|null>(null);
 const [qr,setQr]=useState<Record<string,string>>({});
 const [payValue,setPayValue]=useState('');
 const [mode,setMode]=useState<'bank'|'cash'>('bank');
 const [received,setReceived]=useState<Record<string,string>>({});
 const [friend,setFriend]=useState('');
 const [message,setMessage]=useState('');
 useEffect(()=>{try{const saved=window.localStorage.getItem(storage);if(saved){const data=JSON.parse(saved);if(data.ledger?.members?.length&&Array.isArray(data.ledger.bills)&&Array.isArray(data.ledger.payments)){setState(data.ledger);}if(data.qr)setQr(data.qr);if(data.actor)setActor(data.actor);}}catch{}finally{setReady(true);}},[]);
 useEffect(()=>{if(ready){try{window.localStorage.setItem(storage,JSON.stringify({ledger:state,qr,actor}));}catch{setMessage('Bộ nhớ trình duyệt đã đầy; hãy giảm ảnh QR hoặc xuất dữ liệu.');}}},[ready,state,qr,actor]);
 const amount=useMemo(()=>parseQuickEntry(raw),[raw]);
 const sum=amount.reduce((s,x)=>s+(x.amount??0),0);
 const valid=amount.length>0&&amount.every(x=>x.amount!==null&&x.amount>0&&x.name.trim().length>0);
 const balance=useMemo(()=>ledgerBalance(state),[state]);
 const transfers=useMemo(()=>debtSuggestions(state),[state]);
 const chosen=transfers.find(t=>t.from===actor);
 const pending=state.payments.filter(p=>p.status==='pending');
 const payerBill=state.bills.filter(b=>b.creatorId===actor).reduce((s,b)=>s+billTotal(b),0);
 function notify(fn:()=>void){try{setMessage('');fn();}catch(e){setMessage(e instanceof Error?e.message:'Không thực hiện được');}}
 function changePage(p:Page){setPage(p);setMessage('');}
 function resetForm(){setEditing(null);setRaw('');setShop('Chợ dân sinh');setNote('');setDate(today());setPeople([]);changePage('new');}
 function startEdit(b:Bill){
  if(actor!==state.leaderId){setMessage('Chỉ trưởng nhóm được sửa bill.');return;}
  setEditing(b.id);setRaw(b.items.map(i=>i.name+' '+i.unitPrice+'đ').join('\n'));setShop(b.store||'Chợ dân sinh');setNote(b.note||'');setDate(b.date);setPeople(b.participants);changePage('new');
 }
 function saveBill(){
  notify(()=>{
   if(!valid)throw Error('Kiểm tra các dòng tên món và giá tiền.');
   const previous=state.bills.find(b=>b.id===editing);
   const bill:Bill={...fromQuickText(raw,previous?.creatorId??actor,people,date,editing??'bill-'+crypto.randomUUID()),store:shop,note};
   setState(editing?replaceBill(state,actor,bill):insertBill(state,actor,bill));
   setActive(bill.id);setEditing(null);setPage('bills');
  });
 }
 function pay(){
  if(!chosen)return;notify(()=>{
   const money=payValue.trim()?Number(payValue.replace(/[.,\s]/g,'')):chosen.amount;
   setState(createPayment(state,actor,{id:'pay-'+crypto.randomUUID(),recipientId:chosen.to,amount:money,method:mode,createdAt:new Date().toISOString()}));
   setPayValue('');setMessage('Đã báo trả tiền. Bên nhận phải xác nhận trước khi trừ công nợ.');
  });
 }
 function verify(id:string,amount:number){notify(()=>{setState(decidePayment(state,actor,id,amount,new Date().toISOString()));setMessage('Đã ghi nhận xác thực của bên nhận.');});}
 function onQr(file?:File){if(!file)return;if(!file.type.startsWith('image/')){setMessage('Vui lòng chọn tệp ảnh.');return;}if(file.size>350_000){setMessage('Chọn ảnh QR nhỏ hơn 350 KB để thử trên trình duyệt.');return;}const reader=new FileReader();reader.onload=()=>setQr(q=>({...q,[actor]:String(reader.result)}));reader.readAsDataURL(file);}
 const lines=state.bills.filter(b=>filter==='all'||filter==='day'&&b.date===today()||filter==='month'&&b.date.slice(0,7)===today().slice(0,7));
 const titles:Record<Page,string>={home:'Trang chủ',bills:'Danh sách bill',new:editing?'Sửa bill':'Thêm bill mới',debt:'Công nợ',group:'Bạn bè & Nhóm',profile:'Trang cá nhân'};
 const menu:[Page,string][]=[['home','⌂ Trang chủ'],['bills','▤ Đi chợ'],['new','＋ Thêm bill'],['debt','⇄ Công nợ'],['group','♧ Nhóm'],['profile','⚙ Cá nhân']];
 return <main data-ready={ready?'true':'false'} className="shell"><aside className="sidebar">
  <div className="logo">🛒 <span>Sổ Chợ Chung</span></div><div className="sideline">Bản thử nghiệm · Web</div>
  <nav aria-label="Điều hướng">{menu.map(([key,label])=><button key={key} className={'navItem '+(page===key?'active':'')} onClick={()=>key==='new'?resetForm():changePage(key)}>{label}</button>)}</nav>
  <div className="sidefoot">Nhóm: <b>{state.name}</b><div>Đang xem: <b>{actor}</b></div></div>
 </aside><div className="workspace"><header className="topbar"><div><div className="breadcrumbs">Sổ Chợ Chung / {titles[page]}</div><h1>{titles[page]}</h1></div><div className="actions" style={{margin:0}}>{!configured&&<button className="soft" onClick={openLogin}>Đăng ký / Đăng nhập</button>}<button className="round" onClick={()=>changePage('profile')} aria-label="Mở trang cá nhân">{actor.slice(0,1)}</button></div></header>
 <div className="content">{message&&<div role="alert" className="alert">{message} <button onClick={()=>setMessage('')} aria-label="Đóng thông báo">×</button></div>}
 {page==='home'&&<><section className="hero"><div>Tổng chi nhóm · Tất cả thời gian</div><strong>{format(totalExpenses(state))}</strong><div className="heroGrid"><div>Đã mua bởi bạn <b>{format(payerBill)}</b></div><div>Số dư công nợ <b>{balance[actor]>=0?'+':'−'}{format(Math.abs(balance[actor]))}</b></div></div></section>
 <div className="actions"><button className="primary" onClick={resetForm}>＋ Thêm bill</button><button className="soft" onClick={()=>changePage('debt')}>Xem công nợ</button></div><h2>Bill gần đây</h2>
 {state.bills.slice().reverse().slice(0,6).map(b=><button key={b.id} className="billcard" onClick={()=>{setActive(b.id);setPage('bills');}}><span><b>{b.store||'Đi chợ'}</b><small>{b.date} · {b.creatorId} mua · {b.items.length} món</small></span><strong>{format(billTotal(b))}</strong></button>)}
 <p className="hint">BẢN DEMO: bill và công nợ đang lưu trong trình duyệt hiện tại, không đồng bộ với App hoặc máy khác cho đến khi kết nối Supabase.</p></>}
 {page==='bills'&&<><div className="toolbar"><div className="chips">{(['day','month','all'] as const).map((v,i)=><button key={v} className={'chip '+(filter===v?'selected':'')} onClick={()=>setFilter(v)}>{['Hôm nay','Tháng này','Tất cả'][i]}</button>)}</div><button className="primary" onClick={resetForm}>＋ Thêm bill</button></div>
 <div className="stat"><span>Tổng theo bộ lọc</span><strong>{format(lines.reduce((s,b)=>s+billTotal(b),0))}</strong><span>{lines.length} bill</span></div>
 <div className="tablewrap"><table><thead><tr><th>Ngày</th><th>Cửa hàng / Người mua</th><th>Người chia</th><th>Ghi chú</th><th className="right">Tổng tiền</th></tr></thead><tbody>{lines.slice().reverse().map(b=><tr key={b.id} className="clickrow" onClick={()=>setActive(active===b.id?null:b.id)}><td>{b.date}</td><td><b>{b.store||'Đi chợ'}</b><small>{b.creatorId}</small></td><td>{b.participants.join(', ')}</td><td>{b.note||'—'}</td><td className="right"><b>{format(billTotal(b))}</b></td></tr>)}</tbody></table></div>
 {active&&state.bills.filter(b=>b.id===active).map(b=><div className="panel" key={b.id}><h2>Chi tiết {b.store} · {b.date}</h2>{b.items.map((i,ix)=><div className="line" key={ix}><span>{i.name} · {i.quantity} món</span><b>{format(i.quantity*i.unitPrice)}</b></div>)}<div className="line big"><b>Tổng bill</b><b>{format(billTotal(b))}</b></div><p>{b.note&&'Ghi chú: '+b.note}</p>{actor===state.leaderId?<div className="actions"><button className="soft" onClick={()=>startEdit(b)}>Sửa bill</button><button className="danger" onClick={()=>{if(window.confirm('Xóa bill này?'))notify(()=>{setState(deleteBill(state,actor,b.id));setActive(null);});}}>Xóa bill</button></div>:<p className="hint">🔒 Chỉ trưởng nhóm được sửa hoặc xóa bill đã lưu.</p>}</div>)}</>}
 {page==='new'&&<section className="editor"><div className="panel"><p className="hint">Người mua đã ứng tiền: <b>{editing?state.bills.find(b=>b.id===editing)?.creatorId:actor}</b>. Tích người chia bên dưới, có thể không chọn người mua.</p><div className="grid2"><label>Cửa hàng<input value={shop} onChange={e=>setShop(e.target.value)}/></label><label>Ngày mua<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label></div>
 <label>Nhập tự do, mỗi dòng một khoản<textarea rows={7} value={raw} onChange={e=>setRaw(e.target.value)} placeholder={'60k chả\n35k trứng\nBánh cuốn + mì tôm 100k a Hội'}/></label><p className="hint">Đọc cả số tiền trước/sau món. Từ khó hiểu sẽ được giữ nguyên cho bạn sửa trước khi lưu.</p>
 <label>Ghi chú hóa đơn<textarea rows={2} value={note} onChange={e=>setNote(e.target.value)} placeholder="VD: Mua hộ Bình"/></label>
 <h2>Tích người phải chịu tiền</h2><div className="checkboxes">{state.members.map(m=><label key={m}><input type="checkbox" checked={people.includes(m)} onChange={e=>setPeople(p=>e.target.checked?[...p,m]:p.filter(x=>x!==m))}/>{m}{m===(editing?state.bills.find(b=>b.id===editing)?.creatorId:actor)?' (người mua)':''}</label>)}</div></div>
 <div className="panel"><h2>Hóa đơn tự nhận diện</h2><div className="tablewrap"><table><thead><tr><th>Tên hàng</th><th className="right">Thành tiền</th></tr></thead><tbody>{amount.map((x,i)=><tr key={i}><td>{x.name||'Thiếu tên'}{x.note&&<small>Ghi chú: {x.note}</small>}</td><td className="right">{x.amount===null?'Chưa đọc giá':format(x.amount)}</td></tr>)}</tbody></table></div><div className="line big"><b>Tổng bill</b><b>{format(sum)}</b></div><p className="hint">Chia cho {people.length} người · {people.length?format(Math.round(sum/people.length)):'Chưa chọn'}/người (phần lẻ được phân bổ tự động).</p><button className="primary full" onClick={saveBill} disabled={!valid||!people.length}>{editing?'Lưu chỉnh sửa':'Lưu bill mới'}</button></div></section>}
 {page==='debt'&&<><section className="hero"><div>Công nợ của {actor} · Cộng dồn qua các tháng</div><strong>{balance[actor]>=0?'+':'−'}{format(Math.abs(balance[actor]))}</strong><div>{balance[actor]>0?'Được nhận lại':balance[actor]<0?'Cần trả thêm':'Đã hết công nợ'}</div></section>
 <div className="splitCols"><section><h2>Số dư thành viên</h2><div className="panel">{state.members.map(p=><div key={p} className="line"><span>{p}</span><b className={balance[p]>=0?'positive':'negative'}>{balance[p]>=0?'+':'−'}{format(Math.abs(balance[p]))}</b></div>)}</div><h2>Đề xuất chuyển tiền</h2>{transfers.map((t,i)=><div className="billcard" key={i}><span>{t.from} chuyển cho {t.to}</span><b>{format(t.amount)}</b></div>)}</section>
 <section><h2>Báo đã thanh toán</h2><div className="panel">{chosen?<><div className="line"><span>Người nhận</span><b>{chosen.to}</b></div><div className="line"><span>Phải trả tối đa</span><b>{format(chosen.amount)}</b></div><div className="chips"><button className={'chip '+(mode==='bank'?'selected':'')} onClick={()=>setMode('bank')}>Chuyển khoản</button><button className={'chip '+(mode==='cash'?'selected':'')} onClick={()=>setMode('cash')}>Tiền mặt</button></div>{mode==='bank'&&(qr[chosen.to]?<img className="qr" src={qr[chosen.to]} alt={'Mã QR nhận tiền của '+chosen.to}/>:<p className="hint">Người nhận chưa tải mã QR ngân hàng.</p>)}<label>Số tiền thanh toán<input inputMode="numeric" value={payValue} onChange={e=>setPayValue(e.target.value)} placeholder={String(chosen.amount)}/></label><button className="primary full" onClick={pay}>Tôi đã trả · Chờ xác nhận</button></>:<p className="hint">Tài khoản này không còn khoản cần thanh toán.</p>}</div>
 <h2>Xác nhận tiền đã nhận</h2>{pending.filter(p=>p.recipientId===actor).map(p=><div className="panel" key={p.id}><div className="line"><span>{p.payerId} báo đã trả</span><b>{format(p.amount)}</b></div><label>Số tiền thực nhận<input type="number" min="0" max={p.amount} value={received[p.id]??p.amount} onChange={e=>setReceived(s=>({...s,[p.id]:e.target.value}))}/></label><div className="actions"><button className="primary" onClick={()=>verify(p.id,Number(received[p.id]??p.amount))}>Xác nhận</button><button className="danger" onClick={()=>verify(p.id,0)}>Chưa nhận</button></div></div>)}{pending.filter(p=>p.payerId===actor).map(p=><p key={p.id} className="hint">⏳ Đã báo trả {format(p.amount)} cho {p.recipientId}, chờ bên nhận xác nhận.</p>)}</section></div>
 <h2>Lịch sử giao dịch</h2><div className="tablewrap"><table><thead><tr><th>Người trả</th><th>Người nhận</th><th>Hình thức</th><th>Trạng thái</th><th className="right">Đã xác nhận</th></tr></thead><tbody>{state.payments.map(p=><tr key={p.id}><td>{p.payerId}</td><td>{p.recipientId}</td><td>{p.method==='bank'?'Chuyển khoản':'Tiền mặt'}</td><td>{p.status==='pending'?'Chờ xác nhận':p.status==='confirmed'?'Đã nhận':'Từ chối'}</td><td className="right">{format(p.confirmedAmount)}</td></tr>)}</tbody></table></div></>}
 {page==='group'&&<><div className="panel"><h2>🏡 {state.name}</h2><p>Trưởng nhóm: <b>{state.leaderId}</b></p><div className="members">{state.members.map(p=><span className="member" key={p}>{p}{p===state.leaderId?' · Trưởng nhóm':''}</span>)}</div></div><h2>Tìm và kết bạn</h2><div className="panel"><label>Gmail hoặc số điện thoại<input type="search" value={friend} onChange={e=>setFriend(e.target.value)} placeholder="Tài khoản đã xác minh"/></label><p className="hint">Chỉ tìm tài khoản đã xác minh và cho phép tìm kiếm. Bản demo chưa có kết bạn và mời nhóm trực tuyến.</p><button className="soft" onClick={()=>setMessage('Cần kết nối hệ thống tài khoản Supabase để gửi lời mời thật.')}>Tìm người dùng</button></div><p className="hint">Thành viên được thêm bill; chỉ trưởng nhóm được sửa/xóa. Quyền xác thực nhận tiền thuộc chính người nhận.</p></>}
 {page==='profile'&&<><div className="panel"><h2>Trạng thái tài khoản</h2>{configured?<><p>Đang đăng nhập: <b>{email||userId}</b></p><button className="danger" onClick={()=>void logout().catch(()=>setMessage('Không thể đăng xuất. Kiểm tra kết nối rồi thử lại.'))}>Đăng xuất</button></>:<><p className="hint">Chế độ demo: chưa cấu hình Supabase nên đăng ký và đăng nhập thật chưa hoạt động.</p><button className="soft" onClick={openLogin}>Xem giao diện đăng ký / đăng nhập</button></>}<p className="hint">Bill và công nợ phía dưới vẫn là dữ liệu demo lưu trong trình duyệt, KHÔNG phải sổ nhóm trực tuyến. Không dùng dữ liệu tài chính thật.</p></div><div className="panel"><h2>Hồ sơ kiểm thử</h2><p>Đang xem tài khoản demo: <b>{actor}</b></p><div className="chips">{state.members.map(m=><button key={m} className={'chip '+(actor===m?'selected':'')} onClick={()=>{setActor(m);setPeople([]);}}>{m}</button>)}</div><p className="hint">Không phải đăng nhập thật; đổi người dùng để thử công nợ và xác thực.</p></div><div className="panel"><h2>QR ngân hàng nhận tiền</h2>{qr[actor]&&<img className="qr" src={qr[actor]} alt="Mã QR ngân hàng đã tải lên"/>}<label>Chọn ảnh QR (dưới 350 KB)<input type="file" accept="image/*" onChange={e=>onQr(e.target.files?.[0])}/></label></div><button className="danger" onClick={()=>{if(window.confirm('Xóa dữ liệu demo của trình duyệt này?')){setState(demoLedger());setQr({});}}}>Khôi phục dữ liệu demo</button></>}
 </div><nav className="bottom" aria-label="Điều hướng điện thoại">{menu.slice(0,5).map(([key,label])=><button key={key} className={page===key?'selected':''} onClick={()=>key==='new'?resetForm():changePage(key)}>{label}</button>)}</nav></div></main>;
}
