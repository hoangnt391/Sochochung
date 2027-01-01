import React,{useMemo,useRef} from 'react';
import {Alert,Pressable,ScrollView,StyleSheet,Text,TextInput,useWindowDimensions,View} from 'react-native';
import {randomUUID} from 'expo-crypto';
import * as Sharing from 'expo-sharing';
import {captureRef,releaseCapture} from 'react-native-view-shot';
import {money} from '../../packages/core/src/solo';
import {BANKS,billStatus,dateISO,dateVN,qrContent,stampVN,todayISO} from '../../packages/core/src/payment';
import {qrMatrix} from '../../packages/core/src/paymentQr';
import {type PanelProps,type PaymentProps,useBankPanel,usePaymentPanel} from '../../packages/core/src/usePayment';
const green='#176b4d',ink='#20372d';
function Button({children,onPress,selected=false,disabled=false,danger=false}:React.PropsWithChildren<{onPress:()=>void;selected?:boolean;disabled?:boolean;danger?:boolean}>){
 return <Pressable accessibilityRole="button" accessibilityState={{disabled,selected}} disabled={disabled} onPress={onPress} style={[s.button,selected&&s.selected,danger&&{backgroundColor:'#fff0ed'},disabled&&{opacity:.45}]}><Text style={[s.buttonText,selected&&{color:'#fff'},danger&&{color:'#a53b33'}]}>{children}</Text></Pressable>;
}
function Entry({label,value,onChange,numeric=false,placeholder='',maxLength=500}: {label:string;value:string;onChange:(v:string)=>void;numeric?:boolean;placeholder?:string;maxLength?:number}){
 return <View><Text style={s.label}>{label}</Text><TextInput accessibilityLabel={label} value={value} onChangeText={onChange} keyboardType={numeric?'numeric':'default'} style={s.input} autoCorrect={false} maxLength={maxLength} placeholder={placeholder}/></View>;
}
function Choices({label,value,options,onChange}: {label:string;value:string;options:{value:string;label:string}[];onChange:(v:string)=>void}){
 return <View><Text style={s.label}>{label}</Text><View style={s.row}>{options.map(o=><Button key={o.value} selected={o.value===value} onPress={()=>onChange(o.value)}>{o.label}</Button>)}</View></View>;
}
type Receipt={title:string;lines:string[];bank?:{bin:string;account:string;amount?:number;content?:string}};
function ReceiptCard({title,lines,bank}:Receipt){
 const {width}=useWindowDimensions(),ref=useRef<React.ComponentRef<typeof View>>(null);
 const result=useMemo(()=>{try{return {matrix:bank?qrMatrix(bank.bin,bank.account,bank.amount,bank.content):null,error:''};}catch(e){return {matrix:null,error:e instanceof Error?e.message:'Không tạo được QR'};}},[bank?.bin,bank?.account,bank?.amount,bank?.content]);
 const m=result.matrix,n=m?m.length+8:0,scale=m?Math.max(2,Math.floor(Math.min(width-106,280)/n)):0;
 async function share(){
  let uri:string|undefined;
  try{if(!ref.current||!await Sharing.isAvailableAsync())throw Error('Thiết bị chưa hỗ trợ chia sẻ ảnh.');
   uri=await captureRef(ref,{format:'png',quality:1,result:'tmpfile'});
   await Sharing.shareAsync(uri,{mimeType:'image/png',dialogTitle:'Chia sẻ phiếu Sổ Chợ Chung',UTI:'public.png'});
  }catch(e){Alert.alert('Không chia sẻ được',e instanceof Error?e.message:'Hãy thử lại.');}
  finally{if(uri)releaseCapture(uri);}
 }
 return <View><View ref={ref} collapsable={false} style={s.receipt}>
  <Text style={s.brand}>SỔ CHỢ CHUNG</Text><Text style={s.title}>{title}</Text>
  {lines.map((line,i)=><Text key={i} style={s.receiptLine}>{line}</Text>)}
  {m&&<View accessibilityLabel="Mã QR chuyển khoản VietQR" style={{padding:4*scale,backgroundColor:'white',alignSelf:'center',marginVertical:12}}>
   {m.map((row,y)=>{
    const runs:{start:number;length:number}[]=[];for(let x=0;x<row.length;){if(!row[x]){x++;continue;}const start=x;while(x<row.length&&row[x])x++;runs.push({start,length:x-start});}
    return <View key={y} style={{height:scale,width:m.length*scale,position:'relative'}}>
     {runs.map(r=><View key={r.start} style={{position:'absolute',top:0,left:r.start*scale,width:r.length*scale,height:scale,backgroundColor:'#000'}}/>)}
    </View>;
   })}
  </View>}
  {m&&<Text style={s.hint}>Kiểm tra đúng người nhận và số tiền trong app ngân hàng trước khi chuyển.</Text>}
  {result.error&&<Text style={s.error}>{result.error}</Text>}
 </View><Button disabled={!!result.error} onPress={()=>void share()}>Lưu / chia sẻ ảnh PNG</Button></View>;
}
function Status({error,message}:{error:string;message:string}){return <>{error?<Text style={s.error}>{error}</Text>:null}{message?<Text style={s.success}>{message}</Text>:null}</>;}
export function BankAccountsPanel(props:PanelProps){
 const p=useBankPanel(props),qr=p.accounts.find(a=>a.id===p.selected);
 const bankChoice=BANKS.find(b=>b[0]===p.draft.bank_bin&&b[1]===p.draft.bank_name);
 return <View style={s.card}><Text style={s.title}>Tài khoản ngân hàng & QR</Text><Text style={s.hint}>Lưu nhiều tài khoản cho mỗi thành viên. QR tạo trên thiết bị.</Text>
  <Status error={p.error||p.loadError} message={p.message}/>{p.loadError&&<Button onPress={()=>void p.refresh().catch(()=>{})}>Thử lại</Button>}
  <Choices label="Thành viên" value={p.member} options={p.members.map(m=>({value:m.id,label:m.name}))} onChange={p.selectMember}/>
  {p.loading?<Text style={s.hint}>Đang tải tài khoản…</Text>:p.accounts.map(a=><View key={a.id} style={s.item}>
   <Text style={s.strong}>{a.bank_name}{a.is_default?' · Mặc định':''}</Text><Text style={s.hint}>{a.account_number} · {a.account_name}</Text>
   <View style={s.row}><Button onPress={()=>p.setSelected(qr?.id===a.id?null:a.id)}>QR</Button><Button disabled={p.busy} onPress={()=>p.edit(a)}>Sửa</Button><Button danger disabled={p.busy} onPress={()=>Alert.alert('Xóa tài khoản?','Phiếu cũ vẫn giữ thông tin.',[{text:'Hủy',style:'cancel'},{text:'Xóa',style:'destructive',onPress:()=>void p.remove(a.id)}])}>Xóa</Button></View>
  </View>)}
  {!p.loading&&!p.accounts.length&&<Text style={s.hint}>Chưa có tài khoản ngân hàng.</Text>}
  {qr&&<ReceiptCard title="QR nhận tiền" lines={[qr.bank_name,'STK: '+qr.account_number,'Chủ tài khoản: '+qr.account_name]} bank={{bin:qr.bank_bin,account:qr.account_number}}/>}
  {!!p.member&&<><Text style={s.title}>{p.editing?'Sửa tài khoản':'Thêm tài khoản'}</Text>
   <Text style={s.label}>Ngân hàng {bankChoice?'· '+bankChoice[1]:''}</Text><ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={true} keyboardShouldPersistTaps="handled"><View style={[s.row,{flexWrap:'nowrap'}]}><Button selected={!bankChoice} onPress={()=>{p.update('bank_bin','');p.update('bank_name','');}}>Nhập thủ công</Button>{BANKS.map(b=><Button key={b[0]} selected={bankChoice?.[0]===b[0]} onPress={()=>{p.update('bank_bin',b[0]);p.update('bank_name',b[1]);}}>{b[1]}</Button>)}</View></ScrollView>
   {!bankChoice&&<><Entry label="Tên ngân hàng" value={p.draft.bank_name} onChange={v=>p.update('bank_name',v)} maxLength={100}/><Entry label="Mã BIN (6 số)" value={p.draft.bank_bin} onChange={v=>p.update('bank_bin',v.replace(/\D/g,''))} numeric maxLength={6}/></>}
   <Entry label="Số tài khoản" value={p.draft.account_number} onChange={v=>p.update('account_number',v.replace(/\D/g,''))} numeric maxLength={19}/>
   <Entry label="Tên chủ tài khoản" value={p.draft.account_name} onChange={v=>p.update('account_name',v)} maxLength={150}/>
   <Button selected={p.draft.is_default} onPress={()=>p.update('is_default',!p.draft.is_default)}>{p.draft.is_default?'✓ ':''}Tài khoản mặc định</Button>
   <Button selected disabled={p.busy||p.loading} onPress={()=>void p.save()}>{p.editing?'Lưu thay đổi':'Thêm tài khoản'}</Button>{p.editing&&<Button onPress={p.reset}>Hủy sửa</Button>}
  </>}
 </View>;
}
export function PaymentPanel(props:Omit<PaymentProps,'uuid'>){
 const p=usePaymentPanel({...props,uuid:randomUUID}),b=p.active,debt=-Number(p.debtors.find(d=>d.member_id===p.sender)?.balance_vnd||0);
 return <View style={s.card}><Text style={s.title}>Lập phiếu thanh toán</Text>
  <Text style={s.hint}>Lập phiếu trước, chỉ trừ nợ khi xác nhận đã nhận tiền.</Text>
  <Status error={p.error||p.accountError||p.loadError} message={p.message}/>
  {p.accountError&&<Button onPress={()=>void p.refreshAccounts().catch(()=>{})}>Tải lại tài khoản</Button>}
  <Choices label="Người trả" value={p.sender} options={p.debtors.map(d=>({value:d.member_id,label:p.name(d.member_id)+' · '+money(-d.balance_vnd)}))} onChange={p.setSender}/>
  <Choices label="Người nhận" value={p.receiver} options={p.creditors.map(d=>({value:d.member_id,label:p.name(d.member_id)+' · '+money(d.balance_vnd)}))} onChange={p.setReceiver}/>
  <Choices label="Cách trả" value={p.mode} options={[{value:'full',label:'Trả hết'},{value:'partial',label:'Trả một phần'}]} onChange={v=>p.setMode(v as 'full'|'partial')}/>
  <Text style={s.hint}>Tổng nợ: {money(debt)} · Tối đa cho người nhận này: {money(p.limit)}</Text>
  {p.mode==='partial'&&<Entry label="Số tiền trả (VNĐ)" value={p.amount} onChange={p.setAmount} numeric placeholder="50000"/>}
  <View style={s.total}><Text style={s.hint}>Số tiền lập phiếu</Text><Text style={s.totalText}>{Number.isSafeInteger(p.value)&&p.value>0?money(p.value):'0đ'}</Text></View>
  {p.mode==='partial'&&p.value>0&&p.value<=p.limit&&<Text style={s.hint}>Nợ còn lại sau xác nhận: {money(debt-p.value)}</Text>}
  <Choices label="Hình thức" value={p.method} options={[{value:'bank',label:'Chuyển khoản QR'},{value:'cash',label:'Tiền mặt'}]} onChange={v=>p.setMethod(v as 'bank'|'cash')}/>
  {p.method==='bank'&&!!p.receiver&&(p.accountsLoading?<Text style={s.hint}>Đang tải tài khoản…</Text>:p.receiverAccounts.length?<><Choices label="Tài khoản người nhận" value={p.currentBank?.id||''} options={p.receiverAccounts.map(a=>({value:a.id,label:a.bank_name+' · '+a.account_number+(a.is_default?' · Mặc định':'')}))} onChange={p.setBankId}/><Text style={s.hint}>{p.currentBank?.account_name}</Text></>:<><Text style={s.hint}>Người nhận chưa có tài khoản.</Text><Button onPress={props.openAccounts}>Thêm tài khoản</Button></>)}
  <Entry label="Ghi chú" value={p.note} onChange={p.setNote}/>
  <Button selected disabled={!p.canCreate} onPress={()=>void p.create()}>{p.busy?'Đang xử lý…':'Lập bill thanh toán'}</Button>
  <Text style={s.title}>Phiếu thanh toán</Text>
  {p.loadError&&<Button onPress={()=>void p.refreshBills().catch(()=>{})}>Tải lại phiếu</Button>}
  {p.loading?<Text style={s.hint}>Đang tải phiếu…</Text>:p.bills.map(bill=><Pressable key={bill.id} style={s.item} onPress={()=>{p.setSelected(bill.id);p.setPaidDate(todayISO());}}><Text style={s.strong}>{p.name(bill.sender_id)} → {p.name(bill.receiver_id)} · {money(bill.amount_vnd)}</Text><Text style={s.hint}>{stampVN(bill.created_at)} · {billStatus[bill.status]}　›</Text></Pressable>)}
  {!p.loading&&!p.bills.length&&<Text style={s.hint}>Chưa có phiếu thanh toán.</Text>}
  {b&&<><ReceiptCard title={'PHIẾU THANH TOÁN · '+billStatus[b.status]} lines={[stampVN(b.created_at),p.name(b.sender_id)+' → '+p.name(b.receiver_id),b.payment_mode==='full'?'Trả hết cho người nhận này':'Trả một phần','Số tiền: '+money(b.amount_vnd),b.method==='bank'?'Chuyển khoản':'Tiền mặt',...(b.bank_bin&&b.account_number?[b.bank_name||'','STK: '+b.account_number,'Chủ tài khoản: '+b.account_name,'Nội dung CK: '+qrContent(b.transfer_content)]:[]),...(b.note?['Ghi chú: '+b.note]:[])]}
   bank={b.status==='pending'&&b.bank_bin&&b.account_number?{bin:b.bank_bin,account:b.account_number,amount:Number(b.amount_vnd),content:b.transfer_content}:undefined}/>
   {b.status==='pending'&&<><Entry label="Ngày thực nhận (DD/MM/YYYY)" value={dateVN(p.paidDate)} onChange={v=>p.setPaidDate(dateISO(v))} placeholder="31/12/2026" maxLength={10}/>
    <Button selected disabled={p.busy} onPress={()=>Alert.alert('Xác nhận đã nhận tiền?','Đã nhận đủ '+money(b.amount_vnd)+' của phiếu này? Công nợ sẽ được cập nhật.',[{text:'Hủy',style:'cancel'},{text:'Đã nhận',onPress:()=>void p.confirm()}])}>Xác nhận đã nhận tiền</Button>
    <Button danger disabled={p.busy} onPress={()=>Alert.alert('Hủy phiếu?','Công nợ không thay đổi.',[{text:'Quay lại',style:'cancel'},{text:'Hủy phiếu',style:'destructive',onPress:()=>void p.cancel()}])}>Hủy phiếu</Button></>}
  </>}
 </View>;
}
const s=StyleSheet.create({
 card:{backgroundColor:'#fff',borderRadius:15,padding:15,marginVertical:8,borderWidth:1,borderColor:'#d9e5dc'},
 title:{fontSize:16,color:ink,fontWeight:'800',marginVertical:8},brand:{color:green,fontSize:13,fontWeight:'800',letterSpacing:1},
 label:{fontWeight:'700',fontSize:13,color:ink,marginTop:9,marginBottom:5},
 hint:{color:'#63786b',fontSize:12,lineHeight:18,marginVertical:5},input:{borderWidth:1,borderColor:'#ccdcd1',padding:10,borderRadius:10,color:ink,fontSize:15,minHeight:44},
 row:{flexDirection:'row',flexWrap:'wrap',gap:7,marginVertical:6},button:{minHeight:44,backgroundColor:'#e7f3e9',borderRadius:10,padding:11,justifyContent:'center',marginVertical:3,maxWidth:'100%'},selected:{backgroundColor:green},
 buttonText:{fontWeight:'700',color:green,textAlign:'center',fontSize:13},strong:{fontWeight:'700',color:ink,fontSize:14},
 item:{paddingVertical:9,borderBottomWidth:1,borderColor:'#e4ebe5'},receipt:{padding:12,backgroundColor:'#fff',borderWidth:1,borderColor:'#cbdfd1',borderRadius:12,marginVertical:12,alignItems:'center'},receiptLine:{color:ink,textAlign:'center',marginVertical:4},
 error:{color:'#953428',backgroundColor:'#fff0ed',padding:9,marginVertical:6,borderRadius:8},success:{color:green,backgroundColor:'#eaf7ee',padding:9,marginVertical:6,borderRadius:8},total:{backgroundColor:'#eaf4ed',padding:13,borderRadius:10,marginVertical:8},totalText:{fontSize:25,color:green,fontWeight:'800'}
});
