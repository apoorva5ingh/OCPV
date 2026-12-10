import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, utimes, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Queue } from '../server/queue.ts';
import { availableFormats } from '../server/engine.ts';
import { Storage } from '../server/storage.ts';
import { checkPolicy } from '../server/policy.ts';
import { loadConfig } from '../server/config.ts';
import { run } from '../server/process.ts';
const signal = () => new AbortController().signal;
test('reports compatible exact-height video and MP3 choices, not DRM formats', () => {
  const formats = availableFormats([
    {height:360, ext:'mp4', vcodec:'avc1', acodec:'mp4a'},
    {height:2160, ext:'mp4', vcodec:'av01', acodec:'none'},
    {ext:'m4a', vcodec:'none', acodec:'mp4a'},
    {height:720, ext:'webm', vcodec:'vp9', acodec:'opus'},
    {height:1080, ext:'mp4', vcodec:'avc1', acodec:'mp4a', has_drm:true}
  ]);
  assert.deepEqual(formats.map(x=>x.id), ['mp4-360','mp4-2160','mp3-128','mp3-192','mp3-320']);
});
test('queue is bounded, releases in FIFO order, and supports cancellation', async () => {
  const queue = new Queue(1, 2, 1000); const first = await queue.acquire(signal());
  const second = queue.acquire(signal()); const ac = new AbortController(); const third = queue.acquire(ac.signal);
  await assert.rejects(queue.acquire(signal()), {code:'BUSY'});
  ac.abort(); await assert.rejects(third, {code:'CANCELLED'}); first(); const release = await second; release(); release();
  (await queue.acquire(signal()))();
});
test('queue wait times out', async () => { const q = new Queue(1, 1, 15); const r = await q.acquire(signal()); await assert.rejects(q.acquire(signal()), {code:'BUSY'}); r(); });
test('policy rejects blocked IDs and channels; restricted mode requires approval', async () => {
  const root = await mkdtemp(path.join(tmpdir(),'ocpv-test-'));
  try { const blocklist=path.join(root,'policy.json'); await writeFile(blocklist, JSON.stringify({videoIds:['bad'],channelIds:['UCbad'],allowedVideoIds:['yes'],allowedChannelIds:[]})); const config={...loadConfig(),blocklist,requireAllowlist:true}; await assert.rejects(checkPolicy(config,'bad'),{code:'BLOCKED'}); await assert.rejects(checkPolicy(config,'yes','UCbad'),{code:'BLOCKED'}); await assert.rejects(checkPolicy(config,'no','UCok'),{code:'NOT_AUTHORIZED'}); await checkPolicy(config,'yes','UCok'); await writeFile(blocklist,'invalid'); await assert.rejects(checkPolicy(config,'yes','UCok'),{code:'POLICY'}); }
  finally { await rm(root,{recursive:true,force:true}); }
});
test('storage guard and cleanup', async () => {
  const root = await mkdtemp(path.join(tmpdir(),'ocpv-test-')); const storage = new Storage(root); await storage.init();
  try { const active = await storage.create(); await writeFile(path.join(active,'media'), '123456'); await assert.rejects(storage.enforce(active,5), {code:'SIZE'}); const stale = await mkdtemp(path.join(root,'job-')); const old = new Date(Date.now()-660000); await utimes(stale,old,old); await storage.sweep(); await assert.rejects(stat(stale),{code:'ENOENT'}); await stat(active); await storage.remove(active); await assert.rejects(stat(active),{code:'ENOENT'}); }
  finally { await rm(root,{recursive:true,force:true}); }
});
test('subprocess uses literal arguments and can be timed out', async () => {
  const literal = 'hello; echo unsafe'; const out = await run(process.execPath, ['-e','process.stdout.write(process.argv[1])',literal],signal(),3000); assert.equal(out,literal);
  await assert.rejects(run(process.execPath,['-e','setInterval(()=>{},1000)'],signal(),30),{code:'TIMEOUT'});
});

import { extractionError } from '../server/errors.ts';
test('classifies upstream refusal, network failure, missing formats and killed process', () => {
  assert.equal(extractionError('HTTP Error 403: Forbidden', 1).code, 'UPSTREAM');
  assert.equal(extractionError('HTTP Error 429: Too Many Requests', 1).code, 'UPSTREAM_RATE_LIMIT');
  assert.equal(extractionError('Temporary failure in name resolution', 1).code, 'UPSTREAM_NETWORK');
  assert.equal(extractionError('No video formats found', 1).code, 'FORMAT');
  assert.equal(extractionError('', null, 'SIGKILL').code, 'ENGINE_EXIT');
  assert.equal(extractionError('private video', 1).code, 'PRIVATE');
});
