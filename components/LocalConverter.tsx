'use client';
import { useState, type FormEvent } from 'react';

export function LocalConverter() {
  const [file,setFile]=useState<File|null>(null);
  const [bitrate,setBitrate]=useState('192');
  const [rights,setRights]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [failed,setFailed]=useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setFailed(false); setMessage('');
    if (!file || !rights || file.size > 20*1024*1024 || !file.size) {
      setFailed(true); setMessage('Choose an MP4 or WAV file of 20 MB or less and confirm permission.'); return;
    }
    setBusy(true); setMessage('Uploading and converting your file…');
    try {
      const response = await fetch('/api/convert?' + new URLSearchParams({rights:'1',bitrate}), {method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file,signal:AbortSignal.timeout(180000)});
      if (!response.ok) {const data=await response.json().catch(()=>({}));throw new Error(data.error || 'Conversion failed.');}
      const blob=await response.blob();
      if (!blob.size || !blob.type.startsWith('audio/mpeg')) throw new Error('No valid MP3 was returned.');
      const href=URL.createObjectURL(blob);
      const a=document.createElement('a'); a.href=href; a.download='OCPV-converted.mp3'; document.body.appendChild(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(href),60000);
      setMessage('MP3 ready. Check your browser downloads.');
    } catch (err) {setFailed(true);setMessage(err instanceof Error ? err.message : 'Conversion failed.');}
    finally {setBusy(false);}
  }
  return <section className="panel input-panel" style={{marginTop:'1.5rem',textAlign:'left'}} aria-labelledby="local-converter">
    <p className="eyebrow">INDEPENDENT OF YOUTUBE</p>
    <h2 id="local-converter">Convert a file to MP3</h2>
    <p className="notice">YouTube links may be temporarily unavailable. Convert your own MP4 or WAV file instead (20 MB, ten minutes maximum). For your own YouTube uploads, use <a href="https://studio.youtube.com/" target="_blank" rel="noopener noreferrer">YouTube Studio</a> to obtain the file first.</p>
    <form onSubmit={submit}>
      <label className="field-label" htmlFor="local-file">Choose a media file</label>
      <input id="local-file" type="file" accept=".mp4,.m4a,.wav,video/mp4,audio/mp4,audio/wav" disabled={busy} onChange={e=>setFile(e.target.files?.[0]??null)} style={{maxWidth:'100%',marginBottom:'1rem'}}/>
      <label className="field-label" htmlFor="local-bitrate">MP3 quality</label>
      <select id="local-bitrate" value={bitrate} disabled={busy} onChange={e=>setBitrate(e.target.value)} style={{colorScheme:'dark',padding:'0.65rem',marginBottom:'0.8rem'}}><option value="128">128 kbps</option><option value="192">192 kbps</option><option value="320">320 kbps</option></select>
      <label className="consent"><input type="checkbox" checked={rights} disabled={busy} onChange={e=>setRights(e.target.checked)}/><span>I have permission to upload and convert this file.</span></label>
      <button type="submit" className="primary" disabled={busy||!rights||!file} style={{marginTop:'1rem'}}>{busy?'Converting…':'Convert and download MP3'}</button>
      {message&&<p className={failed?'message error':'message'} role={failed?'alert':'status'}>{message}</p>}
    </form>
  </section>;
}
