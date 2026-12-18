# R2 listing Worker (`mhfashionwk`)

`Worker/r2-list.ts` is a single-file Cloudflare Worker that answers **the R2 bucket as JSON**, so the shop
can see what is in `mh-fashion-assets` without the dashboard and without handing out file links. It is a
separate Worker from the site (`mhfashion.mhfashionmm.workers.dev`); this one is
`mhfashionwk.mhfashionmm.workers.dev`.

## Setup (dashboard, once)

1. Cloudflare dashboard → **Workers & Pages** → `mhfashionwk` → **Edit code**.
2. Copy the whole of `Worker/r2-list.ts` over `worker.js` (it is an ES-module Worker: `export default { fetch }`).
3. **Settings → Bindings → Add → R2 bucket**
   - Variable name: `R2`
   - Bucket: `mh-fashion-assets`
4. (Optional, only for `?save=`) **Settings → Variables → Add secret**: `MANIFEST_TOKEN` = any long random string.
5. **Deploy**.

## What it answers

| URL | Result |
| --- | --- |
| `/` | every file, **grouped**: `glb` (GLB models), `mockups` (SVG mockups), `designs` (Design SVG), `other` |
| `/?group=glb` | one group: `glb`, `mockups`, `designs` or `other` |
| `/?prefix=designs/` | one folder only |
| `/?tree=1` | the same files as a nested folder tree |
| `/?keys=1` | just the key strings |
| `/?save=manifest.json` | writes the JSON into the bucket (needs `x-manifest-token`) |

Each file carries `key`, `name`, `folder`, `size`, `sizeHuman`, `uploaded`, `etag` and `contentType`.
**No URL is ever built**: a bucket file is never handed out as a link, only as JSON. The three kinds are
told apart by their top folder (`GLB/` or `models/`, `mockups/`, `designs/`) and, for a stray file, by its
`.glb` extension.

`list()` pages at 1000 keys, so the cursor loop is what makes a big bucket work. Every answer is CORS-open
and cached for 30 s, because the bucket itself is public.

Try it in a browser:

```
https://mhfashionwk.mhfashionmm.workers.dev/
https://mhfashionwk.mhfashionmm.workers.dev/?group=designs
https://mhfashionwk.mhfashionmm.workers.dev/?tree=1
https://mhfashionwk.mhfashionmm.workers.dev/?prefix=mockups/Phones/
```

Writing the manifest back into the bucket (needs the secret from step 4):

```
curl -H "x-manifest-token: $MANIFEST_TOKEN" \
  "https://mhfashionwk.mhfashionmm.workers.dev/?save=manifest.json"
```

A wrong or missing token answers `403 forbidden`; no bucket binding answers `500 no_bucket` with the binding
hint; a `POST` answers `405`.

## Notes

- The binding name is tried as `R2`, then `ASSETS`, then `MH_FASHION_ASSETS`, so an existing binding name
  also works.
- Object **contents** are still read from the public bucket origin (`NEXT_PUBLIC_R2_PUBLIC_URL`); this Worker
  only lists.
- Verified with a fake bucket in Node: four groups (`glb` 2, `mockups` 2, `designs` 1, `other` 1), no `http`
  string anywhere in the answer, `?group=glb`, `?tree=1`, `?keys=`, the no-binding hint, and the save.
