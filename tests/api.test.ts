import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { mkdtemp, writeFile, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { createApp, safeName } from '../server/api.ts';
import { loadConfig } from '../server/config.ts';
import { HttpError } from '../server/errors.ts';
import { Storage } from '../server/storage.ts';
import type { Engine } from '../server/engine.ts';
import { FORMATS } from '../lib/media.ts';
const url = 'https://www.youtube.com/watch?v=AbCdEf123_-';
async function fixture(limit = 100, rateLimited = false) {
  const root = await mkdtemp(path.join(tmpdir(),'ocpv-api-')); const storage = new Storage(root); await storage.init();
  let calls = 0;
  const engine: Engine = {
    async info(link) { calls++; if (rateLimited) throw new HttpError(503,'UPSTREAM_RATE_LIMIT','Upstream rate limit'); if (link.id === 'PRIVATE0000') throw new HttpError(403,'PRIVATE','Private video'); return { id: link.id, title: 'Test video', channel: 'Fixture channel', duration: 60, thumbnail: `https://i.ytimg.com/vi/${link.id}/hqdefault.jpg`, formats: FORMATS }; },
    async download(_link, format, dir) { const file = path.join(dir, `media.${format.startsWith('mp3') ? 'mp3' : 'mp4'}`); await writeFile(file,'fixture media'); return { file, title:'Test\r\nvideo / unsafe' }; }
  };
  const {app} = createApp({...loadConfig(), trustProxy:0, rateLimit:limit, origins:['http://localhost:3000']},engine,storage,true);
  return { http:request(app), root, calls:()=>calls, close:()=>rm(root,{recursive:true,force:true}) };
}
test('info validates, requires consent and returns metadata', async () => {
  const f=await fixture(); try { await f.http.post('/api/info').send({url:'https://evil.test',rights:true}).expect(400); await f.http.post('/api/info').send({url}).expect(400); const r=await f.http.post('/api/info').send({url,rights:true}).expect(200); assert.equal(r.body.title,'Test video'); assert.equal(r.body.formats.length,8); await f.http.post('/api/info').send({url:'https://youtu.be/PRIVATE0000',rights:true}).expect(403); } finally { await f.close(); }
});
test('download validates format, streams with safe headers and cleans temp directory', async () => {
  const f=await fixture(); try { await f.http.get('/api/download').query({url,format:'--exec',rights:1}).expect(400); await f.http.get('/api/download').query({url,format:'mp4-360'}).expect(400); const r=await f.http.get('/api/download').query({url,format:'mp4-360',rights:1}).expect(200); assert.match(r.headers['content-type'],/video\/mp4/); assert.equal(r.headers['content-disposition'],'attachment; filename="OCPV - Testvideo unsafe.mp4"'); assert.equal(Number(r.headers['content-length']),13); for(let i=0;i<20 && (await readdir(f.root)).length;i++) await new Promise(r=>setTimeout(r,25)); assert.deepEqual(await readdir(f.root),[]); assert.equal(safeName('💡','mp3'),'OCPV - OCPV media.mp3'); } finally { await f.close(); }
});
test('rate limiting, CORS rejection, and request size enforcement', async () => {
  const f=await fixture(2); try { await f.http.post('/api/info').set('Origin','https://evil.test').send({url,rights:true}).expect(403); await f.http.post('/api/info').send({url:'x'.repeat(5000),rights:true}).expect(413); await f.http.post('/api/info').send({url,rights:true}).expect(200); await f.http.post('/api/info').send({url,rights:true}).expect(429); } finally { await f.close(); }
});

test('upstream 429 opens a shared cooldown and avoids further extraction requests', async () => {
  const f = await fixture(100, true);
  try {
    const first = await f.http.post('/api/info').send({url,rights:true}).expect(503);
    assert.equal(first.body.code, 'UPSTREAM_RATE_LIMIT');
    assert.ok(Number(first.headers['retry-after']) > 0);
    await f.http.post('/api/info').send({url,rights:true}).expect(503);
    await f.http.get('/api/download').query({url,format:'mp4-360',rights:1}).expect(503);
    assert.equal(f.calls(), 1);
  } finally { await f.close(); }
});

test('local upload converts a real WAV to MP3 without calling YouTube', async () => {
  const { spawnSync } = await import('node:child_process');
  if (spawnSync('ffmpeg',['-version']).status !== 0) return;
  const f=await fixture(100,true);
  try {
    const sample = spawnSync('ffmpeg',['-v','error','-f','lavfi','-i','sine=frequency=440:duration=0.25','-f','wav','-'],{maxBuffer:1024*1024});
    assert.equal(sample.status,0);
    const r=await f.http.post('/api/convert?rights=1&bitrate=128').set('Content-Type','application/octet-stream').send(sample.stdout).expect(200);
    assert.match(r.headers['content-type'],/audio\/mpeg/);
    assert.ok(Number(r.headers['content-length'])>0);
    assert.equal(f.calls(),0);
    await f.http.post('/api/convert?rights=1&bitrate=128').set('Content-Type','application/octet-stream').send(Buffer.from('invalid media file')).expect(415);
  } finally {await f.close();}
});

test('authorized WebM upload converts to actual MP4 without YouTube', async () => {
  const {spawnSync}=await import('node:child_process');
  const {readFile}=await import('node:fs/promises');
  const root=await mkdtemp(path.join(tmpdir(),'ocpv-video-fixture-'));
  const f=await fixture(100,true);
  try {
    const input=path.join(root,'sample.webm');
    const gen=spawnSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=blue:s=160x90:r=10:d=0.4','-c:v','libvpx','-an',input]);
    assert.equal(gen.status,0,gen.stderr.toString());
    const data=await readFile(input);
    const result=await f.http.post('/api/convert?rights=1&output=mp4').set('Content-Type','application/octet-stream').send(data).expect(200);
    assert.match(result.headers['content-type'],/video\/mp4/);
    assert.ok(Number(result.headers['content-length'])>0);
    assert.equal(f.calls(),0);
    await f.http.post('/api/convert?rights=1&output=invalid').set('Content-Type','application/octet-stream').send(data).expect(400);
  }finally{await f.close();await rm(root,{recursive:true,force:true});}
});
