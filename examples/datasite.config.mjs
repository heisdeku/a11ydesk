/**
 * Config used by the Datasite marketing site (Sanity-driven pages).
 * Example of the original project integration this package was extracted from.
 */
export default {
  siteName: 'Datasite marketing website',
  defaultTarget: 'local',
  environments: {
    local: 'http://localhost:3000',
    staging: 'https://staging.datasite.com',
    production: 'https://www.datasite.com',
  },
  urls: {
    provider: 'sanity',
  },
  locale: {
    default: 'en',
    locales: ['en', 'fr', 'de', 'zh', 'ja', 'es', 'it', 'pt'],
    homeSlug: 'home',
  },
  sitewideRegions: ['Header / navigation', 'Footer'],
  outputDir: 'a11y-reports',
  pa11y: {
    standard: 'WCAG2AA',
    runners: ['axe', 'htmlcs'],
    timeout: 60000,
    wait: 2500,
    concurrency: 2,
    hideElements: 'vercel-live-feedback, #sanity-visual-editing, #leva__root, [class*="leva-"]',
  },
}
