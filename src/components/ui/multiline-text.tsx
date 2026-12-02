import { cn } from "@/lib/utils";
import { richTextToPlain } from "@/lib/rich-text/format";

type MultilineTag = "p" | "span" | "div" | "li" | "blockquote" | "figcaption";

/**
 * Plain-text view of a stored value, used by cards, excerpts and previews.
 *
 * Copy typed in the Studio keeps the line breaks the owner entered: rich values
 * are reduced to their text (never rendered as markup here), plain values pass
 * through untouched. `whitespace-pre-line` collapses runs of spaces exactly like
 * the browser already did, so a single-line value renders unchanged.
 */
export function MultilineText({
  text,
  as: Tag = "p",
  className,
}: {
  text: string;
  as?: MultilineTag;
  className?: string;
}) {
  return (
    <Tag className={cn("whitespace-pre-line", className)}>
      {richTextToPlain(text)}
    </Tag>
  );
}
