import {existsSync} from 'node:fs'
import path from 'node:path'
import {pathToFileURL} from 'node:url'

const DEFAULT_ENVIRONMENTS = {
  local: 'http://localhost:3000',
  staging: 'http://localhost:3000',
  production: 'http://localhost:3000',
}

const DEFAULT_PA11Y = {
  standard: 'WCAG2AA',
  runners: ['axe', 'htmlcs'],
  timeout: 60000,
  wait: 2500,
  concurrency: 2,
  chromeLaunchConfig: {
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--force-prefers-reduced-motion'],
  },
  hideElements: 'vercel-live-feedback, #sanity-visual-editing, #leva__root, [class*="leva-"]',
  reporter: 'cli',
}

/**
 * Load optional a11ydesk.config.mjs from cwd (or A11YDESK_CONFIG).
 * @returns {Promise<object>}
 */
export async function loadConfig(cwd = process.cwd()) {
  const explicit = process.env.A11YDESK_CONFIG
  const candidates = [
    explicit,
    path.join(cwd, 'a11ydesk.config.mjs'),
    path.join(cwd, 'a11ydesk.config.js'),
  ].filter(Boolean)

  let user = {}
  for (const file of candidates) {
    if (!existsSync(file)) continue
    const mod = await import(pathToFileURL(path.resolve(file)).href)
    user = mod.default || mod
    break
  }

  return {
    siteName: user.siteName || 'Website',
    defaultTarget: user.defaultTarget || 'local',
    environments: {...DEFAULT_ENVIRONMENTS, ...(user.environments || {})},
    pa11y: {
      ...DEFAULT_PA11Y,
      ...(user.pa11y || {}),
      chromeLaunchConfig: {
        ...DEFAULT_PA11Y.chromeLaunchConfig,
        ...(user.pa11y?.chromeLaunchConfig || {}),
        args:
          user.pa11y?.chromeLaunchConfig?.args || DEFAULT_PA11Y.chromeLaunchConfig.args,
      },
    },
    /** @type {'static'|'sanity'|'sitemap'|'custom'} */
    urls: user.urls || {provider: 'static', list: []},
    locale: {
      default: user.locale?.default || 'en',
      locales: user.locale?.locales || ['en'],
      homeSlug: user.locale?.homeSlug || 'home',
    },
    sitewideRegions: user.sitewideRegions || ['Header / navigation', 'Footer'],
    outputDir: user.outputDir || 'a11y-reports',
    cwd,
  }
}

export function resolveBaseUrl(config, {target, base} = {}) {
  if (base) return String(base).replace(/\/$/, '')
  const key = target || config.defaultTarget
  const url = config.environments[key]
  if (!url) {
    throw new Error(
      `Unknown target "${key}". Define environments.${key} in a11ydesk.config.mjs or pass --base.`,
    )
  }
  return String(url).replace(/\/$/, '')
}

export function resolveTargetLabel(config, baseUrl, {target, base} = {}) {
  if (base && !target) return 'custom'
  if (target) return target
  for (const [name, url] of Object.entries(config.environments)) {
    if (String(url).replace(/\/$/, '') === baseUrl) return name
  }
  return config.defaultTarget
}
