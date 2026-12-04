// Small security helpers, shared by the API routes. Same approach as the
// condominio form: signed session cookie, in-memory rate limits and bans,
// IP addresses only ever hashed in memory with a salt that changes daily.
const crypto = require("node:crypto");

// --- JWT (HS256), small enough to audit -------------------------------------
const b64 = (buf) => Buffer.from(buf).toString("base64url");

function signJwt(payload, secret) {
  const head = b64(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64(JSON.stringify(payload));
  const sig = crypto.createHmac("sha256", secret).update(`${head}.${body}`).digest("base64url");
  return `${head}.${body}.${sig}`;
}

function verifyJwt(token, secret, now = Date.now()) {
  if (typeof token !== "string" || token.length > 1024) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [head, body, sig] = parts;
  const want = crypto.createHmac("sha256", secret).update(`${head}.${body}`).digest();
  const got = Buffer.from(sig, "base64url");
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
  try {
    if (JSON.parse(Buffer.from(head, "base64url")).alg !== "HS256") return null;
    const claims = JSON.parse(Buffer.from(body, "base64url"));
    if (typeof claims.sub !== "string" || typeof claims.exp !== "number" || claims.exp * 1000 <= now) return null;
    return claims;
  } catch {
    return null;
  }
}

// --- rate limits and bans (memory only) --------------------------------------
class Limiter {
  constructor() { this.hits = new Map(); this.bans = new Map(); }
  /** Records a hit for key; true when more than max hits fell inside windowMs. */
  over(key, max, windowMs, now = Date.now()) {
    const list = (this.hits.get(key) || []).filter((t) => now - t < windowMs);
    list.push(now);
    this.hits.set(key, list);
    return list.length > max;
  }
  ban(key, ms, now = Date.now()) { this.bans.set(key, now + ms); }
  banned(key, now = Date.now()) {
    const until = this.bans.get(key);
    if (until && until > now) return true;
    if (until) this.bans.delete(key);
    return false;
  }
  sweep(now = Date.now(), keepMs = 60 * 60_000) {
    for (const [k, list] of this.hits) if (!list.some((t) => now - t < keepMs)) this.hits.delete(k);
    for (const [k, until] of this.bans) if (until <= now) this.bans.delete(k);
  }
}

function clientIp(req) {
  // Behind Cloudflare and nginx-proxy. Not trustworthy against someone who hits
  // the origin directly with a forged header; the global cap is the backstop.
  const cf = req.get("cf-connecting-ip");
  if (cf) return cf.trim();
  const xff = req.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return req.socket.remoteAddress || "?";
}

function ipHasher() {
  let day = "", salt = "";
  return (ip) => {
    const today = new Date().toISOString().slice(0, 10);
    if (today !== day) { day = today; salt = crypto.randomBytes(16).toString("hex"); }
    return "ip:" + crypto.createHash("sha256").update(salt + ip).digest("hex").slice(0, 32);
  };
}

function readCookie(req, name) {
  for (const part of (req.get("cookie") || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// constant-time comparison of two strings of any length
const sameSecret = (given, wanted) => crypto.timingSafeEqual(
  crypto.createHash("sha256").update(String(given)).digest(),
  crypto.createHash("sha256").update(String(wanted)).digest());

module.exports = { signJwt, verifyJwt, Limiter, clientIp, ipHasher, readCookie, esc, sameSecret };
