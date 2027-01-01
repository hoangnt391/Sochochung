import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {
 ActivityIndicator,Alert,AppState,Image,KeyboardAvoidingView,Platform,Pressable,
 ScrollView,StatusBar,StyleSheet,Text,TextInput,useWindowDimensions,View
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import {extractTextFromImage,isSupported as ocrSupported} from 'expo-text-extractor';
import {File} from 'expo-file-system';
import {BankAccountsPanel,PaymentPanel} from './PaymentPanel';
import {dateVN,dateISO} from '../../packages/core/src/payment';
import {mobileAuth} from './supabase';
import {parseQuickEntry} from '../../packages/core/src/index';
import {receiptOcrToQuickEntry} from '../../packages/core/src/ocr';
import {
 type SoloGroup,type SoloMember,type SoloBill,type SoloBalance,type SoloPayment,type SoloPeriod,
 SOLO_PAGE_SIZE,validDate,dateBefore,validateDateRange,money,soloGroups,soloCreateGroup,
 soloDeleteGroup,soloMembers,soloAddMember,soloRenameMember,soloBills,soloBillTotals,soloSaveBill,
 soloDeleteBill,soloBalances,soloPayments,soloPeriods,soloClose,outstanding
} from '../../packages/core/src/solo';

type Identity={userId:string;email:string|null;signOut:()=>Promise<void>;configured:boolean};
type Tab='home'|'bills'|'new'|'debt'|'groups';
const GREEN='#176b4d',INK='#1a382b',MUTED='#667a6c',BG='#f5f9f5',RED='#a53b33';
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const firstOfMonth=()=>today().slice(0,7)+'-01';
function Card({children}:React.PropsWithChildren){return <View style={styles.card}>{children}</View>}
function Button({children,onPress,disabled=false,secondary=false,danger=false}:React.PropsWithChildren<{
 onPress:()=>void;disabled?:boolean;secondary?:boolean;danger?:boolean
}>){return <Pressable accessibilityRole="button" disabled={disabled} accessibilityState={{disabled}}
 onPress={onPress} style={[styles.button,secondary&&styles.secondary,danger&&styles.danger,disabled&&{opacity:.45}]}>
 <Text style={[styles.buttonText,(secondary||danger)&&{color:danger?RED:GREEN}]}>{children}</Text></Pressable>}
function Entry({label,value,change,placeholder='',multiline=false,number=false}:{
 label:string;value:string;change:(x:string)=>void;placeholder?:string;multiline?:boolean;number?:boolean
}){return <View style={{marginVertical:7}}><Text style={styles.label}>{label}</Text>
 <TextInput accessibilityLabel={label} style={[styles.input,multiline&&{minHeight:120,textAlignVertical:'top'}]}
 value={value} onChangeText={change} placeholder={placeholder} multiline={multiline}
 keyboardType={number?'numeric':'default'} autoCorrect={false}/></View>}
function Choice({label,selected,onPress}: {label:string;selected:boolean;onPress:()=>void}){
 return <Pressable accessibilityRole="checkbox" accessibilityState={{checked:selected}} onPress={onPress}
 style={[styles.chip,selected&&styles.chipSelected]}><Text style={[styles.chipText,selected&&{color:'#fff'}]}>
 {selected?'☑ ':'□ '}{label}</Text></Pressable>;
}
type Preview={from:string;to:string;opening:SoloBalance[];ending:SoloBalance[]};
export default function SoloApp({identity}:{identity:Identity}){
 const client=mobileAuth!;
 const {width}=useWindowDimensions();
 const [tab,setTab]=useState<Tab>('home');
 const [groups,setGroups]=useState<SoloGroup[]>([]);
 const [groupId,setGroupId]=useState('');
 const [members,setMembers]=useState<SoloMember[]>([]);
 const [bills,setBills]=useState<SoloBill[]>([]);
 const [balances,setBalances]=useState<SoloBalance[]>([]);
 const [payments,setPayments]=useState<SoloPayment[]>([]);
 const [periods,setPeriods]=useState<SoloPeriod[]>([]);
 const [loaded,setLoaded]=useState(false);
 const [busy,setBusy]=useState(false);
 const [scanning,setScanning]=useState(false);
 const [hasMore,setHasMore]=useState(false);
 const [page,setPage]=useState(0);
 const [filterFrom,setFilterFrom]=useState('');
 const [filterTo,setFilterTo]=useState('');
 const [queryFrom,setQueryFrom]=useState('');
 const [queryTo,setQueryTo]=useState('');
 const [nameGroup,setNameGroup]=useState('');
 const [nameMember,setNameMember]=useState('');
 const [renaming,setRenaming]=useState<string|null>(null);
 const [billId,setBillId]=useState<string|null>(null);
 const [payer,setPayer]=useState('');
 const [participants,setParticipants]=useState<string[]>([]);
 const [raw,setRaw]=useState('');
 const [shop,setShop]=useState('');
 const [note,setNote]=useState('');
 const [date,setDate]=useState(today());
 const [expanded,setExpanded]=useState<string|null>(null);
 const [start,setStart]=useState(firstOfMonth());
 const [end,setEnd]=useState(today());
 const [preview,setPreview]=useState<Preview|null>(null);
 const [periodPayer,setPeriodPayer]=useState('');
 const [periodTotals,setPeriodTotals]=useState({total:0,count:0});
 useEffect(()=>{setPeriodPayer('');},[groupId]);
 const [periodBills,setPeriodBills]=useState<SoloBill[]>([]);
 const [periodPage,setPeriodPage]=useState(0),[periodMore,setPeriodMore]=useState(false);
 const [periodLoading,setPeriodLoading]=useState(false),[periodError,setPeriodError]=useState('');
 useEffect(()=>{setPeriodPage(0);},[groupId,start,end,periodPayer]);
 useEffect(()=>{
  if(tab!=='debt'||!groupId||!validDate(start)||!validDate(end)||start>end){setPeriodBills([]);setPeriodMore(false);setPeriodLoading(false);setPeriodError('');return;}
  let active=true;setPeriodLoading(true);setPeriodError('');setPeriodBills([]);
  Promise.all([soloBills(client,groupId,periodPage,start,end,periodPayer||undefined),soloBillTotals(client,groupId,start,end,periodPayer||undefined)]).then(([r,t])=>{if(active){setPeriodBills(r.rows);setPeriodMore(r.hasMore);setPeriodTotals(t);}}).catch(e=>{if(active)setPeriodError(e instanceof Error?e.message:'Không tải được hóa đơn.');}).finally(()=>{if(active)setPeriodLoading(false);});
  return()=>{active=false;};
 },[client,tab,groupId,start,end,periodPage,periodPayer,bills]);
 const requestRef=useRef(0);
 const active=groups.find(g=>g.id===groupId);
 const parsed=useMemo(()=>parseQuickEntry(raw),[raw]);
 const amountTotal=parsed.reduce((t,x)=>t+(x.amount||0),0);
 const names=(id:string)=>members.find(m=>m.id===id)?.name||id.slice(0,8);
 const bmap=new Map(balances.map(b=>[b.member_id,Number(b.balance_vnd)]));
 const totals=outstanding(balances);
 const debtors=balances.filter(b=>Number(b.balance_vnd)<0);
 const creditors=balances.filter(b=>Number(b.balance_vnd)>0);
 const showError=(e:unknown)=>{
  const message=e instanceof Error?e.message:'Không thể thực hiện thao tác.';
  Alert.alert('Sổ Chợ Chung',/PGRST|solo_|schema cache|Could not find the table/.test(message)
   ?'Supabase chưa chạy file nâng cấp cơ sở dữ liệu 005. Hãy chạy migration 005 rồi mở lại ứng dụng. '+message:message);
 };
 const run=async(task:()=>Promise<void>,success?:string)=>{
  if(busy)return;setBusy(true);
  try{await task();if(success)Alert.alert('Đã hoàn thành',success);}
  catch(e){showError(e);}
  finally{setBusy(false);}
 };
 const refreshGroups=useCallback(async()=>{
  const data=await soloGroups(client);
  setGroups(data);
  setGroupId(current=>data.some(g=>g.id===current)?current:data[0]?.id||'');
  return data;
 },[client]);
 const refresh=useCallback(async(id:string,pg=page,from=queryFrom,to=queryTo)=>{
  if(!id)return;
  const request=++requestRef.current;
  const [m,b,bal,p,closed]=await Promise.all([
   soloMembers(client,id),soloBills(client,id,pg,from||undefined,to||undefined),
   soloBalances(client,id),soloPayments(client,id),soloPeriods(client,id)
  ]);
  if(request!==requestRef.current)return;
  setMembers(m);setBills(b.rows);setHasMore(b.hasMore);setBalances(bal);setPayments(p);setPeriods(closed);
 },[client,page,queryFrom,queryTo]);
 useEffect(()=>{refreshGroups().catch(showError).finally(()=>setLoaded(true));},[refreshGroups]);
 useEffect(()=>{
  if(!groupId){requestRef.current++;setMembers([]);setBills([]);setBalances([]);setPayments([]);setPeriods([]);setPreview(null);return;}
  void refresh(groupId).catch(showError);
 },[groupId,refresh]);
 useEffect(()=>{
  const sub=AppState.addEventListener('change',status=>{
   if(status==='active'&&groupId)void refresh(groupId).catch(()=>{});
  });
  return()=>sub.remove();
 },[groupId,refresh]);
 const selectGroup=(id:string)=>{setPage(0);setExpanded(null);setPreview(null);setGroupId(id);};
 const newBill=()=>{
  setBillId(null);setPayer(members[0]?.id||'');setParticipants(members.map(m=>m.id));
  setRaw('');setShop('');setNote('');setDate(today());setTab('new');
 };
 const editBill=(b:SoloBill)=>{
  setBillId(b.id);setPayer(b.payer_id);setParticipants(b.solo_bill_shares.map(x=>x.member_id));
  setRaw(b.solo_bill_items.map(i=>i.name+' '+(i.unit_price_vnd*i.quantity)+'đ').join('\n'));
  setDate(b.purchased_at);setShop(b.shop);setNote(b.note);setTab('new');
 };
 const scan=async()=>{
  if(scanning||busy)return;
  if(!ocrSupported){Alert.alert('OCR chưa hỗ trợ','Hãy nhập từng món vào ô bên dưới.');return;}
  setScanning(true);
  let uri:string|null=null;
  try{
   const permission=await ImagePicker.requestCameraPermissionsAsync();
   if(!permission.granted){Alert.alert('Chưa có quyền máy ảnh','Hãy cấp quyền camera trong Cài đặt ứng dụng rồi thử lại.');return;}
   const photo=await ImagePicker.launchCameraAsync({mediaTypes:['images'],quality:1,allowsEditing:false,exif:false});
   if(photo.canceled||!photo.assets.length)return;
   uri=photo.assets[0].uri;
   const lines=await extractTextFromImage(uri);
   const data=receiptOcrToQuickEntry(lines.join('\n'));
   if(!data){Alert.alert('Không đọc được hóa đơn','Chụp rõ hơn hoặc nhập tay tên món và giá tiền.');return;}
   setRaw(old=>old.trim()?old.trim()+'\n'+data:data);
   Alert.alert('Quét thành công','Đã lấy tên món và giá tiền. Kiểm tra lại trước khi lưu. Ảnh chụp không tải lên Supabase.');
  }catch(e){showError(e);}
  finally{
   if(uri){try{const file=new File(uri);if(file.exists)file.delete();}catch{/* best effort OS cache cleanup */}}
   setScanning(false);
  }
 };
 const save=()=>void run(async()=>{
  await soloSaveBill(client,{groupId,payerId:payer,participants,raw,date,shop,note,id:billId||undefined});
  setBillId(null);setPage(0);setTab('bills');
  await refresh(groupId,0);
 },'Đã lưu hóa đơn và tính lại công nợ.');
 const seePeriod=async()=>{
  validateDateRange(start,end);
  const [opening,ending]=await Promise.all([
   soloBalances(client,groupId,dateBefore(start)),soloBalances(client,groupId,end)
  ]);
  setPreview({from:start,to:end,opening,ending});
 };
 const previewStart=new Map(preview?.opening.map(b=>[b.member_id,Number(b.balance_vnd)])||[]);
 const previewEnd=new Map(preview?.ending.map(b=>[b.member_id,Number(b.balance_vnd)])||[]);
 const close=()=>Alert.alert('Chốt công nợ?',
  'Khóa hóa đơn, thanh toán trước ngày '+dateVN(end)+'. Nợ còn thiếu vẫn chuyển kỳ sau.',[
  {text:'Hủy',style:'cancel'},
  {text:'Chốt kỳ',onPress:()=>void run(async()=>{await soloClose(client,groupId,start,end);await refresh(groupId);await seePeriod();},'Đã chốt kỳ '+dateVN(start)+' → '+dateVN(end))}
 ]);
 const heading=(s:string)=><Text style={styles.heading}>{s}</Text>;
 const line=(label:string,value:string,col?:'negative'|'positive')=><View style={styles.line}><Text style={styles.lineLabel}>{label}</Text>
  <Text style={[styles.lineMoney,col==='negative'&&{color:RED},col==='positive'&&{color:GREEN}]}>{value}</Text></View>;
 const selectMember=(label:string,value:string,change:(v:string)=>void,ids:SoloMember[])=><View style={{marginBottom:8}}>
  <Text style={styles.label}>{label}</Text><View style={styles.chips}>{ids.map(m=><Choice key={m.id} label={m.name}
  selected={value===m.id} onPress={()=>change(m.id)}/>)}</View></View>;
 const tabs:[Tab,string][]=[['home','⌂ Tổng quan'],['bills','▤ Hóa đơn'],['new','＋ Thêm'],['debt','⇄ Công nợ'],['groups','♧ Nhóm']];
 const groupRequired=()=>!groupId?<Card><Text>Chưa có nhóm. Hãy tạo nhóm và đặt tên thành viên, không cần ai đăng ký tài khoản.</Text>
  <Button onPress={()=>setTab('groups')}>Tạo nhóm</Button></Card>:null;
 const content=():React.ReactNode=>{
  if(!loaded)return <View style={styles.center}><ActivityIndicator color={GREEN}/><Text>Đang tải dữ liệu…</Text></View>;
  if(tab==='groups')return <>
   <Card>{heading('Nhóm của mày')}
    <Entry label="Tên nhóm mới" value={nameGroup} change={setNameGroup} placeholder="Gia đình, nhà trọ..."/>
    <Button disabled={busy||!nameGroup.trim()} onPress={()=>void run(async()=>{
     const id=await soloCreateGroup(client,nameGroup);setNameGroup('');await refreshGroups();selectGroup(id);
    },'Đã tạo nhóm.')}>＋ Tạo nhóm</Button>
    {groups.map(g=><View key={g.id} style={styles.line}><Pressable style={{flex:1}} onPress={()=>selectGroup(g.id)}>
      <Text style={styles.strong}>{g.name}{g.id===groupId?' · Đang chọn':''}</Text></Pressable>
      <Pressable onPress={()=>selectGroup(g.id)}><Text style={styles.link}>Mở</Text></Pressable>
      <Pressable onPress={()=>Alert.alert('Ẩn nhóm?','Nhóm '+g.name+' sẽ không hiện trong danh sách; dữ liệu được giữ an toàn.',[
       {text:'Hủy'},{text:'Ẩn nhóm',style:'destructive',onPress:()=>void run(async()=>{await soloDeleteGroup(client,g.id);await refreshGroups();},'Đã ẩn nhóm.')}
      ])}><Text style={[styles.link,{color:RED}]}>　Xóa</Text></Pressable>
    </View>)}
   </Card>
   {groupId&&<Card>{heading('Tự tạo tên thành viên')}
    <Text style={styles.hint}>Không phải tạo tài khoản, số điện thoại hay gửi lời mời.</Text>
    <Entry label={renaming?'Đổi tên thành viên':'Tên thành viên mới'} value={nameMember}
     change={setNameMember} placeholder="Bố, Mẹ, Anh Hùng..."/>
    <View style={styles.two}><Button disabled={busy||!nameMember.trim()} onPress={()=>void run(async()=>{
     if(renaming)await soloRenameMember(client,renaming,nameMember);
     else await soloAddMember(client,groupId,nameMember);
     setNameMember('');setRenaming(null);await refresh(groupId);
    },renaming?'Đã đổi tên.':'Đã thêm người.')}>{renaming?'Lưu tên mới':'＋ Thêm người'}</Button>
     {renaming&&<Button secondary onPress={()=>{setRenaming(null);setNameMember('');}}>Hủy sửa</Button>}</View>
    {members.map(m=><View style={styles.line} key={m.id}><Text style={styles.lineLabel}>{m.name}</Text>
     <Pressable onPress={()=>{setRenaming(m.id);setNameMember(m.name);}}><Text style={styles.link}>Đổi tên</Text></Pressable></View>)}
   </Card>}
   {groupId&&<BankAccountsPanel key={groupId} client={client} groupId={groupId} members={members}/>}
  </>;
  if(!groupId)return groupRequired();
  if(tab==='home')return <>
   <View style={styles.hero}><Text style={styles.heroCaption}>Tổng nợ chưa thanh toán · mọi kỳ</Text>
    <Text style={styles.heroMoney}>{money(totals.debt)}</Text>
    <Text style={styles.heroCaption}>{debtors.length} người còn nợ · {creditors.length} người cần nhận</Text></View>
   <View style={styles.two}><Button onPress={newBill}>＋ Thêm đơn</Button><Button secondary onPress={()=>setTab('debt')}>Thanh toán</Button></View>
   {heading('Công nợ từng người')}
   <Card>{members.map(m=>line(m.name,
    (bmap.get(m.id)||0)<0?'Cần trả '+money(-(bmap.get(m.id)||0)):'Được nhận '+money(bmap.get(m.id)||0),
    (bmap.get(m.id)||0)<0?'negative':'positive'))}
    {!members.length&&<Text style={styles.hint}>Hãy thêm thành viên trong phần Nhóm.</Text>}
   </Card>
   {heading('Hóa đơn gần đây')}
   {bills.slice(0,6).map(b=><Pressable key={b.id} onPress={()=>{setExpanded(b.id);setTab('bills')}}><Card>
    {line(b.shop||'Đi chợ',money(Number(b.total_vnd)))}<Text style={styles.hint}>{dateVN(b.purchased_at)} · {names(b.payer_id)} ứng tiền</Text>
   </Card></Pressable>)}
  </>;
  if(tab==='bills')return <>
   <Card>{heading('Lọc hóa đơn theo khoảng ngày')}
    <Entry label="Từ ngày (DD/MM/YYYY)" value={dateVN(filterFrom)} change={v=>setFilterFrom(dateISO(v))} placeholder="01/12/2026"/>
    <Entry label="Đến ngày (DD/MM/YYYY)" value={dateVN(filterTo)} change={v=>setFilterTo(dateISO(v))} placeholder="31/12/2026"/>
    <View style={styles.two}><Button secondary onPress={()=>{
     try{if(filterFrom&&filterTo)validateDateRange(filterFrom,filterTo);
      if(filterFrom&&!validDate(filterFrom)||filterTo&&!validDate(filterTo))throw Error('Ngày không hợp lệ');
      setPage(0);setQueryFrom(filterFrom);setQueryTo(filterTo);}
     catch(e){showError(e);}
    }}>Lọc ngày</Button>
    <Button secondary onPress={()=>{setPage(0);setFilterFrom('');setFilterTo('');setQueryFrom('');setQueryTo('');}}>Tất cả</Button></View>
   </Card>
   <View style={styles.two}><Button onPress={newBill}>＋ Thêm đơn</Button><Button secondary onPress={()=>void run(()=>refresh(groupId))}>↻ Tải lại</Button></View>
   {heading('Hóa đơn · Trang '+(page+1))}
   {bills.map(b=><Card key={b.id}><Pressable onPress={()=>setExpanded(v=>v===b.id?null:b.id)}>
    {line(b.shop||'Đi chợ',money(Number(b.total_vnd)))}
    <Text style={styles.hint}>{dateVN(b.purchased_at)} · {names(b.payer_id)} ứng · {b.solo_bill_shares.map(x=>names(x.member_id)).join(', ')}</Text>
   </Pressable>
   {expanded===b.id&&<>
    {b.solo_bill_items.map(i=><View key={i.id}>{line(i.name+' × '+i.quantity,money(i.quantity*Number(i.unit_price_vnd)))}</View>)}
    {b.solo_bill_shares.map(x=><View key={x.member_id}>{line('Chia '+names(x.member_id),money(x.amount_vnd))}</View>)}
    {!!b.note&&<Text style={styles.hint}>{b.note}</Text>}
    <View style={styles.two}><Button secondary onPress={()=>editBill(b)}>Sửa</Button>
     <Button danger onPress={()=>Alert.alert('Xóa hóa đơn?','Đơn sẽ được ẩn khỏi sổ, công nợ sẽ tính lại.',[
      {text:'Hủy'},{text:'Xóa',style:'destructive',onPress:()=>void run(async()=>{await soloDeleteBill(client,b.id);setExpanded(null);await refresh(groupId);},'Đã xóa.')}
     ])}>Xóa</Button></View>
   </>}
   </Card>)}
   {!bills.length&&<Card><Text style={styles.hint}>Không có hóa đơn trong khoảng thời gian này.</Text></Card>}
   <View style={styles.two}><Button secondary disabled={page===0} onPress={()=>setPage(p=>Math.max(0,p-1))}>← Trước</Button>
    <Button secondary disabled={!hasMore} onPress={()=>setPage(p=>p+1)}>Sau →</Button></View>
   <Text style={styles.hint}>{SOLO_PAGE_SIZE} hóa đơn/trang; công nợ vẫn tính toàn bộ lịch sử.</Text>
  </>;
  if(tab==='new')return <>
   <Card>{heading(billId?'Sửa hóa đơn':'Thêm hóa đơn')}
    <Entry label="Ngày mua DD/MM/YYYY" value={dateVN(date)} change={v=>setDate(dateISO(v))} placeholder="31/12/2026"/>
    <Entry label="Cửa hàng" value={shop} change={setShop} placeholder="Chợ buổi sáng"/>
    {selectMember('Ai ứng tiền?',payer,setPayer,members)}
    <Entry label="Nhập các món, mỗi dòng một món" value={raw} change={setRaw}
     multiline placeholder={'35k trứng\n25k rau\nThịt 120k'}/>
    <Button secondary disabled={busy||scanning} onPress={()=>void scan()}>{scanning?'Đang đọc chữ…':'📷 Chụp hóa đơn (không lưu ảnh)'}</Button>
    <Text style={styles.hint}>Camera chỉ dùng khi bấm nút. Nhận dạng ngay trên thiết bị, cố xóa ảnh khỏi bộ nhớ tạm sau khi quét.</Text>
    <Entry label="Ghi chú" value={note} change={setNote}/>
    <Text style={styles.label}>Ai chịu tiền?</Text>
    <View style={styles.chips}>{members.map(m=><Choice key={m.id} label={m.name}
     selected={participants.includes(m.id)} onPress={()=>setParticipants(a=>a.includes(m.id)?a.filter(x=>x!==m.id):[...a,m.id])}/>)}</View>
   </Card>
   <Card>{heading('Kiểm tra số tiền')}
    {parsed.map((item,i)=><View key={i}>{line(item.name||'Chưa rõ món',item.amount===null?'Thiếu giá':money(item.amount))}</View>)}
    {line('TỔNG',money(amountTotal))}
    <Button disabled={busy||!payer||!participants.length||!parsed.length||parsed.some(x=>x.amount===null)} onPress={save}>
     {billId?'Lưu sửa hóa đơn':'Lưu hóa đơn'}</Button>
    <Button secondary onPress={()=>setTab('bills')}>Quay lại</Button>
   </Card>
  </>;
  if(tab==='debt')return <>
   <View style={styles.hero}><Text style={styles.heroCaption}>Tổng nợ đang còn · cộng dồn các kỳ</Text>
    <Text style={styles.heroMoney}>{money(totals.debt)}</Text></View>
   <Card>{heading('Công nợ từng thành viên')}
    {members.map(m=>line(m.name,(bmap.get(m.id)||0)<0?'−'+money(-(bmap.get(m.id)||0)):'+'+money(bmap.get(m.id)||0),
     (bmap.get(m.id)||0)<0?'negative':'positive'))}
    <Text style={styles.hint}>Âm: còn nợ; dương: cần được nhận. Trả thiếu sẽ không mất nợ.</Text>
   </Card>
   <PaymentPanel key={groupId} client={client} groupId={groupId} members={members} balances={balances} refresh={()=>refresh(groupId)} openAccounts={()=>setTab('groups')}/>
   <Card>{heading('Công nợ theo kỳ lương tùy chọn')}
    <Entry label="Bắt đầu DD/MM/YYYY" value={dateVN(start)} change={v=>setStart(dateISO(v))}/>
    <Entry label="Kết thúc DD/MM/YYYY" value={dateVN(end)} change={v=>setEnd(dateISO(v))}/>
    <Button secondary onPress={()=>void run(seePeriod)}>Xem công nợ khoảng ngày</Button>
    {preview&&<>
     <Text style={styles.hint}>Kỳ {dateVN(preview.from)} → {dateVN(preview.to)}</Text>
     {members.map(m=>{const opening=previewStart.get(m.id)||0;const ending=previewEnd.get(m.id)||0;
      return <View key={m.id} style={styles.periodRow}><Text style={styles.strong}>{m.name}</Text>
       <Text style={styles.hint}>Đầu kỳ: {money(opening)} | Phát sinh: {money(ending-opening)}</Text>
       <Text style={styles.lineMoney}>Cuối kỳ: {money(ending)}</Text></View>;
     })}
    </>}
    <Button danger disabled={busy} onPress={close}>Chốt kỳ đã chọn</Button>
    <Text style={styles.hint}>Sau khi chốt sẽ khóa sửa/xóa dữ liệu trước ngày chốt; công nợ chưa trả vẫn giữ nguyên.</Text>
    {heading('Các kỳ đã chốt')}
    {periods.map(p=><Pressable key={p.id} style={styles.line} onPress={()=>void run(async()=>{
     setStart(p.start_date);setEnd(p.end_date);
     const [opening,ending]=await Promise.all([
      soloBalances(client,groupId,dateBefore(p.start_date)),soloBalances(client,groupId,p.end_date)
     ]);
     setPreview({from:p.start_date,to:p.end_date,opening,ending});
    })}><Text style={styles.link}>{dateVN(p.start_date)} → {dateVN(p.end_date)}　Xem</Text></Pressable>)}
   </Card>
   <Card>{heading('Chi tiết chi tiêu trong kỳ')}
    <Text style={styles.hint}>{dateVN(start)} – {dateVN(end)}</Text>
 <Text style={styles.strong}>Người chi</Text><View style={styles.chips}><Button secondary={!!periodPayer} onPress={()=>{setPeriodPage(0);setPeriodPayer('');}}>Tất cả</Button>{members.map(m=><Button key={m.id} secondary={periodPayer!==m.id} onPress={()=>{setPeriodPage(0);setPeriodPayer(m.id);}}>{m.name}</Button>)}</View>
    {periodLoading?<ActivityIndicator color={GREEN}/>:periodError?<Text style={{color:RED}}>{periodError}</Text>:<>
     <Text style={styles.strong}>Tổng đã chi: {money(periodTotals.total)} · {periodTotals.count} hóa đơn</Text>
 <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={true}>
      <View style={{minWidth:650}}>
       <View style={{flexDirection:'row',backgroundColor:'#e8f3eb',padding:9}}>
        {['Ngày chi','Người chi','Số tiền (nội dung)','Nhận chia'].map((t,i)=><Text key={t} style={{width:[110,115,235,170][i],fontWeight:'700',color:INK}}>{t}</Text>)}
       </View>
       {[...periodBills].reverse().map(b=><View key={b.id} style={{flexDirection:'row',padding:9,borderBottomWidth:1,borderColor:'#e4ece5'}}>
        <Text style={{width:110,color:INK}}>{dateVN(b.purchased_at)}</Text><Text style={{width:115,color:INK}}>{names(b.payer_id)}</Text>
        <View style={{width:235,paddingRight:10}}><Text style={styles.strong}>{money(b.total_vnd)}</Text><Text style={styles.hint}>({b.solo_bill_items.map(i=>i.name).join(', ')})</Text></View>
        <Text style={{width:170,color:INK}}>{b.solo_bill_shares.map(x=>names(x.member_id)).join(', ')}</Text>
       </View>)}
      </View>
     </ScrollView>
     <Text style={styles.strong}>Tổng trang: {money(periodBills.reduce((n,b)=>n+Number(b.total_vnd),0))}</Text>
     {!periodBills.length&&<Text style={styles.hint}>Không có hóa đơn trong kỳ.</Text>}
     <View style={styles.two}><Button secondary disabled={!periodPage} onPress={()=>setPeriodPage(p=>p-1)}>Trang trước</Button><Button secondary disabled={!periodMore} onPress={()=>setPeriodPage(p=>p+1)}>Trang sau</Button></View><Text style={styles.hint}>Trang {periodPage+1}</Text>
    </>}
   </Card>
   <Card>{heading('Lịch sử thanh toán')}
    {payments.slice(0,100).map(p=><View key={p.id} style={styles.periodRow}>
     {line(names(p.sender_id)+' → '+names(p.receiver_id),money(p.amount_vnd))}
     <Text style={styles.hint}>{dateVN(p.paid_on)} · {p.method==='bank'?'Chuyển khoản':'Tiền mặt'} {p.note}</Text>
    </View>)}
    {!payments.length&&<Text style={styles.hint}>Chưa có khoản thanh toán.</Text>}
   </Card>
  </>;
  return null;
 };
 return <View style={[styles.screen,{paddingTop:Platform.OS==='android'?(StatusBar.currentHeight||25):25}]}>
  <View style={styles.header}><View style={{flex:1}}><Text style={styles.brand}>🛒 Sổ Chợ Chung</Text>
   <Text style={styles.hint}>{identity.email||'Tài khoản'} · {active?.name||'Chưa có nhóm'}</Text></View>
   <Pressable onPress={()=>void run(identity.signOut)}><Text style={styles.link}>Thoát</Text></Pressable></View>
  {groups.length>1&&<ScrollView horizontal style={styles.groupBar} contentContainerStyle={styles.chips}>
   {groups.map(g=><Choice key={g.id} label={g.name} selected={g.id===groupId} onPress={()=>selectGroup(g.id)}/>)}</ScrollView>}
  <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}>
   <ScrollView keyboardShouldPersistTaps="handled"
    contentContainerStyle={[styles.content,{maxWidth:Math.min(width-18,760)}]}>{content()}</ScrollView>
  </KeyboardAvoidingView>
  <View style={styles.bottom}>{tabs.map(([id,label])=><Pressable key={id} accessibilityRole="tab"
   accessibilityState={{selected:id===tab}} style={[styles.navButton,id===tab&&styles.navSelected]}
   onPress={()=>id==='new'?newBill():setTab(id)}><Text style={[styles.navText,id===tab&&{color:GREEN}]}>{label}</Text></Pressable>)}</View>
 </View>;
}
const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:BG},
 header:{backgroundColor:'#fff',paddingHorizontal:15,paddingVertical:11,flexDirection:'row',alignItems:'center',
  borderBottomWidth:1,borderBottomColor:'#e3ebe5'},
 brand:{fontSize:18,fontWeight:'900',color:GREEN},
 hint:{fontSize:12,color:MUTED,lineHeight:19,marginTop:6},
 strong:{fontWeight:'800',color:INK,fontSize:13},
 link:{fontSize:12,color:GREEN,fontWeight:'800',paddingHorizontal:6,paddingVertical:10},
 groupBar:{maxHeight:55,backgroundColor:'#fff'},
 content:{paddingHorizontal:14,paddingVertical:18,paddingBottom:60,alignSelf:'center',width:'100%'},
 center:{padding:40,alignItems:'center',gap:12},
 hero:{backgroundColor:GREEN,borderRadius:18,padding:21,marginBottom:18},
 heroCaption:{fontSize:12,color:'#d8f1e0'},
 heroMoney:{fontSize:31,fontWeight:'900',color:'#fff',marginVertical:12},
 card:{backgroundColor:'#fff',borderWidth:1,borderColor:'#dce9df',padding:16,borderRadius:14,marginBottom:13},
 heading:{fontSize:16,fontWeight:'900',color:INK,marginBottom:15},
 label:{fontSize:13,fontWeight:'700',color:INK,marginBottom:6},
 input:{borderWidth:1,borderColor:'#d1e1d5',borderRadius:10,paddingHorizontal:12,paddingVertical:11,
  minHeight:46,fontSize:15,color:INK,backgroundColor:'#fff'},
 button:{minHeight:44,paddingHorizontal:12,paddingVertical:11,marginVertical:5,backgroundColor:GREEN,
  alignItems:'center',justifyContent:'center',borderRadius:11,flexGrow:1,flexShrink:1},
 secondary:{backgroundColor:'#e6f2e8'},danger:{backgroundColor:'#fff0ed'},
 buttonText:{color:'#fff',fontWeight:'800',fontSize:13,textAlign:'center'},
 chips:{flexDirection:'row',flexWrap:'wrap',gap:6,marginVertical:6},
 chip:{minHeight:38,backgroundColor:'#edf4ef',borderRadius:12,paddingHorizontal:12,paddingVertical:9,
  alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:'#d5e6da'},
 chipSelected:{backgroundColor:GREEN,borderColor:GREEN},
 chipText:{fontSize:12,color:GREEN,fontWeight:'700'},
 line:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:10,paddingVertical:12,
  borderBottomWidth:1,borderBottomColor:'#e8f0ea'},
 lineLabel:{fontSize:13,color:INK,flex:1},
 lineMoney:{fontWeight:'800',fontSize:13,color:INK,textAlign:'right'},
 periodRow:{borderBottomWidth:1,borderBottomColor:'#e7eee8',paddingVertical:12,gap:4},
 two:{flexDirection:'row',alignItems:'stretch',gap:8,marginTop:7,marginBottom:5},
 bottom:{flexDirection:'row',backgroundColor:'#fff',borderTopColor:'#e6eee7',borderTopWidth:1,
  paddingHorizontal:3,paddingTop:5,paddingBottom:Platform.OS==='ios'?20:7},
 navButton:{flex:1,minHeight:50,alignItems:'center',justifyContent:'center',padding:3},
 navSelected:{backgroundColor:'#e9f4ea',borderRadius:11},
 navText:{textAlign:'center',fontSize:10,fontWeight:'700',color:MUTED}
});
