import jsQR from 'jsqr';
/** Decode an image entirely on-device; no upload or external service is involved. */
export async function decodeQrImage(file:File):Promise<string>{
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10*1024*1024)throw new Error('Choose a PNG, JPEG or WebP image under 10 MB.');
  const url=URL.createObjectURL(file);
  try{
    const image=new Image();image.src=url;await image.decode();
    if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>80_000_000)throw new Error('That image is too large to scan safely.');
    const ratio=Math.min(1,2048/Math.max(image.naturalWidth,image.naturalHeight));
    const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
    const context=canvas.getContext('2d',{willReadFrequently:true});if(!context)throw new Error('Image scanning is unavailable in this browser.');
    context.drawImage(image,0,0,canvas.width,canvas.height);const pixels=context.getImageData(0,0,canvas.width,canvas.height);
    const result=jsQR(pixels.data,pixels.width,pixels.height,{inversionAttempts:'attemptBoth'});
    if(!result?.data)throw new Error('No QR code found in that image. Try a clear, uncropped picture.');
    return result.data;
  }catch(error){if(error instanceof Error&&error.message)return Promise.reject(error);throw new Error('Could not read that image.');}
  finally{URL.revokeObjectURL(url);}
}
