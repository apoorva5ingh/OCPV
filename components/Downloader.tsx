'use client';
import { useState, useRef, type FormEvent } from 'react';
import { parseYouTube } from '../lib/youtube';
import type { Format, MediaInfo } from '../lib/media';
const duration = (n: number) => { const s = Math.floor(n); return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].filter((_, i) => i !== 0 || s >= 3600).map((v, i) => i ? String(v).padStart(2, '0') : String(v)).join(':'); };
type FileHandle = { createWritable: () => Promise<WritableStream<Uint8Array>> };
type Picker = (options: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileHandle>;
export function Downloader() {
  const [url, setUrl] = useState(''); const [rights, setRights] = useState(false);
  const [loading, setLoading] = useState(false); const [error, setError] = useState('');
  const [info, setInfo] = useState<MediaInfo | null>(null); const [resolved, setResolved] = useState('');
  const [status, setStatus] = useState(''); const [working, setWorking] = useState(false); const [progress, setProgress] = useState<number | null>(null);
  const officialLink = parseYouTube(url);
  const input = useRef<HTMLInputElement>(null); const abort = useRef<AbortController | null>(null);
  function change(value: string) { setUrl(value); setInfo(null); setResolved(''); setError(''); setStatus(''); }
  async function paste() { try { const text = await navigator.clipboard.readText(); change(text.trim()); input.current?.focus(); } catch { setError('Clipboard access is unavailable. Paste the link manually using Ctrl+V or your phone’s paste menu.'); input.current?.focus(); } }
  async function submit(event: FormEvent) {
    event.preventDefault(); if (loading || working) return;
    const link = parseYouTube(url); setError(''); setInfo(null); setStatus('');
    if (!link) { setError('Enter a valid YouTube video link, such as youtube.com/watch?v=… with https://.'); input.current?.focus(); return; }
    if (!rights) { setError('Please confirm that you have the right to download this content.'); return; }
    setLoading(true);
    const controller = new AbortController(); abort.current = controller;
    try {
      const response = await fetch('/api/info', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: link.url, rights }), signal: controller.signal });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Could not retrieve video information.');
      setInfo(data as MediaInfo); setResolved(link.url);
    } catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Network error. Please try again.'); }
    finally { setLoading(false); abort.current = null; }
  }
  async function download(format: Format) {
    if (!info || !rights || working) return;
    const href = '/api/download?' + new URLSearchParams({ url: resolved, format: format.id, rights: '1' });
    setError(''); setProgress(null);
    const picker = (window as unknown as { showSaveFilePicker?: Picker }).showSaveFilePicker;
    // Native browser downloads avoid buffering multi-gigabyte files in JavaScript.
    if (!picker) {
      const link = document.createElement('a'); link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer'; document.body.append(link); link.click(); link.remove();
      setStatus('Preparing your file in a new tab. Your browser will show download progress when it is ready, or display an error if preparation fails.'); return;
    }
    setWorking(true); setStatus('Choose where to save your file.');
    const controller = new AbortController(); abort.current = controller;
    try {
      const mime = format.kind === 'audio' ? 'audio/mpeg' : 'video/mp4';
      const filename = (info.title.replace(/[^a-zA-Z0-9 _-]/g, '').slice(0, 100).trim() || 'OCPV media') + '.' + format.extension;
      const handle = await picker.call(window, { suggestedName: filename, types: [{ description: format.extension.toUpperCase(), accept: { [mime]: ['.' + format.extension] } }] });
      if (controller.signal.aborted) return;
      setStatus('Preparing media. High resolutions may take several minutes.');
      const response = await fetch(href, { signal: controller.signal });
      if (!response.ok) { const data = await response.json().catch(() => ({})); throw new Error(data.error || 'Download failed.'); }
      if (!response.body) throw new Error('Streaming is not supported by this browser.');
      const length = Number(response.headers.get('Content-Length')); let received = 0;
      const writable = await handle.createWritable();
      setStatus('Downloading to your device…');
      const meter = new TransformStream<Uint8Array, Uint8Array>({ transform(chunk, stream) { received += chunk.byteLength; if (length > 0) setProgress(Math.min(100, Math.floor(received / length * 100))); stream.enqueue(chunk); } });
      await response.body.pipeThrough(meter).pipeTo(writable, { signal: controller.signal });
      setStatus('Download saved successfully.'); setProgress(100);
    } catch (e) { if (controller.signal.aborted || (e instanceof DOMException && e.name === 'AbortError')) setStatus('Download cancelled.'); else { setError(e instanceof Error ? e.message : 'Download failed.'); setStatus(''); } }
    finally { controller.abort(); abort.current = null; setWorking(false); }
  }
  return <div className="download-area">
    <form onSubmit={submit} className="panel input-panel" noValidate>
      <label htmlFor="video-url" className="field-label">YouTube video link</label>
      <div className="input-row"><div className="input-wrap"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7 0l4-4a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-4 4a5 5 0 0 0 7 7l2-2"/></svg><input ref={input} id="video-url" value={url} onChange={e => change(e.target.value)} placeholder="https://www.youtube.com/watch?v=…" autoComplete="off" spellCheck={false} inputMode="url" type="url" disabled={loading || working} aria-describedby="rights-notice" aria-invalid={!!error && !info}/><button className="paste" type="button" onClick={paste} disabled={loading || working}>Paste</button></div><button className="primary" type="submit" disabled={loading || working}>{loading ? 'Checking link…' : 'Get Download Options'}<span aria-hidden="true">→</span></button></div>
      <p id="rights-notice" className="notice">Only download content you have the right to download.</p>
      <label className="consent"><input type="checkbox" checked={rights} disabled={loading || working} onChange={e => { setRights(e.target.checked); if (!e.target.checked) setInfo(null); }}/><span>I have the required rights and authorization to download this content.</span></label>
    </form>
    {error && <div className="message error" role="alert">{error}</div>}
    {officialLink && <section className="panel message" aria-label="Official YouTube download options" style={{textAlign:'left'}}>
      <p className="eyebrow">CREATOR DOWNLOAD ALTERNATIVE</p><h3>Get an authorized copy directly from YouTube</h3>
      <p>YouTube may refuse automated requests. For a video you uploaded, open YouTube Studio, select Content, then the video's menu and Download. For other videos, use the official offline option if available or obtain the original from the rights holder.</p>
      <p><a href="https://studio.youtube.com/" target="_blank" rel="noopener noreferrer">Open YouTube Studio</a> · <a href="https://takeout.google.com/" target="_blank" rel="noopener noreferrer">Export your own uploads</a> · <a href={officialLink.url} target="_blank" rel="noopener noreferrer">Open video on YouTube</a></p>
      <p><a href="#file-converter">Already have the authorized file? Convert to MP4 or MP3 here.</a></p>
    </section>}
    {loading && <section className="panel skeleton" aria-busy="true" aria-label="Retrieving video information"><div className="skeleton-img"/><div className="skeleton-lines"><div/><div/><p>Retrieving video details…</p><div className="progress"><span className="indeterminate"/></div><button className="secondary" onClick={() => abort.current?.abort()}>Cancel</button></div></section>}
    {info && <section className="panel result" aria-label="Download options"><div className="result-head"><div className="thumbnail"><img src={info.thumbnail} alt="Video thumbnail" width={480} height={360} referrerPolicy="no-referrer"/><span>{duration(info.duration)}</span></div><div className="result-details"><p className="eyebrow">READY TO DOWNLOAD</p><h2>{info.title}</h2><p>{info.channel} · {duration(info.duration)}</p></div></div><div className="format-grid">{(['video','audio'] as const).map(kind => <div className="format-group" key={kind}><h3>{kind === 'video' ? 'Video (MP4)' : 'Audio (MP3)'}</h3><div className="format-options">{info.formats.filter(f => f.kind === kind).map(f => <button className="format" type="button" disabled={working || !rights} onClick={() => void download(f)} key={f.id} aria-label={`Download ${f.extension.toUpperCase()} ${f.label}`}>{f.label}<span aria-hidden="true">↓</span></button>)}{!info.formats.some(f => f.kind === kind) && <p className="muted">No compatible formats.</p>}</div></div>)}</div></section>}
    {status && <div className="panel message" role="status" aria-live="polite"><p>{status}</p>{working && <><div className="progress" role="progressbar" aria-label="Download progress" aria-valuenow={progress ?? undefined}><span className={progress === null ? 'indeterminate' : ''} style={progress === null ? undefined : { width: `${progress}%` }}/></div><button className="secondary" onClick={() => abort.current?.abort()}>Cancel download</button></>}</div>}
  </div>;
}
