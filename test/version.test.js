const test = require('node:test')
const assert = require('node:assert')
const { siteVersion } = require('../lib/version')
const { version } = require('../package.json')

test('version label uses package version and baked-in commit', () => {
  const v = siteVersion({ GIT_SHA: 'abcdef1234567', BUILD_TIME: '2026-12-04T03:00:00Z' })
  assert.deepStrictEqual(v, { version, commit: 'abcdef1', built: '2026-12-04T03:00:00Z', label: `v${version} · abcdef1` })
})

test('falls back to the git checkout commit', () => {
  const v = siteVersion({})
  assert.match(v.commit, /^([0-9a-f]{7}|dev)$/)
})

test('bustAssets versions local scripts and styles only', () => {
  const { bustAssets } = require('../lib/version')
  const html = '<link rel="stylesheet" href="styles/scene.css" /><script src="scripts/index.js"></script>' +
    '<link href="https://fonts.googleapis.com/x.css"><script src="../2021/scripts/a.js"></script><a href="privacy.html">'
  assert.strictEqual(bustAssets(html, 'abc1234'),
    '<link rel="stylesheet" href="styles/scene.css?v=abc1234" /><script src="scripts/index.js?v=abc1234"></script>' +
    '<link href="https://fonts.googleapis.com/x.css"><script src="../2021/scripts/a.js"></script><a href="privacy.html">')
})
