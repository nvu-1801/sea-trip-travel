import { slugify } from "./slugify";

/**
 * Slugs the Studio used to invent for every new record (`noi-dung-1697cdc7`).
 *
 * They are placeholders, not editorial decisions; migrations replace them.
 */
const PLACEHOLDER_SLUG = /^noi-dung(?:-[a-z0-9]+)?$/;

/** Titles that mean "the owner has not named this record yet". */
const UNNAMED_TITLES = new Set([
  "nội dung mới",
  "noi dung moi",
  "chưa đặt tên",
  "chua dat ten",
  "tour mới",
  "tour moi",
  "bài viết mới",
  "bai viet moi",
]);

export function isPlaceholderSlug(value: unknown): boolean {
  return typeof value === "string" && PLACEHOLDER_SLUG.test(value);
}

/**
 * URL-safe slug for articles, categories and destinations.
 * Returns "" when the title is still the generic "Nội dung mới" placeholder,
 * so callers keep the temporary slug instead of creating `noi-dung-moi` clones.
 */
export function slugFromTitle(title: unknown, maxLength = 80): string {
  const text = typeof title === "string" ? title.trim() : "";
  if (!text || UNNAMED_TITLES.has(text.toLowerCase())) return "";
  return slugify(text, maxLength);
}

/**
 * Tour slugs read like the programme they sell:
 * "Tour Ninh Bình – Tràng An 2N1Đ" → "tour-ninh-binh-trang-an-2-ngay-1-dem".
 */
export function tourSlugFromTitle(title: unknown, maxLength = 80): string {
  const text = typeof title === "string" ? title.trim() : "";
  if (!text || UNNAMED_TITLES.has(text.toLowerCase())) return "";
  const expanded = text.replace(/(\d+)\s*n\s*(\d+)\s*[đd]/gi, "$1 ngày $2 đêm");
  return slugify(expanded, maxLength);
}

/**
 * True while a slug is still being generated from the title: either the Studio
 * placeholder, or the slug derived from the previous title. Editors use this to
 * keep the URL field following the title as the owner types, and stop as soon
 * as the slug becomes a real decision (typed by hand).
 */
export function slugFollowsTitle(
  slug: unknown,
  previousTitle: unknown,
  kind: "tour" | "article" = "article",
): boolean {
  const current = typeof slug === "string" ? slug : "";
  if (!current || isPlaceholderSlug(current)) return true;
  const derived =
    kind === "tour"
      ? tourSlugFromTitle(previousTitle)
      : slugFromTitle(previousTitle);
  return derived !== "" && current === derived;
}

/** Persist the editor's choice, even when a manual slug happens to match its title. */
export function usesAutomaticSlug(
  data: { slug?: unknown; slugMode?: unknown },
  title: unknown,
  kind: "tour" | "article" = "article",
): boolean {
  if (data.slugMode === "manual") return false;
  return data.slugMode === "auto" || slugFollowsTitle(data.slug, title, kind);
}

/**
 * First free slug: `base`, then `base-2`, `base-3`… so two tours with the same
 * name never fight over one URL.
 */
export function uniqueSlug(base: string, taken: Iterable<string>): string {
  if (!base) return "";
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let index = 2; index < 1000; index += 1) {
    const candidate = `${base}-${index}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${base}-${Date.now()}`;
}
