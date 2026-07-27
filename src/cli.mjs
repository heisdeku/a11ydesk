import path from 'node:path'
import {loadConfig, resolveBaseUrl, resolveTargetLabel} from './lib/config.mjs'
import {resolveTargets} from './providers/index.mjs'
import {runPa11yCi, writeJsonReports, writePa11yConfig} from './lib/scan.mjs'
import {runVisual} from './lib/visual.mjs'
import {generateDesignReport} from './lib/design-report.mjs'

function printHelp(config) {
  const envLines = Object.entries(config.environments)
    .map(([k, v]) => `  --${k.padEnd(12)} ${v}`)
    .join('\n')

  console.log(`
a11ydesk — accessibility design desk

Scan multi-page sites, dedupe design findings, capture per-issue screenshots,
and write client-ready Markdown + Word reports.

Usage:
  a11ydesk [options]
  a11ydesk --local
  a11ydesk --staging --report
  a11ydesk --production --visual
  a11ydesk --base https://example.com --report

Targets (from a11ydesk.config.mjs environments):
${envLines || '  (configure environments in a11ydesk.config.mjs)'}
  --base <url>             Custom base URL

Modes:
  (default)                Run pa11y-ci CLI scan
  --report, -r             JSON + design MD/DOCX under a11y-reports/<target>-aa-design/
  --visual, -v             Full-page annotated HTML dashboards
  --list                   Print target URLs only
  --design-only            Rebuild design report from existing JSON (no re-scan)

Filters:
  --lang <code>            Locale filter (when provider supports it)
  --url <path>             Single path only (e.g. / or /about)

Other:
  --config <path>          Config file (default: ./a11ydesk.config.mjs)
  --help, -h

Env:
  A11YDESK_CONFIG          Config path
  A11Y_BASE_URL            Override base URL
  A11Y_LANG                Default lang filter
`)
}

function parseArgs(argv) {
  const args = {
    target: null,
    base: null,
    report: false,
    visual: false,
    list: false,
    designOnly: false,
    lang: process.env.A11Y_LANG?.trim() || null,
    url: null,
    config: process.env.A11YDESK_CONFIG || null,
    help: false,
  }

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--help' || a === '-h') args.help = true
    else if (a === '--local' || a === '-l') args.target = 'local'
    else if (a === '--staging' || a === '-s') args.target = 'staging'
    else if (a === '--production' || a === '--prod' || a === '-p') args.target = 'production'
    else if (a === '--report' || a === '-r') args.report = true
    else if (a === '--visual' || a === '-v') args.visual = true
    else if (a === '--list' || a === '--list-only') args.list = true
    else if (a === '--design-only') args.designOnly = true
    else if (a === '--base' || a === '--base-url') args.base = argv[++i]
    else if (a.startsWith('--base=')) args.base = a.slice('--base='.length)
    else if (a === '--lang') args.lang = argv[++i]
    else if (a.startsWith('--lang=')) args.lang = a.slice('--lang='.length)
    else if (a === '--url') args.url = argv[++i]
    else if (a.startsWith('--url=')) args.url = a.slice('--url='.length)
    else if (a === '--config') args.config = argv[++i]
    else if (a.startsWith('--config=')) args.config = a.slice('--config='.length)
    else if (a.startsWith('-') && a !== '--') {
      // allow --<environmentName> for custom env keys
      const key = a.replace(/^--/, '')
      args.target = key
    }
  }

  if (process.env.A11Y_BASE_URL?.trim()) args.base = process.env.A11Y_BASE_URL.trim()
  return args
}

export async function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv)
  if (args.config) process.env.A11YDESK_CONFIG = args.config

  const cwd = process.cwd()
  const config = await loadConfig(cwd)

  if (args.help) {
    printHelp(config)
    return
  }

  if (args.report && args.visual) {
    console.error('Use either --report or --visual, not both.')
    process.exit(1)
  }

  const baseUrl = resolveBaseUrl(config, {target: args.target, base: args.base})
  const targetLabel = resolveTargetLabel(config, baseUrl, {target: args.target, base: args.base})

  const targetMeta = {
    displayName: targetLabel.charAt(0).toUpperCase() + targetLabel.slice(1),
    baseUrl,
    command: `a11ydesk --${targetLabel} --report`,
  }

  if (args.designOnly) {
    await generateDesignReport({
      cwd,
      targetKey: targetLabel,
      targetMeta,
      siteName: config.siteName,
      sitewideRegions: config.sitewideRegions,
      outputRoot: config.outputDir,
      reportPath: path.join(cwd, `a11y-report.${targetLabel}.json`),
      outputDir: path.join(cwd, config.outputDir, `${targetLabel}-aa-design`),
    })
    return
  }

  const targets = await resolveTargets(config, {
    baseUrl,
    lang: args.lang,
    urlFilter: args.url,
  })

  if (targets.length === 0) {
    console.error('No URLs to scan. Configure urls in a11ydesk.config.mjs or pass --url.')
    process.exit(1)
  }

  console.log(
    `a11ydesk · ${targetLabel} · ${targets.length} URL(s) → ${baseUrl}` +
      (args.lang ? ` · lang=${args.lang}` : '') +
      (args.url ? ` · url=${args.url}` : ''),
  )
  for (const t of targets) {
    console.log(`  [${t.lang || '-'}] ${t.title} → ${t.url}`)
  }

  if (args.list) return

  if (args.visual) {
    const code = await runVisual(targets, targetLabel, {
      cwd,
      pa11yDefaults: config.pa11y,
    })
    process.exit(code)
  }

  const configPath = path.join(cwd, `.pa11yci.${targetLabel}.generated.json`)
  writePa11yConfig(targets, configPath, config.pa11y)
  console.log(`\nWrote ${path.relative(cwd, configPath)}`)

  if (args.report) {
    console.log('Running pa11y-ci (JSON report)…\n')
    const reportPath = path.join(cwd, `a11y-report.${targetLabel}.json`)
    const legacyPath = path.join(cwd, 'a11y-report.json')
    const result = runPa11yCi(configPath, {cwd, json: true, jsonOutPath: reportPath})
    writeJsonReports(reportPath, legacyPath)
    console.log(`\nWrote ${path.relative(cwd, reportPath)}`)
    console.log(`Wrote ${path.relative(cwd, legacyPath)}`)

    console.log(`\nGenerating design report for ${targetLabel}…\n`)
    try {
      const design = await generateDesignReport({
        cwd,
        targetKey: targetLabel,
        targetMeta,
        siteName: config.siteName,
        sitewideRegions: config.sitewideRegions,
        reportPath,
        outputDir: path.join(cwd, config.outputDir, `${targetLabel}-aa-design`),
      })
      console.log(`\nDesign report (Markdown): ${path.relative(cwd, design.mdPath)}`)
      console.log(`Design report (Word):     ${path.relative(cwd, design.docxPath)}`)
    } catch (err) {
      console.error(`\nDesign report step failed: ${err.message || err}`)
      console.error(`JSON report is still at ${path.relative(cwd, reportPath)}.`)
      process.exit(result.status && result.status !== 0 ? result.status : 1)
    }

    process.exit(result.status ?? 1)
  }

  console.log('Running pa11y-ci…\n')
  const result = runPa11yCi(configPath, {cwd})
  process.exit(result.status ?? 1)
}
