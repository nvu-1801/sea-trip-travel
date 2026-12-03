/**
 * Storage format for rich text.
 *
 * A rich value is stored in the same string field the owner already had, with a
 * leading marker comment. The marker keeps old plain text unambiguous: a value
 * without it is never parsed as HTML, so legacy copy keeps its characters and
 * line breaks instead of being interpreted as markup. Only a value the editor
 * touched carries the marker, so no bulk migration is needed.
 */
export const RICH_TEXT_PREFIX = "<!--rte-->";

export function isRichText(value: unknown): value is string {
  return typeof value === "string" && value.startsWith(RICH_TEXT_PREFIX);
}

/** HTML payload of a stored rich value (the value itself when it is plain). */
export function unwrapRichText(value: string): string {
  return value.startsWith(RICH_TEXT_PREFIX)
    ? value.slice(RICH_TEXT_PREFIX.length)
    : value;
}

/** Stored representation of editor HTML. Empty content is stored as "". */
export function wrapRichText(html: string): string {
  return `${RICH_TEXT_PREFIX}${html}`;
}

function escapeText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Plain text → editor HTML. Every blank line starts a paragraph and single
 * line breaks become <br>, which is exactly how the site rendered plain copy
 * before, so opening an old value in the editor never rewrites its meaning.
 */
export function plainTextToHtml(value: string): string {
  const text = value.replace(/\r\n?/g, "\n");
  if (!text.trim()) return "";
  return text
    .split(/\n{2,}/)
    .map((block) => `<p>${block.split("\n").map(escapeText).join("<br>")}</p>`)
    .join("");
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  "#39": "'",
  "#x27": "'",
  nbsp: " ",
};

/**
 * Readable text for cards, excerpts, metadata and JSON-LD. This is a display
 * helper, not a sanitiser: it never decodes a tag, it removes markup and the
 * entities the editor emits. Plain values pass through untouched.
 */
export function richTextToPlain(value: string): string {
  if (!isRichText(value)) return value;
  let html = unwrapRichText(value)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|h[1-6]|li|blockquote|div|figcaption|td|th|tr)>/gi, "\n")
    .replace(/<hr\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(amp|lt|gt|quot|#39|#x27|nbsp);/g, (match, key: string) => {
      return ENTITIES[key] ?? match;
    });
  html = html.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n");
  return html.trim();
}

/** A field whose editor content is only empty paragraphs counts as empty. */
export function isEmptyRichText(html: string): boolean {
  // Media, rules and tables are content even though they carry no text.
  if (/<(img|hr|table|figure|blockquote)\b/i.test(html)) return false;
  const text = richTextToPlain(wrapRichText(html))
    .replace(/[\s\u00a0]/g, "")
    .trim();
  return text.length === 0;
}

/** Stored value → HTML the editor can open. */
export function toEditorHtml(value: string): string {
  return isRichText(value) ? unwrapRichText(value) : plainTextToHtml(value);
}

/** Editor HTML → stored value. */
export function fromEditorHtml(html: string): string {
  if (!html.trim() || isEmptyRichText(html)) return "";
  return wrapRichText(html);
}

/**
 * Validates a link typed in the editor toolbar.
 *
 * Returns the href to store, "" to remove the link, or null when the scheme is
 * not allowed. Bare domains get https:// so the pasted "example.com" works.
 */
export function normalizeRichHref(input: string): string | null {
  const value = input.trim();
  if (!value) return "";
  if (/^(javascript|data|vbscript|file):/i.test(value)) return null;
  if (/^(\/(?!\/)|#|https?:\/\/|mailto:|tel:)/i.test(value)) return value;
  // Any other explicit scheme is not part of the site's allowlist.
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return null;
  if (value.startsWith("//")) return null;
  return `https://${value}`;
}

/** Images may come from the media library (/api/media/…) or a https URL. */
export function normalizeRichImageSrc(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  if (/^\/(?!\/)/.test(value)) return value;
  if (/^https?:\/\//i.test(value)) return value;
  return null;
}
