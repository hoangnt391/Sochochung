import qrcode from 'qrcode-generator';
import {vietQr} from './payment.ts';
export function qrMatrix(bin:string,account:string,amount?:number,content=''){
 const qr=qrcode(0,'M');qr.addData(vietQr(bin,account,amount,content),'Byte');qr.make();
 const n=qr.getModuleCount();
 return Array.from({length:n},(_,y)=>Array.from({length:n},(_,x)=>qr.isDark(y,x)));
}
export function qrPath(matrix:boolean[][]){
 let path='';matrix.forEach((row,y)=>row.forEach((black,x)=>{if(black)path+='M'+(x+4)+' '+(y+4)+'h1v1h-1z';}));
 return path;
}
