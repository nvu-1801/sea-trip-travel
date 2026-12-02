import "server-only";
import sanitizeHtml from "sanitize-html";
import { RICH_TEXT_PREFIX, isRichText, unwrapRichText } from "./format";

/**
 * Server-side allowlist for editor HTML.
 *
 * The editor can only produce these tags through its toolbar, so anything else
 * is dropped, including scripts, event handlers, embedding and unknown styles.
 * Alignment and text size are the only inline styles allowed.
 */
const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    "p",
    "br",
    "strong",
    "b",
    "em",
    "i",
    "u",
    "s",
    "del",
    "h2",
    "h3",
    "h4",
    "ul",
    "ol",
    "li",
    "blockquote",
    "hr",
    "a",
    "img",
    "figure",
    "figcaption",
    "table",
    "thead",
    "tbody",
    "tfoot",
    "tr",
    "th",
    "td",
    "span",
  ],
  allowedAttributes: {
    a: ["href", "title", "target", "rel"],
    img: ["src", "alt", "title", "width", "height", "loading"],
    figure: ["class"],
    p: ["style"],
    h2: ["style"],
    h3: ["style"],
    h4: ["style"],
    span: ["style"],
    th: ["style"],
    td: ["style"],
    "*": [],
  },
  allowedClasses: { figure: ["rich-figure"] },
  allowedStyles: {
    "*": {
      "text-align": [/^(left|right|center|justify)$/],
      "font-size": [/^(1[0-9]|2[0-9])px$/],
    },
  },
  allowedSchemes: ["http", "https", "mailto", "tel"],
  allowedSchemesByTag: { img: ["http", "https"] },
  allowProtocolRelative: false,
  transformTags: {
    // A link opened in a new tab must not get a window handle back.
    a: (tagName, attribs) => ({
      tagName,
      attribs: {
        ...attribs,
        ...(attribs.target === "_blank"
          ? { rel: "noopener noreferrer nofollow" }
          : {}),
      },
    }),
    // Images are read-only content; never let them run as scripts.
    img: (tagName, attribs) => ({
      tagName,
      attribs: { ...attribs, loading: "lazy" },
    }),
  },
};

/**
 * Tables scroll horizontally on phones. Tiptap tables never nest, and this runs
 * on already-sanitised markup, so the wrapper cannot escape the allowlist.
 */
const wrapTables = (html: string) =>
  html.replace(
    /<table\b[\s\S]*?<\/table>/gi,
    (table) => `<div class="rich-table-wrap">${table}</div>`,
  );

export function sanitizeRichText(html: string): string {
  return wrapTables(sanitizeHtml(html, OPTIONS));
}

/**
 * Sanitise every stored rich value in a record, whatever its nesting depth.
 * Rich values are only recognised by their marker, so plain fields are never
 * touched.
 */
export function sanitizeRichValues<T>(input: T): T {
  return walk(input) as T;
}

function walk(value: unknown): unknown {
  if (typeof value === "string") {
    if (!isRichText(value)) return value;
    return `${RICH_TEXT_PREFIX}${sanitizeRichText(unwrapRichText(value))}`;
  }
  if (Array.isArray(value)) return value.map(walk);
  if (value && typeof value === "object") {
    const output: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value)) output[key] = walk(child);
    return output;
  }
  return value;
}
