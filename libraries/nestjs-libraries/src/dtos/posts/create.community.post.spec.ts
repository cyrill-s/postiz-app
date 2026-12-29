jest.mock('@gitroom/helpers/utils/sanitize.post.content', () => ({ sanitizePostContent: (value: string) => value }));
import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { CreatePostDto } from './create.post.dto';

const validate = (provider: string, type = 'now', settings: Record<string, unknown> = {}) =>
  new ValidationPipe({
    skipMissingProperties: false,
    transform: true,
    transformOptions: { enableImplicitConversion: true },
  }).transform({
    type, date: '2026-09-06T09:00:00.000Z', shortLink: false, tags: [],
    posts: [{
      type, integration: { id: 'channel-id' }, settings: { __type: provider, ...settings },
      value: [{ content: 'Проверка публикации', delay: 0, image: [] }],
    }],
  }, { type: 'body', metatype: CreatePostDto });

describe('community posts through the create endpoint validation pipe', () => {
  it.each(['ok-community', 'vk-community', 'vk-community-oauth', 'max'])('accepts publish-now for %s', async provider => {
    await expect(validate(provider)).resolves.toMatchObject({
      type: 'now', posts: [{ settings: { __type: provider } }],
    });
  });
  it.each(['max', 'telegram'])('validates nested link buttons for %s', async provider => {
    const button = { text: 'Открыть', url: 'https://example.org/ref?code=1' };
    const prepare = (linkButtons: unknown[]) => validate(provider, 'now', { linkButtons });
    await expect(prepare([button])).resolves.toMatchObject({ posts: [{ settings: { linkButtons: [button] } }] });
    await expect(prepare([{ ...button, url: 'javascript:noop' }])).rejects.toThrow();
    await expect(prepare([button, button])).rejects.toThrow();
    await expect(prepare([1, 2, 3, 4].map(i => ({ ...button, url: button.url + i })))).rejects.toThrow();
  });
  it('accepts scheduled OK posts', async () => {
    await expect(validate('ok-community', 'schedule')).resolves.toMatchObject({ type: 'schedule' });
  });
  it('still rejects unknown providers', async () => {
    await expect(validate('unknown-provider')).rejects.toThrow();
  });
});
