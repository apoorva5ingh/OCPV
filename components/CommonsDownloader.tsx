'use client';
import {useState,type FormEvent} from 'react';
type Media={title:string;source:string;original:string;mime:string;size:number;license:string};
export function CommonsDownloader(){
  const [url,setUrl]=useState(''),[media,setMedia]=useState<Media|null>(null),[rights,setRights]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  async function submit(e:FormEvent){e.preventDefault();if(busy)return;setMedia(null);setError('');setRights(false);setBusy(true);
    try{const response=await fetch('/api/commons/info',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url}),signal:AbortSignal.timeout(20000)});const data=await response.json();if(!response.ok)throw new Error(data.error||'Unable to load media.');setMedia(data as Media);}
    catch(err){setError(err instanceof Error?err.message:'Unable to load media.');}finally{setBusy(false);}}
  return <section className="panel input-panel" style={{marginTop:'1.5rem',textAlign:'left'}} aria-labelledby="commons-heading">
    <p className="eyebrow">OPEN MEDIA / ALTERNATIVE SOURCE</p><h2 id="commons-heading">Download from Wikimedia Commons</h2>
    <p className="notice">Find freely licensed video and audio on <a href="https://commons.wikimedia.org/wiki/Category:Videos" target="_blank" rel="noopener noreferrer">Wikimedia Commons</a>. Copy a File: page link below. Original format is preserved; this is not a YouTube proxy.</p>
    <form onSubmit={submit}><label className="field-label" htmlFor="commons-url">Wikimedia Commons file link</label>
      <div className="input-row"><div className="input-wrap"><input id="commons-url" type="url" required value={url} disabled={busy} onChange={e=>{setUrl(e.target.value);setMedia(null);setRights(false);setError('');}} placeholder="https://commons.wikimedia.org/wiki/File:…"/></div><button className="primary" disabled={busy||!url}>{busy?'Checking…':'Find media'}</button></div>
    </form>
    {error&&<p className="message error" role="alert">{error}</p>}
    {media&&<div className="message"><h3>{media.title}</h3><p>{media.mime} · {(media.size/1048576).toFixed(2)} MB · {media.license}</p><p><a href={media.source} target="_blank" rel="noopener noreferrer">Review creator, attribution and license requirements</a></p>
      <label className="consent"><input type="checkbox" checked={rights} onChange={e=>setRights(e.target.checked)}/><span>I have reviewed the license and will follow its terms.</span></label>
      {rights&&<p>{media.size<=100*1024*1024&&<a className="primary" href={'/api/commons/download?'+new URLSearchParams({url,rights:'1'})} target="_blank" rel="noopener noreferrer">Download original file</a>} {' '}<a href={media.original} target="_blank" rel="noopener noreferrer">Open original on Wikimedia (save via browser)</a></p>}
    </div>}
  </section>;
}
