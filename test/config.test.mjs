import test from 'node:test'
import assert from 'node:assert/strict'
import {resolveBaseUrl, resolveTargetLabel} from '../src/lib/config.mjs'
import {resolveStaticUrls} from '../src/providers/static.mjs'

test('resolveBaseUrl uses environments', () => {
  const config = {
    defaultTarget: 'local',
    environments: {local: 'http://localhost:3000/', staging: 'https://s.example.com'},
  }
  assert.equal(resolveBaseUrl(config, {target: 'staging'}), 'https://s.example.com')
  assert.equal(resolveBaseUrl(config, {base: 'https://x.com/'}), 'https://x.com')
})

test('resolveTargetLabel', () => {
  const config = {
    defaultTarget: 'local',
    environments: {local: 'http://localhost:3000', staging: 'https://s.example.com'},
  }
  assert.equal(resolveTargetLabel(config, 'https://s.example.com', {}), 'staging')
  assert.equal(resolveTargetLabel(config, 'https://x.com', {base: 'https://x.com'}), 'custom')
})

test('static provider builds urls', async () => {
  const targets = await resolveStaticUrls({
    baseUrl: 'https://example.com',
    list: ['/', '/about', {path: '/pricing', title: 'Pricing'}],
  })
  assert.equal(targets.length, 3)
  assert.equal(targets[0].pathname, '/')
  assert.equal(targets[1].url, 'https://example.com/about')
  assert.equal(targets[2].title, 'Pricing')
})
