/** Live smoke test: verify the Supabase project has the required database tables.
 * Runs as anonymous client only; never uses privileged credentials or modifies data.
 * Missing tables (PostgREST PGRST205) and accidentally public financial rows fail CI.
 */
import {readFileSync} from 'node:fs';

const example = readFileSync(new URL('../apps/web/.env.example',import.meta.url),'utf8');
const readKey = name => (process.env[name] || example.match(new RegExp('^'+name+'=(.+)$','m'))?.[1]?.trim() || '');
const base = readKey('NEXT_PUBLIC_SUPABASE_URL').replace(/\/$/,'');
const apiKey = readKey('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(base) || !apiKey.startsWith('sb_publishable_')) {
 console.error('Invalid Supabase public URL or publishable key.');process.exit(1);
}
const tables=['profiles','friend_requests','friendships','groups','group_members',
 'group_invites','group_period_closures','bills','bill_items','bill_shares','payments','bank_qrs','audit_events',
 'solo_groups','solo_members','solo_bills','solo_bill_items','solo_bill_shares','solo_payments','solo_periods','solo_bank_accounts','solo_payment_bills'];
const fail=[];
let ok=0;
for(const table of tables){
 try{
  const res=await fetch(base+'/rest/v1/'+table+'?select=*&limit=1',{
   headers:{apikey:apiKey,Accept:'application/json'},
   signal:AbortSignal.timeout(12000)
  });
  const bodyText=await res.text();
  let body=null;try{body=JSON.parse(bodyText)}catch{}
  const code=body?.code??'';
  const message=String(body?.message??'');
  let healthy=false;
  if(res.status===200||res.status===206){
   // No unauthenticated financial, profile or social records must leak via public API.
   healthy=Array.isArray(body)&&body.length===0;
  }else if(res.status===401||res.status===403){
   healthy=code==='42501'||/permission denied|JWT required|not authorized/i.test(message);
  }
  if(!healthy){
   fail.push(table+' HTTP '+res.status+' '+code+' '+message.slice(0,180));
   console.error('FAIL '+table+': HTTP '+res.status+', code='+code+', '+message.slice(0,180));
  }else{ok++;console.log('PASS '+table+' HTTP '+res.status+' (not publicly readable)')}
 }catch(err){fail.push(table+' '+String(err));console.error('FAIL '+table+' '+String(err))}
}
console.log('Supabase live smoke test: '+ok+'/'+tables.length+' tables verified.');
if(fail.length)process.exitCode=1;
