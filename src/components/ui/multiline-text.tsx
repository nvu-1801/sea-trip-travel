import { cn } from "@/lib/utils";

type MultilineTag = "p" | "span" | "div" | "li" | "blockquote" | "figcaption";

/**
 * Copy typed in the Studio keeps the line breaks the owner entered.
 *
 * `whitespace-pre-line` collapses runs of spaces exactly like the browser
 * already did, so a single-line value renders unchanged, while "\n" becomes a
 * real line break. The value stays a React text node: it is escaped, never
 * parsed as HTML or Markdown.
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
  return <Tag className={cn("whitespace-pre-line", className)}>{text}</Tag>;
}
