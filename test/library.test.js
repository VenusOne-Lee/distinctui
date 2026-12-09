// The asset library: the JSON API, the MCP tools and the files they link to.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import worker from "../src/worker.js";

const env = {
  ASSETS: {
    async fetch(req) {
      const path = new URL(req.url).pathname;
      try { return new Response(await readFile(new URL(`../dist${path}`, import.meta.url))); }
      catch { return new Response("Not found", { status: 404 }); }
    },
  },
};
const get = async (path) => worker.fetch(new Request(`https://distinctui.com${path}`), env);
const call = async (name, args = {}) => (await (await worker.fetch(new Request("https://distinctui.com/mcp", {
  method: "POST",
  headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
}), env)).json()).result;
const local = (url) => new URL(`../dist${new URL(url).pathname}`, import.meta.url);

test("search finds a taxi, with a link to a real file", async () => {
  const res = await get("/api/assets?q=minibus+taxi&limit=3");
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
  const body = await res.json();
  assert.ok(body.total >= 1);
  const first = body.items[0];
  assert.match(first.name, /taxi/);
  assert.match(first.url, /^https:\/\/distinctui\.com\/library\/files\/[\w-]+\/[\w-]+\.webp$/);
  assert.ok((await stat(local(first.url))).size > 0);
});

test("every word must match", async () => {
  const none = await (await get("/api/assets?q=taxi+giraffe")).json();
  assert.equal(none.total, 0);
});

test("filters: folder and cut-outs", async () => {
  const body = await (await get("/api/assets?folder=vehicles&cutout=true&limit=100")).json();
  assert.ok(body.total > 0);
  assert.ok(body.items.every((i) => i.folder === "vehicles" && i.cutout));
});

test("one asset by id, and a clear 404", async () => {
  const { items: [one] } = await (await get("/api/assets?limit=1")).json();
  const res = await get(`/api/assets/${one.id}`);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).id, one.id);
  assert.equal((await get("/api/assets/nope/nothing")).status, 404);
});

test("folders add up to every asset", async () => {
  const { folders } = await (await get("/api/assets/folders")).json();
  const { total } = await (await get("/api/assets")).json();
  assert.equal(folders.reduce((n, f) => n + f.count, 0), total);
  assert.ok(total >= 1500);
});

test("every indexed asset has its file", async () => {
  const index = JSON.parse(await readFile(new URL("../dist/library/library.json", import.meta.url), "utf8"));
  for (const [folder, slug] of index.items) await stat(new URL(`../dist/library/files/${folder}/${slug}.webp`, import.meta.url));
  for (const f of new Set(index.items.map((i) => i[0]))) await stat(new URL(`../dist/library/zips/${f}.zip`, import.meta.url));
});

test("MCP: search_assets, get_asset, list_asset_folders", async () => {
  const r = await call("search_assets", { query: "braai", limit: 2 });
  assert.ok(!r.isError);
  assert.ok(r.structuredContent.items.length >= 1);
  const one = await call("get_asset", { id: r.structuredContent.items[0].id });
  assert.equal(one.structuredContent.id, r.structuredContent.items[0].id);
  assert.ok((await call("get_asset", { id: "nope/nothing" })).isError);
  assert.ok((await call("list_asset_folders")).structuredContent.folders.length > 20);
});

test("the library says CC0 in the API and on disk", async () => {
  const body = await (await get("/api/assets?q=taxi&limit=1")).json();
  assert.equal(body.license.name, "CC0 1.0");
  assert.equal(body.items[0].license, "CC0 1.0");
  assert.match(await readFile(new URL("../dist/library/LICENSE.txt", import.meta.url), "utf8"), /CC0 1\.0/);
});
