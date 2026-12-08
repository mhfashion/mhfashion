import { formatOrderDate } from "@/lib/my-orders";

/** A shopper's rating of one product, kept on the device until the shop has a review service. */
export type ProductReview = {
  id: string;
  rating: number;
  name: string;
  comment: string;
  at: string;
};

const STORAGE_KEY = "mh-fashion-product-reviews-v1";
export const REVIEW_LIMIT = 20;
export const REVIEW_NAME_LIMIT = 40;
export const REVIEW_COMMENT_LIMIT = 600;
const DEFAULT_NAME = "Shopper";

type StoredReviews = Record<string, ProductReview[]>;

function resolveStorage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function normalizeProductReviews(raw: unknown): ProductReview[] {
  if (!Array.isArray(raw)) return [];
  const reviews: ProductReview[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const review = entry as Record<string, unknown>;
    const id = typeof review.id === "string" ? review.id.trim() : "";
    const at = typeof review.at === "string" ? review.at.trim() : "";
    const rating = Math.round(Number(review.rating));
    if (!id || !at || !Number.isFinite(rating) || rating < 1 || rating > 5) continue;
    const name = typeof review.name === "string" && review.name.trim() ? review.name.trim().slice(0, REVIEW_NAME_LIMIT) : DEFAULT_NAME;
    const comment = typeof review.comment === "string" ? review.comment.trim().slice(0, REVIEW_COMMENT_LIMIT) : "";
    reviews.push({ id, rating, name, comment, at });
  }
  // Newest first, and a tampered or grown list cannot fill the store.
  return reviews.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, REVIEW_LIMIT);
}

function readAll(): StoredReviews {
  const storage = resolveStorage();
  if (!storage) return {};
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const all: StoredReviews = {};
    for (const [productId, value] of Object.entries(parsed as Record<string, unknown>)) {
      const reviews = normalizeProductReviews(value);
      if (reviews.length) all[productId] = reviews;
    }
    return all;
  } catch {
    return {};
  }
}

export function readProductReviews(productId: string): ProductReview[] {
  if (!productId) return [];
  return readAll()[productId] ?? [];
}

export function addProductReview(
  productId: string,
  input: { rating: number; name?: string; comment?: string; at?: string; id?: string },
): ProductReview[] {
  const current = readProductReviews(productId);
  if (!productId) return current;
  const rating = Math.round(Number(input.rating));
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) return current;
  const review: ProductReview = {
    id: input.id?.trim() || `review-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    rating,
    name: (input.name ?? "").trim().slice(0, REVIEW_NAME_LIMIT) || DEFAULT_NAME,
    comment: (input.comment ?? "").trim().slice(0, REVIEW_COMMENT_LIMIT),
    at: input.at || new Date().toISOString(),
  };
  const next = normalizeProductReviews([review, ...current]);
  const all = readAll();
  all[productId] = next;
  try {
    resolveStorage()?.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    // A full or blocked storage keeps the review on screen for this visit only.
  }
  return next;
}

export function reviewAverage(reviews: ProductReview[]): number | null {
  if (!reviews.length) return null;
  const total = reviews.reduce((sum, review) => sum + review.rating, 0);
  return Math.round((total / reviews.length) * 10) / 10;
}

export function reviewStars(rating: number): string {
  const filled = Math.max(0, Math.min(5, Math.round(rating)));
  return "★★★★★".slice(0, filled) + "☆☆☆☆☆".slice(0, 5 - filled);
}

export function reviewDate(at: string): string {
  return formatOrderDate(at);
}
