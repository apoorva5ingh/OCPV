import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { FORMATS, type MediaInfo } from '../lib/media.ts';
import type { YouTubeLink } from '../lib/youtube.ts';
import type { Config } from './config.ts';
import { HttpError } from './errors.ts';
import { checkPolicy } from './policy.ts';
import { run } from './process.ts';
import type { Storage } from './storage.ts';

type RawFormat = { height?: number; vcodec?: string; acodec?: string; ext?: string; has_drm?: boolean };
type Raw = { id?: string; title?: string; channel?: string; uploader?: string; channel_id?: string; duration?: number; age_limit?: number; is_live?: boolean; live_status?: string; availability?: string; formats?: RawFormat[] };
const base = ['--ignore-config', '--no-playlist', '--no-cache-dir', '--no-progress', '--js-runtimes', 'node', '--socket-timeout', '20', '--retries', '0', '--extractor-retries', '0', '--fragment-retries', '1', '--retry-sleep', 'fragment:10'];
const video = (f: RawFormat) => !!f.vcodec && f.vcodec !== 'none' && !f.has_drm;
const audio = (f: RawFormat) => !!f.acodec && f.acodec !== 'none' && !f.has_drm;
export function availableFormats(raw: RawFormat[]) {
  const formats = raw.filter(f => !f.has_drm);
  const hasM4a = formats.some(f => audio(f) && !video(f) && f.ext === 'm4a');
  return FORMATS.filter(f => f.kind === 'audio' ? formats.some(audio) : formats.some(x => video(x) && x.ext === 'mp4' && x.height === Number(f.id.split('-')[1]) && (audio(x) || hasM4a)));
}
export interface Engine {
  info(link: YouTubeLink, signal: AbortSignal): Promise<MediaInfo>;
  download(link: YouTubeLink, format: string, dir: string, signal: AbortSignal): Promise<{ file: string; title: string }>;
}
export class YtEngine implements Engine {
  constructor(private config: Config, private storage: Storage) {}
  async info(link: YouTubeLink, signal: AbortSignal): Promise<MediaInfo> {
    return (await this.inspect(link, signal)).info;
  }
  private async inspect(link: YouTubeLink, signal: AbortSignal): Promise<{info: MediaInfo; channelId: string}> {
    await checkPolicy(this.config, link.id);
    const output = await run(this.config.bin, [...base, '--dump-single-json', '--skip-download', '--', link.url], signal, this.config.infoTimeout);
    let raw: Raw;
    try { raw = JSON.parse(output); } catch { throw new HttpError(502, 'METADATA', 'Invalid response from media service.'); }
    if (raw.id !== link.id || !raw.channel_id || typeof raw.duration !== 'number' || !Number.isFinite(raw.duration) || raw.duration <= 0 || raw.is_live || ['is_live', 'is_upcoming', 'post_live'].includes(raw.live_status || '')) throw new HttpError(422, 'UNSUPPORTED', 'Only completed, public videos are supported.');
    if (raw.availability && raw.availability !== 'public' && raw.availability !== 'unlisted') throw new HttpError(403, 'PRIVATE', 'This video is private or restricted.');
    if ((raw.age_limit || 0) >= 18) throw new HttpError(403, 'AGE_RESTRICTED', 'Age-restricted videos are not supported.');
    if (raw.duration > this.config.maxDuration) throw new HttpError(422, 'DURATION', `Video exceeds the ${Math.floor(this.config.maxDuration / 60)} minute limit.`);
    await checkPolicy(this.config, link.id, raw.channel_id);
    const formats = availableFormats(Array.isArray(raw.formats) ? raw.formats : []);
    if (!formats.length) throw new HttpError(422, 'FORMAT', 'No supported media formats are available.');
    return { channelId: raw.channel_id, info: { id: link.id, title: (raw.title || 'YouTube video').slice(0, 300), channel: (raw.channel || raw.uploader || 'Unknown channel').slice(0, 150), duration: raw.duration, thumbnail: `https://i.ytimg.com/vi/${link.id}/hqdefault.jpg`, formats } };
  }
  async download(link: YouTubeLink, format: string, dir: string, signal: AbortSignal) {
    const { info, channelId } = await this.inspect(link, signal);
    const choice = info.formats.find(f => f.id === format);
    if (!choice) throw new HttpError(409, 'FORMAT', 'The selected format is unavailable.');
    const n = Number(format.split('-')[1]);
    // Format selectors contain only numbers from the static FORMATS table.
    const args = choice.kind === 'video'
      ? ['-f', `bv[height=${n}][ext=mp4][vcodec^=avc]+ba[ext=m4a]/bv[height=${n}][ext=mp4]+ba[ext=m4a]/b[height=${n}][ext=mp4]`, '--merge-output-format', 'mp4']
      : ['-f', 'bestaudio/best', '--extract-audio', '--audio-format', 'mp3', '--audio-quality', `${n}K`];
    await run(this.config.bin, [...base, '--no-mtime', '--max-filesize', String(this.config.maxBytes), '--no-keep-video', '-o', path.join(dir, 'media.%(ext)s'), ...args, '--', link.url], signal, this.config.downloadTimeout, () => this.storage.enforce(dir, this.config.maxBytes));
    await this.storage.enforce(dir, this.config.maxBytes);
    const expected = `media.${choice.extension}`;
    if (!(await readdir(dir)).includes(expected)) throw new HttpError(502, 'FILE', 'The media file could not be prepared.');
    const file = path.join(dir, expected);
    const size = (await stat(file)).size;
    if (!size || size > this.config.maxBytes) throw new HttpError(413, 'SIZE', 'The media file is empty or exceeds the limit.');
    // Re-check policy before serving, including channel-level changes during processing.
    await checkPolicy(this.config, link.id, channelId);
    return { file, title: info.title };
  }
}
