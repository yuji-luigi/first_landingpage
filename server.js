const express = require('express')
const path = require('path')
require('dotenv').config()
const { contactRouter, contactConfig } = require('./lib/contact')
const { versionRoute, versionedHtml } = require('./lib/version')

const app = express()
app.disable('x-powered-by')

// contact form API (+ the owner's private inbox page)
app.use(contactRouter(contactConfig()))

// which build is live (footer + /version.json)
app.use(versionRoute())
// HTML pages with ?v=<commit> on their scripts/styles (cache-busting)
app.use(versionedHtml(path.join(__dirname, 'public')))

app.use(express.static(path.join(__dirname, 'public')))

const PROD = 'production'
const NODE_ENV = process.env.NODE_ENV
const PORT = NODE_ENV === PROD ? process.env.PORT_PRODUCTION || process.env.PORT : process.env.PORT || 4444
app.listen(PORT, () => console.log(`server is running http://localhost:${PORT}`))
