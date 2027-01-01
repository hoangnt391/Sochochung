/** Compress receipts and QR photos in the browser before private Storage upload. */
export async function compressImage(file:File):Promise<ArrayBuffer>{
 if(!file.type.startsWith('image/'))throw new Error('Chỉ hỗ trợ ảnh hóa đơn hoặc mã QR.');
 if(file.size>30_000_000)throw new Error('Ảnh gốc quá lớn (trên 30 MB).');
 const photo=await createImageBitmap(file);
 try{
  for(const maxEdge of [1280,1024,800]){
   const ratio=Math.min(1,maxEdge/Math.max(photo.width,photo.height));
   const canvas=document.createElement('canvas');
   canvas.width=Math.max(1,Math.round(photo.width*ratio));
   canvas.height=Math.max(1,Math.round(photo.height*ratio));
   const ctx=canvas.getContext('2d');
   if(!ctx)throw new Error('Trình duyệt không hỗ trợ nén ảnh.');
   ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
   ctx.drawImage(photo,0,0,canvas.width,canvas.height);
   for(const quality of [.75,.6,.45]){
    const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
    if(blob&&blob.size<=1_400_000)return blob.arrayBuffer();
   }
  }
  throw new Error('Không thể nén ảnh đủ nhỏ. Hãy thử cắt bớt viền hoặc chọn ảnh khác.');
 }finally{photo.close();}
}
