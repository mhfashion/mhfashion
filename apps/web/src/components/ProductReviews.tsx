"use client";

import { Star } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";
import {
  addProductReview,
  readProductReviews,
  reviewAverage,
  reviewDate,
  reviewStars,
  type ProductReview,
} from "@/lib/product-reviews";

/**
 * The rating box shows a score, so the product page needs somewhere to give one. Reviews are kept on
 * the device — the shop has no review service yet — and the copy says so.
 */
export default function ProductReviews({ productId, focusSignal = 0 }: { productId: string; focusSignal?: number }) {
  const { t } = useI18n();
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [rating, setRating] = useState(0);
  const [name, setName] = useState("");
  const [comment, setComment] = useState("");
  const [notice, setNotice] = useState("");
  const [problem, setProblem] = useState("");
  const firstStarRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReviews(readProductReviews(productId));
  }, [productId]);

  useEffect(() => {
    if (!focusSignal) return;
    firstStarRef.current?.focus();
  }, [focusSignal]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!rating) {
      setProblem(t("product.reviewNeedStar"));
      firstStarRef.current?.focus();
      return;
    }
    setReviews(addProductReview(productId, { rating, name, comment }));
    setRating(0);
    setName("");
    setComment("");
    setProblem("");
    setNotice(t("product.reviewThanks"));
  }

  const average = reviewAverage(reviews);

  return (
    <div className="mt-3 space-y-4" data-product-reviews>
      <p className="text-xs leading-5 text-text-secondary">{t("product.reviewsLead")}</p>
      <form onSubmit={submit} data-review-form className="rounded-xl border border-border/70 bg-bg p-3">
        <p className="text-[11px] font-bold">{t("product.reviewStars")}</p>
        <div role="group" aria-label={t("product.reviewStars")} className="mt-2 flex items-center gap-1">
          {[1, 2, 3, 4, 5].map((value) => (
            <button
              key={value}
              ref={value === 1 ? firstStarRef : undefined}
              type="button"
              data-review-star={value}
              aria-pressed={rating === value}
              aria-label={t("product.reviewStar").replace("{n}", String(value))}
              onClick={() => {
                setRating(value);
                setProblem("");
                setNotice("");
              }}
              className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11 ${
                rating >= value ? "border-[#f2b511] text-[#f2b511]" : "border-border text-text-muted hover:border-[#f2b511]/60"
              }`}
            >
              <Star size={16} fill={rating >= value ? "currentColor" : "none"} />
            </button>
          ))}
        </div>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <label className="text-[10px] font-semibold text-text-muted">
            {t("product.reviewName")}
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={40}
              data-review-name
              className="mt-1 w-full rounded-lg border border-border bg-bg-surface px-2 py-1.5 text-xs text-text-primary"
            />
          </label>
          <label className="text-[10px] font-semibold text-text-muted sm:col-span-2">
            {t("product.reviewComment")}
            <textarea
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              maxLength={600}
              rows={3}
              data-review-comment
              className="mt-1 w-full rounded-lg border border-border bg-bg-surface px-2 py-1.5 text-xs text-text-primary"
            />
          </label>
        </div>
        {problem ? (
          <p role="alert" data-review-problem className="mt-2 text-[11px] font-semibold text-[#d13b3b]">
            {problem}
          </p>
        ) : null}
        {notice ? (
          <p role="status" data-review-notice className="mt-2 text-[11px] font-semibold text-accent">
            {notice}
          </p>
        ) : null}
        <button type="submit" data-review-submit className="mt-2 rounded-lg bg-accent px-3 py-2 text-[11px] font-bold text-accent-foreground">
          {t("product.reviewSubmit")}
        </button>
      </form>
      <div>
        <h3 className="text-[11px] font-bold">
          {t("product.yourReviews")}
          {reviews.length ? ` · ${reviews.length}` : ""}
          {average !== null ? ` · ${average} ★` : ""}
        </h3>
        {reviews.length === 0 ? (
          <p data-review-empty className="mt-2 text-[11px] text-text-muted">
            {t("product.reviewEmpty")}
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {reviews.map((review) => (
              <li key={review.id} data-review-item className="rounded-xl border border-border/60 bg-bg-surface p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[11px] font-bold">{review.name}</span>
                  <span className="shrink-0 text-[11px] tracking-wide text-[#f2b511]" aria-label={`${review.rating} / 5`}>
                    {reviewStars(review.rating)}
                  </span>
                </div>
                {review.comment ? <p className="mt-1 text-[11px] leading-5 text-text-secondary">{review.comment}</p> : null}
                <p className="mt-1 text-[9px] text-text-muted">{reviewDate(review.at)}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
