import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseYouTube } from '../lib/youtube.ts';
const id = 'AbCdEf123_-';
const canonical = `https://www.youtube.com/watch?v=${id}`;
test('canonical watch URL, short URL, Shorts, embed, live and mobile links', () => {
  for (const url of [canonical, `https://youtu.be/${id}?si=tracking`, `https://youtube.com/shorts/${id}`, `https://m.youtube.com/watch?v=${id}&list=abc`, `https://youtube.com/embed/${id}`, `https://youtube.com/live/${id}`, `  ${canonical}  `]) assert.deepEqual(parseYouTube(url), { id, url: canonical });
});
test('rejects arbitrary hosts, non-HTTP protocols, credentials, ports and lookalikes', () => {
  for (const url of [`https://youtube.com.evil.test/watch?v=${id}`, `https://evil.test/?v=${id}`, `https://youtube.com@evil.test/watch?v=${id}`, `https://evil@youtube.com/watch?v=${id}`, `https://youtube.com:444/watch?v=${id}`, `file:///etc/passwd`, `javascript:alert(1)`, `http://127.0.0.1/watch?v=${id}`, `https://youtube.com\\@evil.test/watch?v=${id}`, `https://youtu.be./${id}`, `https://music.youtube.com/watch?v=${id}`]) assert.equal(parseYouTube(url), null, url);
});
test('rejects malformed IDs, playlists, extra path and duplicate parameters', () => {
  for (const url of [`https://youtube.com/playlist?list=abc`, `https://youtube.com/watch?v=short`, `${canonical}&v=${id}`, `https://youtu.be/${id}/extra`, `https://youtu.be/${id}%00`, `https://youtu.be/${id}\nother`, '', null, 15, {}]) assert.equal(parseYouTube(url), null);
});
test('discards tracking and never returns original query parameters', () => {
  assert.equal(parseYouTube(`${canonical}&redirect=https://evil.test&list=ABC&t=30`)?.url, canonical);
});
