"use client";

// T-shirt post artwork is uploaded through the server into the public R2 asset bucket.

export const MAX_POST_SVG_BYTES = 2 * 1024 * 1024;

export type StoredPostSvg = {
  url: string;
  fileName: string;
  sizeBytes: number;
};

export function isSvgFile(file: { name: string; type: string }) {
  return file.type === "image/svg+xml" || /\.svg$/i.test(file.name);
}

/** Upload a post artwork file through the admin route; R2 credentials never reach the browser. */
export async function storePostSvg(file: File, postId?: string): Promise<StoredPostSvg> {
  if (!isSvgFile(file)) throw new Error("Choose an .svg file.");
  if (file.size > MAX_POST_SVG_BYTES) throw new Error("SVG must stay under 2 MB.");
  if (file.size === 0) throw new Error("That SVG file is empty.");
  const source = await file.text();
  if (!source.trim()) throw new Error("That SVG file is empty.");

  const form = new FormData();
  form.set("file", file);
  if (postId) form.set("postId", postId);

  const response = await fetch("/api/admin/post-artwork", { method: "POST", body: form });
  const payload = (await response.json()) as {
    url?: string;
    fileName?: string;
    sizeBytes?: number;
    reason?: string;
    error?: string;
  };
  if (!response.ok || !payload.url) {
    throw new Error(payload.reason ?? payload.error ?? "The post artwork could not be uploaded.");
  }

  return {
    url: payload.url,
    fileName: payload.fileName ?? file.name,
    sizeBytes: payload.sizeBytes ?? file.size,
  };
}
