import { readFile } from 'node:fs/promises';
import type { Config } from './config.ts';
import { HttpError } from './errors.ts';
type Policy = { videoIds: string[]; channelIds: string[]; allowedVideoIds: string[]; allowedChannelIds: string[] };
const keys = ['videoIds', 'channelIds', 'allowedVideoIds', 'allowedChannelIds'] as const;
export async function checkPolicy(config: Config, id: string, channel?: string) {
  let policy: Policy;
  try {
    policy = JSON.parse(await readFile(config.blocklist, 'utf8'));
    if (!keys.every(k => Array.isArray(policy[k]) && policy[k].every(x => typeof x === 'string'))) throw Error('invalid policy');
  } catch { throw new HttpError(503, 'POLICY', 'The copyright policy is temporarily unavailable.'); }
  if (policy.videoIds.includes(id) || (channel && policy.channelIds.includes(channel))) throw new HttpError(451, 'BLOCKED', 'This content is not available through OCPV.');
  if (channel !== undefined && config.requireAllowlist && !policy.allowedVideoIds.includes(id) && !policy.allowedChannelIds.includes(channel)) throw new HttpError(403, 'NOT_AUTHORIZED', 'This video is not approved for downloads on this service.');
}
