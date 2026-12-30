import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import {MobileAuthGate} from './Auth';
import { billTotal, parseQuickEntry, type Bill } from '../../packages/core/src/index';
import { createPayment, decidePayment, debtSuggestions, demoLedger, fromQuickText, insertBill, ledgerBalance, totalExpenses, type GroupLedger } from '../../packages/core/src/store';

type Tab='home'|'bills'|'new'|'debt'|'group'|'profile';
const STORAGE_PREFIX='sochochung.preview.v3';
const GREEN='#16664c', BG='#f6f9f5', INK='#19352b', MUTED='#6e8275';
const price=(n:number)=>Math.round(n).toLocaleString('vi-VN')+'đ';
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const fresh=()=>new Date().toISOString();
const err=(e:unknown)=>Alert.alert('Chưa thực hiện được',e instanceof Error?e.message:'Hãy thử lại.');
function Action({label,onPress,secondary=false,disabled=false}: {label:string,onPress:()=>void,secondary?:boolean,disabled?:boolean}) {
 return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.action,secondary&&styles.secondary,disabled&&{opacity:.45}]}><Text style={[styles.actionText,secondary&&{color:GREEN}]}>{label}</Text></Pressable>;
}
function Card({children}:React.PropsWithChildren){return <View style={styles.card}>{children}</View>;}
function Label({children}:React.PropsWithChildren){return <Text style={styles.label}>{children}</Text>;}
function Chip({label,active,onPress}: {label:string,active:boolean,onPress:()=>void}) {
 return <Pressable onPress={onPress} style={[styles.chip,active&&{backgroundColor:GREEN}]}><Text style={[styles.chipText,active&&{color:'#fff'}]}>{label}</Text></Pressable>;
}
function DemoApp({accountId,accountEmail,configured,signOut}:{accountId:string;accountEmail:string|null;configured:boolean;signOut:()=>Promise<void>}){
 const storageKey=STORAGE_PREFIX+'.'+accountId;
 const {width}=useWindowDimensions();
 const [tab,setTab]=useState<Tab>('home');
 const [actor,setActor]=useState('An');
 const [state,setState]=useState<GroupLedger>(demoLedger());
 const [qr,setQr]=useState<Record<string,string>>({});
 const [ready,setReady]=useState(false);
 const [raw,setRaw]=useState('60k trả\n35k trứng\n5k hành hoa\n10k mắm tôm\n15k đậu\n20k tương ớt');
 const [store,setStore]=useState('Chợ dân sinh');
 const [note,setNote]=useState('');
 const [date,setDate]=useState(today());
 const [checked,setChecked]=useState<string[]>([]);
 const [receipt,setReceipt]=useState('');
 const [selectedId,setSelectedId]=useState('');
 const [period,setPeriod]=useState<'day'|'month'|'all'>('all');
 const [payAmount,setPayAmount]=useState('');
 const [method,setMethod]=useState<'bank'|'cash'>('bank');
 const [friendQuery,setFriendQuery]=useState('');
 const [received,setReceived]=useState<Record<string,string>>({});
 useEffect(()=>{(async()=>{try{const saved=await AsyncStorage.getItem(storageKey);if(saved){const v=JSON.parse(saved);if(v.state?.members?.length&&Array.isArray(v.state.bills)&&Array.isArray(v.state.payments)){setState(v.state);}if(v.qr)setQr(v.qr);if(v.actor)setActor(v.actor);}}catch(e){console.warn('Không tải được dữ liệu demo',e);}finally{setReady(true);}})();},[]);
 useEffect(()=>{if(ready){AsyncStorage.setItem(storageKey,JSON.stringify({state,qr,actor})).catch(e=>console.warn(e));}},[ready,state,qr,actor]);
 const balance=useMemo(()=>ledgerBalance(state),[state]);
 const transfers=useMemo(()=>debtSuggestions(state),[state]);
 const quick=useMemo(()=>parseQuickEntry(raw),[raw]);
 const amount=quick.reduce((s,x)=>s+(x.amount??0),0);
 const valid=quick.length>0&&quick.every(x=>x.amount!==null&&x.amount>0&&x.name.trim());
 const currentTransfer=transfers.find(t=>t.from===actor);
 const pending=state.payments.filter(p=>p.status==='pending');
 const activeBill=state.bills.find(b=>b.id===selectedId);
 const [friendPage,setFriendPage]=useState(false);
 async function chooseImage(kind:'qr'|'receipt'){
  try {const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],allowsEditing:false,quality:.7});if(result.canceled)return;const uri=result.assets[0]?.uri;if(!uri)return;
  if(kind==='qr')setQr(old=>({...old,[actor]:uri}));else setReceipt(uri);}catch(e){err(e);}
 }
 function save(){
  try{
   if(!valid)throw new Error('Kiểm tra các dòng thiếu tên hoặc giá tiền.');
   const id='bill-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7);
   const bill:Bill={...fromQuickText(raw,actor,checked,date,id),store,note,receiptUri:receipt||undefined};
   setState(insertBill(state,actor,bill));
   setSelectedId(bill.id);setTab('bills');setRaw('');setNote('');setReceipt('');
   Alert.alert('Đã thêm bill',price(billTotal(bill))+' · người mua: '+actor);
  }catch(e){err(e);}
 }
 function pay(){
  if(!currentTransfer)return;
  try {
   const money=payAmount.trim()?Number(payAmount.replace(/[.,\s]/g,'')):currentTransfer.amount;
   setState(createPayment(state,actor,{id:'pay-'+Date.now().toString(36),recipientId:currentTransfer.to,amount:money,method,createdAt:fresh()}));
   setPayAmount('');
   Alert.alert('Đang chờ xác nhận','Bên nhận phải kiểm tra và xác thực trước khi trừ công nợ.');
  }catch(e){err(e);}
 }
 function verify(id:string,amountReceived:number){
  try{setState(decidePayment(state,actor,id,amountReceived,fresh()));Alert.alert('Đã ghi nhận','Công nợ được tính lại theo số tiền thực nhận.');}catch(e){err(e);}
 }
 function row(left:string,right:string,good=false){return <View style={styles.line}><Text style={styles.muted}>{left}</Text><Text style={[styles.bold,good&&{color:GREEN}]}>{right}</Text></View>;}
 function heading(text:string){return <Text style={styles.heading}>{text}</Text>;}
 const content=()=>{
  if(tab==='home')return <>
    <View style={styles.hero}><Text style={styles.heroTag}>Tổng chi nhóm · {state.name}</Text><Text style={styles.heroMoney}>{price(totalExpenses(state))}</Text><View style={styles.heroGrid}><View><Text style={styles.heroTag}>Bạn đã ứng</Text><Text style={styles.heroMini}>{price(state.bills.filter(x=>x.creatorId===actor).reduce((s,b)=>s+billTotal(b),0))}</Text></View><View><Text style={styles.heroTag}>Số dư của bạn</Text><Text style={styles.heroMini}>{balance[actor]>=0?'+':'−'}{price(Math.abs(balance[actor]))}</Text></View></View></View>
    <View style={styles.two}><Action label="＋ Thêm bill" onPress={()=>setTab('new')}/><Action label="💰 Công nợ" secondary onPress={()=>setTab('debt')}/></View>
    {heading('Hóa đơn gần đây')}
    {state.bills.slice().reverse().slice(0,5).map(b=><Pressable key={b.id} onPress={()=>{setSelectedId(b.id);setTab('bills');}}><Card>{row((b.store||'Đi chợ')+' · '+b.creatorId,price(billTotal(b)))}<Text style={styles.tiny}>{b.date} · {b.items.length} khoản mua</Text></Card></Pressable>)}
    <Text style={styles.notice}>BẢN TEST NỘI BỘ: dữ liệu đang lưu trong máy, chưa đồng bộ máy chủ. Chuyển tài khoản phía trên chỉ mô phỏng các thành viên.</Text>
  </>;
  if(tab==='bills')return <>
    <View style={styles.chips}><Chip label="Ngày" active={period==='day'} onPress={()=>setPeriod('day')}/><Chip label="Tháng" active={period==='month'} onPress={()=>setPeriod('month')}/><Chip label="Tất cả" active={period==='all'} onPress={()=>setPeriod('all')}/></View>
    {heading('Danh sách bill · '+state.bills.length+' hóa đơn')}
    {state.bills.filter(b=>period==='all'||period==='day'&&b.date===today()||period==='month'&&b.date.slice(0,7)===today().slice(0,7)).slice().reverse().map(b=><Pressable key={b.id} onPress={()=>setSelectedId(selectedId===b.id?'':b.id)}><Card>{row((b.store||'Chợ')+' · '+b.creatorId,price(billTotal(b)))}<Text style={styles.tiny}>{b.date} · chia cho {b.participants.join(', ')}</Text>{selectedId===b.id&&<View style={{marginTop:8}}>{b.items.map((it,i)=><View key={i}>{row(it.name,price(it.quantity*it.unitPrice))}</View>)}{b.note?<Text style={styles.notice}>Ghi chú: {b.note}</Text>:null}{b.receiptUri?<Image source={{uri:b.receiptUri}} style={styles.receipt}/>:null}{actor!==state.leaderId?<Text style={styles.tiny}>🔒 Chỉ trưởng nhóm được sửa bill đã lưu.</Text>:<Text style={styles.tiny}>Trưởng nhóm: chức năng sửa/xóa có kiểm tra quyền tại core; sẽ nối với backend ở bản tiếp theo.</Text>}</View>}</Card></Pressable>)}
    <Action label="＋ Tạo bill mới" onPress={()=>setTab('new')}/>
  </>;
  if(tab==='new')return <>
    <Text style={styles.notice}>Người tạo bill ({actor}) tự động là người ứng tiền. Tích người chia riêng, có thể bỏ tích chính mình.</Text>
    <Label>Tên cửa hàng</Label><TextInput style={styles.input} value={store} onChangeText={setStore} placeholder="Chợ, siêu thị..."/>
    <Label>Ngày mua (YYYY-MM-DD)</Label><TextInput style={styles.input} value={date} onChangeText={setDate} placeholder="2026-12-30"/>
    <Label>Nhập nhanh nhiều dòng</Label><TextInput style={[styles.input,{height:130,textAlignVertical:'top'}]} multiline value={raw} onChangeText={setRaw} placeholder={'60k trả\n35k trứng\nBánh cuốn + mì tôm 100k a Hội'}/>
    <Text style={styles.tiny}>Ghi số tiền trước hoặc sau món, có thể dán từ ghi chú/Zalo.</Text>
    {heading('Xem trước '+quick.length+' dòng')}
    <Card>{quick.length?quick.map((x,i)=><View key={i}>{row(x.name||'Thiếu tên',x.amount===null?'Chưa đọc giá':price(x.amount))}{x.note?<Text style={styles.tiny}>Ghi chú dòng: {x.note}</Text>:null}</View>):<Text style={styles.muted}>Chưa nhập khoản mua nào.</Text>}{row('TỔNG BILL',price(amount),true)}</Card>
    <Label>Ghi chú bill</Label><TextInput style={styles.input} value={note} onChangeText={setNote} placeholder="VD: mua hộ Bình"/>
    <View style={styles.two}><Action label="🖼️ Chọn ảnh hóa đơn" onPress={()=>chooseImage('receipt')} secondary/></View>
    {receipt?<Image source={{uri:receipt}} style={styles.receipt}/>:null}
    <Text style={styles.tiny}>Ảnh hóa đơn được đính kèm; OCR tự động chưa được tích hợp vào bản test này.</Text>
    {heading('Tích người chịu tiền')}
    {state.members.map(m=><Pressable key={m} style={styles.choice} onPress={()=>setChecked(old=>old.includes(m)?old.filter(x=>x!==m):[...old,m])}><Text style={styles.bold}>{checked.includes(m)?'☑':'□'}　{m} {m===actor?'(người mua)':''}</Text></Pressable>)}
    <Text style={styles.notice}>{checked.length} người được chọn · dự kiến {checked.length?price(Math.round(amount/checked.length)):'—'}/người</Text>
    <Action label="Lưu bill và cập nhật công nợ" onPress={save} disabled={!valid||!checked.length}/>
  </>;
  if(tab==='debt')return <>
    <View style={styles.hero}><Text style={styles.heroTag}>Số dư cộng dồn (không reset tháng)</Text><Text style={styles.heroMoney}>{balance[actor]>=0?'+':'−'}{price(Math.abs(balance[actor]))}</Text><Text style={styles.heroTag}>{balance[actor]>0?'Được nhận lại':balance[actor]<0?'Cần trả thêm':'Đã cân bằng'}</Text></View>
    {heading('Công nợ nhóm')}
    <Card>{state.members.map(m=><View key={m}>{row(m,(balance[m]>=0?'+':'−')+price(Math.abs(balance[m])))}</View>)}</Card>
    {heading('Đề xuất bù trừ')}
    {transfers.length?transfers.map((t,i)=><Card key={i}>{row(t.from+' → '+t.to,price(t.amount))}</Card>):<Card><Text style={styles.muted}>Không còn khoản nào phải trả.</Text></Card>}
    {heading('Báo đã chuyển khoản / trả tiền mặt')}
    {currentTransfer?<>
      <Card>{row('Người trả',currentTransfer.from)}{row('Người nhận',currentTransfer.to)}{row('Công nợ tối đa',price(currentTransfer.amount))}
      <View style={styles.chips}><Chip label="Chuyển khoản" active={method==='bank'} onPress={()=>setMethod('bank')}/><Chip label="Tiền mặt" active={method==='cash'} onPress={()=>setMethod('cash')}/></View>
      {method==='bank'&&(qr[currentTransfer.to]?<Image source={{uri:qr[currentTransfer.to]}} style={styles.qr}/>:<Text style={styles.notice}>Người nhận chưa tải QR ngân hàng trong bản test.</Text>)}
      <Label>Số tiền trả (có thể trả một phần)</Label><TextInput style={styles.input} value={payAmount} onChangeText={setPayAmount} keyboardType="numeric" placeholder={String(currentTransfer.amount)}/>
      <Action label="Tôi đã trả · Gửi yêu cầu xác nhận" onPress={pay}/>
      </Card>
    </>:<Text style={styles.muted}>Tài khoản này hiện không phải trả tiền. Có thể chuyển sang người khác để test.</Text>}
    {heading('Xác nhận tiền đã nhận')}
    {pending.filter(p=>p.recipientId===actor).map(p=><Card key={p.id}>
      {row(p.payerId+' báo đã trả',price(p.amount))}
      <Text style={styles.tiny}>Hình thức: {p.method==='bank'?'Chuyển khoản':'Tiền mặt'}</Text>
      <Label>Số tiền thực nhận</Label><TextInput style={styles.input} keyboardType="numeric" value={received[p.id]??String(p.amount)} onChangeText={s=>setReceived(old=>({...old,[p.id]:s}))}/>
      <View style={styles.two}><Action label="Xác nhận nhận tiền" onPress={()=>verify(p.id,Number(received[p.id]??p.amount))}/><Action label="Chưa nhận" secondary onPress={()=>verify(p.id,0)}/></View>
    </Card>)}
    {pending.filter(p=>p.payerId===actor).map(p=><Card key={p.id}><Text style={styles.muted}>⏳ Chờ {p.recipientId} xác nhận {price(p.amount)}</Text></Card>)}
    {heading('Lịch sử thanh toán')}
    {state.payments.filter(p=>p.status!=='pending').map(p=><Card key={p.id}>{row(p.payerId+' → '+p.recipientId,price(p.confirmedAmount))}<Text style={styles.tiny}>{p.status==='confirmed'?'Đã xác nhận':'Đã từ chối'}</Text></Card>)}
  </>;
  if(tab==='group')return <>
    <Card><Text style={styles.cardTitle}>🏡 {state.name}</Text><Text style={styles.muted}>Trưởng nhóm: {state.leaderId} · {state.members.length} người</Text></Card>
    {heading('Thành viên nhóm')}
    {state.members.map(m=><Card key={m}>{row(m,m===state.leaderId?'Trưởng nhóm':'Thành viên')}</Card>)}
    <Action label={friendPage?'Quay lại nhóm':'Kết bạn bằng email / số điện thoại'} onPress={()=>setFriendPage(x=>!x)} secondary/>
    {friendPage&&<Card><Label>Tìm kiếm bạn bè</Label><TextInput style={styles.input} value={friendQuery} onChangeText={setFriendQuery} placeholder="example@gmail.com hoặc số điện thoại"/><Text style={styles.notice}>Bản demo chưa kết nối tài khoản thật. Khi có backend, chỉ những email/số điện thoại đã xác minh và bật cho phép tìm kiếm mới xuất hiện.</Text></Card>}
    <Text style={styles.notice}>Mời bạn, tạo nhiều nhóm và quản trị phân quyền sẽ đồng bộ sau khi cấu hình Supabase. Dữ liệu demo trong máy hiện là một nhóm cố định.</Text>
  </>;
  return <>
    <Card>
      <Text style={styles.cardTitle}>Tài khoản</Text>
      <Text style={styles.notice}>{configured?'Email đã đăng nhập: '+(accountEmail||'Đã xác thực'):'Chế độ dùng thử không có đăng nhập thật.'}</Text>
      {configured&&<Action label="Đăng xuất khỏi tài khoản" secondary onPress={()=>void signOut().catch(err)}/>}
      <Text style={styles.tiny}>Đây chỉ là dữ liệu mẫu của tài khoản trên thiết bị. Dữ liệu bill CHƯA được đồng bộ về Supabase. Không nhập thông tin tài chính thật.</Text>
    </Card>
    <Card>{row('Người đang xem',actor)}<Text style={styles.notice}>Chuyển tài khoản dưới đây chỉ để kiểm thử quyền và xác nhận tiền, không phải đăng nhập thật.</Text>
      <View style={styles.chips}>{state.members.map(m=><Chip key={m} label={m} active={actor===m} onPress={()=>{setActor(m);setChecked([]);}}/>)}</View>
    </Card>
    {heading('Ảnh QR ngân hàng của '+actor)}
    <Card>{qr[actor]?<Image source={{uri:qr[actor]}} style={styles.qr}/>:<Text style={styles.muted}>Chưa có ảnh QR</Text>}<Action label="Tải ảnh QR từ thư viện" onPress={()=>chooseImage('qr')} secondary/></Card>
    <Action label="Khôi phục dữ liệu mẫu (trên máy này)" secondary onPress={()=>Alert.alert('Khôi phục dữ liệu mẫu?','Mọi bill và giao dịch demo trên máy này sẽ mất.',[{text:'Hủy'},{text:'Khôi phục',style:'destructive',onPress:()=>{setState(demoLedger());setQr({});}}])}/>
  </>;
 };
 const items:[Tab,string][]=[['home','🏠 Trang chủ'],['bills','🧾 Bill'],['new','＋ Thêm'],['debt','💰 Công nợ'],['group','👥 Nhóm']];
 return <View style={[styles.screen,{paddingTop:Platform.OS==='android'?(StatusBar.currentHeight||25):48}]}>
  <View style={styles.header}><View><Text style={styles.brand}>🛒 Sổ Chợ Chung</Text><Text style={styles.muted}>Bản kiểm thử 0.1 · {actor} · {state.name}</Text></View><Pressable accessibilityRole="button" onPress={()=>setTab('profile')} style={styles.avatar}><Text style={{fontWeight:'800',color:GREEN}}>{actor.slice(0,1)}</Text></Pressable></View>
  <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}>
   <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.scroll,{maxWidth:Math.min(width-24,720)}]}>
    {content()}
   </ScrollView>
  </KeyboardAvoidingView>
  <View style={styles.nav}>{items.map(([t,label])=><Pressable key={t} onPress={()=>setTab(t)} accessibilityRole="tab" accessibilityState={{selected:t===tab}} style={[styles.navItem,tab===t&&styles.navActive]}><Text style={[styles.navLabel,{color:tab===t?GREEN:MUTED}]}>{label}</Text></Pressable>)}</View>
 </View>;
}
export default function App(){
 return <MobileAuthGate>{account=><DemoApp key={account.userId} accountId={account.userId} accountEmail={account.email} configured={account.configured} signOut={account.signOut}/>}</MobileAuthGate>;
}
const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:BG},header:{backgroundColor:'#fff',paddingHorizontal:16,paddingVertical:12,flexDirection:'row',justifyContent:'space-between',alignItems:'center',borderBottomWidth:1,borderColor:'#e5ece7'},brand:{fontWeight:'900',fontSize:19,color:INK},muted:{color:MUTED,fontSize:12},tiny:{color:MUTED,fontSize:11,marginTop:5,lineHeight:17},avatar:{width:38,height:38,borderRadius:20,backgroundColor:'#e1f3e8',alignItems:'center',justifyContent:'center'},scroll:{width:'100%',alignSelf:'center',padding:14,paddingBottom:40},card:{backgroundColor:'#fff',borderRadius:16,borderWidth:1,borderColor:'#e3ebe5',padding:14,marginBottom:10},hero:{backgroundColor:GREEN,padding:18,borderRadius:18,marginBottom:12},heroTag:{color:'#d0ecdf',fontSize:12},heroMoney:{fontSize:29,fontWeight:'900',color:'#fff',marginVertical:11},heroGrid:{flexDirection:'row',justifyContent:'space-between'},heroMini:{fontWeight:'800',fontSize:16,color:'#fff',marginTop:4},heading:{fontWeight:'800',fontSize:16,color:INK,marginVertical:13},cardTitle:{fontWeight:'800',fontSize:20,color:INK},label:{color:INK,fontWeight:'700',fontSize:13,marginTop:12,marginBottom:6},input:{backgroundColor:'#fff',borderColor:'#d7e3dc',borderWidth:1,borderRadius:11,padding:12,color:INK,fontSize:14,minHeight:46},line:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',paddingVertical:7,gap:7},bold:{color:INK,fontWeight:'800',fontSize:13},action:{backgroundColor:GREEN,borderRadius:12,padding:13,marginTop:8,alignItems:'center',justifyContent:'center',minHeight:46},secondary:{backgroundColor:'#e3f2e9'},actionText:{color:'#fff',fontWeight:'800',fontSize:13,textAlign:'center'},two:{flexDirection:'row',gap:9,marginBottom:8},chips:{flexDirection:'row',flexWrap:'wrap',gap:6,marginVertical:9},chip:{backgroundColor:'#e6eee7',paddingHorizontal:11,paddingVertical:9,borderRadius:20,minHeight:38},chipText:{fontWeight:'700',color:GREEN,fontSize:12},notice:{fontSize:12,color:'#667a6c',backgroundColor:'#ecf3ed',padding:11,borderRadius:9,marginVertical:10,lineHeight:18},choice:{borderRadius:11,padding:14,minHeight:45,backgroundColor:'#fff',borderColor:'#e0ebe1',borderWidth:1,marginBottom:7},receipt:{width:145,height:140,borderRadius:8,marginVertical:8,alignSelf:'center',resizeMode:'contain'},qr:{width:235,height:235,alignSelf:'center',resizeMode:'contain',marginVertical:14},nav:{flexDirection:'row',backgroundColor:'#fff',paddingBottom:Platform.OS==='ios'?20:9,paddingTop:8,borderTopWidth:1,borderColor:'#e2e9e4'},navItem:{flex:1,alignItems:'center',justifyContent:'center',minHeight:45},navActive:{backgroundColor:'#ecf6ef',borderRadius:10},navLabel:{fontWeight:'700',fontSize:11,textAlign:'center'}
});
