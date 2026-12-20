import { createHash } from 'crypto';
import { HttpException } from '@nestjs/common';
import { ioRedis } from '@gitroom/nestjs-libraries/redis/redis.service';
import { VkCommunityOAuthProvider } from '@gitroom/nestjs-libraries/integrations/social/vk.community.oauth.provider';
import { JulsVkCallbackDto, JulsVkConnectDto, JulsVkDto } from './juls.dto';

type Grant = { groups: { id: string; name: string }[]; encrypted: string };
const ttl = 15 * 60;
const callbackKey = (state: string) =>
  'juls:vk:callback:' + createHash('sha256').update(state).digest('hex');
const requestKey = (workspace: string, input: JulsVkDto) =>
  'juls:vk:request:' +
  createHash('sha256')
    .update(
      JSON.stringify([workspace, input.actorExternalUserId, input.requestId])
    )
    .digest('hex');
const failed = (): never => {
  throw new HttpException({ error: 'vk_authorization_failed' }, 400);
};

export async function beginVk(workspace: string, input: JulsVkDto) {
  const { state, url, codeVerifier } =
    await new VkCommunityOAuthProvider().startJuls();
  const key = requestKey(workspace, input);
  if (!(await ioRedis.set(key, 'waiting', 'EX', ttl, 'NX'))) return failed();
  await ioRedis.set(
    callbackKey(state),
    JSON.stringify({ key, codeVerifier }),
    'EX',
    ttl
  );
  return { url };
}

// The public callback may stage a grant once. It never writes an integration.
export async function stageVk(input: JulsVkCallbackDto) {
  const pending = await ioRedis.getdel(callbackKey(input.state));
  if (!pending) return failed();
  const { key, codeVerifier } = JSON.parse(pending);
  try {
    if (!input.code || !input.device) return failed();
    const grant = await new VkCommunityOAuthProvider().julsCommunities(
      input.code,
      input.device,
      input.state,
      codeVerifier
    );
    if (!(await ioRedis.set(key, JSON.stringify(grant), 'KEEPTTL', 'XX')))
      return failed();
    return { ready: true };
  } catch {
    await ioRedis.set(key, 'failed', 'KEEPTTL', 'XX');
    return failed();
  }
}

export async function readVk(workspace: string, input: JulsVkDto) {
  const stored = await ioRedis.get(requestKey(workspace, input));
  if (!stored) return { state: 'expired' };
  if (stored === 'failed' || stored === 'waiting') return { state: stored };
  const { groups }: Grant = JSON.parse(stored);
  return { state: 'ready', groups };
}

export async function claimVk(workspace: string, input: JulsVkConnectDto) {
  const key = requestKey(workspace, input);
  const stored = await ioRedis.get(key);
  if (!stored || stored === 'waiting' || stored === 'failed') return failed();
  const grant: Grant = JSON.parse(stored);
  if (!grant.groups.some((group) => group.id === input.groupId))
    return failed();
  try {
    const verified = await new VkCommunityOAuthProvider().verifyJulsCommunity(
      input.groupId,
      grant.encrypted
    );
    if (
      verified.id !== 'vk-community-oauth:' + input.groupId ||
      verified.expiresIn <= 0 ||
      (await ioRedis.getdel(key)) !== stored
    )
      return failed();
    return verified;
  } catch {
    return failed();
  }
}
