/**
 * R2 → JSON listing Worker (mhfashionwk.mhfashionmm.workers.dev)
 *
 * Settings → Bindings → add an R2 bucket binding, variable name R2, bucket mh-fashion-assets.
 * Paste this whole file into the Worker editor and Deploy.
 *
 *   GET /                        every file, grouped: GLB models / SVG mockups / Design SVG
 *   GET /?group=glb              one group (glb | mockups | designs | other)
 *   GET /?prefix=designs/        one folder
 *   GET /?tree=1                 the files as a nested folder tree
 *   GET /?keys=1                 just the key strings
 *   GET /?save=<key>             write the JSON back into the bucket (needs the token)
 *
 * The answer carries names, folders, sizes and content types only. It never builds a public URL,
 * so a file in the bucket is never handed out as a clickable link.
 */

const JSON_TYPE = "application/json; charset=utf-8";
const PAGE = 1000;

const GROUPS = [
  { id: "glb", label: "GLB models", folders: ["glb", "models"], extensions: ["glb"] },
  { id: "mockups", label: "SVG mockups", folders: ["mockups", "jersey-mockups"], extensions: [] },
  { id: "designs", label: "Design SVG", folders: ["designs"], extensions: [] },
  { id: "other", label: "Everything else", folders: [], extensions: [] },
];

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

function humanSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** Every object under the prefix: `list` pages at 1000, so a cursor loop is not optional. */
async function listAll(bucket, prefix) {
  const files = [];
  let cursor;
  do {
    const page = await bucket.list({
      prefix,
      cursor,
      limit: PAGE,
      include: ["httpMetadata", "customMetadata"],
    });
    for (const object of page.objects) {
      const cut = object.key.lastIndexOf("/");
      files.push({
        key: object.key,
        name: cut === -1 ? object.key : object.key.slice(cut + 1),
        folder: cut === -1 ? "" : object.key.slice(0, cut),
        size: object.size ?? 0,
        sizeHuman: humanSize(object.size ?? 0),
        uploaded: object.uploaded ? new Date(object.uploaded).toISOString() : null,
        etag: object.etag ?? null,
        contentType: object.httpMetadata?.contentType ?? null,
      });
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  files.sort((a, b) => a.key.localeCompare(b.key));
  return files;
}

/** A key belongs to the folder it was filed in; the extension is the fallback for a stray file. */
function groupFor(key) {
  const top = key.split("/")[0].toLowerCase();
  for (const group of GROUPS) {
    if (group.folders.includes(top)) return group.id;
  }
  const extension = key.includes(".") ? key.split(".").pop().toLowerCase() : "";
  for (const group of GROUPS) {
    if (group.extensions.includes(extension)) return group.id;
  }
  return "other";
}

function buildGroups(files) {
  const groups = {};
  for (const group of GROUPS) {
    const own = files.filter((file) => groupFor(file.key) === group.id);
    if (!own.length && group.id !== "other") continue;
    groups[group.id] = {
      label: group.label,
      count: own.length,
      totalSize: own.reduce((sum, file) => sum + file.size, 0),
      files: own,
    };
  }
  return groups;
}

/** `a/b/c.svg` becomes a/b → c.svg under one root, so a folder view needs no second request. */
function buildTree(files) {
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

  for (const file of files) {
    folderAt(file.folder).files.push({
      name: file.name,
      path: file.key,
      type: "file",
      size: file.size,
      sizeHuman: file.sizeHuman,
      uploaded: file.uploaded,
      contentType: file.contentType,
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
    const group = url.searchParams.get("group");
    const tree = url.searchParams.get("tree") === "1";
    const keysOnly = url.searchParams.get("keys") === "1";
    const saveKey = url.searchParams.get("save");

    try {
      const files = await listAll(bucket, prefix);
      const totalSize = files.reduce((sum, file) => sum + file.size, 0);
      const generatedAt = new Date().toISOString();

      let body;
      if (keysOnly) {
        body = { prefix, count: files.length, keys: files.map((file) => file.key) };
      } else if (group) {
        const id = group.toLowerCase();
        const own = files.filter((file) => groupFor(file.key) === id);
        body = {
          prefix,
          group: id,
          label: GROUPS.find((entry) => entry.id === id)?.label ?? id,
          count: own.length,
          totalSize: own.reduce((sum, file) => sum + file.size, 0),
          generatedAt,
          files: own,
        };
      } else if (tree) {
        body = { prefix, count: files.length, totalSize, generatedAt, tree: buildTree(files) };
      } else {
        body = { prefix, count: files.length, totalSize, generatedAt, groups: buildGroups(files) };
      }

      if (saveKey) {
        const token = request.headers.get("x-manifest-token") ?? url.searchParams.get("token") ?? "";
        if (!env.MANIFEST_TOKEN || token !== env.MANIFEST_TOKEN) {
          return json({ error: "forbidden", hint: "send x-manifest-token equal to the MANIFEST_TOKEN secret" }, 403);
        }
        await bucket.put(saveKey, JSON.stringify(body, null, 2), {
          httpMetadata: { contentType: JSON_TYPE, cacheControl: "public, max-age=60" },
        });
        return json({ saved: saveKey, count: files.length, totalSize }, 200, { "Cache-Control": "no-store" });
      }

      return json(body);
    } catch (error) {
      return json({ error: "listing_failed", message: String(error?.message ?? error) }, 500);
    }
  },
};
