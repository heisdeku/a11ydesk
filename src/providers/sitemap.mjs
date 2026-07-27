/**
 * Discover URLs from a sitemap.xml (or sitemap index).
 * @param {object} opts
 * @param {string} opts.baseUrl - used when sitemap paths are relative
 * @param {string} [opts.sitemapUrl] - defaults to {baseUrl}/sitemap.xml
 * @param {string|null} [opts.urlFilter]
 * @param {number} [opts.limit]
 */
export async function resolveSitemapUrls({
  baseUrl,
  sitemapUrl,
  urlFilter = null,
  limit = 500,
} = {}) {
  const start = sitemapUrl || `${baseUrl.replace(/\/$/, '')}/sitemap.xml`
  const urls = await collectUrls(start, 0)
  const targets = []
  const seen = new Set()

  for (const loc of urls) {
    if (targets.length >= limit) break
    let pathname
    let url
    try {
      const u = new URL(loc)
      // keep only same-origin relative to base when possible
      pathname = u.pathname || '/'
      url = loc
    } catch {
      pathname = loc.startsWith('/') ? loc : `/${loc}`
      url = `${baseUrl.replace(/\/$/, '')}${pathname}`
    }

    pathname = pathname === '/' ? '/' : pathname.replace(/\/$/, '') || '/'
    if (urlFilter) {
      const want = urlFilter === '/' ? '/' : urlFilter.replace(/\/$/, '') || '/'
      if (want !== pathname) continue
    }
    if (seen.has(url)) continue
    seen.add(url)
    targets.push({
      url,
      pathname,
      title: pathname === '/' ? 'Home' : pathname,
      slug: pathname === '/' ? 'home' : pathname.replace(/^\//, ''),
      lang: 'en',
    })
  }

  return targets
}

async function collectUrls(sitemapUrl, depth) {
  if (depth > 3) return []
  const res = await fetch(sitemapUrl)
  if (!res.ok) throw new Error(`Failed to fetch sitemap ${sitemapUrl}: ${res.status}`)
  const xml = await res.text()

  const locs = [...xml.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/gi)].map((m) => m[1].trim())
  const isIndex = /<sitemapindex/i.test(xml)

  if (isIndex) {
    const nested = []
    for (const loc of locs) {
      nested.push(...(await collectUrls(loc, depth + 1)))
    }
    return nested
  }
  return locs
}
