import {spawnSync} from 'node:child_process'
import {copyFileSync, writeFileSync} from 'node:fs'
import path from 'node:path'

export function writePa11yConfig(targets, configPath, pa11yDefaults) {
  const config = {
    defaults: {
      standard: pa11yDefaults.standard,
      runners: pa11yDefaults.runners,
      timeout: pa11yDefaults.timeout,
      wait: pa11yDefaults.wait,
      chromeLaunchConfig: pa11yDefaults.chromeLaunchConfig,
      hideElements: pa11yDefaults.hideElements,
      reporter: pa11yDefaults.reporter || 'cli',
    },
    concurrency: pa11yDefaults.concurrency ?? 2,
    urls: targets.map((t) => t.url),
  }
  writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`)
  return configPath
}

export function runPa11yCi(configPath, {cwd, json = false, jsonOutPath = null} = {}) {
  if (json && jsonOutPath) {
    const cmd = `npx pa11y-ci --config ${JSON.stringify(configPath)} --json > ${JSON.stringify(jsonOutPath)}`
    return spawnSync(cmd, {
      cwd,
      shell: true,
      stdio: ['inherit', 'inherit', 'inherit'],
    })
  }

  const args = ['pa11y-ci', '--config', configPath]
  if (json) args.push('--json')

  return spawnSync('npx', args, {
    cwd,
    shell: true,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: json ? ['inherit', 'pipe', 'inherit'] : 'inherit',
  })
}

export function writeJsonReports(reportPath, legacyPath) {
  try {
    copyFileSync(reportPath, legacyPath)
  } catch {
    /* empty report */
  }
}

export function slugifyPath(pathname) {
  if (pathname === '/') return 'home'
  return pathname
    .replace(/^\//, '')
    .replace(/\//g, '--')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
}
