export const HEIGHTS = [360, 720, 1080, 1440, 2160] as const;
export const BITRATES = [128, 192, 320] as const;
export type Format = { id: string; kind: 'video' | 'audio'; label: string; extension: 'mp4' | 'mp3' };
export type MediaInfo = { id: string; title: string; channel: string; duration: number; thumbnail: string; formats: Format[] };
export const FORMATS: Format[] = [
  ...HEIGHTS.map(h => ({ id: `mp4-${h}`, kind: 'video' as const, label: h === 2160 ? '4K · 2160p' : `${h}p`, extension: 'mp4' as const })),
  ...BITRATES.map(b => ({ id: `mp3-${b}`, kind: 'audio' as const, label: `${b} kbps`, extension: 'mp3' as const }))
];
export const FAQ = [
  ['Which links work?', 'Single public YouTube videos, Shorts and completed live streams. Playlists, active live streams, private and age-restricted videos are not supported.'],
  ['Why is 4K unavailable?', 'Only resolutions that the source exposes in a compatible format are offered. Some videos have no high-resolution MP4 stream.'],
  ['Does 320 kbps improve audio?', 'No. MP3 settings control the output encoding bitrate; converting a lower-quality source cannot restore lost detail.'],
  ['Why does a download take time?', 'The server may need to fetch separate video and audio streams and merge them. Your browser starts the download when the file is ready.'],
  ['Is downloading allowed?', 'Only download when you have the rights to the content and the platform authorizes the download, or where applicable law permits it.'],
  ['Are files stored?', 'Files are prepared temporarily and streamed to you. Temporary files are removed after transfer or during stale-file cleanup.']
] as const;
