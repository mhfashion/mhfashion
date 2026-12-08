import type { AdminGuidePost, AdminGuideSection } from "@/lib/admin-demo-data";
import { GUIDE_STARTER_CATALOG } from "@/lib/guide-starter";

/**
 * The rules behind Admin → Posts, which publishes **Guide articles only** (owner decision 2026-12-08).
 * The post shape lives in `admin-demo-data.ts` so the browser store stays import-free; this module holds
 * the draft/validation helpers the screen and its tests share.
 */
export const GUIDE_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const GUIDE_TITLE_MIN = 4;
export const GUIDE_EXCERPT_MIN = 20;
export const GUIDE_EXCERPT_MAX = 300;
export const GUIDE_SECTION_LIMIT = 12;
export const GUIDE_SEO_TITLE_MAX = 70;
export const GUIDE_SEO_DESCRIPTION_MAX = 160;

export const GUIDE_CATEGORIES = GUIDE_STARTER_CATALOG.categories.map((category) => ({
  slug: category.slug,
  name: category.name,
}));

export function guideCategoryName(slug: string): string {
  return GUIDE_CATEGORIES.find((category) => category.slug === slug)?.name ?? slug;
}

export function slugifyGuideTitle(title: string): string {
  return title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

/** 200 words a minute, at least one, so a two-line post does not claim 0 minutes. */
export function guideReadingMinutes(title: string, sections: AdminGuideSection[]): number {
  const text = [title, ...sections.flatMap((section) => [section.heading, ...section.paragraphs, ...section.bullets])].join(" ");
  const words = text.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.min(60, Math.round(words / 200) || 1));
}

function sectionId(seed: number): string {
  return `section-${Date.now().toString(36)}-${seed}-${Math.random().toString(36).slice(2, 6)}`;
}

export function emptyGuideSection(): AdminGuideSection {
  return { id: sectionId(1), heading: "", paragraphs: [], bullets: [] };
}

export function emptyGuidePostDraft(): AdminGuidePost {
  return {
    id: "",
    slug: "",
    categorySlug: GUIDE_CATEGORIES[0]?.slug ?? "guides",
    title: "",
    excerpt: "",
    coverImageUrl: "",
    sections: [emptyGuideSection()],
    readingMinutes: 1,
    featured: false,
    status: "Draft",
    seoTitle: "",
    seoDescription: "",
    productSlugs: [],
    tags: [],
    publishedAt: null,
    updatedAt: "",
  };
}

export function guideSlugTaken(posts: AdminGuidePost[], slug: string, exceptId?: string): boolean {
  if (posts.some((post) => post.slug === slug && post.id !== exceptId)) return true;
  return GUIDE_STARTER_CATALOG.posts.some((post) => post.slug === slug);
}

/** Every rule in one pass, keyed to the field it belongs to so the drawer can mark that input. */
export function guideDraftIssues(draft: AdminGuidePost): Record<string, string> {
  const issues: Record<string, string> = {};
  const title = draft.title.trim();
  if (title.length < GUIDE_TITLE_MIN) issues.title = "Give the post a title (4 characters or more).";
  if (!GUIDE_SLUG_PATTERN.test(draft.slug)) {
    issues.slug = "The address is lowercase words joined by dashes, e.g. how-to-choose-a-size.";
  }
  if (!GUIDE_CATEGORIES.some((category) => category.slug === draft.categorySlug)) {
    issues.category = "Pick the guide category this post belongs to.";
  }
  const excerpt = draft.excerpt.trim();
  if (excerpt.length < GUIDE_EXCERPT_MIN) issues.excerpt = `Write a short summary (${GUIDE_EXCERPT_MIN} characters or more).`;
  else if (excerpt.length > GUIDE_EXCERPT_MAX) issues.excerpt = `Keep the summary under ${GUIDE_EXCERPT_MAX} characters.`;
  if (!draft.sections.length) issues.sections = "Add at least one section.";
  else if (draft.sections.length > GUIDE_SECTION_LIMIT) issues.sections = `A post carries up to ${GUIDE_SECTION_LIMIT} sections.`;
  else if (draft.sections.some((section) => !section.heading.trim() || !section.paragraphs.some((line) => line.trim()))) {
    issues.sections = "Every section needs a heading and at least one paragraph.";
  }
  if (draft.seoTitle.length > GUIDE_SEO_TITLE_MAX) issues.seoTitle = `Keep the SEO title under ${GUIDE_SEO_TITLE_MAX} characters.`;
  if (draft.seoDescription.length > GUIDE_SEO_DESCRIPTION_MAX) {
    issues.seoDescription = `Keep the SEO description under ${GUIDE_SEO_DESCRIPTION_MAX} characters.`;
  }
  if (draft.readingMinutes < 1 || draft.readingMinutes > 60) issues.readingMinutes = "Read time is 1 to 60 minutes.";
  if (draft.tags.some((tag) => !tag.en.trim())) issues.tags = "Every tag needs an English word.";
  return issues;
}

export function guideDraftIssueList(draft: AdminGuidePost): string[] {
  return Object.values(guideDraftIssues(draft));
}

/** What gets stored: trimmed text, one reading estimate, the publish date kept from the first publish. */
export function guidePostFromDraft(draft: AdminGuidePost, existing: AdminGuidePost | undefined, now: string): AdminGuidePost {
  const sections = draft.sections
    .map((section) => ({
      id: section.id,
      heading: section.heading.trim(),
      paragraphs: section.paragraphs.map((line) => line.trim()).filter(Boolean),
      bullets: section.bullets.map((line) => line.trim()).filter(Boolean),
    }))
    .filter((section) => section.heading && section.paragraphs.length);
  const publishedAt = draft.status === "Published"
    ? existing?.publishedAt ?? draft.publishedAt ?? now
    : null;
  return {
    ...draft,
    id: draft.id || `guide-post-${Date.now().toString(36)}`,
    slug: draft.slug.trim(),
    title: draft.title.trim(),
    excerpt: draft.excerpt.trim(),
    coverImageUrl: draft.coverImageUrl.trim(),
    sections,
    readingMinutes: guideReadingMinutes(draft.title, sections),
    seoTitle: draft.seoTitle.trim(),
    seoDescription: draft.seoDescription.trim(),
    tags: draft.tags.map((tag) => ({ en: tag.en.trim(), my: (tag.my || tag.en).trim() })),
    publishedAt,
    updatedAt: now,
  };
}

export function upsertGuidePost(posts: AdminGuidePost[], post: AdminGuidePost): AdminGuidePost[] {
  const found = posts.some((entry) => entry.id === post.id);
  return found ? posts.map((entry) => (entry.id === post.id ? post : entry)) : [post, ...posts];
}

export function removeGuidePost(posts: AdminGuidePost[], id: string): AdminGuidePost[] {
  return posts.filter((post) => post.id !== id);
}

export function guidePostSearchText(post: AdminGuidePost): string {
  return [post.title, post.excerpt, guideCategoryName(post.categorySlug), post.slug, ...post.tags.flatMap((tag) => [tag.en, tag.my])]
    .join(" ")
    .trim();
}
