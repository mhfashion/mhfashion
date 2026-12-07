const assert = require("node:assert/strict");
const test = require("node:test");
const { loadModule } = require("./helpers/load-ts-module.cjs");

const { GET } = loadModule("apps/web/src/app/api/image-proxy/route.ts");

function request(url, ip) {
  return new Request(`http://localhost/api/image-proxy?url=${encodeURIComponent(url)}`, {
    headers: { "cf-connecting-ip": ip },
  });
}

test("rejects a malformed url", async () => {
  const response = await GET(request("not a url", "10.0.0.2"));
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, "bad_url");
});

test("rejects a non-http protocol", async () => {
  const response = await GET(request("ftp://picsum.photos/a.png", "10.0.0.3"));
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, "bad_protocol");
});

test("rejects a host outside the allow-list", async () => {
  const response = await GET(request("https://evil.example/a.png", "10.0.0.4"));
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, "host_not_allowed");
});

test("returns an allow-listed image", async () => {
  const originalFetch = globalThis.fetch;
  const originalBase = process.env.NEXT_PUBLIC_R2_PUBLIC_URL;
  process.env.NEXT_PUBLIC_R2_PUBLIC_URL = "https://assets.example";
  globalThis.fetch = async () => new Response(new Uint8Array([9, 8, 7]), {
    status: 200,
    headers: { "content-type": "image/png", "content-length": "3" },
  });
  try {
    const response = await GET(request("https://assets.example/photo.png", "10.0.0.5"));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "image/png");
    assert.match(response.headers.get("cache-control") ?? "", /max-age=86400/);
    assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [9, 8, 7]);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalBase === undefined) delete process.env.NEXT_PUBLIC_R2_PUBLIC_URL;
    else process.env.NEXT_PUBLIC_R2_PUBLIC_URL = originalBase;
  }
});

test("accepts a public R2 host", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(new Uint8Array([1, 2]), {
    status: 200,
    headers: { "content-type": "image/png" },
  });
  try {
    const response = await GET(request("https://pub-test.r2.dev/photos/a/photo.png", "10.0.0.9"));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "image/png");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("refuses a redirect to a host outside the allow-list", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    const response = new Response(new Uint8Array([1]), {
      status: 200,
      headers: { "content-type": "image/png" },
    });
    Object.defineProperty(response, "url", { value: "https://evil.example/a.png" });
    return response;
  };
  try {
    const response = await GET(request("https://picsum.photos/seed/x/10/10", "10.0.0.10"));
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error, "host_not_allowed");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("refuses an upstream answer that is not an image", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("<html></html>", {
    status: 200,
    headers: { "content-type": "text/html" },
  });
  try {
    const response = await GET(request("https://picsum.photos/seed/x/10/10", "10.0.0.6"));
    assert.equal(response.status, 415);
    assert.equal((await response.json()).error, "not_an_image");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("reports an unreachable upstream", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("nope", { status: 500 });
  try {
    const response = await GET(request("https://picsum.photos/seed/x/10/10", "10.0.0.7"));
    assert.equal(response.status, 502);
    assert.equal((await response.json()).error, "upstream_failed");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
