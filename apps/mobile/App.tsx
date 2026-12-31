import React from 'react';
import {MobileAuthGate} from './Auth';
import SoloApp from './SoloApp';

// Owner-only ledger: named members are records, never Supabase Auth users.
// Keep a single authenticated owner across Web and Android.
export default function App(){
 return <MobileAuthGate>{identity=><SoloApp key={identity.userId} identity={identity}/>}</MobileAuthGate>;
}
