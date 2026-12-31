import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {ActivityIndicator,Alert,AppState,Image,KeyboardAvoidingView,Linking,Platform,Pressable,ScrollView,StatusBar,StyleSheet,Text,TextInput,useWindowDimensions,View} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import {extractTextFromImage,isSupported as ocrSupported} from 'expo-text-extractor';
import {File} from 'expo-file-system';
import {MobileAuthGate} from './Auth';
import {mobileAuth} from './supabase';
import {parseQuickEntry} from '../../packages/core/src/index';
import {receiptOcrToQuickEntry} from '../../packages/core/src/ocr';
import {isValidEmail,normalizeVietnamesePhone} from '../../packages/core/src/auth';
import {
 myProfile,saveProfile,findContact,listFriendRequests,listFriends,requestFriend,respondFriend,
 listGroups,createGroup,listMembers,inviteFriend,listGroupInvites,respondGroupInvite,
 listBills,BILL_PAGE_SIZE,quickItems,saveCloudBill,deleteCloudBill,closeMonth,
 listBalances,transfersOf,listPayments,reportPayment,decideCloudPayment,uploadBankQr,getBankQr,
 uploadReceipt,getReceiptUrl,type Profile,type Group,type Member,type FriendRequest,type GroupInvite,
 type CloudBill,type CloudPayment,type Balance
} from '../../packages/core/src/cloud';
type Tab='home'|'bills'|'new'|'debt'|'friends'|'profile';
type Identity={userId:string;email:string|null;signOut:()=>Promise<void>;configured:boolean};
const GREEN='#176b4d',INK='#1a3b2c',MUTED='#5d7166',BG='#f5f9f5';
const money=(n:number)=>Math.round(n).toLocaleString('vi-VN')+'đ';
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
function Card({children}:React.PropsWithChildren){return <View style={styles.card}>{children}</View>;}
function Button({children,onPress,secondary=false,disabled=false,danger=false}:React.PropsWithChildren<{onPress:()=>void;secondary?:boolean;disabled?:boolean;danger?:boolean}>){
 return <Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={onPress}
 style={[styles.button,secondary&&styles.secondary,danger&&styles.danger,disabled&&{opacity:.45}]}>
 <Text style={[styles.buttonText,(secondary||danger)&&{color:danger?'#a8322f':GREEN}]}>{children}</Text></Pressable>;
}
function Label({children}:React.PropsWithChildren){return <Text style={styles.label}>{children}</Text>;}
function Choice({title,checked,onPress}: {title:string;checked:boolean;onPress:()=>void}){
 return <Pressable accessibilityRole="checkbox" accessibilityState={{checked}} onPress={onPress} style={styles.choice}><Text style={styles.strong}>{checked?'☑':'□'}　{title}</Text></Pressable>;
}
function Row({label,value,positive=false}:{label:string;value:string;positive?:boolean}){
 return <View style={styles.row}><Text style={styles.rowLabel}>{label}</Text><Text style={[styles.rowValue,positive&&{color:GREEN}]}>{value}</Text></View>;
}
function LiveApp({identity}:{identity:Identity}){
 const client=mobileAuth!;
 const {width}=useWindowDimensions();
 const {userId,email,signOut}=identity;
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
 const [profile,setProfile]=useState<Profile|null>(null);
 const [friends,setFriends]=useState<Member[]>([]);
 const [requests,setRequests]=useState<FriendRequest[]>([]);
 const [invites,setInvites]=useState<GroupInvite[]>([]);
 const [groupName,setGroupName]=useState('');
 const [search,setSearch]=useState('');
 const [found,setFound]=useState<{id:string;display_name:string}[]>([]);
 const [raw,setRaw]=useState('');
 const [shop,setShop]=useState('');
 const [note,setNote]=useState('');
 const [date,setDate]=useState(today());
 const [participants,setParticipants]=useState<string[]>([]);
 const [scanning,setScanning]=useState(false);
 const [editId,setEditId]=useState<string|null>(null);
 const [filter,setFilter]=useState<'all'|'day'|'month'>('all');
 const [selected,setSelected]=useState<string|null>(null);
 const [to,setTo]=useState('');
 const [pay,setPay]=useState('');
 const [proof,setProof]=useState<{uri:string;name:string}|null>(null);
 const [method,setMethod]=useState<'bank'|'cash'>('bank');
 const [received,setReceived]=useState<Record<string,string>>({});
 const [qrUrl,setQrUrl]=useState('');
 const [qrFile,setQrFile]=useState<{uri:string;name:string}|null>(null);
 const [bank,setBank]=useState('');
 const [holder,setHolder]=useState('');
 const [myName,setMyName]=useState('');
 const [discoverable,setDiscoverable]=useState(false);
 const [myPhone,setMyPhone]=useState('');
 const [otp,setOtp]=useState('');
 const [newEmail,setNewEmail]=useState('');
 const [phoneVerified,setPhoneVerified]=useState(false);
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const active=groups.find(g=>g.id===groupId);
 const leader=active?.owner_id===userId;
 const names=(id:string)=>members.find(x=>x.user_id===id)?.name||friends.find(x=>x.user_id===id)?.name||id.slice(0,8);
 const preview=useMemo(()=>parseQuickEntry(raw),[raw]);
 const previewMoney=preview.reduce((s,x)=>s+(x.amount||0),0);
 const totals=balances.map(b=>({user_id:b.user_id,balance_vnd:Number(b.balance_vnd)}));
 const suggested=transfersOf(totals);
 const owing=suggested.filter(x=>x.from===userId);
 const chosen=owing.find(x=>x.to===to)||owing[0];
 const myBalance=Number(balances.find(b=>b.user_id===userId)?.balance_vnd||0);
 const displayed=bills.filter(b=>filter==='all'||filter==='day'&&b.purchased_at===today()||filter==='month'&&b.purchased_at.slice(0,7)===today().slice(0,7));
 const selectedBill=bills.find(b=>b.id===selected);
 const notify=(s:string)=>Alert.alert('Sổ Chợ Chung',s);
 const run=async(work:()=>Promise<void>,success?:string)=>{
  if(busy)return;
  setBusy(true);
  try{await work();if(success)notify(success);}
  catch(e){Alert.alert('Chưa thể thực hiện',e instanceof Error?e.message:'Kiểm tra mạng rồi thử lại.');}
  finally{setBusy(false);}
 };
 const refreshPeople=useCallback(async()=>{
  const [g,f,r,i]=await Promise.all([listGroups(client),listFriends(client,userId),listFriendRequests(client),listGroupInvites(client,userId)]);
  setGroups(g);setFriends(f);setRequests(r);setInvites(i);
  setGroupId(prev=>g.find(x=>x.id===prev)?prev:(g[0]?.id||''));
 },[client,userId]);
 const refreshLedger=useCallback(async(id:string)=>{
  if(!id)return;
  const request=++lastLedgerRequest.current;
  const [m,b,l,p]=await Promise.all([listMembers(client,id),listBills(client,id,billPage,filter,today()),listBalances(client,id),listPayments(client,id)]);
  if(request!==lastLedgerRequest.current)return;
  setMembers(m);setBills(b.slice(0,BILL_PAGE_SIZE));setHasMoreBills(b.length>BILL_PAGE_SIZE);setBalances(l);setPayments(p);
 },[client,billPage,filter]);
 useEffect(()=>{let mounted=true;
  (async()=>{try{
   const [p,g,f,r,i]=await Promise.all([myProfile(client,userId),listGroups(client),listFriends(client,userId),listFriendRequests(client),listGroupInvites(client,userId)]);
   if(!mounted)return;
   setProfile(p);setMyName(p.display_name);setDiscoverable(p.discoverable);
   setGroups(g);setFriends(f);setRequests(r);setInvites(i);setGroupId(g[0]?.id||'');
   const {data:authUser}=await client.auth.getUser();
   if(mounted&&authUser.user){setMyPhone(authUser.user.phone||'');setPhoneVerified(Boolean(authUser.user.phone_confirmed_at));}
  }catch(e){if(mounted)Alert.alert('Lỗi tải tài khoản',e instanceof Error?e.message:'Hãy kiểm tra mạng.');}
  finally{if(mounted)setLoading(false);}
  })();return()=>{mounted=false;};
 },[client,userId]);
 useEffect(()=>{
  if(!groupId){lastLedgerRequest.current++;setBills([]);setMembers([]);setPayments([]);setBalances([]);setHasMoreBills(false);return;}
  void refreshLedger(groupId).catch(e=>Alert.alert('Không tải được nhóm',e instanceof Error?e.message:'Kiểm tra mạng'));
  let debounce:ReturnType<typeof setTimeout>|undefined;
  const schedule=()=>{if(AppState.currentState!=='active')return;if(debounce)clearTimeout(debounce);debounce=setTimeout(()=>{void refreshLedger(groupId).catch(()=>{});},750);};
  const channel=client.channel('app-group-'+groupId)
   .on('postgres_changes',{event:'*',schema:'public',table:'bills',filter:'group_id=eq.'+groupId},schedule)
   .on('postgres_changes',{event:'*',schema:'public',table:'payments',filter:'group_id=eq.'+groupId},schedule)
   .on('postgres_changes',{event:'*',schema:'public',table:'group_members',filter:'group_id=eq.'+groupId},schedule).subscribe();
  const sub=AppState.addEventListener('change',state=>{if(state==='active')schedule();});
  const timer=setInterval(schedule,120000);
  return()=>{sub.remove();if(debounce)clearTimeout(debounce);clearInterval(timer);void client.removeChannel(channel);};
 },[client,groupId,refreshLedger]);
 useEffect(()=>{const receiver=to||owing[0]?.to;if(!receiver){setQrUrl('');return;}
  let ok=true;getBankQr(client,receiver).then(x=>{if(ok)setQrUrl(x?.url||'');}).catch(()=>{if(ok)setQrUrl('');});
  return()=>{ok=false;};
 },[client,to,balances]);
 function newBill(){
  setRaw('');setShop('');setNote('');setDate(today());setParticipants([]);setEditId(null);setTab('new');
 }
 function startEdit(b:CloudBill){
  if(!leader){notify('Chỉ trưởng nhóm được sửa hóa đơn đã lưu.');return;}
  setEditId(b.id);setRaw(b.bill_items.map(i=>i.name+' '+i.unit_price_vnd+'đ').join('\n'));
  setShop(b.shop);setNote(b.note);setDate(b.purchased_at);setParticipants(b.bill_shares.map(s=>s.user_id));setTab('new');
 }
 async function pick(type:'qr'|'proof'){
  try{
   const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],quality:.8,allowsEditing:false});
   if(result.canceled||!result.assets.length)return;
   const image=result.assets[0];
   const ratio=Math.min(1,1280/Math.max(image.width,image.height));
   const actions=ratio<1?[{resize:{width:Math.max(1,Math.round(image.width*ratio)),height:Math.max(1,Math.round(image.height*ratio))}}]:[];
   const first=await ImageManipulator.manipulateAsync(image.uri,actions,{format:ImageManipulator.SaveFormat.JPEG,compress:.58});
   const smallFile=new File(first.uri);
   let uri=first.uri;
   if(smallFile.size>1_450_000){
     const smaller=await ImageManipulator.manipulateAsync(first.uri,[{resize:{width:950}}],{format:ImageManipulator.SaveFormat.JPEG,compress:.38});
     uri=smaller.uri;
     try{smallFile.delete();}catch{/* cache cleanup */ }
   }
   if(new File(uri).size>1_450_000)throw Error('Ảnh vẫn còn quá lớn. Hãy cắt viền hoặc chọn ảnh khác.');
   const payload={uri,name:'upload-'+Date.now()+'.jpg'};
   if(type==='qr')setQrFile(payload);else setProof(payload);
  }catch(e){notify(e instanceof Error?e.message:'Không thể mở thư viện ảnh.');}
 }
 async function scanBillCamera(){
  if(scanning||busy)return;
  if(!ocrSupported){notify('Thiết bị chưa hỗ trợ OCR. Hãy nhập món và giá tiền bằng tay.');return;}
  let photoUri:string|null=null;
  setScanning(true);
  try{
   const permission=await ImagePicker.requestCameraPermissionsAsync();
   if(!permission.granted){notify('Cần cấp quyền Máy ảnh. Vào Cài đặt > Ứng dụng > Sổ Chợ Chung > Quyền để cấp quyền.');return;}
   const photo=await ImagePicker.launchCameraAsync({mediaTypes:['images'],quality:1,allowsEditing:false,exif:false});
   if(photo.canceled||!photo.assets?.length)return;
   photoUri=photo.assets[0].uri;
   const texts=await extractTextFromImage(photoUri);
   const extracted=receiptOcrToQuickEntry(texts.join('\n'));
   if(!extracted){notify('Không nhận dạng được giá tiền. Hãy chụp rõ hóa đơn hơn hoặc nhập bằng tay.');return;}
   setRaw(previous=>previous.trim()?previous.trim()+'\n'+extracted:extracted);
   notify('Đã nhận dạng món và giá. Ảnh chỉ dùng tạm trên điện thoại, không tải lên Supabase. Hãy kiểm tra dữ liệu trước khi lưu.');
  }catch(e){notify(e instanceof Error?e.message:'Không thể chụp/quét hóa đơn.');}
  finally{
   if(photoUri){try{const temporary=new File(photoUri);if(temporary.exists)temporary.delete();}catch{/* clean best effort */}}
   setScanning(false);
  }
 }
 const formInput=(label:string,value:string,change:(value:string)=>void,opts?:{placeholder?:string;multiline?:boolean;keyboardType?:'numeric'|'email-address'|'default'})=><>
  <Label>{label}</Label>
  <TextInput accessibilityLabel={label} style={[styles.input,opts?.multiline&&{minHeight:132,textAlignVertical:'top'}]}
   value={value} onChangeText={change} placeholder={opts?.placeholder} multiline={opts?.multiline} keyboardType={opts?.keyboardType||'default'} autoCorrect={false}/>
 </>;
 function heading(title:string){return <Text style={styles.heading}>{title}</Text>;}
 function groupTitle(){return <View style={styles.chips}>{groups.map(g=><Pressable key={g.id} accessibilityRole="button" onPress={()=>{setBillPage(0);setGroupId(g.id);}} style={[styles.chip,g.id===groupId&&styles.chipActive]}><Text style={[styles.chipText,g.id===groupId&&{color:'#fff'}]}>{g.name}</Text></Pressable>)}</View>;}
 function content(){
  if(loading)return <View style={styles.center}><ActivityIndicator color={GREEN}/><Text style={styles.hint}>Đang tải dữ liệu máy chủ...</Text></View>;
  if(tab==='profile')return <>
   <Card>{heading('Hồ sơ tài khoản')}{formInput('Tên hiển thị',myName,setMyName)}
    <Text style={styles.hint}>Email/SĐT đăng nhập: {email||'Số điện thoại'}</Text>
    {formInput('Số điện thoại để xác minh',myPhone,value=>{setMyPhone(value);setPhoneVerified(false);},{placeholder:'0912 345 678'})}
    <Text style={styles.hint}>{phoneVerified?'Đã xác minh số điện thoại.':'Chỉ tìm được bằng số điện thoại sau khi xác minh SMS.'}</Text>
    <Button secondary disabled={busy} onPress={()=>void run(async()=>{
      const phone=normalizeVietnamesePhone(myPhone);
      if(!phone)throw Error('Số điện thoại Việt Nam không hợp lệ.');
      const {error}=await client.auth.updateUser({phone});
      if(error)throw error;
    },'Đã gửi yêu cầu xác minh số điện thoại. Kiểm tra SMS.')}>Gửi SMS xác minh</Button>
    {formInput('Mã OTP trong SMS',otp,setOtp,{keyboardType:'numeric'})}
    <Button secondary disabled={!otp.trim()||busy} onPress={()=>void run(async()=>{
      const phone=normalizeVietnamesePhone(myPhone);
      if(!phone||!/^\d{4,8}$/.test(otp.trim()))throw Error('Số điện thoại hoặc OTP không hợp lệ.');
      const {error}=await client.auth.verifyOtp({phone,token:otp.trim(),type:'phone_change'});
      if(error)throw error;setOtp('');setPhoneVerified(true);
    },'Đã xác minh số điện thoại.')}>Xác nhận SMS</Button>
    {formInput('Đổi Email/Gmail',newEmail,setNewEmail,{keyboardType:'email-address',placeholder:'Email mới'})}
    <Button secondary disabled={!newEmail.trim()||busy} onPress={()=>void run(async()=>{
      if(!isValidEmail(newEmail))throw Error('Email không hợp lệ.');
      const {error}=await client.auth.updateUser({email:newEmail.trim().toLowerCase()});
      if(error)throw error;setNewEmail('');
    },'Đã gửi thư xác minh email mới.')}>Xác minh email mới</Button>
    <Choice title="Cho phép tìm tôi bằng email hoặc số điện thoại đã xác minh" checked={discoverable} onPress={()=>setDiscoverable(x=>!x)}/>
    <Button disabled={busy} onPress={()=>void run(async()=>{await saveProfile(client,userId,myName,discoverable);setProfile(await myProfile(client,userId));},'Đã lưu hồ sơ.')}>Lưu hồ sơ</Button>
   </Card>
   <Card>{heading('Ảnh QR ngân hàng nhận tiền')}
    {formInput('Tên ngân hàng',bank,setBank)}
    {formInput('Chủ tài khoản nhận',holder,setHolder)}
    <Button secondary onPress={()=>void pick('qr')}>🖼️ Chọn ảnh QR</Button>
    {qrFile&&<Image source={{uri:qrFile.uri}} style={styles.qr}/>}
    <Button disabled={!qrFile||busy} onPress={()=>void run(async()=>{
     if(!qrFile)throw Error('Chưa chọn ảnh QR.');
     await uploadBankQr(client,userId,await new File(qrFile.uri).arrayBuffer(),qrFile.name.split('.').pop(),bank,holder);setQrFile(null);
    },'Đã lưu QR lên máy chủ. Người trả nợ trong nhóm có thể xem mã này.')}>Lưu QR ngân hàng</Button>
   </Card>
   <Button danger onPress={()=>void signOut().catch(e=>Alert.alert('Không thể đăng xuất',String(e)))}>Đăng xuất</Button>
  </>;
  if(tab==='friends')return <>
   <Card>{heading('Tạo nhóm mới')}{formInput('Tên nhóm',groupName,setGroupName,{placeholder:'VD: Nhà chung'})}
    <Button disabled={!groupName.trim()||busy} onPress={()=>void run(async()=>{const id=await createGroup(client,groupName);setGroupName('');await refreshPeople();setGroupId(id);},'Đã tạo nhóm thành công.')}>Tạo nhóm</Button></Card>
   {heading('Các nhóm của bạn')}{groupTitle()}
   <Card>{heading('Tìm và kết bạn')}{formInput('Email hoặc SĐT đã xác minh',search,setSearch,{placeholder:'ten@gmail.com / +849xxxxxxxx'})}
    <Button disabled={!search.trim()||busy} onPress={()=>void run(async()=>{setFound(await findContact(client,search));})}>Tìm bạn</Button>
    {found.map(x=><View key={x.id}><Row label={x.display_name} value="Tài khoản"/><Button secondary onPress={()=>void run(async()=>{await requestFriend(client,x.id);await refreshPeople();},'Đã gửi lời mời.')}>Gửi kết bạn</Button></View>)}
   </Card>
   {heading('Lời mời kết bạn')}
   {requests.filter(r=>r.status==='pending'&&r.receiver_id===userId).map(r=><Card key={r.id}>
     <Text>Yêu cầu từ {r.sender_id.slice(0,8)}…</Text>
     <View style={styles.two}><Button onPress={()=>void run(async()=>{await respondFriend(client,r.id,true);await refreshPeople();},'Đã kết bạn.')}>Chấp nhận</Button><Button danger onPress={()=>void run(async()=>{await respondFriend(client,r.id,false);await refreshPeople();})}>Từ chối</Button></View>
   </Card>)}
   {heading('Danh sách bạn bè')}
   {friends.map(f=><Card key={f.user_id}><Row label={f.name} value="Bạn bè"/>
    {leader&&groupId&&!members.some(m=>m.user_id===f.user_id)&&<Button secondary onPress={()=>void run(async()=>{await inviteFriend(client,groupId,f.user_id);},'Đã mời vào nhóm.')}>Mời vào nhóm {active?.name}</Button>}</Card>)}
   {heading('Lời mời nhóm')}
   {invites.map(i=><Card key={i.id}><Text>Nhóm {i.group_id.slice(0,8)}…</Text><View style={styles.two}><Button onPress={()=>void run(async()=>{await respondGroupInvite(client,i.id,true);await refreshPeople();},'Đã tham gia nhóm.')}>Tham gia</Button><Button danger onPress={()=>void run(async()=>{await respondGroupInvite(client,i.id,false);await refreshPeople();})}>Từ chối</Button></View></Card>)}
   {active&&<Card>{heading('Thành viên '+active.name)}{members.map(m=><Row key={m.user_id} label={m.name} value={m.user_id===active.owner_id?'Trưởng nhóm':'Thành viên'}/>)}
    {leader&&<Button danger onPress={()=>Alert.alert('Chốt sổ tháng?', 'Sau khi chốt không thể sửa/xóa bill của tháng này. Công nợ chưa thanh toán vẫn được giữ nguyên.',[{text:'Hủy'},{text:'Chốt kỳ',onPress:()=>void run(async()=>{await closeMonth(client,groupId,today().slice(0,7));},'Đã chốt kỳ.')}])}>Chốt kỳ tháng này</Button>}
   </Card>}
  </>;
  if(!groupId)return <Card>{heading('Chưa có nhóm') }<Text style={styles.hint}>Bạn cần tạo nhóm hoặc tham gia lời mời trước khi ghi hóa đơn và công nợ.</Text><Button onPress={()=>setTab('friends')}>Tạo nhóm / xem lời mời</Button></Card>;
  if(tab==='home')return <>
   <View style={styles.hero}><Text style={styles.heroNote}>Chi trang đang hiển thị · {active?.name}</Text><Text style={styles.heroMoney}>{money(bills.reduce((s,b)=>s+Number(b.total_vnd),0))}</Text>
     <Text style={styles.heroNote}>Số dư của bạn: {myBalance>=0?'+':'−'}{money(Math.abs(myBalance))}</Text></View>
   <View style={styles.two}><Button onPress={newBill}>＋ Thêm bill</Button><Button secondary onPress={()=>setTab('debt')}>Công nợ</Button></View>
   {heading('Hóa đơn gần đây')}
   {bills.slice(0,6).map(b=><Pressable key={b.id} onPress={()=>{setSelected(b.id);setTab('bills');}}><Card><Row label={b.shop||'Đi chợ'} value={money(Number(b.total_vnd))}/><Text style={styles.hint}>{b.purchased_at} · {names(b.payer_id)} ứng tiền</Text></Card></Pressable>)}
   {!bills.length&&<Text style={styles.hint}>Chưa có hóa đơn, hãy thêm bill đầu tiên.</Text>}
  </>;
  if(tab==='bills')return <>
   <View style={styles.chips}>{(['all','day','month'] as const).map((v,i)=><Pressable key={v} onPress={()=>{setBillPage(0);setFilter(v);}} style={[styles.chip,filter===v&&styles.chipActive]}><Text style={[styles.chipText,filter===v&&{color:'#fff'}]}>{['Tất cả','Hôm nay','Tháng này'][i]}</Text></Pressable>)}</View>
   <Button onPress={newBill}>＋ Thêm bill</Button>{heading('Hóa đơn trang '+(billPage+1)+' · '+displayed.length+' mục')}
   {displayed.map(b=><Pressable key={b.id} onPress={()=>setSelected(selected===b.id?null:b.id)}><Card><Row label={b.shop||'Đi chợ'} value={money(Number(b.total_vnd))}/>
    <Text style={styles.hint}>{b.purchased_at} · {names(b.payer_id)} ứng · chia cho {b.bill_shares.map(x=>names(x.user_id)).join(', ')}</Text>
    {selected===b.id&&<>
      {b.bill_items.map(i=><Row key={i.id} label={i.name+' × '+i.quantity} value={money(i.quantity*Number(i.unit_price_vnd))}/>)}
      {b.note? <Text style={styles.hint}>Ghi chú: {b.note}</Text>:null}
      {b.receipt_path&&<Button secondary onPress={()=>void run(async()=>{await Linking.openURL(await getReceiptUrl(client,b.receipt_path!));})}>Xem hóa đơn ảnh</Button>}
      {leader&&<View style={styles.two}><Button secondary onPress={()=>startEdit(b)}>Sửa</Button><Button danger onPress={()=>Alert.alert('Xóa bill này?','Số dư công nợ sẽ được tính lại và giữ nhật ký.',[{text:'Hủy'},{text:'Xóa',style:'destructive',onPress:()=>void run(async()=>{await deleteCloudBill(client,b.id);await refreshLedger(groupId);setSelected(null);},'Đã xóa bill.')}])}>Xóa</Button></View>}
    </>}
   </Card></Pressable>)}
   <View style={styles.two}>
    <Button secondary disabled={billPage===0} onPress={()=>setBillPage(p=>Math.max(0,p-1))}>← Trang trước</Button>
    <Button secondary disabled={!hasMoreBills} onPress={()=>setBillPage(p=>p+1)}>Trang sau →</Button>
   </View>
   <Text style={styles.hint}>{BILL_PAGE_SIZE} hóa đơn/trang; công nợ vẫn tính trên toàn bộ lịch sử.</Text>
  </>;
  if(tab==='new')return <>
   <Card>{heading(editId?'Sửa bill':'Tạo hóa đơn mới')}
    <Text style={styles.hint}>Người nhập bill là người ứng tiền. Chỉ chia cho thành viên được tích chọn.</Text>
    {formInput('Tên cửa hàng',shop,setShop,{placeholder:'Chợ sáng'})}
    {formInput('Ngày mua (YYYY-MM-DD)',date,setDate)}
    {formInput('Nhập danh sách mua hàng nhiều dòng',raw,setRaw,{multiline:true,placeholder:'60k chả\n35k trứng\nMì tôm 15k'})}
    {formInput('Ghi chú',note,setNote)}
    <Button secondary disabled={scanning||busy} onPress={()=>void scanBillCamera()}>{scanning?'Đang nhận dạng hóa đơn…':'📷 Chụp hóa đơn để lấy tên món và giá tiền'}</Button>
    <Text style={styles.hint}>Ứng dụng chỉ xin quyền camera khi bấm nút. OCR chạy trên điện thoại, ảnh tạm được xóa sau quét; không tải ảnh hóa đơn lên Supabase. Kiểm tra và sửa kết quả trước khi lưu.</Text>
    {heading('Người chịu tiền')}
    {members.map(m=><Choice key={m.user_id} title={m.name+(m.user_id===userId?' (bạn)':'')} checked={participants.includes(m.user_id)}
     onPress={()=>setParticipants(old=>old.includes(m.user_id)?old.filter(x=>x!==m.user_id):[...old,m.user_id])}/>)}
   </Card>
   <Card>{heading('Kiểm tra tên món & số tiền')}
    {preview.map((x,i)=><Row key={i} label={x.name||'Thiếu tên'} value={x.amount===null?'Thiếu giá':money(x.amount)}/>)}
    <Row label="TỔNG BILL" value={money(previewMoney)} positive/>
    <Text style={styles.hint}>Chia cho {participants.length} thành viên được tích. Tiền lẻ phân bổ tới 1đ.</Text>
    <Button disabled={busy||!participants.length||!preview.length||preview.some(x=>x.amount===null||x.amount<=0)} onPress={()=>void run(async()=>{
      quickItems(raw);
      await saveCloudBill(client,{groupId,raw,participants,shop,note,date,id:editId||undefined});
      setEditId(null);setTab('bills');await refreshLedger(groupId);
     },'Hóa đơn đã được lưu và đồng bộ máy chủ.')}>{editId?'Lưu sửa bill':'Lưu bill thật'}</Button>
   </Card>
  </>;
  return <>
   <View style={styles.hero}><Text style={styles.heroNote}>Công nợ cộng dồn, không tự xóa qua tháng</Text><Text style={styles.heroMoney}>{money(Math.abs(myBalance))}</Text><Text style={styles.heroNote}>{myBalance<0?'Bạn còn phải trả':myBalance>0?'Bạn được nhận':'Đã cân bằng'}</Text></View>
   {heading('Số dư từng thành viên')}
   <Card>{balances.map(b=><Row key={b.user_id} label={names(b.user_id)} value={(Number(b.balance_vnd)>=0?'+':'−')+money(Math.abs(Number(b.balance_vnd)))}/>)}</Card>
   {heading('Đề xuất thanh toán')}
   {suggested.map((x,i)=><Card key={i}><Row label={names(x.from)+' → '+names(x.to)} value={money(x.amount)}/></Card>)}
   {heading('Thanh toán công nợ')}
   <Card>{owing.length?<>
    <Label>Chọn người nhận tiền</Label><View style={styles.chips}>{owing.map(x=><Pressable key={x.to} onPress={()=>setTo(x.to)} style={[styles.chip,(to||owing[0].to)===x.to&&styles.chipActive]}><Text style={[styles.chipText,(to||owing[0].to)===x.to&&{color:'#fff'}]}>{names(x.to)} · {money(x.amount)}</Text></Pressable>)}</View>
    <View style={styles.chips}>{(['bank','cash'] as const).map(v=><Pressable key={v} onPress={()=>setMethod(v)} style={[styles.chip,method===v&&styles.chipActive]}><Text style={[styles.chipText,method===v&&{color:'#fff'}]}>{v==='bank'?'Chuyển khoản':'Tiền mặt'}</Text></Pressable>)}</View>
    {method==='bank'&&(qrUrl?<Image source={{uri:qrUrl}} style={styles.qr}/>:<Text style={styles.hint}>Người nhận chưa có QR ngân hàng. Không tự tạo QR.</Text>)}
    <Button secondary onPress={()=>void pick('proof')}>🖼️ Chọn ảnh chứng từ (tùy chọn)</Button>
    {proof&&<Text style={styles.hint}>Chứng từ: {proof.name}</Text>}
    {formInput('Số tiền thanh toán (VNĐ)',pay,setPay,{keyboardType:'numeric',placeholder:String(chosen?.amount||0)})}
    <Button disabled={busy} onPress={()=>void run(async()=>{if(!chosen)throw Error('Không có khoản phải trả.');
       const amount=pay.trim()?Number(pay.replace(/[.,\s]/g,'')):chosen.amount;
       const proofPath=proof?await uploadReceipt(client,groupId,userId,await new File(proof.uri).arrayBuffer(),proof.name.split('.').pop()):null;
       await reportPayment(client,groupId,chosen.to,amount,method,proofPath);setPay('');setProof(null);await refreshLedger(groupId);
     },'Đã báo trả. Chỉ khi người nhận xác thực, số dư mới giảm.')}>Báo đã trả</Button>
   </>:<Text style={styles.hint}>Bạn không có khoản cần trả trong nhóm này.</Text>}</Card>
   {heading('Xác nhận tiền đã nhận')}
   {payments.filter(p=>p.receiver_id===userId&&p.status==='pending').map(p=><Card key={p.id}>
    <Row label={names(p.sender_id)+' báo đã trả'} value={money(Number(p.amount_vnd))}/>
    {p.proof_path&&<Button secondary onPress={()=>void run(async()=>{await Linking.openURL(await getReceiptUrl(client,p.proof_path!));})}>Xem ảnh chứng từ</Button>}
    {formInput('Số tiền thực nhận',received[p.id]??String(p.amount_vnd),s=>setReceived(old=>({...old,[p.id]:s})),{keyboardType:'numeric'})}
    <View style={styles.two}><Button onPress={()=>void run(async()=>{await decideCloudPayment(client,p.id,Number(received[p.id]??p.amount_vnd));await refreshLedger(groupId);},'Đã cập nhật công nợ.')}>Xác nhận</Button><Button danger onPress={()=>void run(async()=>{await decideCloudPayment(client,p.id,0);await refreshLedger(groupId);},'Đã từ chối giao dịch.')}>Từ chối</Button></View>
   </Card>)}
   {payments.filter(p=>p.sender_id===userId&&p.status==='pending').map(p=><Card key={p.id}><Text style={styles.hint}>⏳ Chờ {names(p.receiver_id)} xác nhận {money(Number(p.amount_vnd))}</Text></Card>)}
   {heading('Lịch sử thanh toán')}
   {payments.slice(0,30).map(p=><Card key={p.id}><Row label={names(p.sender_id)+' → '+names(p.receiver_id)} value={money(Number(p.confirmed_vnd))}/><Text style={styles.hint}>{p.method==='bank'?'Chuyển khoản':'Tiền mặt'} · {p.status==='pending'?'Chờ xác nhận':p.status==='confirmed'?'Đã nhận':'Từ chối'}</Text></Card>)}
  </>;
 }
 const nav:[Tab,string][]=[['home','⌂ Tổng quan'],['bills','▤ Bill'],['new','＋ Thêm'],['debt','⇄ Nợ'],['friends','♧ Nhóm']];
 return <View style={[styles.screen,{paddingTop:Platform.OS==='android'?(StatusBar.currentHeight||25):40}]}>
  <View style={styles.header}><View style={{flex:1}}><Text style={styles.brand}>🛒 Sổ Chợ Chung</Text><Text style={styles.hint}>{profile?.display_name||email||'Thành viên'} · {active?.name||'Chưa có nhóm'}</Text></View>
   <Pressable style={styles.avatar} accessibilityLabel="Trang cá nhân" onPress={()=>setTab('profile')}><Text style={{color:GREEN,fontWeight:'800'}}>{(profile?.display_name||'T').charAt(0)}</Text></Pressable>
  </View>
  {groups.length>1&&<View style={styles.groupStrip}><ScrollView horizontal contentContainerStyle={styles.chips}>{groupTitle()}</ScrollView></View>}
  <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}>
   <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.scroll,{maxWidth:Math.min(width-24,700)}]}>
    {content()}
   </ScrollView>
  </KeyboardAvoidingView>
  <View style={styles.bottom}>{nav.map(([id,label])=><Pressable accessibilityRole="tab" accessibilityState={{selected:id===tab}} key={id} onPress={()=>id==='new'?newBill():setTab(id)} style={[styles.navItem,id===tab&&styles.navActive]}><Text style={[styles.navText,id===tab&&{color:GREEN}]}>{label}</Text></Pressable>)}</View>
 </View>;
}
export default function App(){return <MobileAuthGate>{account=><LiveApp key={account.userId} identity={account}/>}</MobileAuthGate>;}
const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:BG},
 header:{backgroundColor:'#fff',paddingHorizontal:16,paddingVertical:11,flexDirection:'row',justifyContent:'space-between',alignItems:'center',borderBottomColor:'#e3ebe5',borderBottomWidth:1},
 brand:{fontWeight:'900',fontSize:19,color:INK},
 avatar:{height:42,width:42,borderRadius:22,backgroundColor:'#e5f4e9',alignItems:'center',justifyContent:'center'},
 scroll:{width:'100%',alignSelf:'center',padding:14,paddingBottom:44},
 center:{padding:40,alignItems:'center',gap:12},
 heading:{fontSize:16,fontWeight:'800',color:INK,marginTop:16,marginBottom:11},
 hint:{fontSize:12,color:MUTED,lineHeight:19,marginTop:6},
 strong:{color:INK,fontSize:13,fontWeight:'700'},
 card:{backgroundColor:'#fff',borderWidth:1,borderColor:'#dfe9e2',borderRadius:15,padding:14,marginBottom:10},
 row:{minHeight:39,paddingVertical:8,borderBottomWidth:1,borderColor:'#e7eee8',flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},
 rowLabel:{color:'#496151',fontSize:13,flex:1},
 rowValue:{fontSize:13,fontWeight:'800',color:INK,textAlign:'right'},
 hero:{padding:18,backgroundColor:GREEN,borderRadius:18,marginBottom:14},
 heroNote:{fontSize:12,color:'#d3ecdf'},
 heroMoney:{fontSize:27,fontWeight:'900',color:'#fff',marginVertical:13},
 two:{flexDirection:'row',gap:9,marginTop:8,alignItems:'stretch'},
 button:{backgroundColor:GREEN,borderRadius:11,paddingHorizontal:12,paddingVertical:12,minHeight:46,alignItems:'center',justifyContent:'center',flexShrink:1,flexGrow:1,marginVertical:3},
 secondary:{backgroundColor:'#e8f3eb'},
 danger:{backgroundColor:'#ffefeb'},
 buttonText:{color:'#fff',fontWeight:'800',fontSize:12,textAlign:'center'},
 label:{color:INK,fontWeight:'700',fontSize:13,marginTop:13,marginBottom:7},
 input:{backgroundColor:'#fff',borderWidth:1,borderColor:'#d1e1d5',borderRadius:10,minHeight:46,fontSize:15,color:INK,paddingHorizontal:12,paddingVertical:10},
 choice:{borderWidth:1,borderColor:'#dce9df',borderRadius:12,backgroundColor:'#f8fbf8',minHeight:45,justifyContent:'center',paddingHorizontal:13,paddingVertical:9,marginBottom:7},
 chips:{flexDirection:'row',gap:6,flexWrap:'wrap',marginVertical:8},
 chip:{borderRadius:20,backgroundColor:'#e6f1e9',paddingVertical:9,paddingHorizontal:12,minHeight:39,justifyContent:'center'},
 chipActive:{backgroundColor:GREEN},
 chipText:{color:GREEN,fontSize:12,fontWeight:'800'},
 qr:{width:230,height:230,resizeMode:'contain',alignSelf:'center',marginVertical:12},
 groupStrip:{backgroundColor:'#fff',paddingHorizontal:8},
 bottom:{flexDirection:'row',backgroundColor:'#fff',borderTopWidth:1,borderColor:'#e5ece6',paddingTop:7,paddingBottom:Platform.OS==='ios'?21:8},
 navItem:{flex:1,alignItems:'center',justifyContent:'center',minHeight:48},
 navActive:{backgroundColor:'#e9f5ec',borderRadius:10},
 navText:{fontSize:11,fontWeight:'700',color:MUTED,textAlign:'center'}
});
