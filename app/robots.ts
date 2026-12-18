import { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const disallowedPaths = [
    '/admin/',
    '/dev/',
    '/vr-opplevelser/vipps-test',
    '/booking/manage/',
    '/en/booking/manage/',
    '/turnering/manage/',
    '/checkout/',
    '/gavekort/kvittering',
    '/gavekort/print/',
  ];

  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: disallowedPaths,
      },
      {
        userAgent: [
          'OAI-SearchBot',
          'ChatGPT-User',
          'GPTBot',
          'PerplexityBot',
          'Perplexity-User',
          'ClaudeBot',
          'Claude-SearchBot',
          'Applebot-Extended',
          'Google-Extended',
          'Bingbot',
        ],
        allow: ['/llms.txt', '/llms-full.txt', '/'],
        disallow: disallowedPaths,
      },
    ],
    sitemap: 'https://www.krsvr.no/sitemap.xml',
  };
}
