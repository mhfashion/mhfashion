# R2 listing Worker (`mhfashionwk`)

A single-file Cloudflare Worker that answers **the R2 bucket as JSON**, so the shop can see what is in
`mh-fashion-assets` without a dashboard click. It is a separate Worker from the site
(`mhfashion.mhfashionmm.workers.dev`); this one is `mhfashionwk.mhfashionmm.workers.dev`.

## Setup (dashboard, once)

1. Cloudflare dashboard → **Workers & Pages** → `mhfashionwk` → **Edit code**.
2. Paste the file below over `worker.js` (it is an ES-module Worker: `export default { fetch }`).
3. **Settings → Bindings → Add → R2 bucket**
   - Variable name: `R2`
   - Bucket: `mh-fashion-assets`
4. (Optional, for `?save=`) **Settings → Variables → Add secret**: `MANIFEST_TOKEN` = any long random string.
5. **Deploy**.

## What it answers

| URL | Result |
| --- | --- |
| `/` | every object, flat: `key`, `size`, `uploaded`, `etag`, `contentType`, `metadata` |
| `/?prefix=designs/` | one folder only |
| `/?tree=1` | the same objects as a nested folder tree |
| `/?keys=1` | just the key strings |
| `/?base=https://pub-0ad8fb6584684739bddd9da2801df422.r2.dev` | adds a public `url` to every object |
| `/?save=manifest.json` | writes the JSON into the bucket (needs `x-manifest-token`) |

Every answer is CORS-open and cached for 30 s, because the bucket itself is public. Nothing is uploaded:
the Worker only lists. `list()` pages at 1000 keys, so the cursor loop is what makes a big bucket work.

Try it in a browser:

```
https://mhfashionwk.mhfashionmm.workers.dev/?tree=1&base=https://pub-0ad8fb6584684739bddd9da2801df422.r2.dev
https://mhfashionwk.mhfashionmm.workers.dev/?prefix=designs/
https://mhfashionwk.mhfashionmm.workers.dev/?keys=1
```

Writing the manifest back into the bucket (needs the secret from step 4):

```
curl -X GET -H "x-manifest-token: $MANIFEST_TOKEN" \
  "https://mhfashionwk.mhfashionmm.workers.dev/?save=manifest.json"
```

A wrong or missing token answers `403 forbidden`; no bucket binding answers `500 no_bucket` with the
binding hint; a `POST` answers `405`.

## The file

```js
/**
 * R2 → JSON listing Worker for mhfashionwk.mhfashionmm.workers.dev
 *
 * Settings → Bindings → add an R2 bucket binding, variable name R2, bucket mh-fashion-assets.
 * Paste this whole file into the Worker editor and Deploy.
 *
 *   GET /                        every object in the bucket, as JSON
 *   GET /?prefix=designs/        one folder only
 *   GET /?tree=1                 the same objects as a nested folder tree
 *   GET /?keys=1                 just the key strings
 *   GET /?base=<public origin>   add a public URL to every object
 *   GET /?save=<key>             write the JSON back into the bucket (needs the token)
 *
 * Every answer is CORS-open, because the bucket is public and the shop reads it.
 */

const JSON_TYPE = "application/json; charset=utf-8";
const PAGE = 1000;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, x-manifest-token",
  "Access-Control-Max-Age": "86400",
};

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: {
      "Content-Type": JSON_TYPE,
      "Cache-Control": "public, max-age=30, stale-while-revalidate=300",
      ...CORS,
      ...extraHeaders,
    },
  });
}

/** The bucket binding, whatever name the dashboard was given. */
function bucketFor(env) {
  return env.R2 ?? env.ASSETS ?? env.MH_FASHION_ASSETS ?? null;
}

/** Every object under the prefix: `list` pages at 1000, so a cursor loop is not optional. */
async function listAll(bucket, prefix) {
  const objects = [];
  let cursor;
  do {
    const page = await bucket.list({
      prefix,
      cursor,
      limit: PAGE,
      include: ["httpMetadata", "customMetadata"],
    });
    for (const object of page.objects) {
      objects.push({
        key: object.key,
        size: object.size ?? 0,
        uploaded: object.uploaded ? new Date(object.uploaded).toISOString() : null,
        etag: object.etag ?? null,
        contentType: object.httpMetadata?.contentType ?? null,
        metadata: object.customMetadata ?? null,
      });
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  objects.sort((a, b) => a.key.localeCompare(b.key));
  return objects;
}

function folderOf(key) {
  const cut = key.lastIndexOf("/");
  return cut === -1 ? "" : key.slice(0, cut);
}

function fileName(key) {
  const cut = key.lastIndexOf("/");
  return cut === -1 ? key : key.slice(cut + 1);
}

/** `a/b/c.svg` becomes a/b → c.svg under one root, so a folder view needs no second request. */
function buildTree(objects) {
  const root = { name: "", path: "", type: "folder", folders: [], files: [] };
  const folders = new Map([["", root]]);

  const folderAt = (path) => {
    if (folders.has(path)) return folders.get(path);
    const cut = path.lastIndexOf("/");
    const parent = folderAt(cut === -1 ? "" : path.slice(0, cut));
    const node = { name: cut === -1 ? path : path.slice(cut + 1), path, type: "folder", folders: [], files: [] };
    parent.folders.push(node);
    folders.set(path, node);
    return node;
  };

  for (const object of objects) {
    folderAt(folderOf(object.key)).files.push({
      name: fileName(object.key),
      path: object.key,
      type: "file",
      size: object.size,
      uploaded: object.uploaded,
      contentType: object.contentType,
      ...(object.url ? { url: object.url } : {}),
    });
  }

  const sortNode = (node) => {
    node.folders.sort((a, b) => a.name.localeCompare(b.name));
    node.files.sort((a, b) => a.name.localeCompare(b.name));
    node.folders.forEach(sortNode);
    return node;
  };
  return sortNode(root);
}

function withUrls(objects, base) {
  if (!base) return objects;
  const origin = base.replace(/\/+$/, "");
  return objects.map((object) => ({
    ...object,
    url: `${origin}/${object.key.split("/").map(encodeURIComponent).join("/")}`,
  }));
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (request.method !== "GET" && request.method !== "HEAD") {
      return json({ error: "method_not_allowed", allowed: ["GET", "HEAD", "OPTIONS"] }, 405, { Allow: "GET, HEAD, OPTIONS" });
    }

    const bucket = bucketFor(env);
    if (!bucket) {
      return json({
        error: "no_bucket",
        hint: "Settings → Bindings → R2 bucket, variable name R2, bucket mh-fashion-assets",
      }, 500);
    }

    const url = new URL(request.url);
    const prefix = url.searchParams.get("prefix") ?? "";
    const base = url.searchParams.get("base") ?? env.R2_PUBLIC_URL ?? "";
    const tree = url.searchParams.get("tree") === "1";
    const keysOnly = url.searchParams.get("keys") === "1";
    const saveKey = url.searchParams.get("save");

    try {
      const listed = await listAll(bucket, prefix);
      const objects = withUrls(listed, base);
      const totalSize = objects.reduce((sum, object) => sum + object.size, 0);

      const body = keysOnly
        ? { prefix, count: objects.length, keys: objects.map((object) => object.key) }
        : tree
          ? {
              prefix,
              count: objects.length,
              totalSize,
              generatedAt: new Date().toISOString(),
              tree: buildTree(objects),
            }
          : {
              prefix,
              count: objects.length,
              totalSize,
              generatedAt: new Date().toISOString(),
              objects,
            };

      if (saveKey) {
        const token = request.headers.get("x-manifest-token") ?? url.searchParams.get("token") ?? "";
        if (!env.MANIFEST_TOKEN || token !== env.MANIFEST_TOKEN) {
          return json({ error: "forbidden", hint: "send x-manifest-token equal to the MANIFEST_TOKEN secret" }, 403);
        }
        await bucket.put(saveKey, JSON.stringify(body, null, 2), {
          httpMetadata: { contentType: JSON_TYPE, cacheControl: "public, max-age=60" },
        });
        return json({ saved: saveKey, count: objects.length, totalSize }, 200, { "Cache-Control": "no-store" });
      }

      return json(body);
    } catch (error) {
      return json({ error: "listing_failed", message: String(error?.message ?? error) }, 500);
    }
  },
};
```

## Notes

- The binding name is tried as `R2`, then `ASSETS`, then `MH_FASHION_ASSETS`, so an existing binding name
  also works.
- `?base=` falls back to a `R2_PUBLIC_URL` variable when one is set, so the URLs can be baked in.
- The listing shows names and sizes only. Object **contents** are still read from the public bucket origin
  (`NEXT_PUBLIC_R2_PUBLIC_URL`), not through this Worker.
- Verified with a fake bucket in Node: a flat listing with public URLs, a two-key page size proving the
  cursor loop (`count: 4`), the tree, `?keys=`, the no-binding hint, `405`, the save guard and the save.
