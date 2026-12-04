// Run: npm test
const test = require("node:test");
const assert = require("node:assert");
const express = require("express");
const { contactRouter, contactConfig, openDb, validate } = require("../lib/contact");

const good = { name: "Mario Rossi", email: "mario@example.it", phone: "+39 333 123 4567", message: "Ciao, ho un problema col sito.", privacy: true, lang: "it" };

test("validate accepts a good message and rejects bad fields", () => {
  assert.ok(validate(good).value);
  const r = validate({ ...good, email: "nope", phone: "abc", message: "short", privacy: false, name: "" });
  assert.deepStrictEqual(Object.keys(r.errors).sort(), ["email", "message", "name", "phone", "privacy"]);
  assert.ok(validate({ ...good, phone: "" }).value, "phone is optional");
  assert.strictEqual(validate({ ...good, privacy: "true" }).errors.privacy, "required", "must be literally true");
});

async function server(over = {}) {
  const cfg = { ...contactConfig({ PORT: "1" }), minFillMs: 0, origins: ["http://test"], ...over };
  const db = openDb(":memory:");
  const app = express().use(contactRouter(cfg, db));
  const srv = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  let cookie = "";
  const post = async (p, body, headers = {}) => {
    const res = await fetch(base + p, { method: "POST", headers: { "content-type": "application/json", origin: "http://test", cookie, ...headers }, body: JSON.stringify(body) });
    const set = res.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    return { status: res.status, body: await res.json() };
  };
  return { post, db, close: () => srv.close() };
}

test("a message needs a session, is stored, and the honeypot stores nothing", async () => {
  const s = await server();
  try {
    assert.strictEqual((await s.post("/api/contact", good)).status, 401);
    assert.strictEqual((await s.post("/api/contact/session", {})).status, 200);
    assert.strictEqual((await s.post("/api/contact", good)).status, 200);
    assert.strictEqual((await s.post("/api/contact", { ...good, website: "http://spam" })).body.ok, true);
    const rows = s.db.prepare("SELECT name, privacy_version FROM messages").all();
    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].name, "Mario Rossi");
  } finally { s.close(); }
});

test("foreign origin is refused, too-fast fill is refused, flooding gets banned", async () => {
  const s = await server({ minFillMs: 60_000 });
  try {
    assert.strictEqual((await s.post("/api/contact/session", {}, { origin: "http://evil" })).status, 403);
    await s.post("/api/contact/session", {});
    assert.strictEqual((await s.post("/api/contact", good)).body.error, "too_fast");
    let last;
    for (let i = 0; i < 5; i++) last = await s.post("/api/contact", good);
    assert.strictEqual(last.status, 429);
  } finally { s.close(); }
});
