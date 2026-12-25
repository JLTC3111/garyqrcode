import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { build } from "esbuild";
import { createTestDatabase, databaseTestPlugin } from "./helpers/postgres.mjs";
import { common, load } from "./helpers/qr-fixtures.mjs";

const { defaultIntake } = common["@/lib/intake"];
await build({ entryPoints: ["app/api/submissions/route.ts"], outfile: ".sites-runtime/qa/limit-route.mjs", bundle: true, platform: "node", format: "esm", target: "es2022", plugins: [databaseTestPlugin("__limitTestDb")] });
const { POST } = await import("../.sites-runtime/qa/limit-route.mjs");

const answers = { ...defaultIntake, services: ["home"], repName: "Jamie Example", overallRating: 1, consent: true };
const send = (address, { key = randomUUID(), headers = {}, ...changes } = {}) => POST(new Request("https://gary.example/api/submissions", {
  method: "POST", body: JSON.stringify({ ...answers, ...changes }),
  headers: { "Content-Type": "application/json", "Idempotency-Key": key, ...(address ? { "x-nf-client-connection-ip": address } : {}), ...headers },
}));
async function start(t) {
  const { database, db } = await createTestDatabase();
  globalThis.__limitTestDb = db;
  t.after(() => database.close());
  const value = async query => Object.values((await database.query(query)).rows[0])[0];
  const statuses = async (count, address) => { const list = []; for (let i = 0; i < count; i++) list.push((await send(address)).status); return list; };
  return { database, value, statuses, saved: () => value("select count(*)::int from customer_connect.customer_submissions") };
}
/** Collect what the server would write to its log. */
function captureLog(t) { const lines = []; t.mock.method(console, "error", (...parts) => { lines.push(parts.join(" ")); }); return lines; }

test("one connection can send 10 messages an hour without affecting other people", async t => {
  const { database, statuses, saved } = await start(t);
  assert.deepEqual(await statuses(10, "198.51.100.7"), Array(10).fill(201));
  const refused = await send("198.51.100.7");
  assert.equal(refused.status, 429);
  assert.equal(refused.headers.get("cache-control"), "no-store");
  assert.match((await refused.json()).error, /try again in an hour/);
  // A made-up forwarding header does not get around the limit.
  assert.equal((await send("198.51.100.7", { headers: { "x-forwarded-for": "203.0.113.9" } })).status, 429);
  assert.equal((await send("198.51.100.8")).status, 201);
  assert.equal(await saved(), 11);
  await database.exec("update customer_connect.submission_counts set started_at = started_at - interval '61 minutes'");
  assert.equal((await send("198.51.100.7")).status, 201);
});

test("a repeated send of a saved message is always answered and never counted", async t => {
  const { statuses, value } = await start(t);
  const key = randomUUID();
  assert.equal((await send("198.51.100.7", { key })).status, 201);
  for (let i = 0; i < 15; i++) assert.equal((await send("198.51.100.7", { key })).status, 200);
  assert.equal(await value("select sent from customer_connect.submission_counts where source = 'all'"), 1);
  await statuses(10, "198.51.100.7");
  assert.equal((await send("198.51.100.7", { key })).status, 200);
});

test("everyone together can send 60, and a refused connection does not use up that total", async t => {
  const { statuses, value, saved } = await start(t);
  assert.equal((await statuses(30, "198.51.100.1")).filter(status => status === 201).length, 10);
  assert.equal(await value("select sent from customer_connect.submission_counts where source = 'all'"), 10);
  for (let i = 2; i <= 6; i++) assert.deepEqual(await statuses(10, `198.51.100.${i}`), Array(10).fill(201));
  assert.equal((await send("198.51.100.99")).status, 429);
  assert.equal(await saved(), 60);
});

test("addresses in one IPv6 network count together, and an unreadable one uses only the shared limit", async t => {
  const { statuses } = await start(t);
  await statuses(10, "2001:db8:1:2::1");
  assert.equal((await send("2001:db8:1:2:ffff::9")).status, 429);
  assert.equal((await send("2001:db8:1:3::1")).status, 201);
  for (const address of [undefined, "not an address"]) assert.deepEqual(await statuses(12, address), Array(12).fill(201));
});

test("addresses are kept only as fingerprints and finished hours are removed", async t => {
  const { database, value } = await start(t);
  await send("198.51.100.7");
  const { rows } = await database.query("select source from customer_connect.submission_counts where source <> 'all'");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].source.length, 32);
  assert.equal(await value("select count(*)::int from customer_connect.submission_counts c, customer_connect.submission_key k where c.source = sha256(convert_to('198.51.100.7', 'UTF8'))"), 0);
  await database.exec("update customer_connect.submission_counts set started_at = started_at - interval '61 minutes'");
  await send("198.51.100.8");
  assert.equal(await value("select count(*)::int from customer_connect.submission_counts"), 2);
});

test("a finished hour starts again from one, even if another send kept its row from being removed", async t => {
  const { database, value } = await start(t);
  const count = () => value("select customer_connect.count_submission('busy')");
  assert.deepEqual([await count(), await count()], [1, 2]);
  await database.exec("update customer_connect.submission_counts set started_at = started_at - interval '61 minutes'");
  assert.deepEqual([await count(), await count()], [1, 2]);
});

test("messages are still saved before the database update, or if the limit fails", async t => {
  const log = captureLog(t);
  const { database, statuses, saved } = await start(t);
  await database.exec("drop function customer_connect.allow_submission(text)");
  assert.deepEqual(await statuses(12, "198.51.100.7"), Array(12).fill(201));
  assert.equal(await saved(), 12);
  assert.equal(log[0], "Customer Connect: Counting messages failed (42883).");
});

test("the server log says what failed and never repeats what a customer typed", async t => {
  const log = captureLog(t);
  const { database } = await start(t);
  await database.exec("alter table customer_connect.customer_submissions add constraint always_fails check (false) not valid");
  const response = await send("198.51.100.7", { followUp: true, email: "private@example.test", firstName: "Private Person", feedback: "Private words" });
  assert.equal(response.status, 503);
  assert.deepEqual(log, ["Customer Connect: Saving a message failed (23514)."]);
  globalThis.__limitTestDb = undefined;
  assert.equal((await send("198.51.100.7")).status, 503);
  assert.equal(log.length, 2);

  const { getDb } = load("db/index.ts", { "server-only": {}, "./schema": {} }, { process: { env: {} } });
  const { GET } = load("app/api/ratings/home/route.ts", { ...common, "@/db": { getDb }, "@/db/schema": load("db/schema.ts") });
  assert.equal((await GET()).status, 503);
  assert.equal(log[2], "Customer Connect: Reading ratings failed (DATABASE_URL_MISSING).");
});

test("a live release without its settings stops on Netlify and Vercel, and other builds continue", () => {
  const settings = { DATABASE_URL: "postgres://example", SUPABASE_URL: "https://example.test", SUPABASE_PUBLISHABLE_KEY: "example", SUPABASE_SECRET_KEY: "example" };
  const check = env => spawnSync(process.execPath, ["scripts/check-config.mjs", "--live-releases-only"], { env: { PATH: process.env.PATH, ...env }, encoding: "utf8" });
  for (const live of [{ NETLIFY: "true", CONTEXT: "production" }, { VERCEL_ENV: "production" }]) {
    const missing = check(live);
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /DATABASE_URL, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY/);
    assert.equal(check({ ...live, ...settings }).status, 0);
    assert.equal(check({ ...live, ...settings, DATABASE_URL: " " }).status, 1);
  }
  for (const other of [{}, { NETLIFY: "true", CONTEXT: "deploy-preview" }, { CONTEXT: "production" }]) assert.equal(check(other).status, 0);
});
