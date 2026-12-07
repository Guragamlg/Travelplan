'use client';
import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
export function CameraScanner({onResult,onCancel}:{onResult:(value:string)=>void;onCancel:()=>void}) {
  const video=useRef<HTMLVideoElement>(null); const callback=useRef(onResult); callback.current=onResult; const [error,setError]=useState('');
  useEffect(()=>{
    let stopped=false, frame=0; let stream:MediaStream|null=null;
    const canvas=document.createElement('canvas'); const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const scan=()=>{if(stopped)return;const node=video.current;if(node && ctx && node.readyState>=2 && node.videoWidth){canvas.width=node.videoWidth;canvas.height=node.videoHeight;ctx.drawImage(node,0,0,canvas.width,canvas.height);const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);const found=jsQR(pixels.data,pixels.width,pixels.height,{inversionAttempts:'dontInvert'});if(found){stopped=true;stream?.getTracks().forEach(track=>track.stop());callback.current(found.data);return;}}frame=requestAnimationFrame(scan);};
    if(!navigator.mediaDevices?.getUserMedia){setError('Camera access requires a supported browser and HTTPS. Paste a code instead.');return;}
    navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false}).then(media=>{if(stopped){media.getTracks().forEach(track=>track.stop());return;}stream=media;if(video.current){video.current.srcObject=media;void video.current.play().then(()=>{frame=requestAnimationFrame(scan);}).catch(()=>setError('Could not start the camera preview.'));}}).catch(()=>setError('Camera access was blocked or unavailable. You can paste a code instead.'));
    return()=>{stopped=true;cancelAnimationFrame(frame);stream?.getTracks().forEach(track=>track.stop());};
  },[]);
  return <div className="scanner"><video ref={video} playsInline muted aria-label="Camera QR scanner"/>{error?<p className="form-help">{error}</p>:<p>Point the camera at the other phone’s QR code.</p>}<button className="btn btn-outline" onClick={onCancel}>Close camera</button></div>;
}
