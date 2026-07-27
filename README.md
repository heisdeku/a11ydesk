# a11ydesk

**Accessibility design desk** — scan multi-page sites, dedupe design findings, capture **one screenshot per unique issue**, and ship **client-ready Markdown + Word** reports.

Built for product and design teams who need more than a raw axe dump: shared chrome (header/footer) is listed once, each finding is explained in plain language, and you can open a `.docx` without converting Markdown yourself.

## Features

- **Multi-environment scans** — `local` / `staging` / `production` (or any names you define)
- **URL discovery**
  - static path lists
  - Sanity CMS pages (`@sanity/client`)
  - `sitemap.xml` (including sitemap indexes)
  - custom async resolver
- **CLI scan** via [pa11y-ci](https://github.com/pa11y/pa11y-ci) (axe + HTML CodeSniffer)
- **Design report**
  - design-related issues only (contrast, spacing, targets, …)
  - **deduped** sitewide findings
  - **per-issue screenshot** crops
  - **Markdown + Word (`.docx`)** with embedded images
- **Visual mode** — full-page annotated HTML dashboards

## Install

```bash
npm install -D a11ydesk
# optional, for Sanity URL discovery:
npm install -D @sanity/client
```

Or run without installing:

```bash
npx a11ydesk --help
```

## Quick start

1. Add `a11ydesk.config.mjs` in your project root (see [`examples/a11ydesk.config.mjs`](./examples/a11ydesk.config.mjs)).

2. Add scripts:

```json
{
  "scripts": {
    "a11y": "a11ydesk",
    "a11y:local": "a11ydesk --local",
    "a11y:local:report": "a11ydesk --local --report",
    "a11y:staging:report": "a11ydesk --staging --report",
    "a11y:production:report": "a11ydesk --production --report"
  }
}
```

3. Run:

```bash
# list URLs that would be scanned
a11ydesk --local --list

# CLI scan
a11ydesk --staging

# full client pack: JSON + MD + DOCX + screenshots
a11ydesk --staging --report

# rebuild design pack from existing a11y-report.<target>.json
a11ydesk --staging --design-only
```

## Output

```
a11y-report.staging.json
a11y-reports/staging-aa-design/
  WCAG-AA-Design-Report.md
  WCAG-AA-Design-Report.docx   ← share with clients
  analysis.json
  images/issue-01.png …
```

## Configuration

`a11ydesk.config.mjs`:

```js
export default {
  siteName: 'Acme Marketing',
  defaultTarget: 'local',
  environments: {
    local: 'http://localhost:3000',
    staging: 'https://staging.example.com',
    production: 'https://www.example.com',
  },
  urls: {
    provider: 'static', // or 'sanity' | 'sitemap'
    list: ['/', '/about', '/pricing'],
  },
  locale: {
    default: 'en',
    locales: ['en', 'fr'],
    homeSlug: 'home',
  },
  sitewideRegions: ['Header / navigation', 'Footer'],
  outputDir: 'a11y-reports',
  pa11y: {
    standard: 'WCAG2AA',
    runners: ['axe', 'htmlcs'],
    hideElements: '#leva__root, [class*="leva-"]',
  },
}
```

### Sanity

```js
urls: { provider: 'sanity' }
```

Requires env:

- `SANITY_PROJECT_ID` or `NEXT_PUBLIC_SANITY_PROJECT_ID`
- `SANITY_DATASET` or `NEXT_PUBLIC_SANITY_DATASET`
- `SANITY_API_READ_TOKEN` (optional)

### Sitemap

```js
urls: {
  provider: 'sitemap',
  sitemapUrl: 'https://www.example.com/sitemap.xml',
}
```

### Custom resolver

```js
urls: {
  async resolve({ baseUrl }) {
    return ['/', '/docs', '/blog']
  },
}
```

## CLI reference

| Flag | Description |
|------|-------------|
| `--local` / `--staging` / `--production` | Environment from config |
| `--base <url>` | Override base URL |
| `--report` | JSON + design MD/DOCX |
| `--visual` | Full-page annotated HTML |
| `--list` | Print URLs only |
| `--design-only` | Design pack from existing JSON |
| `--lang <code>` | Locale filter |
| `--url <path>` | Single path |
| `--config <path>` | Config file path |

## Programmatic API

```js
import {loadConfig, resolveTargets, generateDesignReport} from 'a11ydesk'

const config = await loadConfig()
const targets = await resolveTargets(config, {baseUrl: 'https://staging.example.com'})
await generateDesignReport({
  cwd: process.cwd(),
  targetKey: 'staging',
  targetMeta: {
    displayName: 'Staging',
    baseUrl: 'https://staging.example.com',
    command: 'a11ydesk --staging --report',
  },
  siteName: config.siteName,
})
```

## Requirements

- Node.js **20+**
- Chromium download via Puppeteer (first install)

## Origin

Extracted from production marketing-site workflows (multi-env Sanity + Next.js) and generalized for any site.

## License

MIT © heisdeku
