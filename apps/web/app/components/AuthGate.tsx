'use client';

import {createContext,useContext,useEffect,useMemo,useState,type FormEvent,type ReactNode} from 'react';
import type {Session} from '@supabase/supabase-js';
import {isValidEmail,normalizeEmail,normalizeVietnamesePhone,safeAuthError,validatePassword} from '../../../../packages/core/src/auth';
import {authClient,isAuthConfigured} from '../../lib/supabase';

type Screen='login'|'register'|'forgot'|'phone'|'verify'|'change';
type AuthIdentity={userId:string;email:string|null;configured:boolean;logout:()=>Promise<void>;openLogin:()=>void};
const AuthContext=createContext<AuthIdentity>({
 userId:'demo',email:null,configured:false,logout:async()=>{},openLogin:()=>{}
});
export const useAuthIdentity=()=>useContext(AuthContext);

function AuthForm({configured,onPreview,recovery,onRecoveryComplete}: {configured:boolean;onPreview?:()=>void;recovery:boolean;onRecoveryComplete?:()=>void}){
 const [screen,setScreen]=useState<Screen>(recovery?'change':'login');
 const [email,setEmail]=useState('');
 const [password,setPassword]=useState('');
 const [confirm,setConfirm]=useState('');
 const [phone,setPhone]=useState('');
 const [otp,setOtp]=useState('');
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState('');
 const [isError,setIsError]=useState(false);
 const [lastResendAt,setLastResendAt]=useState(0);
 useEffect(()=>{if(recovery)setScreen('change');},[recovery]);
 function change(next:Screen){setScreen(next);setNotice('');setIsError(false);setPassword('');setConfirm('');setOtp('');}
 const headlines:Record<Screen,string>={
  login:'Đăng nhập',register:'Tạo tài khoản',forgot:'Quên mật khẩu',
  phone:'Đăng nhập bằng số điện thoại',verify:'Xác nhận mã SMS',change:'Đặt mật khẩu mới'
 };
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(busy||!authClient)return;
  setNotice('');setIsError(false);
  let normalized=normalizeEmail(email);
  if(['login','register','forgot'].includes(screen)&&!isValidEmail(normalized)){
   setIsError(true);setNotice('Nhập địa chỉ email hợp lệ.');return;
  }
  if(['login','register','change'].includes(screen)){
   const issue=screen==='login' ? (!password?'Nhập mật khẩu.':null) : validatePassword(password);
   if(issue){setNotice(issue);setIsError(true);return;}
  }
  if((screen==='register'||screen==='change')&&password!==confirm){
   setNotice('Hai lần nhập mật khẩu không khớp.');setIsError(true);return;
  }
  const formatted=normalizeVietnamesePhone(phone);
  if(['phone','verify'].includes(screen)&&!formatted){
   setNotice('Số điện thoại Việt Nam không hợp lệ.');setIsError(true);return;
  }
  if(screen==='verify'&&!/^\d{4,8}$/.test(otp.trim())){
   setNotice('Nhập mã OTP hợp lệ.');setIsError(true);return;
  }
  setBusy(true);
  try{
   switch(screen){
    case 'login': {
     const {error}=await authClient.auth.signInWithPassword({email:normalized,password});
     if(error)throw error;
     break;
    }
    case 'register': {
     const {data,error}=await authClient.auth.signUp({
      email:normalized,password,
      options:{emailRedirectTo:window.location.origin+(process.env.NEXT_PUBLIC_BASE_PATH||'')+'/'}
     });
     if(error)throw error;
     if(!data.session){setNotice('Nếu Supabase đang bật xác minh email, cần xác minh một lần hoặc chủ ứng dụng tắt Confirm email trong Supabase. Thành viên nhóm không phải đăng ký.');setScreen('login');setPassword('');}
     break;
    }
    case 'forgot': {
     const {error}=await authClient.auth.resetPasswordForEmail(normalized,{
      redirectTo:window.location.origin+(process.env.NEXT_PUBLIC_BASE_PATH||'')+'/'
     });
     if(error)throw error;
     setNotice('Nếu email tồn tại, hệ thống sẽ gửi hướng dẫn đặt lại mật khẩu. Kiểm tra hộp thư và Spam.');
     break;
    }
    case 'phone':{
     const {error}=await authClient.auth.signInWithOtp({phone:formatted!});
     if(error)throw error;
     setNotice('Đã yêu cầu mã SMS. Kiểm tra tin nhắn để tiếp tục.');
     setScreen('verify');
     break;
    }
    case 'verify':{
     const {error}=await authClient.auth.verifyOtp({phone:formatted!,token:otp.trim(),type:'sms'});
     if(error)throw error;
     break;
    }
    case 'change':{
     const {error}=await authClient.auth.updateUser({password});
     if(error)throw error;
     setNotice('Mật khẩu đã thay đổi. Tài khoản hiện được đăng nhập.');
     setPassword('');setConfirm('');onRecoveryComplete?.();
     break;
    }
   }
  }catch(error){setIsError(true);setNotice(safeAuthError(error instanceof Error?error.message:'Lỗi không xác định'));}
  finally{setBusy(false);}
 }
 async function resendVerification(){
  if(busy||!authClient)return;
  const address=normalizeEmail(email);
  if(!isValidEmail(address)){setNotice('Hãy nhập email đã dùng đăng ký rồi gửi lại xác minh.');setIsError(true);return;}
  if(Date.now()-lastResendAt<60_000){setNotice('Đã gửi yêu cầu gần đây. Kiểm tra Hộp thư đến và Spam trước khi thử lại.');setIsError(false);return;}
  setBusy(true);setNotice('');setIsError(false);
  try{
   const redirectTo=window.location.origin+(process.env.NEXT_PUBLIC_BASE_PATH||'')+'/';
   const {error}=await authClient.auth.resend({type:'signup',email:address,options:{emailRedirectTo:redirectTo}});
   if(error)throw error;
   setLastResendAt(Date.now());
   setNotice('Đã gửi yêu cầu xác minh. Kiểm tra hộp thư, Spam; nếu không nhận được, chủ ứng dụng cần kiểm tra SMTP của Supabase.');
  }catch(error){setIsError(true);setNotice(safeAuthError(error instanceof Error?error.message:'Lỗi gửi email'));}
  finally{setBusy(false);}
 }
 return <main className="authPage">
  <div className="authCard">
   <div className="authBrand">🛒 Sổ Chợ Chung</div>
   <h1>{headlines[screen]}</h1>
   <p className="authSub">Chỉ một tài khoản chủ quản lý nhóm và công nợ. Thành viên không cần đăng nhập hay xác minh.</p>
   {!configured&&<div className="authWarning" role="status"><b>Chưa kết nối máy chủ tài khoản.</b> Giao diện đăng ký/đăng nhập để kiểm tra. Không tạo tài khoản thật khi chưa cấu hình Supabase.</div>}
   <div className="authTabs">
    <button type="button" className={screen==='login'?'chosen':''} onClick={()=>change('login')}>Đăng nhập</button>
    <button type="button" className={screen==='register'?'chosen':''} onClick={()=>change('register')}>Tạo tài khoản chủ</button>
   </div>
   <form onSubmit={submit}>
    {['login','register','forgot'].includes(screen)&&<label>Email / Gmail
      <input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="ten@gmail.com"/>
     </label>}
    {['login','register','change'].includes(screen)&&<label>Mật khẩu
      <input type="password" minLength={screen==='login'?1:8} autoComplete={screen==='login'?'current-password':'new-password'} required value={password} onChange={e=>setPassword(e.target.value)} placeholder={screen==='login'?'Nhập mật khẩu':'Tối thiểu 8 ký tự'}/>
     </label>}
    {['register','change'].includes(screen)&&<label>Xác nhận mật khẩu
      <input type="password" autoComplete="new-password" required value={confirm} onChange={e=>setConfirm(e.target.value)} placeholder="Nhập lại mật khẩu"/>
     </label>}
    {['phone','verify'].includes(screen)&&<label>Số điện thoại Việt Nam
      <input type="tel" autoComplete="tel" required value={phone} onChange={e=>setPhone(e.target.value)} placeholder="0912 345 678"/>
     </label>}
    {screen==='verify'&&<label>Mã SMS OTP
      <input inputMode="numeric" autoComplete="one-time-code" required value={otp} onChange={e=>setOtp(e.target.value)} placeholder="Nhập mã nhận được"/>
     </label>}
    {notice&&<div role={isError?'alert':'status'} className={isError?'authError':'authSuccess'}>{notice}</div>}
    <button className="primary authSubmit" disabled={busy||!configured}>
     {busy?'Đang xử lý...':screen==='login'?'Đăng nhập':screen==='register'?'Tạo tài khoản':screen==='forgot'?'Gửi email đặt lại mật khẩu':screen==='phone'?'Gửi mã OTP':screen==='verify'?'Xác minh SMS':'Đổi mật khẩu'}
    </button>
   </form>
   <div className="authLinks">
    {screen==='login'&&<><button onClick={()=>change('forgot')}>Quên mật khẩu?</button><button disabled={busy||!configured} onClick={()=>void resendVerification()}>Gửi lại email xác minh</button></>}
    {screen!=='login'&&<button onClick={()=>change('login')}>Quay về đăng nhập</button>}
   </div>
   {screen==='phone'&&<p className="authHint">Chế độ một người không dùng SMS xác minh cho các thành viên.</p>}
   {onPreview&&<button className="soft authPreview" onClick={onPreview}>Vào bản demo không cần tài khoản</button>}
   <p className="authHint">Phiên đăng nhập sẽ được ghi nhớ an toàn theo cơ chế Supabase Auth. Không lưu mật khẩu dạng chữ thường. Dữ liệu thật được lưu và đồng bộ giữa Web và Android qua Supabase, theo quyền của từng nhóm.</p>
  </div>
 </main>;
}
export function AuthGate({children}:{children:ReactNode}){
 const [session,setSession]=useState<Session|null>(null);
 const [loaded,setLoaded]=useState(!isAuthConfigured);
 const [previewAuth,setPreviewAuth]=useState(false);
 const [recovery,setRecovery]=useState(false);
 useEffect(()=>{
  if(!authClient)return;
  let active=true;
  const client=authClient;
  const {data:{subscription}}=client.auth.onAuthStateChange((event,next)=>{
   if(!active)return;
   setSession(next);
   if(event==='PASSWORD_RECOVERY')setRecovery(true);
   if(event==='SIGNED_OUT')setRecovery(false);
   setLoaded(true);
  });
  client.auth.getSession().then(({data,error})=>{
   if(!active)return;
   if(!error)setSession(data.session);
   setLoaded(true);
  }).catch(()=>{if(active)setLoaded(true);});
  return()=>{active=false;subscription.unsubscribe();};
 },[]);
 const identity=useMemo<AuthIdentity>(()=>({
  userId:session?.user.id??'demo',email:session?.user.email??null,
  configured:isAuthConfigured,
  logout:async()=>{if(authClient){const {error}=await authClient.auth.signOut();if(error)throw error;}},
  openLogin:()=>{if(!isAuthConfigured)setPreviewAuth(true);}
 }),[session]);
 if(!loaded)return <div className="authPage"><div role="status" className="authCard">Đang kiểm tra phiên đăng nhập...</div></div>;
 if(!isAuthConfigured){
   return <AuthForm configured={false} recovery={false}/>;
 }
 if(!session||recovery){
   return <AuthForm configured recovery={recovery} onRecoveryComplete={()=>setRecovery(false)}/>;
 }
 return <AuthContext.Provider value={identity}><WebAccess key={identity.userId}>{children}</WebAccess></AuthContext.Provider>;
}

type ClientRow={id:string;browser:string|null;agent:string|null;seen:string;current:boolean;locked:boolean;blocked:boolean};
type AccountRow={id:string;email:string|null;self:boolean;blocked:boolean;devices:ClientRow[]|null};
function clientName(raw:string|null){
 const a=raw||'';
 const os=/Windows/.test(a)?'Windows':/iPhone|iPad/.test(a)?'iOS':/Android/.test(a)?'Android':/Macintosh/.test(a)?'macOS':/okhttp/.test(a)?'Ứng dụng':'Khác';
 return os+' · '+(/Edg/.test(a)?'Edge':/Chrome|CriOS/.test(a)?'Chrome':/Firefox/.test(a)?'Firefox':/Safari/.test(a)?'Safari':'Phiên đăng nhập');
}
function AccessPanel(){
 const [rows,setRows]=useState<AccountRow[]>([]);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 async function refresh(kind?:string,id?:string,block?:boolean,label?:string){
  if(busy||!authClient)return;
  if(kind&&!window.confirm((block?'Chặn ':'Mở chặn ')+label+' trên Web?'))return;
  setBusy(true);setError('');
  try{
   const {data,error}=await authClient.rpc('scc_admin',kind?{kind_arg:kind,target_arg:id,block_arg:block}:{});
   if(error||!Array.isArray(data?.users))throw Error();
   setRows(data.users);
  }catch{setError('Chưa xác nhận được kết quả. Hãy tải lại danh sách.');}
  finally{setBusy(false);}
 }
 return <details style={{background:'#eef7f4',color:'#163e32',padding:'10px 16px',overflowWrap:'anywhere'}} onToggle={e=>{if(e.currentTarget.open)void refresh();}}>
  <summary style={{cursor:'pointer',fontWeight:700}}>Quản trị · Tài khoản và thiết bị</summary>
  <div style={{maxHeight:'70dvh',overflow:'auto',maxWidth:760,margin:'12px auto'}}>
   <button className="soft" disabled={busy} onClick={()=>void refresh()}>{busy?'Đang cập nhật…':'Tải lại'} · {rows.length} tài khoản</button>
   <p>Mỗi dòng là một phiên. Cùng mã trình duyệt có thể có nhiều phiên. Chặn trình duyệt áp dụng cho mọi tài khoản dùng mã đó. Xóa dữ liệu trình duyệt có thể tạo mã mới.</p>
   <p>Thời gian là lần ghi nhận gần nhất, kể cả lần làm mới đăng nhập. Kiểm soát này áp dụng cho bản web mới.</p>
   {error&&<p role="alert">{error}</p>}
   {rows.map(u=><section key={u.id} style={{padding:14,background:'white',borderRadius:14,marginBottom:12}}>
    <strong>{u.email||u.id} {u.self?'· Admin':u.blocked?'· Đã chặn':''}</strong>{' '}
    {!u.self&&<button className="soft" disabled={busy} onClick={()=>void refresh('account',u.id,!u.blocked,u.email||u.id)}>{u.blocked?'Mở chặn':'Chặn'} tài khoản</button>}
    {u.devices?.map(d=><div key={d.id} style={{borderTop:'1px solid #dae7e1',padding:'12px 0',marginTop:10}}>
     <b>{clientName(d.agent)} {d.current?'· Phiên này':''}</b>
     <div>{d.browser?'Trình duyệt '+d.browser.slice(0,8):'Chưa có mã trình duyệt'} · {new Date(d.seen).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})}</div>
     {d.blocked&&<strong>Phiên bị chặn </strong>}{d.locked&&<strong>Trình duyệt bị chặn </strong>}
     {!d.current&&d.browser&&<button disabled={busy||rows.some(r=>r.devices?.some(x=>x.current&&x.browser===d.browser))} className="soft" onClick={()=>void refresh('browser',d.browser!,!d.locked,'trình duyệt '+d.browser?.slice(0,8))}>{d.locked?'Mở chặn':'Chặn'} trình duyệt</button>}
     {!d.current&&(!d.browser||d.blocked)&&<button disabled={busy} className="soft" onClick={()=>void refresh('session',d.id,!d.blocked,'phiên '+clientName(d.agent))}>{d.blocked?'Mở chặn':'Chặn'} phiên</button>}
    </div>)}
   </section>)}
  </div>
 </details>;
}
function WebAccess({children}:{children:ReactNode}){
 const [state,setState]=useState<'wait'|'admin'|'ok'|'blocked'|'error'>('wait');
 useEffect(()=>{
  let done=false,running=false;
  async function check(){
   if(!authClient||running||done)return;
   running=true;
   try{
    let device=localStorage.getItem('scc.browser.v1');
    if(!device||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(device)){
     device=crypto.randomUUID();localStorage.setItem('scc.browser.v1',device);
    }
    const {data,error}=await authClient.rpc('scc_checkin',{device});
    if(done)return;
    if(error)setState(error.message.includes('SCC_BLOCKED')?'blocked':'error');
    else setState(data===true?'admin':'ok');
   }catch{if(!done)setState('error');}
   finally{running=false;}
  }
  const visible=()=>{if(!document.hidden)void check();};
  void check();
  const timer=setInterval(visible,120000);
  document.addEventListener('visibilitychange',visible);
  return()=>{done=true;clearInterval(timer);document.removeEventListener('visibilitychange',visible);};
 },[]);
 if(state==='admin'||state==='ok')return <>{state==='admin'&&<AccessPanel/>}{children}</>;
 return <div className="authPage"><div className="authCard" role="status">
  {state==='wait'?'Đang kiểm tra quyền truy cập…':state==='blocked'?'Quyền truy cập Web đã bị chặn. Liên hệ quản trị viên.':'Không thể kiểm tra quyền truy cập. Kiểm tra mạng và thử lại.'}
  {state!=='wait'&&<><button className="soft" onClick={()=>location.reload()}>Thử lại</button>
  <button className="soft" onClick={()=>void authClient?.auth.signOut({scope:'local'})}>Đăng xuất</button></>}
 </div></div>;
}
