import "server-only";
import { cache } from "react";
import { cn } from "@/lib/utils";
import { isRichText, unwrapRichText } from "@/lib/rich-text/format";
import { sanitizeRichText } from "@/lib/rich-text/sanitize";

type RichTextTag = "p" | "span" | "div" | "li" | "blockquote" | "figcaption";

const sanitize = cache((html: string) => sanitizeRichText(html));

/**
 * Renders a stored content value.
 *
 * Rich values are sanitised on the server and injected as HTML; plain values
 * (every legacy row) keep the exact text and line breaks they had before, and
 * are never interpreted as markup. The editor bundle stays out of this module.
 */
export function RichTextContent({
  text,
  as: Tag = "p",
  className,
}: {
  text: string;
  as?: RichTextTag;
  className?: string;
}) {
  if (!isRichText(text)) {
    return <Tag className={cn("whitespace-pre-line", className)}>{text}</Tag>;
  }
  const html = sanitize(unwrapRichText(text));
  // A paragraph wrapper cannot contain the editor's block tags, so rich content
  // always gets a block container; other tags keep their semantics.
  const Wrapper = Tag === "p" ? "div" : Tag;
  return (
    <Wrapper
      className={cn("rich-text", className)}
      // Server-sanitised allowlist output; the editor never runs on the public page.
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
