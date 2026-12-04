// Contact form API.
//
// Flow: the page POSTs /api/contact/session when the form comes into view.
// The server stores a random session id and returns it as a signed JWT in an
// HttpOnly, SameSite=Strict cookie. Only a request with a valid cookie can
// send a message, and only after a few seconds (bots fill forms instantly).
// A hidden "website" field is a honeypot: if it is filled, the request is
// answered "ok" but nothing is stored.
//
// Stored: name, e-mail, phone (optional), message, language, the version of
// the privacy notice shown, and the time. NOT stored: IP addresses (only
// hashed in memory, daily salt, for rate limits). Messages are deleted
// automatically after RETENTION_DAYS, as the privacy notice says.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const express = require("express");
const { signJwt, verifyJwt, Limiter, clientIp, ipHasher, readCookie, esc, sameSecret } = require("./guard");

const COOKIE = "yl_contact";
const SESSION_HOURS = 24;
const PRIVACY_VERSION = "2026-12-04";
const LANGS = ["it", "en", "ja"];
const MAX = { name: 100, email: 254, phone: 30, message: 3000 };

function contactConfig(env = process.env) {
  const prod = env.NODE_ENV === "production";
  const port = Number(env.PORT || 4444);
  if (prod && (!env.JWT_SECRET || env.JWT_SECRET.length < 32)) throw new Error("JWT_SECRET (32+ chars) is required in production");
  const inbox = { path: env.INBOX_PATH || "", user: env.ADMIN_USER || "", password: env.ADMIN_PASSWORD || "" };
  inbox.enabled = Boolean(inbox.path || inbox.user || inbox.password);
  if (inbox.enabled) {
    if (!/^[A-Za-z0-9_-]{32,}$/.test(inbox.path)) throw new Error("INBOX_PATH must be 32+ chars of A-Z a-z 0-9 _ -");
    if (inbox.user.length < 12 || inbox.password.length < 20) throw new Error("ADMIN_USER (12+) and ADMIN_PASSWORD (20+) are required with INBOX_PATH");
  }
  return {
    prod,
    secret: env.JWT_SECRET || crypto.randomBytes(32).toString("hex"),
    dbPath: env.CONTACT_DB || path.join(__dirname, "..", "data", "contact.db"),
    retentionDays: Number(env.RETENTION_DAYS || 365),
    minFillMs: Number(env.MIN_FILL_MS || 3000),
    inbox,
    origins: (env.ALLOWED_ORIGINS || (prod ? "https://yuji-luigi.com" : `http://localhost:${port},http://127.0.0.1:${port}`))
      .split(",").map((s) => s.trim()).filter(Boolean),
    limits: {
      sessionsPerIp: 5, sessionWindowMs: 10 * 60_000,
      messagesPerIp: 3, messageWindowMs: 10 * 60_000,
      globalMessages: 30, globalWindowMs: 10 * 60_000,
      banMs: 15 * 60_000,
      authFailures: 5, authWindowMs: 15 * 60_000, authBanMs: 60 * 60_000,
    },
  };
}

function openDb(file) {
  const { DatabaseSync } = require("node:sqlite");
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS contact_sessions (id TEXT PRIMARY KEY, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at INTEGER NOT NULL,
      name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '',
      message TEXT NOT NULL, lang TEXT NOT NULL,
      privacy_version TEXT NOT NULL);
  `);
  return db;
}

// --- validation ---------------------------------------------------------------
const clean = (v) => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim() : null);
const EMAIL = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;
const PHONE = /^\+?[0-9 ()./-]{6,30}$/;

/** Returns { value } or { errors: { field: code } }. */
function validate(body) {
  const b = body || {};
  const v = { name: clean(b.name), email: clean(b.email), phone: clean(b.phone) ?? "", message: clean(b.message), lang: LANGS.includes(b.lang) ? b.lang : "en" };
  const errors = {};
  if (!v.name || v.name.length < 2) errors.name = "required";
  else if (v.name.length > MAX.name) errors.name = "too_long";
  if (!v.email) errors.email = "required";
  else if (v.email.length > MAX.email || !EMAIL.test(v.email)) errors.email = "invalid";
  if (v.phone && (v.phone.length > MAX.phone || !PHONE.test(v.phone))) errors.phone = "invalid";
  if (!v.message || v.message.length < 10) errors.message = "too_short";
  else if (v.message.length > MAX.message) errors.message = "too_long";
  if (b.privacy !== true) errors.privacy = "required";
  return Object.keys(errors).length ? { errors } : { value: v };
}

// --- router ------------------------------------------------------------------
function contactRouter(cfg = contactConfig(), db = openDb(cfg.dbPath)) {
  const router = express.Router();
  const limiter = new Limiter();
  const hashIp = ipHasher();
  const q = {
    addSession: db.prepare("INSERT INTO contact_sessions (id, created_at) VALUES (?, ?)"),
    getSession: db.prepare("SELECT created_at FROM contact_sessions WHERE id = ?"),
    add: db.prepare("INSERT INTO messages (created_at, name, email, phone, message, lang, privacy_version) VALUES (?, ?, ?, ?, ?, ?, ?)"),
    all: db.prepare("SELECT * FROM messages ORDER BY id DESC"),
    purgeMessages: db.prepare("DELETE FROM messages WHERE created_at < ?"),
    purgeSessions: db.prepare("DELETE FROM contact_sessions WHERE created_at < ?"),
  };
  // retention: delete what the privacy notice says we delete
  const purge = () => {
    const now = Date.now();
    q.purgeMessages.run(now - cfg.retentionDays * 86400_000);
    q.purgeSessions.run(now - 2 * SESSION_HOURS * 3600_000);
    limiter.sweep(now);
  };
  purge();
  setInterval(purge, 60 * 60_000).unref();

  router.use((req, res, next) => {
    res.set({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" });
    next();
  });

  const session = (req) => {
    const claims = verifyJwt(readCookie(req, COOKIE), cfg.secret);
    if (!claims) return null;
    const row = q.getSession.get(claims.sub);
    return row ? { id: claims.sub, createdAt: row.created_at } : null;
  };
  // POSTs: same-origin JSON only, banned clients refused.
  const guard = (req, res, next) => {
    req.ipKey = hashIp(clientIp(req));
    if (limiter.banned(req.ipKey)) return res.status(429).json({ error: "banned" });
    if (!cfg.origins.includes(req.get("origin") || "")) return res.status(403).json({ error: "origin" });
    if (!req.is("application/json")) return res.status(415).json({ error: "json" });
    next();
  };
  const json = express.json({ limit: "8kb" });

  router.post("/api/contact/session", guard, json, (req, res) => {
    if (session(req)) return res.json({ ok: true, reused: true });
    if (limiter.over("s:" + req.ipKey, cfg.limits.sessionsPerIp, cfg.limits.sessionWindowMs)) {
      limiter.ban(req.ipKey, cfg.limits.banMs);
      return res.status(429).json({ error: "too_many" });
    }
    const id = crypto.randomUUID();
    const now = Date.now();
    q.addSession.run(id, now);
    res.cookie(COOKIE, signJwt({ sub: id, iat: Math.floor(now / 1000), exp: Math.floor(now / 1000) + SESSION_HOURS * 3600 }, cfg.secret), {
      httpOnly: true, secure: cfg.prod, sameSite: "strict", path: "/api/contact", maxAge: SESSION_HOURS * 3600_000,
    });
    res.json({ ok: true });
  });

  router.post("/api/contact", guard, json, (req, res) => {
    const s = session(req);
    if (!s) return res.status(401).json({ error: "no_session" });
    if (limiter.over("m:" + req.ipKey, cfg.limits.messagesPerIp, cfg.limits.messageWindowMs) ||
        limiter.over("m:" + s.id, cfg.limits.messagesPerIp, cfg.limits.messageWindowMs)) {
      limiter.ban(req.ipKey, cfg.limits.banMs);
      return res.status(429).json({ error: "too_many" });
    }
    if (limiter.over("global", cfg.limits.globalMessages, cfg.limits.globalWindowMs)) return res.status(503).json({ error: "busy" });
    // honeypot: humans never see this field
    if (clean(req.body?.website)) return res.json({ ok: true });
    if (Date.now() - s.createdAt < cfg.minFillMs) return res.status(400).json({ error: "too_fast" });
    const r = validate(req.body);
    if (r.errors) return res.status(400).json({ error: "invalid", fields: r.errors });
    const v = r.value;
    q.add.run(Date.now(), v.name, v.email, v.phone, v.message, v.lang, PRIVACY_VERSION);
    res.json({ ok: true });
  });

  // Inbox, for the owner only: a long random path plus HTTP basic auth.
  // 5 wrong logins in 15 minutes ban the IP for an hour.
  if (cfg.inbox.enabled) router.get(`/inbox/${cfg.inbox.path}`, (req, res) => {
    const ipKey = hashIp(clientIp(req));
    if (limiter.banned("auth:" + ipKey)) return res.status(429).type("text").send("Too many attempts");
    const [kind, value] = (req.get("authorization") || "").split(" ");
    const decoded = kind === "Basic" && value ? Buffer.from(value, "base64").toString() : "";
    const i = decoded.indexOf(":");
    const okUser = sameSecret(i >= 0 ? decoded.slice(0, i) : "", cfg.inbox.user);
    const okPass = sameSecret(i >= 0 ? decoded.slice(i + 1) : "", cfg.inbox.password);
    if (!(okUser && okPass)) {
      if (decoded && limiter.over("authfail:" + ipKey, cfg.limits.authFailures, cfg.limits.authWindowMs)) {
        limiter.ban("auth:" + ipKey, cfg.limits.authBanMs);
      }
      return res.status(401).set("WWW-Authenticate", 'Basic realm="inbox", charset="UTF-8"').end();
    }
    const when = (ms) => new Date(ms).toLocaleString("it-IT", { timeZone: "Europe/Rome" });
    const rows = q.all.all();
    res.set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'");
    res.type("html").send(`<!doctype html><html><head><meta charset="utf-8"><meta name="robots" content="noindex">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Inbox</title>
<style>body{font:15px/1.5 system-ui,sans-serif;max-width:760px;margin:2rem auto;padding:0 1rem;color:#1f3340}
article{border:1px solid #d6e2ea;border-radius:12px;padding:1rem;margin:1rem 0}small{color:#5a6f7c}p{white-space:pre-wrap}</style></head>
<body><h1>Inbox</h1><p><small>${rows.length} messages · kept ${cfg.retentionDays} days</small></p>
${rows.map((m) => `<article><b>${esc(m.name)}</b> · <a href="mailto:${esc(m.email)}">${esc(m.email)}</a>${m.phone ? ` · ${esc(m.phone)}` : ""}
<br><small>${esc(when(m.created_at))} · ${esc(m.lang)} · privacy ${esc(m.privacy_version)}</small><p>${esc(m.message)}</p></article>`).join("") || "<p>No messages.</p>"}
</body></html>`);
  });

  return router;
}

module.exports = { contactRouter, contactConfig, openDb, validate, PRIVACY_VERSION };
