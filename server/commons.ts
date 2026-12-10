import { HttpError } from './errors.ts';
export function commonsTitle(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 1000) return null;
  try {
    const url = new URL(value.trim());
    if (url.origin !== 'https://commons.wikimedia.org' || url.username || url.password || !url.pathname.startsWith('/wiki/')) return null;
    const title=decodeURIComponent(url.pathname.slice(6)).replace(/_/g,' ');
    return /^File:[^|#<>\u0000-\u001f]{1,300}$/i.test(title) ? 'File:' + title.slice(5) : null;
  } catch { return null; }
}
type Info = {url?:string; mime?:string; mediatype?:string; size?:number; extmetadata?:{LicenseShortName?:{value?:string}}};
export const commonsAgent='OCPV/1.0 (https://github.com/apoorva5ingh/OCPV)';
export async function commonsInfo(title: string, signal: AbortSignal, fetcher: typeof fetch = fetch) {
  const query = new URLSearchParams({action:'query',format:'json',formatversion:'2',prop:'imageinfo',iiprop:'url|mime|mediatype|size|extmetadata',iiextmetadatafilter:'LicenseShortName',iilimit:'1',titles:title});
  let response: Response;
  try {
    response=await fetcher('https://commons.wikimedia.org/w/api.php?'+query,{redirect:'error',headers:{'User-Agent':commonsAgent},signal:AbortSignal.any([signal,AbortSignal.timeout(15000)])});
  } catch {throw new HttpError(503,'COMMONS_NETWORK','Wikimedia Commons is temporarily unavailable.');}
  if (!response.ok) throw new HttpError(503,'COMMONS_NETWORK','Wikimedia Commons is temporarily unavailable.');
  const data=await response.json() as {query?:{pages?:{title?:string;missing?:boolean;imageinfo?:Info[]}[]}};
  const page=data.query?.pages?.[0], info=page?.imageinfo?.[0];
  if (!page || page.missing || !info?.url || !page.title) throw new HttpError(404,'COMMONS_FILE','File not found on Wikimedia Commons.');
  if (!['VIDEO','AUDIO'].includes(info.mediatype||'') && !/^(video|audio)\//.test(info.mime||'')) throw new HttpError(415,'COMMONS_TYPE','Choose an audio or video file.');
  const license=info.extmetadata?.LicenseShortName?.value?.trim()||'';
  if (!/^(CC BY(?:-SA)? [1-4]\.[01](?: [A-Za-z ]{1,40})?|CC0(?: 1\.0)?|Public domain|PDM(?: 1\.0)?)$/i.test(license)) throw new HttpError(422,'COMMONS_LICENSE','This file does not have a supported machine-readable license. Review its source page.');
  let media: URL;
  try { media = new URL(info.url); } catch { throw new HttpError(502,'COMMONS_URL','Invalid media source.'); }
  if (media.origin !== 'https://upload.wikimedia.org' || media.username || media.password || !media.pathname.startsWith('/wikipedia/commons/')) throw new HttpError(502,'COMMONS_URL','Invalid media source.');
  if (!Number.isSafeInteger(info.size) || Number(info.size)<=0) throw new HttpError(502,'COMMONS_SIZE','Media size is unavailable.');
  return {title:page.title.slice(5), source:'https://commons.wikimedia.org/wiki/'+encodeURIComponent(page.title.replace(/ /g,'_')), original:media.href, mime:info.mime||'application/octet-stream', size:Number(info.size), license};
}
