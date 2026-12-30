import 'react-native-url-polyfill/auto';
import * as SecureStore from 'expo-secure-store';
import {createClient} from '@supabase/supabase-js';

// Public keys only. Keep service_role and secret keys out of the app bundle.
const url=process.env.EXPO_PUBLIC_SUPABASE_URL??'';
const key=process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY??process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY??'';
export const mobileAuthConfigured=/^https:\/\//.test(url)&&!url.includes('YOUR_PROJECT')&&Boolean(key);
export const mobileAuth=mobileAuthConfigured
 ?createClient(url,key,{
   auth:{
     storage:{
       getItem:(key:string)=>SecureStore.getItemAsync(key),
       setItem:(key:string,value:string)=>SecureStore.setItemAsync(key,value),
       removeItem:(key:string)=>SecureStore.deleteItemAsync(key)
     },
     persistSession:true,
     autoRefreshToken:true,
     detectSessionInUrl:false,
     storageKey:'sochochung.auth.mobile'
   }
 })
 :null;
