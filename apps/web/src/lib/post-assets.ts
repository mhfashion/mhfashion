"use client";

import { supabase } from "./supabase";

export const MAX_POST_SVG_BYTES = 2 * 1024 * 1024;
const MAX_ATTEMPTS = 3;
const RETRYABLE_STATUS = new Set([408, 429, 500, 502, 503, 504]);

export type StoredPostSvg = { url: string; fileName: string; sizeBytes: number };
export type PostAssetErrorCode = "invalid_file" | "empty_file" | "auth_required" | "forbidden" | "too_large" | "server" | "network";

export class PostAssetUploadError extends Error {
  readonly code: PostAssetErrorCode;
  readonly status?: number;
  readonly retryable: boolean;

  constructor(message: string, code: PostAssetErrorCode, options: { status?: number; retryable?: boolean } = {}) {
    super(message);
    this.name = "PostAssetUploadError";
    this.code = code;
    this.status = options.status;
    this.retryable = options.retryable ?? false;
  }
}

export function isSvgFile(file: { name: string; type: string }) {
  return file.type === "image/svg+xml" || /\.svg$/i.test(file.name);
}

function formFor(file: File, postId?: string) {
  const form = new FormData();
  form.set("file", file);
  if (postId) form.set("postId", postId);
  return form;
}

async function responsePayload(response: Response) {
  try {
    return (await response.json()) as { url?: string; fileName?: string; sizeBytes?: number; reason?: string; error?: string };
  } catch {
    return {};
  }
}

function serverError(response: Response, reason?: string) {
  if (response.status === 401) return new PostAssetUploadError("Your admin session has expired. Please sign in again.", "auth_required", { status: 401 });
  if (response.status === 403) return new PostAssetUploadError("This account is not allowed to upload post artwork.", "forbidden", { status: 403 });
  if (response.status === 413) return new PostAssetUploadError("SVG must stay under 2 MB.", "too_large", { status: 413 });
  const retryable = RETRYABLE_STATUS.has(response.status);
  return new PostAssetUploadError(reason || "The post artwork could not be uploaded.", "server", { status: response.status, retryable });
}

function wait(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

/** Upload through the server; the R2/service credentials never reach the browser. */
export async function storePostSvg(file: File, postId?: string): Promise<StoredPostSvg> {
  if (!isSvgFile(file)) throw new PostAssetUploadError("Choose an .svg file.", "invalid_file");
  if (file.size > MAX_POST_SVG_BYTES) throw new PostAssetUploadError("SVG must stay under 2 MB.", "too_large");
  if (file.size === 0) throw new PostAssetUploadError("That SVG file is empty.", "empty_file");
  const source = await file.text();
  if (!source.trim()) throw new PostAssetUploadError("That SVG file is empty.", "empty_file");

  const sessionResult = await supabase.auth.getSession();
  let accessToken = sessionResult.data.session?.access_token;
  if (!accessToken) throw new PostAssetUploadError("Please sign in with an authorized admin account.", "auth_required", { status: 401 });

  let refreshed = false;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch("/api/admin/post-artwork", {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
        body: formFor(file, postId),
      });
      const payload = await responsePayload(response);
      if (response.ok && payload.url) {
        return { url: payload.url, fileName: payload.fileName ?? file.name, sizeBytes: payload.sizeBytes ?? file.size };
      }
      if (response.status === 401 && !refreshed) {
        refreshed = true;
        const refreshedSession = await supabase.auth.refreshSession();
        accessToken = refreshedSession.data.session?.access_token;
        if (!accessToken) throw new PostAssetUploadError("Please sign in with an authorized admin account.", "auth_required", { status: 401 });
        continue;
      }
      const error = serverError(response, payload.reason ?? payload.error);
      if (!error.retryable || attempt === MAX_ATTEMPTS) throw error;
      await wait(50 * 2 ** (attempt - 1));
    } catch (cause) {
      if (cause instanceof PostAssetUploadError) throw cause;
      if (attempt === MAX_ATTEMPTS) throw new PostAssetUploadError("Network error while uploading the SVG. Check your connection and try again.", "network", { retryable: true });
      await wait(50 * 2 ** (attempt - 1));
    }
  }
  throw new PostAssetUploadError("The post artwork could not be uploaded.", "server");
}
