// The site's version string, shown in the footer and served at /version.json,
// so you can tell which build is live.
// version: package.json; commit + built: baked in at docker build
// (--build-arg GIT_SHA=... BUILD_TIME=...), else read from git when run from a checkout.
const { execSync } = require('child_process')
const fs = require('fs')
const path = require('path')
const { version } = require('../package.json')

function gitSha() {
  try {
    return execSync('git rev-parse --short HEAD', { cwd: __dirname, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    return ''
  }
}

function siteVersion(env = process.env) {
  const commit = (env.GIT_SHA || gitSha() || 'dev').slice(0, 7)
  const built = env.BUILD_TIME || ''
  return { version, commit, built, label: `v${version} · ${commit}` }
}

function versionRoute(info = siteVersion()) {
  return (req, res, next) => {
    if (req.method !== 'GET' || req.path !== '/version.json') return next()
    res.set('Cache-Control', 'no-store').json(info)
  }
}

// Cache-busting: every local script/stylesheet URL in our HTML pages gets
// ?v=<commit>, so a browser can never run a new page with old cached JS/CSS
// (that mix broke the hero: old index.js + new scene.js -> sceneDepth undefined).
const ASSET_URL = /\b(src|href)="((?:\.\.\/|\/)?(?:scripts|styles)\/[^"?#]+\.(?:js|css))"/g
function bustAssets(html, commit) {
  return html.replace(ASSET_URL, (_, attr, url) => `${attr}="${url}?v=${commit}"`)
}

function versionedHtml(publicDir, info = siteVersion()) {
  const cache = new Map()
  return (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next()
    let rel = decodeURIComponent(req.path)
    if (rel.endsWith('/')) rel += 'index.html'
    if (!rel.endsWith('.html')) return next()
    const file = path.join(publicDir, rel)
    if (!file.startsWith(publicDir + path.sep)) return next()
    let html = cache.get(file)
    if (html === undefined) {
      try {
        html = bustAssets(fs.readFileSync(file, 'utf8'), info.commit)
      } catch {
        return next()
      }
      if (process.env.NODE_ENV === 'production') cache.set(file, html)
    }
    res.set('Cache-Control', 'no-cache').type('html').send(html)
  }
}

module.exports = { siteVersion, versionRoute, bustAssets, versionedHtml }
