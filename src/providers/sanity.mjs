/**
 * Fetch page URLs from Sanity.
 * Requires optional peer @sanity/client and env:
 *   SANITY_PROJECT_ID or NEXT_PUBLIC_SANITY_PROJECT_ID
 *   SANITY_DATASET or NEXT_PUBLIC_SANITY_DATASET
 *   SANITY_API_READ_TOKEN (optional)
 */
export async function resolveSanityUrls({
  baseUrl,
  locale = {},
  query,
  projectId,
  dataset,
  apiVersion,
  token,
  langFilter = null,
  urlFilter = null,
} = {}) {
  let createClient
  try {
    ;({createClient} = await import('@sanity/client'))
  } catch {
    throw new Error(
      'Sanity URL provider requires @sanity/client. Install: npm i @sanity/client',
    )
  }

  const pid =
    projectId ||
    process.env.SANITY_PROJECT_ID ||
    process.env.NEXT_PUBLIC_SANITY_PROJECT_ID
  const ds =
    dataset || process.env.SANITY_DATASET || process.env.NEXT_PUBLIC_SANITY_DATASET || 'production'
  if (!pid) {
    throw new Error(
      'Missing Sanity project id (SANITY_PROJECT_ID or NEXT_PUBLIC_SANITY_PROJECT_ID)',
    )
  }

  const defaultLocale = locale.default || 'en'
  const locales = new Set(locale.locales || [defaultLocale])
  const homeSlug = locale.homeSlug || 'home'

  const groq =
    query ||
    `*[_type == "page" && defined(slug.current)]
      | order(coalesce(language, "en") asc, slug.current asc) {
        "slug": slug.current,
        "lang": coalesce(language, "en"),
        "title": coalesce(title, name, slug.current)
      }`

  const client = createClient({
    projectId: pid,
    dataset: ds,
    apiVersion: apiVersion || process.env.NEXT_PUBLIC_SANITY_API_VERSION || '2025-09-25',
    useCdn: true,
    token: token || process.env.SANITY_API_READ_TOKEN,
  })

  const pages = await client.fetch(groq)
  const targets = []
  const seen = new Set()

  function localizePath(pathname, lang) {
    const clean = pathname.startsWith('/') ? pathname : `/${pathname}`
    if (lang === defaultLocale) return clean
    return `/${lang}${clean === '/' ? '' : clean}`
  }

  for (const page of pages || []) {
    if (!page?.slug) continue
    if (langFilter && page.lang !== langFilter) continue
    const lang = locales.has(page.lang) ? page.lang : defaultLocale
    const pathname =
      page.slug === homeSlug ? localizePath('/', lang) : localizePath(`/${page.slug}`, lang)

    if (urlFilter) {
      const want = urlFilter === '/' ? '/' : urlFilter.replace(/\/$/, '') || '/'
      const got = pathname === '/' ? '/' : pathname.replace(/\/$/, '')
      if (want !== got) continue
    }

    const url = `${baseUrl}${pathname === '/' ? '/' : pathname}`
    const normalized = pathname === '/' ? `${baseUrl}/` : `${baseUrl}${pathname}`
    if (seen.has(normalized)) continue
    seen.add(normalized)

    targets.push({
      url: normalized,
      pathname: pathname === '/' ? '/' : pathname,
      title: page.title || page.slug,
      slug: page.slug,
      lang: page.lang || defaultLocale,
    })
  }

  targets.sort((a, b) => {
    if (a.slug === homeSlug && a.lang === defaultLocale) return -1
    if (b.slug === homeSlug && b.lang === defaultLocale) return 1
    return a.url.localeCompare(b.url)
  })

  return targets
}
