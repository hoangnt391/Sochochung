import React,{useEffect,useState} from 'react';
import {ActivityIndicator,AppState,KeyboardAvoidingView,Platform,Pressable,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native';
import type {Session} from '@supabase/supabase-js';
import {isValidEmail,normalizeEmail,normalizeVietnamesePhone,safeAuthError,validatePassword} from '../../packages/core/src/auth';
import {mobileAuth,mobileAuthConfigured} from './supabase';

type Mode='login'|'register'|'forgot'|'phone'|'verify';
type UserSession={userId:string;email:string|null;signOut:()=>Promise<void>;configured:boolean};
const GREEN='#176b4d';
const modes:Record<Mode,string>={
 login:'Đăng nhập',register:'Đăng ký tài khoản',forgot:'Quên mật khẩu',
 phone:'Đăng nhập bằng SMS',verify:'Xác nhận mã SMS'
};
function AuthForm({allowPreview,onPreview}:{allowPreview:boolean,onPreview:()=>void}){
 const [mode,setMode]=useState<Mode>('login');
 const [email,setEmail]=useState('');
 const [password,setPassword]=useState('');
 const [confirm,setConfirm]=useState('');
 const [phone,setPhone]=useState('');
 const [otp,setOtp]=useState('');
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState('');
 const [failure,setFailure]=useState(false);
 const [lastResendAt,setLastResendAt]=useState(0);
 function change(next:Mode){setMode(next);setNotice('');setFailure(false);setPassword('');setConfirm('');setOtp('');}
 async function submit(){
  if(!mobileAuth||busy)return;
  setNotice('');setFailure(false);
  const addr=normalizeEmail(email);
  const needEmail=['login','register','forgot'].includes(mode);
  if(needEmail&&!isValidEmail(addr)){setNotice('Email không hợp lệ.');setFailure(true);return;}
  if(mode==='register'){
   const issue=validatePassword(password);
   if(issue){setNotice(issue);setFailure(true);return;}
   if(password!==confirm){setNotice('Hai mật khẩu không trùng nhau.');setFailure(true);return;}
  }
  if(mode==='login'&&!password){setNotice('Nhập mật khẩu.');setFailure(true);return;}
  const validPhone=normalizeVietnamesePhone(phone);
  if((mode==='phone'||mode==='verify')&&!validPhone){
   setNotice('Số điện thoại Việt Nam không hợp lệ.');setFailure(true);return;
  }
  if(mode==='verify'&&!/^\d{4,8}$/.test(otp.trim())){
   setNotice('Mã OTP không hợp lệ.');setFailure(true);return;
  }
  setBusy(true);
  try{
   switch(mode){
    case 'login':{
     const {error}=await mobileAuth.auth.signInWithPassword({email:addr,password});
     if(error)throw error;break;
    }
    case 'register':{
     const {data,error}=await mobileAuth.auth.signUp({email:addr,password});
     if(error)throw error;
     if(!data.session){setNotice('Nếu email đủ điều kiện, hãy kiểm tra thư xác minh (cả Spam) trước khi đăng nhập.');setMode('login');setPassword('');setConfirm('');}
     break;
    }
    case 'forgot':{
     const {error}=await mobileAuth.auth.resetPasswordForEmail(addr);
     if(error)throw error;
     setNotice('Nếu tài khoản tồn tại, email đặt lại mật khẩu sẽ được gửi. Mở liên kết trên Web đã cấu hình trong Supabase.');
     break;
    }
    case 'phone':{
     const {error}=await mobileAuth.auth.signInWithOtp({phone:validPhone!});
     if(error)throw error;
     setNotice('Đã gửi yêu cầu SMS. Nhập mã nhận được.');
     setMode('verify');
     break;
    }
    case 'verify':{
     const {error}=await mobileAuth.auth.verifyOtp({phone:validPhone!,token:otp.trim(),type:'sms'});
     if(error)throw error;break;
    }
   }
  }catch(e){setFailure(true);setNotice(safeAuthError(e instanceof Error?e.message:'Lỗi'));}
  finally{setBusy(false);}
 }
 async function resendVerification(){
  if(busy||!mobileAuth)return;
  const address=normalizeEmail(email);
  if(!isValidEmail(address)){setNotice('Nhập email đã dùng đăng ký để gửi lại xác minh.');setFailure(true);return;}
  if(Date.now()-lastResendAt<60_000){setNotice('Đã yêu cầu gần đây. Kiểm tra email/Spam rồi mới thử lại.');setFailure(false);return;}
  setBusy(true);setNotice('');setFailure(false);
  try{
   const {error}=await mobileAuth.auth.resend({type:'signup',email:address});
   if(error)throw error;
   setLastResendAt(Date.now());
   setNotice('Đã gửi yêu cầu. Kiểm tra email/Spam. Nếu vẫn không nhận, chủ ứng dụng cần cấu hình SMTP Supabase.');
  }catch(e){setFailure(true);setNotice(safeAuthError(e instanceof Error?e.message:'Lỗi gửi email'));}
  finally{setBusy(false);}
 }
 return <KeyboardAvoidingView style={{flex:1,backgroundColor:'#f0f7f1'}} behavior={Platform.OS==='ios'?'padding':undefined}>
 <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.container}>
  <View style={styles.card}>
   <Text style={styles.brand}>🛒 Sổ Chợ Chung</Text>
   <Text style={styles.title}>{modes[mode]}</Text>
   <Text style={styles.subtitle}>Ghi chép chi tiêu và chia tiền đi chợ cùng nhau.</Text>
   {!mobileAuthConfigured&&<Text style={styles.warning}>Chưa cấu hình máy chủ Supabase. Chưa thể đăng ký hoặc đăng nhập thật. Chủ dự án cần thiết lập máy chủ trước khi phát hành.</Text>}
   <View style={styles.tabs}>
    <Pressable accessibilityRole="button" onPress={()=>change('login')} style={[styles.tab,mode==='login'&&styles.tabActive]}><Text style={styles.tabText}>Đăng nhập</Text></Pressable>
    <Pressable accessibilityRole="button" onPress={()=>change('register')} style={[styles.tab,mode==='register'&&styles.tabActive]}><Text style={styles.tabText}>Đăng ký</Text></Pressable>
   </View>
   {['login','register','forgot'].includes(mode)&&<><Text style={styles.label}>Email hoặc Gmail</Text>
    <TextInput accessibilityLabel="Email hoặc Gmail" style={styles.input} keyboardType="email-address" autoComplete="email" autoCorrect={false} autoCapitalize="none" value={email} onChangeText={setEmail} placeholder="ten@gmail.com" maxLength={254}/></>}
   {['login','register'].includes(mode)&&<><Text style={styles.label}>Mật khẩu</Text>
    <TextInput accessibilityLabel="Mật khẩu" style={styles.input} secureTextEntry autoCapitalize="none" autoComplete={mode==='login'?'current-password':'new-password'} value={password} onChangeText={setPassword} placeholder={mode==='register'?'Tối thiểu 8 ký tự':'Mật khẩu'} maxLength={128}/></>}
   {mode==='register'&&<><Text style={styles.label}>Nhập lại mật khẩu</Text>
    <TextInput accessibilityLabel="Nhập lại mật khẩu" style={styles.input} secureTextEntry autoCapitalize="none" value={confirm} onChangeText={setConfirm} placeholder="Xác nhận mật khẩu" maxLength={128}/></>}
   {['phone','verify'].includes(mode)&&<><Text style={styles.label}>Số điện thoại</Text>
    <TextInput accessibilityLabel="Số điện thoại" style={styles.input} keyboardType="phone-pad" autoComplete="tel" value={phone} onChangeText={setPhone} placeholder="0912 345 678"/></>}
   {mode==='verify'&&<><Text style={styles.label}>Mã OTP trong SMS</Text>
    <TextInput accessibilityLabel="Mã OTP trong SMS" style={styles.input} keyboardType="number-pad" autoComplete="sms-otp" value={otp} onChangeText={setOtp} placeholder="Nhập mã xác minh"/></>}
   {notice!==''&&<Text accessibilityRole="alert" style={failure?styles.error:styles.success}>{notice}</Text>}
   <Pressable accessibilityRole="button" accessibilityState={{disabled:busy||!mobileAuthConfigured}} onPress={()=>void submit()} disabled={busy||!mobileAuthConfigured} style={[styles.button,(busy||!mobileAuthConfigured)&&{opacity:.5}]}><Text style={styles.buttonText}>{busy?'Đang xử lý…':mode==='forgot'?'Gửi email đặt lại':mode==='phone'?'Gửi OTP':mode==='verify'?'Xác minh SMS':modes[mode]}</Text></Pressable>
   <View style={styles.links}>
    {mode==='login'?<>
      <Pressable accessibilityRole="button" onPress={()=>change('forgot')}><Text style={styles.link}>Quên mật khẩu?</Text></Pressable>
      <Pressable accessibilityRole="button" onPress={()=>change('phone')}><Text style={styles.link}>Đăng nhập bằng SMS</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityState={{disabled:busy||!mobileAuthConfigured}} disabled={busy||!mobileAuthConfigured} onPress={()=>void resendVerification()}><Text style={styles.link}>Gửi lại email xác minh</Text></Pressable>
    </>:<Pressable accessibilityRole="button" onPress={()=>change('login')}><Text style={styles.link}>Quay lại đăng nhập</Text></Pressable>}
   </View>
   {allowPreview&&<Pressable accessibilityRole="button" style={styles.demoButton} onPress={onPreview}><Text style={styles.demoText}>Tiếp tục dùng thử không cần tài khoản</Text></Pressable>}
   <Text style={styles.hint}>Phiên đăng nhập được lưu bằng Supabase Auth; mật khẩu không lưu dạng chữ thường. Dữ liệu thực được lưu và đồng bộ với Web qua cơ sở dữ liệu Supabase, theo quyền truy cập của từng nhóm. SMS cần kích hoạt dịch vụ gửi tin ở Supabase.</Text>
  </View>
 </ScrollView>
 </KeyboardAvoidingView>;
}
export function MobileAuthGate({children}:{children:(session:UserSession)=>React.ReactNode}){
 const [session,setSession]=useState<Session|null>(null);
 const [ready,setReady]=useState(!mobileAuthConfigured);
 
 useEffect(()=>{
  if(!mobileAuth)return;
  const client=mobileAuth;
  let active=true;
  const {data:{subscription}}=client.auth.onAuthStateChange((_event,next)=>{
    if(active){setSession(next);setReady(true);}
  });
  client.auth.getSession().then(({data})=>{if(active){setSession(data.session);setReady(true);}})
    .catch(()=>{if(active)setReady(true);});
  if(Platform.OS!=='web')client.auth.startAutoRefresh();
  const appSubscription=AppState.addEventListener('change',state=>{
   if(state==='active')client.auth.startAutoRefresh();
   else client.auth.stopAutoRefresh();
  });
  return()=>{active=false;subscription.unsubscribe();appSubscription.remove();client.auth.stopAutoRefresh();};
 },[]);
 if(!ready)return <View style={styles.loading}><ActivityIndicator color={GREEN}/><Text>Đang kiểm tra đăng nhập...</Text></View>;
 if(!session)return <AuthForm allowPreview={false} onPreview={()=>{}}/>;
 return <>{children({userId:session?.user.id??'demo',email:session?.user.email??null,configured:mobileAuthConfigured,
   signOut:async()=>{if(mobileAuth){const {error}=await mobileAuth.auth.signOut();if(error)throw error;}}
 })}</>;
}
const styles=StyleSheet.create({
 container:{flexGrow:1,padding:16,paddingTop:35,paddingBottom:30,justifyContent:'center'},
 card:{backgroundColor:'#fff',borderWidth:1,borderColor:'#d9e7da',borderRadius:18,padding:20,width:'100%',maxWidth:480,alignSelf:'center'},
 brand:{color:GREEN,fontSize:21,fontWeight:'900',marginBottom:18},
 title:{fontSize:25,color:'#19382a',fontWeight:'800',marginBottom:8},
 subtitle:{color:'#637b69',fontSize:13,lineHeight:19,marginBottom:14},
 tabs:{flexDirection:'row',backgroundColor:'#edf4ec',borderRadius:12,padding:4,marginBottom:12,gap:5},
 tab:{flex:1,alignItems:'center',justifyContent:'center',minHeight:44,borderRadius:9},
 tabActive:{backgroundColor:'#fff'},tabText:{fontWeight:'800',color:GREEN},
 label:{fontSize:13,fontWeight:'700',color:'#2b4838',marginTop:11,marginBottom:6},
 input:{minHeight:48,borderWidth:1,borderColor:'#cadacf',borderRadius:10,paddingHorizontal:13,fontSize:16,color:'#19382a',backgroundColor:'#fff'},
 button:{minHeight:48,backgroundColor:GREEN,alignItems:'center',justifyContent:'center',borderRadius:11,marginTop:16,padding:12},
 buttonText:{color:'#fff',fontSize:14,fontWeight:'800'},
 links:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',gap:12,marginTop:18},
 link:{color:GREEN,fontSize:13,fontWeight:'700'},
 demoButton:{minHeight:48,backgroundColor:'#e7f4e9',borderRadius:11,justifyContent:'center',alignItems:'center',marginTop:20,padding:10},
 demoText:{color:GREEN,fontWeight:'800',fontSize:13,textAlign:'center'},
 hint:{fontSize:11,color:'#597363',lineHeight:18,marginTop:17},
 warning:{fontSize:12,color:'#7a570f',backgroundColor:'#fff4dc',padding:12,borderRadius:10,lineHeight:18},
 error:{color:'#a3312c',backgroundColor:'#ffeee9',padding:10,borderRadius:8,marginTop:12,fontSize:12},
 success:{color:GREEN,backgroundColor:'#ecf7ee',padding:10,borderRadius:8,marginTop:12,fontSize:12},
 loading:{flex:1,alignItems:'center',justifyContent:'center',gap:10}
});
