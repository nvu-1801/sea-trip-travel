"use client";

import { useEffect, useRef, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import TextAlign from "@tiptap/extension-text-align";
import { TableKit } from "@tiptap/extension-table";
import { TextStyleKit } from "@tiptap/extension-text-style";
import { Placeholder } from "@tiptap/extensions";
import { Node } from "@tiptap/core";
import {
  fromEditorHtml,
  toEditorHtml,
} from "@/lib/rich-text/format";
import { RichTextToolbar } from "./rich-text-toolbar";
import "./rich-text-editor.css";

/**
 * Image block with a visible caption. Stored as <figure>/<figcaption> so the
 * public renderer needs no client JavaScript; pasted <img> tags are accepted
 * and their title becomes the caption.
 */
const FigureImage = Node.create({
  name: "figureImage",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      src: { default: null },
      alt: { default: null },
      caption: { default: null },
    };
  },
  parseHTML() {
    return [
      {
        tag: "figure.rich-figure",
        getAttrs: (element) => {
          const node = element as HTMLElement;
          const image = node.querySelector("img");
          return {
            src: image?.getAttribute("src") ?? null,
            alt: image?.getAttribute("alt") ?? null,
            caption: node.querySelector("figcaption")?.textContent ?? null,
          };
        },
      },
      {
        tag: "img[src]",
        getAttrs: (element) => {
          const node = element as HTMLElement;
          return {
            src: node.getAttribute("src"),
            alt: node.getAttribute("alt"),
            caption: node.getAttribute("title"),
          };
        },
      },
    ];
  },
  renderHTML({ node }) {
    const { src, alt, caption } = node.attrs as {
      src: string | null;
      alt: string | null;
      caption: string | null;
    };
    return [
      "figure",
      { class: "rich-figure" },
      ["img", { src, alt: alt ?? "" }],
      ...(caption ? [["figcaption", {}, caption]] : []),
    ];
  },
});

const baseExtensions = [
  StarterKit.configure({
    heading: { levels: [2, 3, 4] },
    code: false,
    codeBlock: false,
    trailingNode: false,
    link: {
      openOnClick: false,
      autolink: true,
      HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" },
    },
  }),
  TextStyleKit.configure({
    backgroundColor: false,
    color: false,
    fontFamily: false,
    lineHeight: false,
  }),
  TextAlign.configure({
    types: ["heading", "paragraph"],
    alignments: ["left", "center", "right"],
  }),
  TableKit.configure({ table: { resizable: false } }),
  FigureImage,
];

function createExtensions(placeholder: string) {
  return [
    ...baseExtensions,
    Placeholder.configure({ placeholder, showOnlyWhenEditable: true }),
  ];
}

export type RichTextVariant = "full" | "inline";
type Mode = "write" | "html" | "preview";

export function RichTextEditor({
  id,
  label,
  value,
  onChange,
  variant = "full",
  placeholder,
  minHeight,
  disabled = false,
  error = false,
  describedBy,
  onUploadImage,
  className,
  tabs = true,
}: {
  id?: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
  variant?: RichTextVariant;
  placeholder?: string;
  minHeight?: number;
  disabled?: boolean;
  error?: boolean;
  describedBy?: string;
  onUploadImage?: (file: File) => Promise<{ src: string }>;
  className?: string;
  /** List rows only need the writing surface; the tabs stay for long copy. */
  tabs?: boolean;
}) {
  const [mode, setMode] = useState<Mode>("write");
  const [htmlDraft, setHtmlDraft] = useState(() => toEditorHtml(value));
  // Re-render the toolbar so its pressed/disabled state follows the selection.
  const [, forceRender] = useState(0);
  // The extension list (and its placeholder text) is fixed per instance.
  const [extensions] = useState(() => createExtensions(placeholder ?? ""));
  const onChangeRef = useRef(onChange);
  const valueRef = useRef(value);
  // HTML the editor was last given programmatically. Tiptap echoes it as an
  // update; that echo must never be reported as an owner edit.
  const lastProgrammatic = useRef<string | null>(null);
  const initialised = useRef(false);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  const editor = useEditor({
    immediatelyRender: false,
    extensions,
    editable: false,
    content: toEditorHtml(value) || "<p></p>",
    editorProps: {
      attributes: {
        ...(id ? { id } : {}),
        class: "rich-editor-content rich-text",
        "aria-label": label ?? "Nội dung",
        ...(describedBy ? { "aria-describedby": describedBy } : {}),
        ...(error ? { "aria-invalid": "true" } : {}),
      },
    },
    onUpdate: ({ editor: instance }) => {
      const html = instance.getHTML();
      setHtmlDraft(html);
      if (!initialised.current) return;
      if (lastProgrammatic.current !== null && html === lastProgrammatic.current) return;
      lastProgrammatic.current = null;
      const next = fromEditorHtml(html);
      if (next !== valueRef.current) onChangeRef.current(next);
    },
    onTransaction: () => forceRender((current) => current + 1),
  });

  // Enable editing once the instance exists, then follow the active tab.
  useEffect(() => {
    editor?.setEditable(mode === "write" && !disabled);
  }, [editor, mode, disabled]);

  // Remember the initial document so its echo is not reported as an edit.
  useEffect(() => {
    if (!editor) return;
    lastProgrammatic.current = editor.getHTML();
    setHtmlDraft(lastProgrammatic.current);
    initialised.current = true;
  }, [editor]);

  // Adopt values loaded later (async record load, reset, "load update").
  useEffect(() => {
    if (!editor || mode === "html") return;
    const stored = fromEditorHtml(editor.getHTML());
    if (stored === value) return;
    const html = toEditorHtml(value);
    editor.commands.setContent(html || "<p></p>", { emitUpdate: false });
    lastProgrammatic.current = editor.getHTML();
  }, [editor, value, mode]);

  function changeMode(next: Mode) {
    if (!editor || next === mode) return;
    if (mode === "html") {
      // The HTML tab is the same document: parse it back before leaving.
      const html = htmlDraft.trim() ? htmlDraft : "<p></p>";
      editor.commands.setContent(html, { emitUpdate: false });
      const normalized = editor.getHTML();
      setHtmlDraft(normalized);
      lastProgrammatic.current = normalized;
      const next = fromEditorHtml(normalized);
      if (next !== valueRef.current) onChangeRef.current(next);
    }
    if (next === "html") setHtmlDraft(editor.getHTML());
    setMode(next);
  }

  return (
    <div
      className={`rte${className ? ` ${className}` : ""}`}
      data-variant={variant}
      data-invalid={error ? "true" : undefined}
      data-disabled={disabled ? "true" : undefined}
    >
      {tabs ? (
        <div className="rte-tabs" role="group" aria-label="Chế độ soạn nội dung">
          {(
            [
              ["write", "Soạn thảo"],
              ["html", "HTML"],
              ["preview", "Xem trước"],
            ] as const
          ).map(([key, text]) => (
            <button
              key={key}
              type="button"
              className="rte-tab"
              aria-pressed={mode === key}
              disabled={!editor}
              onClick={() => changeMode(key)}
            >
              {text}
            </button>
          ))}
        </div>
      ) : null}

      {mode !== "html" && editor ? (
        <RichTextToolbar
          editor={editor}
          variant={variant}
          onUploadImage={onUploadImage}
          disabled={disabled || mode === "preview"}
        />
      ) : null}

      {mode === "html" ? (
        <textarea
          id={id}
          className="rte-html"
          value={htmlDraft}
          spellCheck={false}
          disabled={disabled}
          aria-label="Nội dung HTML"
          onChange={(event) => {
            const html = event.target.value;
            setHtmlDraft(html);
            if (!editor) return;
            editor.commands.setContent(html || "<p></p>", { emitUpdate: false });
            lastProgrammatic.current = editor.getHTML();
            onChangeRef.current(fromEditorHtml(lastProgrammatic.current));
          }}
        />
      ) : (
        <div
          className="rte-body"
          data-mode={mode}
          style={minHeight ? { minHeight } : undefined}
          onMouseDown={() => {
            if (mode === "preview") changeMode("write");
          }}
        >
          {!editor ? (
            <div className="rte-loading">Đang tải trình soạn thảo…</div>
          ) : null}
          <EditorContent editor={editor} />
        </div>
      )}
    </div>
  );
}
