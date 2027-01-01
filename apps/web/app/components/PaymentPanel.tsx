'use client';
import {useMemo} from 'react';
import {money} from '../../../../packages/core/src/solo';
import {BANKS,billStatus,dateVN,qrContent,stampVN,todayISO} from '../../../../packages/core/src/payment';
import {qrMatrix,qrPath} from '../../../../packages/core/src/paymentQr';
import {type PanelProps,type PaymentProps,useBankPanel,usePaymentPanel} from '../../../../packages/core/src/usePayment';
type Receipt={title:string;lines:string[];bank?:{bin:string;account:string;amount?:number;content?:string};filename:string};
function ReceiptCard({title,lines,bank,filename}:Receipt){
 const result=useMemo(()=>{
  try{return {matrix:bank?qrMatrix(bank.bin,bank.account,bank.amount,bank.content):null,error:''};}
  catch(e){return {matrix:null,error:e instanceof Error?e.message:'Không tạo được QR'};}
 },[bank?.bin,bank?.account,bank?.amount,bank?.content]);
 const matrix=result.matrix,n=matrix?matrix.length+8:0;
 function download(){
  const c=document.createElement('canvas'),ctx=c.getContext('2d');if(!ctx)return;
  c.width=840;ctx.font='30px system-ui,sans-serif';
  const rows:string[]=[];
  for(const line of lines){
   let part='';
   for(const ch of line){if(ctx.measureText(part+ch).width>700&&part){rows.push(part);part=ch;}else part+=ch;}
   rows.push(part);
  }
  const scale=matrix?Math.floor(560/n):0;
  c.height=180+rows.length*46+(matrix?n*scale+85:0);
  ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);
  ctx.fillStyle='#176b4d';ctx.font='bold 38px system-ui,sans-serif';ctx.fillText('SỔ CHỢ CHUNG',55,68);
  ctx.fillStyle='#20372d';ctx.font='bold 30px system-ui,sans-serif';ctx.fillText(title,55,116,730);
  ctx.font='30px system-ui,sans-serif';
  rows.forEach((line,i)=>ctx.fillText(line,55,166+i*46,730));
  if(matrix){
   const left=Math.floor((c.width-n*scale)/2),top=180+rows.length*46;
   ctx.fillStyle='#000';matrix.forEach((r,y)=>r.forEach((black,x)=>{if(black)ctx.fillRect(left+(x+4)*scale,top+(y+4)*scale,scale,scale);}));
   ctx.fillStyle='#526b5c';ctx.font='23px system-ui,sans-serif';ctx.fillText('Kiểm tra người nhận trước khi chuyển tiền.',55,c.height-27,730);
  }
  c.toBlob(blob=>{if(!blob)return;const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);},'image/png');
 }
 return <div className="paymentReceipt">
  <p className="receiptBrand">SỔ CHỢ CHUNG</p><h3>{title}</h3>
  {lines.map((line,i)=><p key={i}>{line}</p>)}
  {matrix&&<svg role="img" aria-label="Mã QR chuyển khoản VietQR" className="paymentQr" viewBox={'0 0 '+n+' '+n} shapeRendering="crispEdges"><rect width={n} height={n} fill="white"/><path d={qrPath(matrix)} fill="black"/></svg>}
  {result.error&&<p role="alert" className="authError">{result.error}</p>}
  {matrix&&<p className="hint">Kiểm tra đúng tài khoản, tên chủ tài khoản và số tiền trong app ngân hàng trước khi chuyển.</p>}
  <button className="soft full" disabled={!!result.error} onClick={download}>Tải ảnh PNG</button>
 </div>;
}
export function BankAccountsPanel(props:PanelProps){
 const p=useBankPanel(props),qr=p.accounts.find(a=>a.id===p.selected);
 return <section className="panel paymentPanel"><h2>Tài khoản ngân hàng & mã QR</h2>
  <p className="hint">Mỗi thành viên có thể lưu nhiều tài khoản. Mã QR được tạo ngay trên thiết bị, không gửi thông tin đến dịch vụ tạo QR bên ngoài.</p>
  {p.loadError&&<div role="alert" className="authError">{p.loadError} <button className="soft" onClick={()=>void p.refresh().catch(()=>{})}>Thử lại</button></div>}
  {p.error&&<p role="alert" className="authError">{p.error}</p>}{p.message&&<p role="status" className="authSuccess">{p.message}</p>}
  <label>Thành viên<select value={p.member} onChange={e=>p.selectMember(e.target.value)} disabled={p.busy}>
   {p.members.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
  {p.loading?<p className="hint">Đang tải tài khoản…</p>:p.accounts.map(a=><div key={a.id} className="accountRow">
   <div><b>{a.bank_name}{a.is_default?' · Mặc định':''}</b><p>{a.account_number} · {a.account_name}</p></div>
   <div className="actions"><button className="soft" onClick={()=>p.setSelected(qr?.id===a.id?null:a.id)}>QR</button><button className="soft" onClick={()=>p.edit(a)} disabled={p.busy}>Sửa</button><button className="danger" disabled={p.busy} onClick={()=>{if(window.confirm('Xóa tài khoản này? Phiếu cũ vẫn giữ thông tin.'))void p.remove(a.id);}}>Xóa</button></div>
  </div>)}
  {!p.loading&&!p.accounts.length&&<p className="hint">Chưa lưu tài khoản cho người này.</p>}
  {qr&&<ReceiptCard title="QR nhận tiền" lines={[qr.bank_name,'STK: '+qr.account_number,'Chủ tài khoản: '+qr.account_name]} bank={{bin:qr.bank_bin,account:qr.account_number}} filename={'SCC-QR-'+qr.id.slice(0,8)}/>}
  {p.member&&<><h3>{p.editing?'Sửa tài khoản':'Thêm tài khoản'}</h3>
   <label>Ngân hàng<select value={BANKS.some(b=>b[0]===p.draft.bank_bin&&b[1]===p.draft.bank_name)?p.draft.bank_bin:'custom'} onChange={e=>{const b=BANKS.find(b=>b[0]===e.target.value);p.update('bank_bin',b?.[0]||'');p.update('bank_name',b?.[1]||'');}}>
    <option value="custom">Chọn ngân hàng / nhập thủ công</option>{BANKS.map(b=><option key={b[0]} value={b[0]}>{b[1]}</option>)}</select></label>
   {!BANKS.some(b=>b[0]===p.draft.bank_bin&&b[1]===p.draft.bank_name)&&<div className="grid2"><label>Tên ngân hàng<input value={p.draft.bank_name} maxLength={100} onChange={e=>p.update('bank_name',e.target.value)}/></label><label>Mã BIN (6 số)<input value={p.draft.bank_bin} inputMode="numeric" maxLength={6} onChange={e=>p.update('bank_bin',e.target.value.replace(/\D/g,''))}/></label></div>}
   <div className="grid2"><label>Số tài khoản<input value={p.draft.account_number} inputMode="numeric" maxLength={19} onChange={e=>p.update('account_number',e.target.value.replace(/\D/g,''))}/></label><label>Tên chủ tài khoản<input value={p.draft.account_name} maxLength={150} onChange={e=>p.update('account_name',e.target.value)}/></label></div>
   <label className="checkboxLabel"><input type="checkbox" checked={p.draft.is_default} onChange={e=>p.update('is_default',e.target.checked)}/>Đặt làm tài khoản mặc định</label>
   <div className="actions"><button className="primary" disabled={p.busy||p.loading} onClick={()=>void p.save()}>{p.editing?'Lưu thay đổi':'Thêm tài khoản'}</button>{p.editing&&<button className="soft" onClick={p.reset}>Hủy sửa</button>}</div></>}
 </section>;
}
export function PaymentPanel(props:Omit<PaymentProps,'uuid'>){
 const p=usePaymentPanel({...props,uuid:()=>crypto.randomUUID()}),b=p.active;
 const debt=Number(p.debtors.find(d=>d.member_id===p.sender)?.balance_vnd||0);
 return <section className="panel paymentPanel"><h2>Lập phiếu thanh toán</h2>
  <p className="hint">Lập bill và QR trước. Chỉ xác nhận sau khi đã nhận tiền thực tế.</p>
  {p.error&&<p role="alert" className="authError">{p.error}</p>}{p.message&&<p role="status" className="authSuccess">{p.message}</p>}
  {p.accountError&&<p role="alert" className="authError">{p.accountError} <button className="soft" onClick={()=>void p.refreshAccounts().catch(()=>{})}>Thử lại</button></p>}
  <div className="grid2"><label>Người trả<select value={p.sender} onChange={e=>p.setSender(e.target.value)}><option value="">Chọn người còn nợ</option>{p.debtors.map(d=><option key={d.member_id} value={d.member_id}>{p.name(d.member_id)} · {money(-d.balance_vnd)}</option>)}</select></label>
  <label>Người nhận<select value={p.receiver} onChange={e=>p.setReceiver(e.target.value)}><option value="">Chọn người nhận</option>{p.creditors.map(d=><option key={d.member_id} value={d.member_id}>{p.name(d.member_id)} · {money(d.balance_vnd)}</option>)}</select></label></div>
  <div className="payModes" role="group" aria-label="Cách trả"><button aria-pressed={p.mode==='full'} className={p.mode==='full'?'primary':'soft'} onClick={()=>p.setMode('full')}>Trả hết</button><button aria-pressed={p.mode==='partial'} className={p.mode==='partial'?'primary':'soft'} onClick={()=>p.setMode('partial')}>Trả một phần</button></div>
  <p className="hint">Tổng nợ người trả: {money(-debt)} · Tối đa trả cho người nhận này: {money(p.limit)}</p>
  {p.mode==='partial'&&<label>Số tiền trả (VNĐ)<input value={p.amount} inputMode="numeric" placeholder="Ví dụ 50000" onChange={e=>p.setAmount(e.target.value)}/></label>}
  <div className="stat"><span>Số tiền lập phiếu</span><strong>{Number.isSafeInteger(p.value)&&p.value>0?money(p.value):'0đ'}</strong></div>
  {p.limit>0&&p.mode==='partial'&&Number.isSafeInteger(p.value)&&p.value>0&&p.value<=p.limit&&<p className="hint">Nợ còn lại sau xác nhận: {money(-debt-p.value)}</p>}
  <label>Hình thức<select value={p.method} onChange={e=>p.setMethod(e.target.value as 'bank'|'cash')}><option value="bank">Chuyển khoản QR</option><option value="cash">Tiền mặt</option></select></label>
  {p.method==='bank'&&p.receiver&&<>{p.accountsLoading?<p>Đang tải tài khoản…</p>:p.receiverAccounts.length?<label>Tài khoản người nhận<select value={p.currentBank?.id||''} onChange={e=>p.setBankId(e.target.value)}>{p.receiverAccounts.map(a=><option key={a.id} value={a.id}>{a.bank_name} · {a.account_number}{a.is_default?' · Mặc định':''}</option>)}</select>{p.currentBank&&<small>{p.currentBank.account_name}</small>}</label>:<div className="authWarning">Người nhận chưa có tài khoản ngân hàng. <button className="soft" onClick={props.openAccounts}>Thêm tài khoản</button></div>}</>}
  <label>Ghi chú<input value={p.note} maxLength={500} onChange={e=>p.setNote(e.target.value)}/></label>
  <button disabled={!p.canCreate} className="primary full" onClick={()=>void p.create()}>{p.busy?'Đang xử lý…':'Lập bill thanh toán'}</button>
  <h3>Phiếu thanh toán</h3>
  {p.loadError&&<div role="alert" className="authError">{p.loadError} <button className="soft" onClick={()=>void p.refreshBills().catch(()=>{})}>Thử lại</button></div>}
  {p.loading?<p className="hint">Đang tải phiếu…</p>:p.bills.map(bill=><button className="billcard" key={bill.id} onClick={()=>{p.setSelected(bill.id);p.setPaidDate(todayISO());}}><span><b>{p.name(bill.sender_id)} → {p.name(bill.receiver_id)}</b><small>{stampVN(bill.created_at)} · {billStatus[bill.status]}</small></span><strong>{money(bill.amount_vnd)}</strong></button>)}
  {!p.loading&&!p.bills.length&&<p className="hint">Chưa có phiếu thanh toán.</p>}
  {b&&<><ReceiptCard title={'PHIẾU THANH TOÁN · '+billStatus[b.status]} lines={[stampVN(b.created_at),p.name(b.sender_id)+' → '+p.name(b.receiver_id),b.payment_mode==='full'?'Trả hết cho người nhận này':'Trả một phần','Số tiền: '+money(b.amount_vnd),b.method==='bank'?'Chuyển khoản':'Tiền mặt',...(b.bank_bin&&b.account_number?[b.bank_name||'','STK: '+b.account_number,'Chủ tài khoản: '+b.account_name,'Nội dung CK: '+qrContent(b.transfer_content)]:[]),...(b.note?['Ghi chú: '+b.note]:[])]}
    bank={b.status==='pending'&&b.bank_bin&&b.account_number?{bin:b.bank_bin,account:b.account_number,amount:Number(b.amount_vnd),content:b.transfer_content}:undefined} filename={'SCC-Bill-'+b.id.slice(0,8)}/>
   {b.status==='pending'&&<><label>Ngày thực nhận<input type="date" value={p.paidDate} max={todayISO()} onChange={e=>p.setPaidDate(e.target.value)}/><small>{dateVN(p.paidDate)}</small></label>
    <div className="actions"><button className="primary" disabled={p.busy} onClick={()=>{if(window.confirm('Đã nhận đủ '+money(b.amount_vnd)+' của phiếu này? Công nợ sẽ được cập nhật.'))void p.confirm();}}>Xác nhận đã nhận tiền</button><button className="danger" disabled={p.busy} onClick={()=>{if(window.confirm('Hủy phiếu đang chờ này?'))void p.cancel();}}>Hủy phiếu</button></div></>}
  </>}
 </section>;
}
