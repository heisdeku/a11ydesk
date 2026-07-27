// Design-focused WCAG AA report from pa11y-ci JSON.
// Deduplicates sitewide issues, one screenshot per unique finding, MD + DOCX.

import {createRequire} from 'node:module'
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import path from 'node:path'

const require = createRequire(import.meta.url)
const puppeteer = require('puppeteer')

const DESIGN_MATCHERS = [
  [/color-contrast/i, 'contrast'],
  [/contrast/i, 'contrast'],
  [/1_4_3|G18|G145/, 'contrast'],
  [/use-of-color|1_4_1/, 'colorOnly'],
  [/text-spacing|1_4_12/, 'textSpacing'],
  [/target-size|2_5_8|2_5_5/, 'targetSize'],
  [/reflow|1_4_10/, 'reflow'],
  [/resize-text|1_4_4/, 'resizeText'],
  [/focus-visible|2_4_7/, 'focusVisible'],
]

const CAT_TITLE = {
  contrast: 'Color contrast',
  colorOnly: 'Color alone',
  textSpacing: 'Text spacing',
  targetSize: 'Target size',
  reflow: 'Reflow',
  resizeText: 'Text resize',
  focusVisible: 'Focus visibility',
}

const CAT_WCAG = {
  contrast: 'WCAG 2.2 AA · 1.4.3 Contrast (Minimum) · 4.5:1 normal text / 3:1 large text',
  colorOnly: 'WCAG 2.2 AA · 1.4.1 Use of Color',
  textSpacing: 'WCAG 2.2 AA · 1.4.12 Text Spacing',
  targetSize: 'WCAG 2.2 AA · 2.5.8 Target Size (Minimum)',
  reflow: 'WCAG 2.2 AA · 1.4.10 Reflow',
  resizeText: 'WCAG 2.2 AA · 1.4.4 Resize Text',
  focusVisible: 'WCAG 2.2 AA · 2.4.7 Focus Visible',
}


/**
 * Generate design Markdown + Word report from a pa11y-ci JSON file.
 * @param {object} options
 */
export async function generateDesignReport(options = {}) {
  const cwd = options.cwd || process.cwd()
  const targetKey = options.targetKey || 'local'
  const targetMeta = options.targetMeta || {
    displayName: targetKey[0].toUpperCase() + targetKey.slice(1),
    baseUrl: options.baseUrl || 'http://localhost:3000',
    command: `a11ydesk --${targetKey} --report`,
  }
  const siteName = options.siteName || 'Website'
  const SITEWIDE = new Set(options.sitewideRegions || ['Header / navigation', 'Footer'])
  const reportPath = options.reportPath || path.join(cwd, `a11y-report.${targetKey}.json`)
  const legacyReportPath = path.join(cwd, 'a11y-report.json')
  const outDir = options.outputDir || path.join(cwd, options.outputRoot || 'a11y-reports', `${targetKey}-aa-design`)
  const imgDir = path.join(outDir, 'images')

  function loadReport() {
    for (const p of [reportPath, legacyReportPath]) {
      if (!existsSync(p)) continue
      try {
        const data = JSON.parse(readFileSync(p, 'utf8'))
        if (!data?.results || typeof data.results !== 'object') continue
        if (p === reportPath) return {data, path: p}
        const urls = Object.keys(data.results)
        const host = targetMeta.baseUrl.replace(/^https?:\/\//, '')
        if (urls.some((u) => u.includes(host) || (targetKey === 'local' && u.includes('localhost')))) {
          return {data, path: p}
        }
      } catch {
        /* next */
      }
    }
    throw new Error(
      `No valid a11y JSON for "${targetKey}".\nExpected: ${path.relative(cwd, reportPath)}\nRun scan with --report first.`,
    )
  }

  const {data: report, path: loadedReportPath} = loadReport()
  mkdirSync(imgDir, {recursive: true})
  console.log(`Design report · ${targetKey} · ${path.relative(cwd, loadedReportPath)}`)

  // ---------------------------------------------------------------------------
  // Parse & classify
  // ---------------------------------------------------------------------------

  function categorize(issue) {
    const blob = `${issue.code || ''} ${issue.message || ''} ${issue.runnerExtras?.help || ''}`
    for (const [re, cat] of DESIGN_MATCHERS) {
      if (re.test(blob)) return cat
    }
    return null
  }

  function extractText(ctx = '') {
    const m = ctx.match(/>([^<]{1,120})</)
    if (!m) return ''
    return m[1]
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/\s+/g, ' ')
      .trim()
  }

  function classHint(ctx = '') {
    return ctx.match(/class="([^"]{0,120})/)?.[1] || ''
  }

  function regionOf(issue) {
    const ctx = issue.context || ''
    const sel = issue.selector || ''
    if (/header/i.test(sel) || /hdr-/i.test(ctx) || /\bMenu\b|\bLogin\b/i.test(ctx)) {
      return 'Header / navigation'
    }
    if (/footer/i.test(sel)) return 'Footer'
    if (/hero-d-stage|#hero/i.test(sel) || /hero/i.test(sel)) return 'Hero'
    if (/blockquote/i.test(ctx) || /testimonial/i.test(sel + ctx)) return 'Testimonial'
    if (/New York|Chicago|Charlotte|globe|Location/i.test(ctx + sel)) return 'Location labels'
    if (/gradient-border|bg-white\/10|backdrop-blur/i.test(ctx)) return 'Buttons (glass / gradient)'
    if (/text-grey-600/i.test(ctx)) return 'Secondary text on dark'
    return 'Page content'
  }

  function visibleLabel(text, cls, region) {
    let t = (text || '').trim()
    // Drop quote-only / punctuation noise from partial text extracts
    t = t.replace(/^[“”"'\s]+/, '').replace(/[“”"'\s]+$/, '').trim()
    if (t.length === 1 || /^[^\w]+$/.test(t)) t = ''
    if (t && !t.startsWith('<') && t.length <= 72) return t
    if (/gradient-border|bg-white\/10|backdrop-blur/i.test(cls)) return 'Glass / gradient button'
    if (region === 'Footer' && /text-xs|leading-relaxed/i.test(cls)) return 'Footer legal / description'
    if (region === 'Footer') return 'Footer control'
    if (region === 'Header / navigation') return 'Header control'
    if (region === 'Hero') return 'Hero text or control'
    if (region === 'Testimonial') return 'Testimonial quote'
    if (/text-grey-600/i.test(cls)) return 'Muted secondary text'
    if (/text-off-white/i.test(cls)) return 'Off-white body text'
    if (/text-white/i.test(cls)) return 'White text'
    if (/text-xs|leading-relaxed/i.test(cls)) return 'Small body / legal text'
    return region || 'UI element'
  }

  function fingerprint(region, category, text, cls) {
    const label = visibleLabel(text, cls, region).toLowerCase().replace(/\s+/g, ' ').slice(0, 60)
    // Style treatment only — collapses layout/utility noise so the same visual issue maps once
    const styleKey = (cls.match(
      /text-grey-\d+|text-off-white|text-white|text-sm|text-xs|text-lg|text-base|gradient-border|bg-white\/\d+|backdrop-blur|font-medium|font-semibold|text-sigla|text-hoves|leading-relaxed|leading-snug/g,
    ) || [])
      .sort()
      .join(' ')
    // For sitewide chrome, collapse by region + style (not copy), so one footer legal finding covers all pages
    if (SITEWIDE.has(region)) {
      return `${region}::${category}::${styleKey || label}`
    }
    return `${region}::${category}::${label}::${styleKey}`
  }

  function recommendation(region, category, cls, text) {
    if (category !== 'contrast') {
      return 'Review against the cited WCAG success criterion and adjust the component styles accordingly.'
    }
    if (region === 'Header / navigation') {
      return 'Keep header controls at AA contrast on every background (fixed scrim/bar, or a light/dark header variant that both pass 4.5:1).'
    }
    if (region === 'Footer') {
      return 'Set footer text and CTA colors that meet 4.5:1 on the final footer background, including any gradient.'
    }
    if (region === 'Buttons (glass / gradient)' || /gradient-border|bg-white\/10|backdrop-blur/i.test(cls)) {
      return 'Increase fill opacity or place label text on a solid chip so button labels meet 4.5:1 over media.'
    }
    if (region === 'Hero' || /text-off-white|text-sigla/i.test(cls)) {
      return 'Test hero type against the darkest/busiest media frame, or add a scrim behind the text block.'
    }
    if (region === 'Secondary text on dark' || /text-grey-600/i.test(cls)) {
      return 'Use a lighter secondary token on dark surfaces (mid greys that work on white usually fail on charcoal).'
    }
    if (region === 'Testimonial') {
      return 'Lighten quote and attribution colors on dark panels so both meet AA at their rendered size.'
    }
    if (region === 'Location labels') {
      return 'Strengthen city labels (brighter type or a solid label plate). Relying on shadow alone is not enough for AA.'
    }
    if (/Menu|Login/i.test(text)) {
      return 'Raise contrast for header actions over live hero media (scrim or higher-contrast control styles).'
    }
    return 'Increase the contrast between text and its effective background to at least 4.5:1 (3:1 if the text qualifies as large).'
  }

  // Collect raw design issues, prefer English paths for examples (same chrome as locales)
  const raw = []
  let designRawCount = 0
  let nonDesignCount = 0

  for (const [url, issues] of Object.entries(report.results || {})) {
    let pathname = '/'
    try {
      pathname = new URL(url).pathname || '/'
    } catch {
      pathname = url
    }
    for (const issue of issues) {
      const category = categorize(issue)
      if (!category) {
        nonDesignCount++
        continue
      }
      designRawCount++
      const text = extractText(issue.context)
      const cls = classHint(issue.context)
      const region = regionOf(issue)
      raw.push({
        url,
        pathname,
        category,
        code: issue.code,
        message: (issue.message || '').split('(')[0].trim(),
        text,
        classHint: cls,
        selector: issue.selector || '',
        region,
        label: visibleLabel(text, cls, region),
        impact: issue.runnerExtras?.impact || 'serious',
        fp: fingerprint(region, category, text, cls),
      })
    }
  }

  // Deduplicate: one finding per fingerprint
  const uniqueMap = new Map()
  for (const item of raw) {
    if (!uniqueMap.has(item.fp)) {
      uniqueMap.set(item.fp, {
        ...item,
        pages: new Set([item.pathname]),
        count: 1,
        sitewide: SITEWIDE.has(item.region),
      })
    } else {
      const u = uniqueMap.get(item.fp)
      u.count++
      u.pages.add(item.pathname)
      // Prefer English home / shorter path as screenshot source
      const prefer =
        (item.pathname === '/' && u.pathname !== '/') ||
        (!item.pathname.startsWith('/fr') &&
          !item.pathname.startsWith('/zh') &&
          (u.pathname.startsWith('/fr') || u.pathname.startsWith('/zh')))
      if (prefer) {
        u.url = item.url
        u.pathname = item.pathname
        u.selector = item.selector
        u.text = item.text
        u.classHint = item.classHint
        u.label = item.label
        u.classHint = item.classHint
      }
      const generic = new Set([
        'UI control',
        'UI element',
        'Footer control',
        'Header control',
        'Hero text or control',
        item.region,
      ])
      if (generic.has(u.label) && item.label && !generic.has(item.label)) {
        u.label = item.label
      }
    }
  }

  const findings = [...uniqueMap.values()].sort((a, b) => {
    // Sitewide first, then by region, then by frequency
    if (a.sitewide !== b.sitewide) return a.sitewide ? -1 : 1
    if (a.region !== b.region) return a.region.localeCompare(b.region)
    return b.count - a.count
  })

  const sharedFindings = findings.filter((f) => f.sitewide || f.pages.size >= Math.max(3, Math.ceil(report.total * 0.5)))
  const pageFindings = findings.filter((f) => !sharedFindings.includes(f))

  // Group page-only findings by primary page (example URL path)
  const byPage = new Map()
  for (const f of pageFindings) {
    const key = f.pathname
    if (!byPage.has(key)) byPage.set(key, [])
    byPage.get(key).push(f)
  }

  // ---------------------------------------------------------------------------
  // Screenshots — one crop per unique finding
  // ---------------------------------------------------------------------------

  async function autoScroll(page) {
    await page.evaluate(async () => {
      await new Promise((resolve) => {
        let y = 0
        const step = window.innerHeight
        const t = setInterval(() => {
          window.scrollTo(0, y)
          y += step
          if (y >= document.body.scrollHeight) {
            clearInterval(t)
            setTimeout(resolve, 200)
          }
        }, 80)
      })
    })
  }

  async function captureFinding(browser, finding, index) {
    const page = await browser.newPage()
    try {
      await page.setViewport({width: 1440, height: 900})
      await page.emulateMediaFeatures([{name: 'prefers-reduced-motion', value: 'reduce'}])
      const res = await page.goto(finding.url, {waitUntil: 'networkidle2', timeout: 60000})
      if (!res || !res.ok()) {
        // Still try — some sites return soft 404 shells
      }
      await page.evaluate(() => {
        const el = document.querySelector('#leva__root')
        if (el) el.style.display = 'none'
      })
      await autoScroll(page)
      await new Promise((r) => setTimeout(r, 400))

      // Resolve element: CSS selector from scan, then visible text fallback
      const resolveKey = await page.evaluate(
        (selector, label) => {
          const mark = (el) => {
            if (!el) return null
            el.setAttribute('data-a11y-shot', '1')
            el.scrollIntoView({block: 'center', inline: 'nearest'})
            el.style.outline = '3px solid #c62828'
            el.style.outlineOffset = '3px'
            return true
          }
          try {
            const bySel = selector ? document.querySelector(selector) : null
            if (bySel) return mark(bySel) && 'selector'
          } catch {
            /* ignore invalid selectors */
          }
          const needle = (label || '').trim()
          if (needle.length >= 2 && needle.length <= 80) {
            const candidates = [...document.querySelectorAll('a,button,span,p,h1,h2,h3,h4,div,li,blockquote')]
            const match = candidates.find((el) => {
              const t = (el.textContent || '').replace(/\s+/g, ' ').trim()
              return t === needle || t.startsWith(needle.slice(0, 40))
            })
            if (match) return mark(match) && 'text'
          }
          return null
        },
        finding.selector,
        finding.label,
      )

      if (!resolveKey) return null

      await new Promise((r) => setTimeout(r, 120))

      const file = `issue-${String(index).padStart(2, '0')}.png`
      const out = path.join(imgDir, file)
      const handle = await page.$('[data-a11y-shot="1"]')
      if (!handle) return null

      const box = await handle.boundingBox()
      if (!box || box.width < 1 || box.height < 1) {
        await handle.dispose()
        return null
      }

      if (box.width > 1100 || box.height > 650) {
        const pad = 40
        const clip = {
          x: Math.max(0, box.x - pad),
          y: Math.max(0, box.y - pad),
          width: Math.min(1200, Math.ceil(box.width + pad * 2)),
          height: Math.min(700, Math.ceil(box.height + pad * 2)),
        }
        await page.screenshot({path: out, clip})
      } else {
        await handle.screenshot({path: out})
      }
      await handle.dispose()

      if (!existsSync(out)) return null
      return `images/${file}`
    } catch (err) {
      console.log(`  shot fail #${index}: ${err.message}`)
      return null
    } finally {
      await page.close()
    }
  }

  const browser = await puppeteer.launch({
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--force-prefers-reduced-motion'],
    defaultViewport: {width: 1440, height: 900},
  })

  console.log(`Capturing ${findings.length} unique finding screenshot(s)…`)
  let issueNum = 0
  for (const f of findings) {
    issueNum++
    process.stdout.write(`  [${issueNum}/${findings.length}] ${f.region} — ${f.label.slice(0, 40)} … `)
    try {
      f.image = await captureFinding(browser, f, issueNum)
      console.log(f.image ? 'ok' : 'skip')
    } catch (e) {
      f.image = null
      console.log('fail', e.message)
    }
  }
  await browser.close()

  // ---------------------------------------------------------------------------
  // Markdown (client-facing)
  // ---------------------------------------------------------------------------

  const today = new Date().toISOString().slice(0, 10)

  function esc(s) {
    return String(s || '').replace(/\|/g, '\\|')
  }

  function pagesLabel(set) {
    const list = [...set].sort()
    if (list.length >= report.total - 1) return 'All pages (shared component)'
    if (list.length > 6) return `${list.length} pages (e.g. ${list.slice(0, 3).map((p) => `\`${p}\``).join(', ')}…)`
    return list.map((p) => `\`${p}\``).join(', ')
  }

  function findingBlock(f, n) {
    const title =
      f.label && !['UI control', 'UI element', f.region].includes(f.label) ? f.label : f.region
    const heading =
      title === f.region ? `${n}. ${esc(f.region)}` : `${n}. ${esc(f.region)} — ${esc(title)}`

    const lines = [
      `### ${heading}`,
      '',
      `| | |`,
      `|---|---|`,
      `| **Issue type** | ${CAT_TITLE[f.category] || f.category} |`,
      `| **WCAG** | ${CAT_WCAG[f.category] || 'WCAG 2 AA'} |`,
      `| **Where** | ${pagesLabel(f.pages)} |`,
      `| **Example** | ${esc(f.url)} |`,
      '',
      '**Problem**',
      '',
      f.category === 'contrast'
        ? 'Foreground and background contrast is below the WCAG AA minimum for this text or control.'
        : esc(f.message || 'Does not meet the cited accessibility criterion.'),
      '',
      '**Fix**',
      '',
      recommendation(f.region, f.category, f.classHint, f.text),
      '',
    ]
    if (f.image) {
      lines.push('**Screenshot**', '', `![${esc(heading)}](${f.image})`, '')
    } else {
      lines.push('_No screenshot (element not found at capture time)._', '')
    }
    return lines.join('\n')
  }

  let n = 0
  const sharedBlocks = sharedFindings
    .map((f) => {
      n++
      return findingBlock(f, n)
    })
    .join('\n---\n\n')

  const pageSections = [...byPage.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([pathname, list]) => {
      const blocks = list
        .map((f) => {
          n++
          return findingBlock(f, n)
        })
        .join('\n---\n\n')
      return `## Page-specific — \`${pathname}\`\n\n${blocks}`
    })
    .join('\n\n')

  const uniqueCount = findings.length
  const withShots = findings.filter((f) => f.image).length

  const md = `# Accessibility design review

  | | |
  |---|---|
  | **Site** | ${siteName} |
  | **Environment** | ${targetMeta.displayName} — ${targetMeta.baseUrl} |
  | **Date** | ${today} |
  | **Standard** | WCAG 2.2 Level AA |
  | **Pages scanned** | ${report.total} |
  | **Unique design findings** | ${uniqueCount} |

  ---

  ## Summary

  Automated checks were run on **${report.total} pages**. This document lists **design-related** issues only (mainly color contrast).

  Shared UI (header, footer) is reported **once**, not once per page. Each finding includes a screenshot of the failing element.

  | | |
  |---|---:|
  | Pages scanned | ${report.total} |
  | Pages with no automated errors | ${report.passes} |
  | Total automated errors (all types) | ${report.errors} |
  | Design-related errors before dedupe | ${designRawCount} |
  | Unique design findings below | **${uniqueCount}** |
  | Findings with screenshots | ${withShots} |

  **Contrast targets:** normal text **4.5:1** · large text **3:1** · UI components **3:1** (WCAG 1.4.3 / 1.4.11).

  Engineering issues (e.g. duplicate SVG IDs) are out of scope here.

  ---

  ## Shared components

  Sitewide patterns. One fix here improves every page that uses the component.

  ${sharedBlocks || '_None._'}

  ---

  ## Page-specific findings

  ${pageSections || '_None after removing shared chrome._'}

  ---

  ## Recommended next steps

  1. **Header** — Keep Menu / Login and other header actions at AA contrast over all hero media (scrim or dedicated header theme).
  2. **Footer** — Raise legal, description, and CTA contrast on the dark footer.
  3. **Tokens** — Define separate secondary text colors for light vs dark backgrounds; mid greys that work on white often fail on charcoal.
  4. **Buttons** — Glass / gradient CTAs need a more opaque fill or solid label treatment over photography/video.
  5. **Content blocks** — Hero, testimonials, and map labels need the same contrast pass on dark or image-backed sections.
  6. **Design system** — Document approved AA color pairs for light, dark, and media contexts.

  ---

  ## Method

  | | |
  |---|---|
  | Command | \`${targetMeta.command}\` |
  | Data | \`${path.relative(cwd, loadedReportPath)}\` |
  | Tools | pa11y-ci · axe · HTML CodeSniffer |
  | Viewport | 1440×900 |
  | Screenshots | One crop per unique finding (red outline) |

  Contrast on video, canvas, and heavy gradients can vary by frame and may need a quick manual check. Content can differ across environments.

  ---

  ${targetMeta.displayName} · ${today} · ${uniqueCount} findings
  `

  writeFileSync(path.join(outDir, 'WCAG-AA-Design-Report.md'), md)
  writeFileSync(
    path.join(outDir, 'analysis.json'),
    JSON.stringify(
      {
        date: today,
        target: targetKey,
        baseUrl: targetMeta.baseUrl,
        sourceReport: path.relative(cwd, loadedReportPath),
        scanned: report.total,
        passes: report.passes,
        totalErrors: report.errors,
        designRawCount,
        nonDesignCount,
        uniqueFindings: uniqueCount,
        withScreenshots: withShots,
        findings: findings.map((f) => ({
          region: f.region,
          category: f.category,
          label: f.label,
          count: f.count,
          pages: [...f.pages],
          sitewide: f.sitewide,
          url: f.url,
          image: f.image,
          selector: f.selector,
        })),
      },
      null,
      2,
    ),
  )

  // ---------------------------------------------------------------------------
  // Word document (.docx) — client-ready, images embedded
  // ---------------------------------------------------------------------------

  function pngSize(buf) {
    if (buf.length < 24 || buf.toString('ascii', 1, 4) !== 'PNG') return {width: 800, height: 600}
    return {width: buf.readUInt32BE(16), height: buf.readUInt32BE(20)}
  }

  function fitImage(buf, maxW = 540) {
    const {width, height} = pngSize(buf)
    if (!width || !height) return {width: maxW, height: Math.round(maxW * 0.6), data: buf}
    const w = Math.min(maxW, width)
    const h = Math.round((height / width) * w)
    return {width: w, height: h, data: buf}
  }

  function kvTable(rows) {
    const border = {style: BorderStyle.SINGLE, size: 4, color: 'CCCCCC'}
    const borders = {top: border, bottom: border, left: border, right: border}
    const col1 = 2200
    const col2 = 7160
    return new Table({
      width: {size: col1 + col2, type: WidthType.DXA},
      columnWidths: [col1, col2],
      rows: rows.map(([k, v], i) =>
        new TableRow({
          children: [
            new TableCell({
              borders,
              width: {size: col1, type: WidthType.DXA},
              shading: {fill: i === 0 ? 'F3F4F6' : 'FAFAFA', type: ShadingType.CLEAR},
              margins: {top: 60, bottom: 60, left: 100, right: 100},
              children: [new Paragraph({children: [new TextRun({text: k, bold: true, size: 20, font: 'Arial'})]})],
            }),
            new TableCell({
              borders,
              width: {size: col2, type: WidthType.DXA},
              margins: {top: 60, bottom: 60, left: 100, right: 100},
              children: [new Paragraph({children: [new TextRun({text: String(v), size: 20, font: 'Arial'})]})],
            }),
          ],
        }),
      ),
    })
  }

  function p(text, opts = {}) {
    return new Paragraph({
      spacing: {after: opts.after ?? 120, before: opts.before ?? 0},
      ...opts.para,
      children: [
        new TextRun({
          text: text || '',
          font: 'Arial',
          size: opts.size ?? 22,
          bold: opts.bold,
          italics: opts.italics,
          color: opts.color,
        }),
      ],
    })
  }

  function h1(text) {
    return new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: {before: 280, after: 160},
      children: [new TextRun({text, font: 'Arial', bold: true, size: 32})],
    })
  }

  function h2(text) {
    return new Paragraph({
      heading: HeadingLevel.HEADING_2,
      spacing: {before: 240, after: 120},
      children: [new TextRun({text, font: 'Arial', bold: true, size: 26})],
    })
  }

  function h3(text) {
    return new Paragraph({
      heading: HeadingLevel.HEADING_3,
      spacing: {before: 200, after: 100},
      children: [new TextRun({text, font: 'Arial', bold: true, size: 24})],
    })
  }

  function findingDocxParts(f, n) {
    const title =
      f.label && !['UI control', 'UI element', f.region].includes(f.label) ? f.label : f.region
    const heading = title === f.region ? `${n}. ${f.region}` : `${n}. ${f.region} — ${title}`
    const parts = [
      h3(heading),
      kvTable([
        ['Issue type', CAT_TITLE[f.category] || f.category],
        ['WCAG', CAT_WCAG[f.category] || 'WCAG 2 AA'],
        ['Where', pagesLabel(f.pages)],
        ['Example', f.url],
      ]),
      p('Problem', {bold: true, before: 160, after: 60, size: 20}),
      p(
        f.category === 'contrast'
          ? 'Foreground and background contrast is below the WCAG AA minimum for this text or control.'
          : f.message || 'Does not meet the cited accessibility criterion.',
        {after: 100},
      ),
      p('Fix', {bold: true, before: 80, after: 60, size: 20}),
      p(recommendation(f.region, f.category, f.classHint, f.text), {after: 120}),
    ]

    if (f.image) {
      const abs = path.join(outDir, f.image)
      if (existsSync(abs)) {
        const buf = readFileSync(abs)
        const {width, height, data} = fitImage(buf, 540)
        parts.push(p('Screenshot', {bold: true, before: 60, after: 80, size: 20}))
        parts.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: {after: 200},
            children: [
              new ImageRun({
                type: 'png',
                data,
                transformation: {width, height},
                altText: {
                  name: heading,
                  description: `Screenshot for finding: ${heading}`,
                  title: heading,
                },
              }),
            ],
          }),
        )
      }
    } else {
      parts.push(p('No screenshot (element not found at capture time).', {italics: true, after: 160}))
    }
    return parts
  }

  const {
    Document,
    Packer,
    Paragraph,
    TextRun,
    Table,
    TableRow,
    TableCell,
    ImageRun,
    Header,
    Footer,
    HeadingLevel,
    AlignmentType,
    BorderStyle,
    WidthType,
    ShadingType,
    PageNumber,
    LevelFormat,
  } = require('docx')

  const children = []

  children.push(
    new Paragraph({
      spacing: {after: 80},
      children: [new TextRun({text: 'Accessibility design review', font: 'Arial', bold: true, size: 40})],
    }),
    p('${siteName}', {size: 22, after: 200, color: '444444'}),
    kvTable([
      ['Environment', `${targetMeta.displayName} — ${targetMeta.baseUrl}`],
      ['Date', today],
      ['Standard', 'WCAG 2.2 Level AA'],
      ['Pages scanned', String(report.total)],
      ['Unique design findings', String(uniqueCount)],
    ]),
  )

  children.push(h1('1. Summary'))
  children.push(
    p(
      `Automated checks were run on ${report.total} pages. This document lists design-related issues only (mainly color contrast). Shared UI (header, footer) is reported once, not once per page. Each finding includes a screenshot of the failing element.`,
      {after: 160},
    ),
  )
  children.push(
    kvTable([
      ['Pages scanned', String(report.total)],
      ['Pages with no automated errors', String(report.passes)],
      ['Total automated errors (all types)', String(report.errors)],
      ['Design-related errors before dedupe', String(designRawCount)],
      ['Unique design findings', String(uniqueCount)],
      ['Findings with screenshots', String(withShots)],
    ]),
  )
  children.push(
    p(
      'Contrast targets: normal text 4.5:1 · large text 3:1 · UI components 3:1 (WCAG 1.4.3 / 1.4.11).',
      {before: 160, after: 80},
    ),
  )
  children.push(p('Engineering issues (e.g. duplicate SVG IDs) are out of scope here.', {after: 200}))

  children.push(h1('2. Shared components'))
  children.push(
    p('Sitewide patterns. One fix here improves every page that uses the component.', {after: 160}),
  )

  let docN = 0
  if (sharedFindings.length === 0) {
    children.push(p('None.', {italics: true}))
  } else {
    for (const f of sharedFindings) {
      docN++
      children.push(...findingDocxParts(f, docN))
    }
  }

  children.push(h1('3. Page-specific findings'))
  if (byPage.size === 0) {
    children.push(p('None after removing shared chrome.', {italics: true}))
  } else {
    for (const [pathname, list] of [...byPage.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      children.push(h2(`Page — ${pathname}`))
      for (const f of list) {
        docN++
        children.push(...findingDocxParts(f, docN))
      }
    }
  }

  children.push(h1('4. Recommended next steps'))
  const nextSteps = [
    'Header — Keep Menu / Login and other header actions at AA contrast over all hero media (scrim or dedicated header theme).',
    'Footer — Raise legal, description, and CTA contrast on the dark footer.',
    'Tokens — Define separate secondary text colors for light vs dark backgrounds; mid greys that work on white often fail on charcoal.',
    'Buttons — Glass / gradient CTAs need a more opaque fill or solid label treatment over photography/video.',
    'Content blocks — Hero, testimonials, and map labels need the same contrast pass on dark or image-backed sections.',
    'Design system — Document approved AA color pairs for light, dark, and media contexts.',
  ]
  for (const step of nextSteps) {
    children.push(
      new Paragraph({
        numbering: {reference: 'steps', level: 0},
        spacing: {after: 80},
        children: [new TextRun({text: step, font: 'Arial', size: 22})],
      }),
    )
  }

  children.push(h1('5. Method'))
  children.push(
    kvTable([
      ['Command', targetMeta.command],
      ['Data', path.relative(cwd, loadedReportPath)],
      ['Tools', 'pa11y-ci · axe · HTML CodeSniffer'],
      ['Viewport', '1440×900'],
      ['Screenshots', 'One crop per unique finding (red outline)'],
    ]),
  )
  children.push(
    p(
      'Contrast on video, canvas, and heavy gradients can vary by frame and may need a quick manual check. Content can differ across environments.',
      {before: 160, after: 200},
    ),
  )
  children.push(
    p(`${targetMeta.displayName} · ${today} · ${uniqueCount} findings`, {
      italics: true,
      size: 18,
      color: '666666',
    }),
  )

  const docxPath = path.join(outDir, 'WCAG-AA-Design-Report.docx')
  const doc = new Document({
    styles: {
      default: {document: {run: {font: 'Arial', size: 22}}},
      paragraphStyles: [
        {
          id: 'Heading1',
          name: 'Heading 1',
          basedOn: 'Normal',
          next: 'Normal',
          quickFormat: true,
          run: {size: 32, bold: true, font: 'Arial', color: '111111'},
          paragraph: {spacing: {before: 280, after: 160}, outlineLevel: 0},
        },
        {
          id: 'Heading2',
          name: 'Heading 2',
          basedOn: 'Normal',
          next: 'Normal',
          quickFormat: true,
          run: {size: 26, bold: true, font: 'Arial', color: '111111'},
          paragraph: {spacing: {before: 240, after: 120}, outlineLevel: 1},
        },
        {
          id: 'Heading3',
          name: 'Heading 3',
          basedOn: 'Normal',
          next: 'Normal',
          quickFormat: true,
          run: {size: 24, bold: true, font: 'Arial', color: '111111'},
          paragraph: {spacing: {before: 200, after: 100}, outlineLevel: 2},
        },
      ],
    },
    numbering: {
      config: [
        {
          reference: 'steps',
          levels: [
            {
              level: 0,
              format: LevelFormat.DECIMAL,
              text: '%1.',
              alignment: AlignmentType.LEFT,
              style: {paragraph: {indent: {left: 720, hanging: 360}}},
            },
          ],
        },
      ],
    },
    sections: [
      {
        properties: {
          page: {
            size: {width: 12240, height: 15840},
            margin: {top: 1080, right: 1080, bottom: 1080, left: 1080},
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: '${siteName} · Accessibility design review',
                    font: 'Arial',
                    size: 16,
                    color: '666666',
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({text: `${targetMeta.displayName}  ·  Page `, font: 'Arial', size: 16, color: '666666'}),
                  new TextRun({children: [PageNumber.CURRENT], font: 'Arial', size: 16, color: '666666'}),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  })

  const docxBuffer = await Packer.toBuffer(doc)
  writeFileSync(docxPath, docxBuffer)

  console.log('\n---')
  console.log(`Unique design findings: ${uniqueCount} (raw design errors: ${designRawCount})`)
  console.log(`Screenshots: ${withShots}/${uniqueCount}`)
  console.log(`Markdown: ${path.relative(cwd, path.join(outDir, 'WCAG-AA-Design-Report.md'))}`)
  console.log(`Word:     ${path.relative(cwd, docxPath)}`)

  return { outDir, mdPath: path.join(outDir, "WCAG-AA-Design-Report.md"), docxPath: path.join(outDir, "WCAG-AA-Design-Report.docx"), uniqueCount }
}
