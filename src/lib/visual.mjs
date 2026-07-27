import {createRequire} from 'node:module'
import {mkdirSync, writeFileSync} from 'node:fs'
import path from 'node:path'
import {slugifyPath} from './scan.mjs'

const require = createRequire(import.meta.url)

const COLORS = {error: '#e5484d', warning: '#f5a623', notice: '#3b82f6'}

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c])
}

async function autoScroll(page) {
  await page.evaluate(async () => {
    await new Promise((resolve) => {
      let y = 0
      const step = window.innerHeight
      const timer = setInterval(() => {
        window.scrollTo(0, y)
        y += step
        if (y >= document.body.scrollHeight) {
          clearInterval(timer)
          window.scrollTo(0, 0)
          setTimeout(resolve, 400)
        }
      }, 120)
    })
  })
}

async function runVisualPage(pa11y, puppeteer, target, outDir, browser, pa11yDefaults) {
  const lang = target.lang || 'en'
  const id = `${lang}--${slugifyPath(target.pathname)}`
  const outPng = path.join(outDir, `${id}.png`)
  const outHtml = path.join(outDir, `${id}.html`)
  const outPngRel = path.basename(outPng)
  const chromeArgs = pa11yDefaults.chromeLaunchConfig?.args || []

  console.log(`  visual: ${target.url}`)

  const results = await pa11y(target.url, {
    standard: pa11yDefaults.standard,
    runners: pa11yDefaults.runners,
    timeout: pa11yDefaults.timeout,
    wait: pa11yDefaults.wait,
    hideElements: pa11yDefaults.hideElements,
    chromeLaunchConfig: {args: chromeArgs},
  })

  const issues = results.issues.filter((i) => i.selector)
  console.log(`    ${results.issues.length} issues (${issues.length} located)`)

  const page = await browser.newPage()
  try {
    await page.emulateMediaFeatures([{name: 'prefers-reduced-motion', value: 'reduce'}])
    await page.goto(target.url, {waitUntil: 'networkidle2', timeout: 60000})
    await autoScroll(page)

    await page.evaluate(
      (issueList, colors) => {
        issueList.forEach((issue, idx) => {
          let el
          try {
            el = document.querySelector(issue.selector)
          } catch {
            el = null
          }
          if (!el) return
          const color = colors[issue.type] || colors.error
          el.style.outline = `3px solid ${color}`
          el.style.outlineOffset = '1px'
          const badge = document.createElement('span')
          badge.textContent = String(idx + 1)
          Object.assign(badge.style, {
            position: 'absolute',
            zIndex: '2147483647',
            background: color,
            color: '#fff',
            font: '700 12px/1 monospace',
            padding: '3px 5px',
            borderRadius: '4px',
            transform: 'translate(-2px, -2px)',
            pointerEvents: 'none',
          })
          const r = el.getBoundingClientRect()
          badge.style.top = `${r.top + window.scrollY}px`
          badge.style.left = `${r.left + window.scrollX}px`
          document.body.appendChild(badge)
        })
      },
      issues,
      COLORS,
    )

    await page.screenshot({path: outPng, fullPage: true})
  } finally {
    await page.close()
  }

  const rows = issues
    .map((i, idx) => {
      const color = COLORS[i.type] || COLORS.error
      return `<tr>
        <td><span style="background:${color};color:#fff;padding:2px 6px;border-radius:4px;font-family:monospace">${idx + 1}</span></td>
        <td>${i.type}</td>
        <td>${escapeHtml(i.message)}</td>
        <td><code>${escapeHtml(i.selector)}</code></td>
        <td><code>${escapeHtml((i.context || '').slice(0, 160))}</code></td>
      </tr>`
    })
    .join('\n')

  const html = `<!doctype html><meta charset="utf-8"><title>A11y — ${escapeHtml(target.title)}</title>
<style>
  body{font:14px/1.5 system-ui,sans-serif;margin:24px;color:#111}
  h1{font-size:18px} a{color:#2563eb}
  table{border-collapse:collapse;width:100%;margin-top:16px}
  td,th{border:1px solid #ddd;padding:8px;vertical-align:top;text-align:left;font-size:13px}
  th{background:#f6f6f6} code{font-size:12px;word-break:break-all}
  img{max-width:100%;border:1px solid #ddd;margin-top:16px}
</style>
<p><a href="index.html">← All pages</a></p>
<h1>${escapeHtml(target.title)} <small style="color:#666">[${escapeHtml(lang)}]</small></h1>
<p><a href="${escapeHtml(target.url)}">${escapeHtml(target.url)}</a></p>
<p>${results.issues.length} total issues · ${issues.length} located on the page.</p>
<img src="${outPngRel}" alt="Annotated screenshot of ${escapeHtml(target.title)}">
<table><thead><tr><th>#</th><th>Type</th><th>Issue</th><th>Selector</th><th>Context</th></tr></thead>
<tbody>${rows}</tbody></table>`

  writeFileSync(outHtml, html)

  return {
    id,
    title: target.title,
    lang,
    url: target.url,
    pathname: target.pathname,
    issueCount: results.issues.length,
    locatedCount: issues.length,
    htmlFile: path.basename(outHtml),
    pngFile: path.basename(outPng),
  }
}

/**
 * Full-page annotated visual report for each target URL.
 * @returns {Promise<number>} exit code 0 | 2
 */
export async function runVisual(targets, targetLabel, {cwd, pa11yDefaults, outputRoot = 'a11y-visual'} = {}) {
  const pa11y = require('pa11y')
  const puppeteer = require('puppeteer')
  const outDir = path.join(cwd, outputRoot, targetLabel)
  mkdirSync(outDir, {recursive: true})

  console.log(`\nVisual reports → ${path.relative(cwd, outDir)}/\n`)

  const chromeArgs = pa11yDefaults.chromeLaunchConfig?.args || []
  const browser = await puppeteer.launch({
    args: chromeArgs,
    defaultViewport: {width: 1440, height: 900},
  })

  const summaries = []
  try {
    for (const target of targets) {
      try {
        summaries.push(await runVisualPage(pa11y, puppeteer, target, outDir, browser, pa11yDefaults))
      } catch (err) {
        console.error(`  failed: ${target.url}`)
        console.error(`    ${err.message || err}`)
        summaries.push({
          id: `${target.lang || 'en'}--${slugifyPath(target.pathname)}`,
          title: target.title,
          lang: target.lang || 'en',
          url: target.url,
          pathname: target.pathname,
          issueCount: null,
          locatedCount: null,
          error: String(err.message || err),
          htmlFile: null,
          pngFile: null,
        })
      }
    }
  } finally {
    await browser.close()
  }

  const indexRows = summaries
    .map((s) => {
      if (s.error) {
        return `<tr>
          <td>${escapeHtml(s.lang)}</td>
          <td>${escapeHtml(s.title)}</td>
          <td><code>${escapeHtml(s.pathname)}</code></td>
          <td colspan="2" style="color:#b91c1c">Error: ${escapeHtml(s.error)}</td>
        </tr>`
      }
      return `<tr>
        <td>${escapeHtml(s.lang)}</td>
        <td><a href="${escapeHtml(s.htmlFile)}">${escapeHtml(s.title)}</a></td>
        <td><code>${escapeHtml(s.pathname)}</code></td>
        <td>${s.issueCount}</td>
        <td><a href="${escapeHtml(s.pngFile)}">screenshot</a></td>
      </tr>`
    })
    .join('\n')

  const totalIssues = summaries.reduce((n, s) => n + (s.issueCount || 0), 0)
  const indexHtml = `<!doctype html><meta charset="utf-8"><title>A11y visual — ${escapeHtml(targetLabel)}</title>
<style>
  body{font:14px/1.5 system-ui,sans-serif;margin:24px;color:#111}
  h1{font-size:20px} table{border-collapse:collapse;width:100%;margin-top:16px}
  td,th{border:1px solid #ddd;padding:8px;text-align:left;font-size:13px}
  th{background:#f6f6f6} code{font-size:12px} a{color:#2563eb}
</style>
<h1>Accessibility visual report — ${escapeHtml(targetLabel)}</h1>
<p>${summaries.length} page(s) · ${totalIssues} total issues</p>
<table>
  <thead><tr><th>Lang</th><th>Page</th><th>Path</th><th>Issues</th><th>Screenshot</th></tr></thead>
  <tbody>${indexRows}</tbody>
</table>`

  writeFileSync(path.join(outDir, 'index.html'), indexHtml)
  console.log(`\nWrote visual index: ${path.relative(cwd, path.join(outDir, 'index.html'))}`)

  const failed = summaries.some((s) => s.error || (s.issueCount ?? 0) > 0)
  return failed ? 2 : 0
}
