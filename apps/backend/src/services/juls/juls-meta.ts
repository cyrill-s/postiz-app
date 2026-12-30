import { createHash, randomBytes, randomUUID } from 'crypto';
import { HttpException } from '@nestjs/common';
import { AuthService } from '@gitroom/helpers/auth/auth.service';
import { ioRedis } from '@gitroom/nestjs-libraries/redis/redis.service';
import { InstagramStandaloneProvider } from '@gitroom/nestjs-libraries/integrations/social/instagram.standalone.provider';
import { ThreadsProvider } from '@gitroom/nestjs-libraries/integrations/social/threads.provider';
import type { AuthTokenDetails } from '@gitroom/nestjs-libraries/integrations/social/social.integrations.interface';
import type {
  JulsMetaDto,
  JulsMetaStartDto,
  JulsMetaCallbackDto,
  JulsMetaConnectDto,
} from './juls.dto';

const ttl = 15 * 60;
const digest = (value: string) =>
  createHash('sha256').update(value).digest('hex');
const current = (workspace: string, input: JulsMetaDto) =>
  'juls:meta:current:' +
  digest(
    JSON.stringify([workspace, input.actorExternalUserId, input.provider])
  );
const callback = (provider: string, state: string) =>
  'juls:meta:callback:' + provider + ':' + digest(state);
const grant = (requestId: string) => 'juls:meta:grant:' + requestId;
function invalid(): never {
  throw new HttpException({ error: 'meta_authorization_failed' }, 400);
}

// A fresh instance keeps Postiz dashboard permissions and automations unchanged.
export function publishingProvider(id: JulsMetaDto['provider']) {
  if (id === 'threads') {
    const provider = new ThreadsProvider();
    provider.scopes = ['threads_basic', 'threads_content_publish'];
    return provider;
  }
  const provider = new InstagramStandaloneProvider();
  provider.scopes = [
    'instagram_business_basic',
    'instagram_business_content_publish',
  ];
  provider.optionalScopes = [];
  return provider;
}

export async function beginMeta(workspace: string, input: JulsMetaStartDto) {
  const requestId = randomUUID();
  const state =
    'juls_meta_' + input.channel + '_' + randomBytes(32).toString('base64url');
  const url = new URL(
    (await publishingProvider(input.provider).generateAuthUrl()).url
  );
  url.searchParams.set('state', state);
  const key = current(workspace, input);
  await ioRedis.set(grant(requestId), 'waiting', 'EX', ttl);
  await ioRedis.set(
    callback(input.provider, state),
    JSON.stringify({ key, requestId }),
    'EX',
    ttl
  );
  // Keep the pointer briefly so the returning owner can see that consent expired.
  await ioRedis.set(key, requestId, 'EX', ttl + 300);
  return { url: url.href };
}

export async function stageMeta(input: JulsMetaCallbackDto) {
  const entry = await ioRedis.getdel(callback(input.provider, input.state));
  if (!entry) return invalid();
  const { key, requestId }: { key: string; requestId: string } =
    JSON.parse(entry);
  if ((await ioRedis.get(key)) !== requestId) return invalid();
  const slot = grant(requestId);
  try {
    if (!input.code || !(await ioRedis.get(slot))) return invalid();
    const provider = publishingProvider(input.provider);
    const authorizedAt = Date.now();
    const auth = await provider.authenticate({
      code: input.code,
      codeVerifier: '',
      refresh: '',
    });
    if (
      !auth.accessToken ||
      !auth.id ||
      !auth.username ||
      !(auth.expiresIn > 0)
    )
      return invalid();
    if (input.provider === 'threads') {
      const url = new URL('https://graph.threads.net/debug_token');
      url.searchParams.set('input_token', auth.accessToken);
      const response = await fetch(url, {
        headers: { Authorization: 'Bearer ' + auth.accessToken },
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      });
      const { data } = await response.json();
      if (!response.ok || !data?.is_valid || !Array.isArray(data.scopes))
        return invalid();
      provider.checkScopes(provider.scopes, data.scopes);
    }
    const encrypted = AuthService.fixedEncryption(
      JSON.stringify({
        ...auth,
        authorizedAt,
        id: String(auth.id),
        scopes: provider.scopes,
        expiresAt: Date.now() + auth.expiresIn * 1000,
      })
    );
    if (!(await ioRedis.set(slot, encrypted, 'KEEPTTL', 'XX')))
      return invalid();
    return { ready: true };
  } catch {
    await ioRedis.set(slot, 'failed', 'KEEPTTL', 'XX');
    return invalid();
  }
}

function unpack(
  value: string
): AuthTokenDetails & { expiresAt: number; authorizedAt: number } {
  return JSON.parse(AuthService.fixedDecryption(value));
}

export async function readMeta(workspace: string, input: JulsMetaDto) {
  const requestId = await ioRedis.get(current(workspace, input));
  if (!requestId) return { state: 'idle' };
  const stored = await ioRedis.get(grant(requestId));
  if (!stored) return { state: 'expired' };
  if (stored === 'failed' || stored === 'waiting') return { state: stored };
  const { username } = unpack(stored);
  return { state: 'ready', requestId, username };
}

// Start and confirmation hold the same workspace lock. A stale screen cannot
// claim the next account, even if a callback from another tab arrives late.
export async function claimMeta(workspace: string, input: JulsMetaConnectDto) {
  if ((await ioRedis.get(current(workspace, input))) !== input.requestId)
    return invalid();
  const stored = await ioRedis.getdel(grant(input.requestId));
  if (!stored || stored === 'waiting' || stored === 'failed') return invalid();
  const auth = unpack(stored);
  if (!(auth.expiresAt > Date.now())) return invalid();
  return auth;
}
