/**
 * Field names whose copy is long-form prose the owner formats in the editor.
 * Identity, metadata and structured fields never appear here: they keep the
 * input type their data needs (one line, number, date, select…).
 */
export const RICH_TEXT_FIELD_NAMES: ReadonlySet<string> = new Set([
  "a",
  "aEn",
  "body",
  "bodyEn",
  "footnote",
  "footnoteEn",
  "intro",
  "introEn",
  "items",
  "text",
]);

export function isRichTextField(name: string): boolean {
  return RICH_TEXT_FIELD_NAMES.has(name);
}

/** List rows get the inline toolbar; standalone prose gets the full one. */
export function richVariantFor(name: string): "full" | "inline" {
  return name === "items" ? "inline" : "full";
}
