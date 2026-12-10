import path from 'node:path';
import { writeFile, stat } from 'node:fs/promises';
import { HttpError } from './errors.ts';
import { run } from './process.ts';
import type { Config } from './config.ts';
import type { Storage } from './storage.ts';

export const MAX_UPLOAD = 20 * 1024 * 1024;
export function inputFormat(data: Buffer): 'mov' | 'wav' | 'matroska' | null {
  if (data.length < 12) return null;
  if (data.toString('ascii', 4, 8) === 'ftyp') return 'mov';
  if (data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WAVE') return 'wav';
  if (data.readUInt32BE(0) === 0x1a45dfa3) return 'matroska';
  return null;
}
export async function convertUpload(data: Buffer, bitrate: string, dir: string, config: Config, storage: Storage, signal: AbortSignal, output: 'mp3' | 'mp4' = 'mp3') {
  if (!Buffer.isBuffer(data) || !data.length || data.length > Math.min(MAX_UPLOAD, config.maxBytes)) throw new HttpError(413, 'UPLOAD_SIZE', 'Upload a file of 20 MB or less.');
  if (!['128', '192', '320'].includes(bitrate)) throw new HttpError(400, 'FORMAT', 'Choose a supported MP3 bitrate.');
  const format = inputFormat(data);
  if (!format) throw new HttpError(415, 'UPLOAD_TYPE', 'Choose an MP4, WebM or WAV file.');
  const source = path.join(dir, 'input.media'), target = path.join(dir, 'converted.' + output);
  await writeFile(source, data, { flag: 'wx', mode: 0o600 });
  await storage.enforce(dir, config.maxBytes);
  const input = ['-protocol_whitelist', 'file', '-f', format, ...(format === 'mov' ? ['-enable_drefs', '0', '-use_absolute_path', '0'] : []), '-i', source];
  const guard = () => storage.enforce(dir, config.maxBytes);
  let metadata: { format?: { duration?: string }; streams?: {codec_type?: string}[] };
  try {
    metadata = JSON.parse(await run('ffprobe', ['-v', 'error', ...input, '-show_entries', 'format=duration:stream=codec_type', '-of', 'json'], signal, 15000, guard));
  } catch (e) {
    if (e instanceof HttpError && ['CANCELLED','TIMEOUT','SIZE','ENGINE','ENGINE_EXIT'].includes(e.code)) throw e;
    throw new HttpError(422, 'UPLOAD_MEDIA', 'The file could not be read as supported media.');
  }
  const duration = Number(metadata.format?.duration);
  if (!Number.isFinite(duration) || duration <= 0 || duration > Math.min(config.maxDuration, 600)) throw new HttpError(422, 'DURATION', 'Choose a media file up to ten minutes long.');
  if (output === 'mp3' && !metadata.streams?.some(s => s.codec_type === 'audio')) throw new HttpError(422, 'NO_AUDIO', 'This file has no audio track.');
  if (output === 'mp4' && !metadata.streams?.some(s => s.codec_type === 'video')) throw new HttpError(422, 'NO_VIDEO', 'Choose a file with a video track.');
  if (output === 'mp4' && duration > 120) throw new HttpError(422, 'DURATION', 'Free video conversion supports up to two minutes.');
  const settings = output === 'mp3'
    ? ['-map','0:a:0','-vn','-sn','-dn','-c:a','libmp3lame','-b:a',bitrate+'k','-threads','1','-f','mp3']
    : ['-map','0:v:0','-map','0:a:0?','-sn','-dn','-vf',"scale=w='min(iw,1280)':h='min(ih,720)':force_original_aspect_ratio=decrease:force_divisible_by=2",'-r','30','-c:v','libx264','-preset','ultrafast','-crf','27','-maxrate','1200k','-bufsize','2400k','-pix_fmt','yuv420p','-c:a','aac','-b:a','128k','-threads','1','-movflags','+faststart','-f','mp4'];
  try {
    await run('ffmpeg', ['-nostdin', '-v', 'error', '-threads', '1', ...input, '-map_metadata', '-1', '-map_chapters', '-1', '-t', String(Math.min(config.maxDuration, output === 'mp4' ? 120 : 600)), ...settings, target], signal, Math.min(config.downloadTimeout, 120000), guard);
  } catch (e) {
    if (e instanceof HttpError && ['CANCELLED','TIMEOUT','SIZE','ENGINE','ENGINE_EXIT'].includes(e.code)) throw e;
    throw new HttpError(422, 'CONVERSION', 'This media could not be converted.');
  }
  await guard();
  if (!(await stat(target)).size) throw new HttpError(422, 'CONVERSION', 'No media was produced.');
  return target;
}
