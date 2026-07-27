/**
 * @param {object} opts
 * @param {string} opts.baseUrl
 * @param {string[]} [opts.list]
 * @param {string|null} [opts.urlFilter]
 */
export async function resolveStaticUrls({baseUrl, list = [], urlFilter = null}) {
  const targets = []
  const seen = new Set()

  for (const entry of list) {
    let pathname
    let title
    if (typeof entry === 'string') {
      if (entry.startsWith('http')) {
        const u = new URL(entry)
        pathname = u.pathname || '/'
      } else {
        pathname = entry.startsWith('/') ? entry : `/${entry}`
      }
      title = pathname === '/' ? 'Home' : pathname
    } else {
      pathname = entry.path || entry.pathname || '/'
      title = entry.title || pathname
    }

    pathname = pathname === '/' ? '/' : pathname.replace(/\/$/, '') || '/'
    if (urlFilter) {
      const want = urlFilter === '/' ? '/' : urlFilter.replace(/\/$/, '') || '/'
      if (want !== pathname) continue
    }

    const url = pathname === '/' ? `${baseUrl}/` : `${baseUrl}${pathname}`
    if (seen.has(url)) continue
    seen.add(url)
    targets.push({
      url: pathname === '/' ? `${baseUrl}/` : `${baseUrl}${pathname}`,
      pathname,
      title,
      slug: pathname === '/' ? 'home' : pathname.replace(/^\//, ''),
      lang: entry?.lang || 'en',
    })
  }

  return targets
}
