import { NextRequest } from 'next/server';
import { proxy } from './proxy';

test.each(['telegram', 'max'])(
  'Meta return to %s ignores Postiz login and foreign redirect',
  async (channel) => {
    const prior = process.env.BACKEND_INTERNAL_URL;
    process.env.BACKEND_INTERNAL_URL = 'http://internal.test';
    const send = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response(null, { status: 400 }));
    try {
      const state = 'juls_meta_' + channel + '_' + 'x'.repeat(43);
      const url = new URL('https://postiz.test/integrations/social/threads');
      url.searchParams.set('state', state);
      url.searchParams.set('code', 'fake+code');
      url.searchParams.set('redirectUrl', 'https://other.test');
      const req = new NextRequest(url, {
        headers: { cookie: 'auth=other; showorg=other' },
      });
      const result = await proxy(req);
      expect(send).toHaveBeenCalledTimes(1);
      const [target, init] = send.mock.calls[0];
      expect(target).toEqual(
        'http://internal.test/internal/juls/meta-channel/callback'
      );
      expect(init.headers).toEqual({ 'content-type': 'application/json' });
      expect(JSON.parse(String(init.body))).toEqual({
        provider: 'threads',
        state,
        code: 'fake+code',
      });
      expect(result.status).toBe(303);
      expect(result.headers.get('location')).toBe(
        channel === 'max'
          ? 'https://max.ru/id691000165914_bot?startapp=settings-channels'
          : 'https://t.me/SuperPuperMegaGruperBot?startapp=settings-channels'
      );
      expect(result.headers.get('referrer-policy')).toBe('no-referrer');
      expect(result.headers.has('set-cookie')).toBe(false);
    } finally {
      send.mockRestore();
      if (prior === undefined) delete process.env.BACKEND_INTERNAL_URL;
      else process.env.BACKEND_INTERNAL_URL = prior;
    }
  }
);
