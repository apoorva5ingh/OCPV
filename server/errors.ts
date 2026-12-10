export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
export const busy = () => new HttpError(503, 'BUSY', 'Server busy. Please try again shortly.');
export const cancelled = () => new HttpError(499, 'CANCELLED', 'Request cancelled.');
export function extractionError(stderr: string, exitCode: number | null = null, signal: string | null = null): HttpError {
  // Record only fixed diagnostic codes, never URLs, media titles, tokens or raw stderr.
  const report = (status: number, code: string, message: string) => {
    const upstreamStatus = stderr.match(/HTTP(?: Error| status(?: code)?)?\s+(\d{3})\b/i)?.[1];
    console.warn(JSON.stringify({ event: 'extractor_failure', code, exitCode, signal, upstreamStatus }));
    return new HttpError(status, code, message);
  };
  if (signal) return report(503, 'ENGINE_EXIT', 'The media processor stopped unexpectedly. Try again shortly.');
  if (/private video|members.only|not available to you/i.test(stderr)) return report(403, 'PRIVATE', 'This video is private or restricted.');
  if (/age.restrict|confirm your age|age verification/i.test(stderr)) return report(403, 'AGE_RESTRICTED', 'Age-restricted videos are not supported.');
  if (/HTTP(?: Error)?\s+429|too many requests/i.test(stderr)) return report(503, 'UPSTREAM_RATE_LIMIT', 'YouTube is rate-limiting this server. Downloads are temporarily paused; try again in five minutes.');
  if (/sign in|not a bot|captcha|HTTP(?: Error)?\s+40[13]|temporarily unavailable/i.test(stderr)) return report(503, 'UPSTREAM', 'YouTube is refusing requests from the hosting server. Use the official download option when available or try again later.');
  if (/requested format is not available|no video formats found|only images are available/i.test(stderr)) return report(409, 'FORMAT', 'No downloadable format was returned for this video.');
  if (/video unavailable|removed|not available in your country/i.test(stderr)) return report(404, 'UNAVAILABLE', 'This video is unavailable.');
  if (/no supported javascript runtime|challenge solver|signature extraction failed|nsig extraction failed/i.test(stderr)) return report(503, 'EXTRACTOR_RUNTIME', 'The media extractor could not interpret the video response.');
  if (/temporary failure in name resolution|name or service not known|network is unreachable|connection refused|connection reset|timed? out|certificate verify failed|unable to download webpage|unable to download api page|HTTP(?: Error)?\s+5\d\d/i.test(stderr)) return report(503, 'UPSTREAM_NETWORK', 'The hosting server could not reach the media service. Try again later.');
  if (/no such option|unrecognized arguments|ffmpeg not found|ffprobe not found/i.test(stderr)) return report(503, 'ENGINE_CONFIG', 'The media processor needs a configuration update.');
  return report(502, 'EXTRACTION', 'The media service returned an unexpected response. If the issue persists, contact the site operator.');
}
