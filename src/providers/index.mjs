import {resolveStaticUrls} from './static.mjs'
import {resolveSanityUrls} from './sanity.mjs'
import {resolveSitemapUrls} from './sitemap.mjs'

/**
 * Resolve scan targets from config.urls
 */
export async function resolveTargets(config, {baseUrl, lang = null, urlFilter = null} = {}) {
  const spec = config.urls || {provider: 'static', list: []}

  if (typeof spec.resolve === 'function') {
    const list = await spec.resolve({baseUrl, lang, urlFilter, config})
    return normalize(list, baseUrl, urlFilter)
  }

  const provider = spec.provider || 'static'

  if (provider === 'static') {
    return resolveStaticUrls({baseUrl, list: spec.list || [], urlFilter})
  }

  if (provider === 'sanity') {
    return resolveSanityUrls({
      baseUrl,
      locale: config.locale,
      query: spec.query,
      projectId: spec.projectId,
      dataset: spec.dataset,
      apiVersion: spec.apiVersion,
      token: spec.token,
      langFilter: lang,
      urlFilter,
    })
  }

  if (provider === 'sitemap') {
    return resolveSitemapUrls({
      baseUrl,
      sitemapUrl: spec.sitemapUrl,
      urlFilter,
      limit: spec.limit,
    })
  }

  throw new Error(`Unknown urls.provider "${provider}". Use static | sanity | sitemap.`)
}

function normalize(list, baseUrl, urlFilter) {
  return resolveStaticUrls({baseUrl, list, urlFilter})
}
