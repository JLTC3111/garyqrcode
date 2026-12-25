import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { common, component, load } from "./helpers/qr-fixtures.mjs";

const route = getDb => load("app/api/ratings/home/route.ts", {
  ...common, "@/db": { getDb }, "@/db/schema": load("db/schema.ts"),
});

test("Home ratings include each rated Housing submission once, never requests or private details", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  // Isolated, synthetic records only. No project migrations or external connection.
  await db.exec(`
    create schema customer_connect;
    create table customer_connect.customer_submissions (
      intent text, services jsonb, overall_rating integer, customer_email text default 'private@example.test'
    );
  `);
  const { GET } = route(() => drizzle(db));
  assert.deepEqual(await (await GET()).json(), { count: 0, totalStars: 0 });
  await db.exec(`
    insert into customer_connect.customer_submissions (intent, services, overall_rating) values
      ('feedback', '["home"]', 5),
      ('both', '["job","home","paperwork"]', 3),
      ('feedback', '["home","job"]', 1),
      ('feedback', '["job","paperwork"]', 5),
      ('help', '["home"]', 4),
      ('feedback', '["home"]', null),
      ('feedback', '["home"]', 0),
      ('feedback', '["home"]', 6);
  `);
  const response = await GET(new Request("https://example.test/api/ratings/home?service=job&select=*"));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { count: 3, totalStars: 9 });
});

test("an unavailable database never reports a zero count or leaks an error", async () => {
  const { GET } = route(() => { throw new Error("fixture outage"); });
  const response = await GET();
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { error: "Ratings unavailable" });
});

test("the public rating notice follows Housing selection and feedback intent", async () => {
  const form = component("customer-intake", () => { throw new Error("unexpected network"); });
  await form.settle();
  const note = () => form.get(p => p.className === "quick-private-note").children.at(-1);
  assert.match(note(), /public average/);
  form.get(p => p.name === "intent" && p.value === "help").onChange();
  form.render();
  assert.match(note(), /Shared privately/);
  form.get(p => p.name === "intent" && p.value === "both").onChange();
  form.render();
  assert.match(note(), /public average/);
  form.get(p => p.type === "checkbox" && p.checked).onChange();
  form.render();
  assert.match(note(), /Shared privately/);
});
