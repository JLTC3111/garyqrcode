import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import sharp from "sharp";
import { common, component, load, png, qr } from "./helpers/qr-fixtures.mjs";

function mockTable(read, write) {
  return {
    select() { return this; }, from() { return this; }, where() { return this; }, limit: read,
    insert() { return this; }, update() { return this; }, onConflictDoNothing() { return this; },
    values(row) { this.row = row; return this; }, set(row) { return this.values(row); },
    async returning() { return write(this.row); },
  };
}

function publisher() {
  const files = new Map();
  const storage = { put: async (key, bytes) => files.set(key, bytes), delete: async key => files.delete(key), get: async key => files.get(key) };
  let record;
  const db = mockTable(() => record ? [record] : [], row => {
    record = row;
    throw new Error("Commit reply lost");
  });
  const deps = {
    ...common, "@/db": { getDb: () => db }, "@/db/schema": { siteQrCodes: {} },
    "@/lib/qr-upload": load("lib/qr-upload.ts", { "server-only": {}, "./qr": qr }),
    "@/lib/qr-storage": { ...load("lib/qr-storage.ts", { "server-only": {}, "@supabase/supabase-js": {} }), getQrStorage: () => storage },
    "@/lib/staff-auth": { ...load("lib/staff-auth.ts", { ...common, "@supabase/supabase-js": {} }), requireQrEditor: async () => ({ userId: "editor" }) },
  };
  deps["@/lib/qr-store"] = load("lib/qr-store.ts", { ...deps, "./qr": qr });
  const { POST } = load("app/api/staff/qr/route.ts", deps);
  const { GET } = load("app/api/qr/image/route.ts", deps);
  const publish = (expectedVersion = "default", bytes, destination = qr.DEFAULT_QR_DESTINATION) => {
    const form = new FormData();
    if (bytes) {
      form.set("image", new File([bytes], "qr.png", { type: "image/png" }));
      form.set("expectedVersion", expectedVersion);
      form.set("destination", destination);
    }
    return POST(new Request("https://example.test/api/staff/qr", {
      method: "POST", headers: bytes ? {} : { "Content-Type": "application/json" },
      body: bytes ? form : JSON.stringify({ mode: "generate", expectedVersion, destination }),
    }));
  };
  return { db, files, publish, image: path => GET(new Request("https://example.test" + path)) };
}

test("lost replies on first publication and replacement preserve both public images", async () => {
  const { publish, files, image } = publisher();
  const first = await publish();
  assert.equal(first.status, 200);
  const previous = (await first.json()).qr;
  const update = await publish(previous.version);
  assert.equal(update.status, 200);
  const current = (await update.json()).qr;
  assert.notEqual(current.version, previous.version);
  for (const path of [current.imageUrl, previous.imageUrl, "/api/qr/image"]) assert.equal((await image(path)).status, 200);
  assert.equal((await publish(previous.version)).status, 409);
  assert.equal(files.size, 2);
});

test("only confirmed conflicts delete the upload, even after an intervening publication", async () => {
  const { db, files, publish } = publisher();
  db.returning = async () => [];
  assert.equal((await publish()).status, 409);
  assert.equal(files.size, 0);
  db.returning = async () => {
    db.limit = () => [{ ...db.row, version: "newer", assetKey: "another-image" }];
    throw new Error("Lost reply");
  };
  assert.equal((await publish()).status, 503);
  assert.ok(files.has(db.row.assetKey));
  db.returning = async () => {
    db.limit = () => { throw new Error("Cannot verify"); };
    throw new Error("Lost reply");
  };
  assert.equal((await publish("newer")).status, 503);
  assert.equal(files.size, 2);
});

test("PNG uploads must contain one readable code for the normalized destination before storage", async () => {
  const { files, publish } = publisher();
  const icon = readFileSync(new URL("../public/icons/android-chrome-192.png", import.meta.url));
  const small = await sharp(png).resize(400, 400, { fit: "contain", background: "white" }).png().toBuffer();
  const custom = "https://example.test/form?language=vi";
  const second = await sharp(Buffer.from(qr.qrSvg(custom))).resize(400, 400, { fit: "contain", background: "white" }).png().toBuffer();
  const pair = await sharp({ create: { width: 800, height: 400, channels: 3, background: "white" } })
    .composite([{ input: small, left: 0, top: 0 }, { input: second, left: 400, top: 0 }]).png().toBuffer();
  const corrupt = Buffer.from(png);
  corrupt[corrupt.indexOf("IDAT") + 4] ^= 255;
  for (const bytes of [png.subarray(0, 33), png.subarray(0, -12), corrupt, icon, pair]) {
    assert.equal((await publish("default", bytes)).status, 400);
  }
  assert.equal((await publish("default", png, "https://other.example/")).status, 400);
  assert.equal((await publish("default", pair, custom)).status, 400);
  assert.equal(files.size, 0);
  assert.equal((await publisher().publish("default", small)).status, 200);
  assert.equal((await publisher().publish("default", second, custom)).status, 200);
  assert.equal((await publish("default", png, qr.DEFAULT_QR_DESTINATION.replace("https", "HTTPS"))).status, 200);
  assert.equal(files.size, 1);
});

async function staffEditor() {
  let session = { user: { id: "staff" }, access_token: "fixture" }, notify;
  const saved = [];
  const current = { ...qr.DEFAULT_PUBLIC_QR, version: "A" };
  const view = component("staff-qr-manager", async (path, options) => {
    if (path === "/api/staff/config") return Response.json({ url: "https://example.test", key: "fixture" });
    if (options.method === "POST") {
      saved.push(options.body instanceof FormData ? Object.fromEntries(options.body) : JSON.parse(options.body));
      current.version += "1";
    }
    return Response.json({ staff: { userId: session.user.id, email: "editor@example.test" }, qr: current });
  }, {
    getSession: async () => ({ data: { session } }),
    onAuthStateChange(callback) { notify = callback; return { data: { subscription: { unsubscribe() {} } } }; },
  });
  await view.settle();
  return {
    ...view, current, saved,
    async refresh(id = "staff") {
      session = { user: { id }, access_token: session.access_token + "1" };
      notify("TOKEN_REFRESHED", session);
      await view.settle();
    },
    destination(value) { view.id("qr-destination").onChange({ target: { value } }); view.render(); },
    file(file) { view.id("qr-file").onChange({ target: { files: [file] } }); view.render(); },
    mode(name) { view.button(name + " QR").onClick(); view.render(); },
    async click(action) { await view.action(action).onClick(); view.render(); },
  };
}

test("refresh and manual reload keep a same-version draft but require review after a change", async () => {
  const editor = await staffEditor();
  const draft = "https://example.test/replacement";
  for (const reload of [() => editor.refresh(), () => editor.click("reloadCurrent")]) {
    editor.destination(draft);
    await editor.click("preview");
    await reload();
    assert.equal(editor.id("qr-destination").value, draft);
    assert.equal(editor.action("save").disabled, false);
    editor.current.version += "B";
    await reload();
    assert.equal(editor.action("save").disabled, true);
    assert.equal(editor.get(p => p.className === "candidate-preview"), undefined);
    await editor.click("save");
    assert.equal(editor.saved.length, 0);
  }
  editor.destination(draft);
  await editor.click("preview");
  await editor.click("save");
  assert.deepEqual(editor.saved[0], { mode: "generate", destination: draft, expectedVersion: "ABB" });
});

test("file, destination, mode, version and account changes cancel slow upload previews", async () => {
  const editor = await staffEditor();
  editor.mode("Upload");
  const valid = new File([png], "code.png", { type: "image/png" });
  for (const change of [
    () => editor.file(valid),
    () => editor.destination("https://example.test/different"),
    () => { editor.mode("Generate"); editor.mode("Upload"); },
    () => { editor.current.version = "B"; return editor.refresh(); },
    () => editor.refresh("second-editor"),
  ]) {
    const read = Promise.withResolvers();
    editor.file({ arrayBuffer: () => read.promise });
    const preview = editor.click("preview");
    await change();
    read.resolve(png);
    await preview;
    assert.equal(editor.action("save").disabled, true);
  }
  await editor.click("preview");
  assert.equal(editor.action("save").disabled, true);
  editor.file(valid);
  editor.mode("Generate"); editor.mode("Upload");
  await editor.click("preview");
  assert.equal(editor.action("save").disabled, true);
  editor.file(valid);
  await editor.click("preview");
  assert.equal(editor.action("save").disabled, false);
  await editor.click("save");
  assert.equal(editor.saved[0].expectedVersion, "B");
  assert.equal(editor.saved[0].image.size, png.length);
});

async function feedback(fetch) {
  const view = component("customer-intake", fetch);
  await view.settle();
  view.get(p => p.name === "overallRating" && p.value === 5).onChange();
  view.render();
  function edit(value) { view.id("message").onChange({ target: { value } }); view.render(); }
  edit("Original feedback");
  return {
    ...view, edit,
    async send() { await view.id("customer-form").onSubmit({ preventDefault() {} }); view.render(); },
    locked(expected) {
      assert.equal(view.get(p => p.className === "quick-answers").disabled, expected);
      for (const intent of ["feedback", "help", "both"]) {
        assert.equal(view.get(p => p.name === "intent" && p.value === intent).disabled, expected);
      }
    },
  };
}

test("pending feedback locks every answer and rejects a second send until the response", async () => {
  const reply = Promise.withResolvers(), attempts = [];
  const form = await feedback(async (_, options) => { attempts.push(options); return reply.promise; });
  const sending = form.send();
  await form.send();
  form.locked(true);
  form.edit("Later edit");
  assert.equal(form.id("message").value, "Original feedback");
  assert.equal(attempts.length, 1);
  assert.equal(JSON.parse(attempts[0].body).feedback, "Original feedback");
  reply.resolve(Response.json({ reference: "GARY-TEST" }));
  await sending;
  assert.equal(form.get((_, type) => type === "code").children, "GARY-TEST");
  form.action("reset").onClick(); form.render();
  form.locked(false);
  assert.equal(form.id("message").value, "");
});

test("a lost commit reply is verified or retried with the exact key and payload, returning one reference", async () => {
  for (const failCheck of [false, true]) {
    let saved, reads = 0, writes = 0;
    const attempts = [], replies = [];
    const db = mockTable(() => {
      if (++reads === 2 && failCheck) throw new Error("Verification unavailable");
      return saved ? [saved] : [];
    }, row => { writes++; saved = row; throw new Error("Lost reply"); });
    const { POST } = load("app/api/submissions/route.ts", { ...common, "@/db": { getDb: () => db }, "@/db/schema": { customerSubmissions: {} } });
    const form = await feedback(async (url, options) => {
      attempts.push([options.headers["Idempotency-Key"], options.body]);
      const result = await POST(new Request("https://example.test" + url, options));
      replies.push(await result.clone().json());
      return result;
    });
    await form.send();
    if (failCheck) {
      assert.equal(replies[0].outcome, "unknown");
      assert.match(replies[0].error, /couldn’t confirm/);
      form.locked(true);
      form.edit("Small correction");
      assert.equal(form.id("message").value, "Original feedback");
      await form.send();
      assert.deepEqual(attempts[1], attempts[0]);
    }
    assert.equal(form.get((_, type) => type === "code").children, saved.reference);
    assert.equal(writes, 1);
    const conflict = await POST(new Request("https://example.test/api/submissions", {
      method: "POST", headers: { "Idempotency-Key": saved.id, "Content-Type": "application/json" },
      body: JSON.stringify({ ...saved.payload, feedback: "Changed" }),
    }));
    assert.equal(conflict.status, 409);
    assert.equal(writes, 1);
  }
});

test("a rejection permits edits, an uncertain result needs explicit release before sending a new request", async () => {
  const attempts = [];
  const form = await feedback(async (_, options) => {
    attempts.push(options);
    if (attempts.length === 1) return Response.json({ error: "Please check the highlighted fields." }, { status: 400 });
    if (attempts.length === 2) throw new TypeError("Offline");
    if (attempts.length === 3) return new Response("broken response");
    return Response.json({ reference: "GARY-NEW" });
  });
  await form.send(); form.locked(false);
  form.edit("Correction");
  await form.send(); form.locked(true);
  await form.send(); form.locked(true);
  assert.equal(attempts[1].headers["Idempotency-Key"], attempts[2].headers["Idempotency-Key"]);
  form.button("Edit as a new submission").onClick(); form.render(); form.locked(false);
  assert.equal(form.id("message").value, "Correction");
  form.edit("New feedback");
  await form.send();
  assert.notEqual(attempts[2].headers["Idempotency-Key"], attempts[3].headers["Idempotency-Key"]);
  assert.equal(JSON.parse(attempts[3].body).feedback, "New feedback");
});

test("a message over the limit is refused clearly and leaves the answers editable", async () => {
  const limited = "We’re receiving a lot of messages right now. Please try again in an hour.";
  let sent = 0;
  const form = await feedback(async () => ++sent === 1 ? Response.json({ error: limited }, { status: 429 }) : Response.json({ reference: "GARY-LATER" }));
  await form.send();
  assert.ok(form.get(p => p.role === "alert").children.includes(limited));
  assert.equal(form.button("Edit as a new submission"), undefined);
  form.locked(false);
  assert.equal(form.id("message").value, "Original feedback");
  await form.send();
  assert.equal(form.get((_, type) => type === "code").children, "GARY-LATER");
});

test("sharing waits for metadata and image load, names the destination and labels the fallback", async () => {
  const metadata = Promise.withResolvers();
  const view = component("qr-share-card", () => metadata.promise);
  const download = () => view.get(p => p.className === "qr-download");
  const image = () => view.get((_, type) => type === "img");
  view.render();
  assert.equal(download(), undefined);
  assert.equal(image(), undefined);
  const destination = "https://example.test/other";
  metadata.resolve(Response.json({ version: "custom", imageUrl: "/api/qr/image?v=custom", destination, mode: "upload" }));
  await view.settle();
  assert.equal(download(), undefined);
  assert.equal(image().alt, "QR code for " + destination);
  assert.equal(view.get((_, type) => type === "bdi").children, destination);
  image().onLoad(); view.render();
  assert.equal(download().href, "/api/qr/image?v=custom");
  assert.match(download().download, /\.png$/);
  image().onError(); view.render();
  assert.equal(download(), undefined);
  assert.equal(image().src, qr.DEFAULT_QR_IMAGE);
  assert.equal(view.id("qr-share-title").children, "Default QR code");
  assert.equal(view.get((_, type) => type === "bdi").children, qr.DEFAULT_QR_DESTINATION);
  image().onLoad(); view.render();
  assert.equal(download().href, qr.DEFAULT_QR_IMAGE);
  image().onError(); view.render();
  assert.equal(download(), undefined);
  assert.equal(image(), undefined);
  assert.match(view.get(p => p.role === "status").children, /unavailable/);
});

test("unavailable metadata leads to a labeled default, including in Vietnamese", async () => {
  const view = component("qr-share-card", async () => { throw new Error("Offline"); }, null, { locale: "vi" });
  await view.settle();
  assert.equal(view.id("qr-share-title").children, "Mã QR mặc định");
  assert.equal(view.get((_, type) => type === "img").src, qr.DEFAULT_QR_IMAGE);
  assert.equal(view.get(p => p.className === "qr-download"), undefined);
});
