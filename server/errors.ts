export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
export const busy = () => new HttpError(503, 'BUSY', 'Server busy. Please try again shortly.');
export const cancelled = () => new HttpError(499, 'CANCELLED', 'Request cancelled.');
export function extractionError(stderr: string): HttpError {
  if (/private video|members.only|not available to you/i.test(stderr)) return new HttpError(403, 'PRIVATE', 'This video is private or restricted.');
  if (/age.restrict|confirm your age|age verification/i.test(stderr)) return new HttpError(403, 'AGE_RESTRICTED', 'Age-restricted videos are not supported.');
  if (/sign in|bot|429|too many requests|temporarily unavailable/i.test(stderr)) return new HttpError(503, 'UPSTREAM', 'YouTube is temporarily refusing requests. Try later.');
  if (/requested format is not available/i.test(stderr)) return new HttpError(409, 'FORMAT', 'This format is no longer available. Refresh the options.');
  if (/video unavailable|removed|not available/i.test(stderr)) return new HttpError(404, 'UNAVAILABLE', 'This video is unavailable.');
  return new HttpError(502, 'EXTRACTION', 'The media service could not process this video.');
}
