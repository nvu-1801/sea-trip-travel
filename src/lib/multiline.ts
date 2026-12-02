/**
 * Studio fields whose copy may legitimately span several lines.
 *
 * The generic editor renders these as a textarea. An `<input type="text">`
 * silently drops every newline the browser assigns to it, so a multi-line
 * value would be lost on save without any warning.
 */
export const MULTILINE_FIELDS: ReadonlySet<string> = new Set([
  "a",
  "aEn",
  "accommodation",
  "address",
  "body",
  "bodyEn",
  "caption",
  "captionEn",
  "description",
  "descriptionEn",
  "disclaimer",
  "excerpt",
  "excluded",
  "footnote",
  "footnoteEn",
  "gifts",
  "highlights",
  "included",
  "intro",
  "introEn",
  "message",
  "notes",
  "overview",
  "policies",
  "priceNote",
  "quote",
  "summary",
  "tagline",
  "text",
]);

/**
 * True when the editor must use a textarea. Fields missing from the list above
 * keep the old length heuristic so an unknown long string is still editable.
 */
export function isMultilineField(name: string, value: string): boolean {
  return MULTILINE_FIELDS.has(name) || value.length > 90;
}
