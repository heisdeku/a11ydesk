/**
 * Example a11ydesk configuration.
 * Copy to your project root as a11ydesk.config.mjs and edit.
 */
export default {
  siteName: 'My Product Site',

  // Which target is used when you run `a11ydesk` with no flags
  defaultTarget: 'local',

  environments: {
    local: 'http://localhost:3000',
    staging: 'https://staging.example.com',
    production: 'https://www.example.com',
  },

  // How to discover URLs — pick one provider
  urls: {
    // Static list
    provider: 'static',
    list: ['/', '/about', '/pricing', '/contact'],

    // Or Sanity CMS pages:
    // provider: 'sanity',
    // projectId: process.env.SANITY_PROJECT_ID,
    // dataset: 'production',

    // Or sitemap:
    // provider: 'sitemap',
    // sitemapUrl: 'https://www.example.com/sitemap.xml',
  },

  locale: {
    default: 'en',
    locales: ['en', 'fr', 'de'],
    homeSlug: 'home', // Sanity only: slug that maps to "/"
  },

  // Regions treated as shared chrome (reported once)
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
