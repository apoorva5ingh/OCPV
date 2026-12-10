const HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be']);
export const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
export type YouTubeLink = { id: string; url: string };

/** Accept a single video only. Never pass the original URL to a subprocess. */
export function parseYouTube(input: unknown): YouTubeLink | null {
  if (typeof input !== 'string' || input.length > 2048) return null;
  const value = input.trim();
  if (!/^https?:\/\//i.test(value) || /[\\\x00-\x20\x7f]/.test(value)) return null;
  let u: URL;
  try { u = new URL(value); } catch { return null; }
  if (!['http:', 'https:'].includes(u.protocol) || !HOSTS.has(u.hostname) || u.username || u.password || u.port) return null;
  let id: string | undefined | null;
  if (u.hostname === 'youtu.be') id = /^\/([\w-]{11})\/?$/.exec(u.pathname)?.[1];
  else if (u.pathname === '/watch' && u.searchParams.getAll('v').length === 1) id = u.searchParams.get('v');
  else id = /^\/(?:shorts|live|embed)\/([\w-]{11})\/?$/.exec(u.pathname)?.[1];
  if (!id || !VIDEO_ID.test(id)) return null;
  return { id, url: `https://www.youtube.com/watch?v=${id}` };
}
