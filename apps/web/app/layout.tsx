import type { Metadata } from 'next';
import './globals.css';
import { AuthGate } from './components/AuthGate';
export const metadata: Metadata={title:'Sổ Chợ Chung · Bản kiểm thử',description:'Ghi chép đi chợ, chia bill và quản lý công nợ nhóm'};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="vi"><body><AuthGate>{children}</AuthGate></body></html>}
