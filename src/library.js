// The asset library: 1,515 AI-made pictures (cut-outs and scenes) for videos and pages.
// The index lives at /library/library.json (built from site/library/), the files at
// /library/files/<folder>/<slug>.webp. These links are stable: a picture keeps its id.
// Every picture is CC0 1.0 (public domain): free for anything, no credit needed.
// This module searches the index for the JSON API (/api/assets) and the MCP tools.

let cache = null;

export async function loadLibrary(env, origin) {
  if (cache) return cache;
  const res = await env.ASSETS.fetch(new Request(origin + "/library/library.json"));
  if (!res.ok) throw new Error("The asset index isn't available.");
  const raw = await res.json();
  const items = raw.items.map(([folder, slug, description, tags, cutout, w, h, kb]) => ({
    id: `${folder}/${slug}`,
    name: slug.replace(/-/g, " "),
    folder,
    description,
    tags: tags ? tags.split(" ") : [],
    cutout: !!cutout,
    width: w,
    height: h,
    kb,
  }));
  const folders = [...new Set(items.map((i) => i.folder))].sort().map((f) => ({ folder: f, count: items.filter((i) => i.folder === f).length }));
  cache = { items, folders };
  return cache;
}

// Adds the links, on the host that was asked (distinctui.com, or a preview).
export const LICENSE = { name: "CC0 1.0", url: "https://creativecommons.org/publicdomain/zero/1.0/" };

export function withLinks(item, origin) {
  return { ...item, license: LICENSE.name, url: `${origin}/library/files/${item.id}.webp`, page: `${origin}/library.html#${encodeURIComponent(item.id)}` };
}

const words = (s) => String(s || "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

// Every word must match. A match in the name counts most, then tags, then the description.
export function search(lib, { q = "", folder = "", cutout, limit = 24, offset = 0 } = {}) {
  const want = words(q);
  const lim = Math.max(1, Math.min(100, Number(limit) || 24));
  const off = Math.max(0, Number(offset) || 0);
  let hits = lib.items.filter((i) => (!folder || i.folder === folder) && (cutout === undefined || cutout === null || cutout === "" || i.cutout === (cutout === true || cutout === "true" || cutout === "1")));
  if (want.length) {
    hits = hits.map((i) => {
      const name = words(i.name), tags = i.tags, desc = words(i.description), fold = words(i.folder);
      let score = 0;
      for (const w of want) {
        const s = name.some((x) => x === w) ? 6 : name.some((x) => x.startsWith(w)) ? 4 : tags.includes(w) ? 3 : desc.some((x) => x.startsWith(w)) ? 2 : fold.some((x) => x.startsWith(w)) ? 1 : 0;
        if (!s) return null;
        score += s;
      }
      return { i, score };
    }).filter(Boolean).sort((a, b) => b.score - a.score || a.i.id.localeCompare(b.i.id)).map((x) => x.i);
  }
  return { license: LICENSE, total: hits.length, offset: off, limit: lim, items: hits.slice(off, off + lim) };
}

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS" };
const out = (body, status = 200) => new Response(JSON.stringify(body, null, 1), {
  status,
  headers: { ...CORS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=3600" },
});

// GET /api/assets?q=taxi&folder=vehicles&cutout=true&limit=24&offset=0
// GET /api/assets/folders
// GET /api/assets/<folder>/<slug>
export async function handleAssetsAPI(request, env) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (request.method !== "GET" && request.method !== "HEAD") return out({ error: "Use GET." }, 405);
  const url = new URL(request.url);
  const lib = await loadLibrary(env, url.origin);
  const rest = url.pathname.replace(/^\/api\/assets\/?/, "").replace(/\/$/, "");
  if (rest === "folders") return out({ license: LICENSE, folders: lib.folders });
  if (rest) {
    const item = lib.items.find((i) => i.id === decodeURIComponent(rest).replace(/\.webp$/, ""));
    return item ? out(withLinks(item, url.origin)) : out({ error: `No asset called "${rest}". Search with /api/assets?q=...` }, 404);
  }
  const p = url.searchParams;
  const r = search(lib, { q: p.get("q") || "", folder: p.get("folder") || "", cutout: p.get("cutout") ?? undefined, limit: p.get("limit"), offset: p.get("offset") });
  return out({ ...r, items: r.items.map((i) => withLinks(i, url.origin)) });
}
