import {createClient} from '@supabase/supabase-js';

// Only public client credentials belong in NEXT_PUBLIC_* env vars.
// Never put SUPABASE_SERVICE_ROLE_KEY here.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
export const isAuthConfigured = /^https:\/\//.test(url) && Boolean(key);
export const authClient = isAuthConfigured
  ? createClient(url,key,{
      auth:{
        persistSession:true,
        autoRefreshToken:true,
        detectSessionInUrl:true,
        storageKey:'sochochung.auth.web',
        flowType:'implicit'
      }
    })
  : null;
