import { FacebookProvider } from './facebook.provider';
import { InstagramProvider } from './instagram.provider';
import { InstagramStandaloneProvider } from './instagram.standalone.provider';
import { ThreadsProvider } from './threads.provider';

const dashboard = [
  {
    Provider: FacebookProvider,
    required: [
      'pages_show_list',
      'business_management',
      'pages_manage_posts',
      'pages_read_engagement',
      'read_insights',
    ],
    optional: [
      'pages_manage_engagement',
      'pages_manage_metadata',
      'pages_messaging',
    ],
  },
  {
    Provider: InstagramStandaloneProvider,
    required: [
      'instagram_business_basic',
      'instagram_business_content_publish',
      'instagram_business_manage_insights',
    ],
    optional: [
      'instagram_business_manage_comments',
      'instagram_business_manage_messages',
    ],
  },
  {
    Provider: InstagramProvider,
    required: [
      'instagram_basic',
      'pages_show_list',
      'pages_read_engagement',
      'business_management',
      'instagram_content_publish',
      'instagram_manage_comments',
      'instagram_manage_insights',
    ],
    optional: ['pages_manage_metadata', 'instagram_manage_messages'],
  },
  {
    Provider: ThreadsProvider,
    required: [
      'threads_basic',
      'threads_content_publish',
      'threads_manage_insights',
    ],
    optional: [],
  },
];

describe('Meta dashboard OAuth', () => {
  const original = process.env;

  beforeEach(() => {
    process.env = {
      ...original,
      FRONTEND_URL: 'https://postiz.example.com',
      AUTOMATIONS_VERIFY_TOKEN: '',
      AUTOMATIONS_WEBHOOKS_ONLY: '',
    };
  });

  afterEach(() => {
    process.env = original;
  });

  it.each(dashboard)(
    '$Provider.name requests only publishing and analytics permissions without automations',
    async ({ Provider, required, optional }) => {
      const provider = new Provider();
      const requested = async () => {
        const { url } = await provider.generateAuthUrl();
        return new URL(url).searchParams.get('scope')!.split(',').sort();
      };

      expect(await requested()).toEqual([...required].sort());
      process.env.AUTOMATIONS_VERIFY_TOKEN = 'test';
      process.env.AUTOMATIONS_WEBHOOKS_ONLY = 'true';
      expect(await requested()).toEqual([...required].sort());
      process.env.AUTOMATIONS_WEBHOOKS_ONLY = 'false';
      expect(await requested()).toEqual([...required, ...optional].sort());
      expect(() =>
        provider.checkScopes(provider.scopes, required)
      ).not.toThrow();
      expect(() =>
        provider.checkScopes(provider.scopes, required.slice(1))
      ).toThrow();
    }
  );
});
