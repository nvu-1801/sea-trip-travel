"use client";

import { useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/core";
import { normalizeRichHref, normalizeRichImageSrc } from "@/lib/rich-text/format";
import {
  AlignCenterIcon,
  AlignJustifyIcon,
  AlignLeftIcon,
  AlignRightIcon,
  BoldIcon,
  BulletListIcon,
  ClearIcon,
  ImageIcon,
  ItalicIcon,
  LinkIcon,
  OrderedListIcon,
  QuoteIcon,
  RedoIcon,
  RuleIcon,
  StrikeIcon,
  TableIcon,
  UnderlineIcon,
  UndoIcon,
  UnlinkIcon,
} from "./rich-text-icons";

const BLOCKS = [
  { value: "paragraph", label: "Đoạn văn" },
  { value: "h2", label: "Tiêu đề H2" },
  { value: "h3", label: "Tiêu đề H3" },
  { value: "h4", label: "Tiêu đề H4" },
] as const;

/** Sizes match the type scale used on the public pages. */
const SIZES = [
  { value: "", label: "Cỡ chữ" },
  { value: "14px", label: "Nhỏ" },
  { value: "16px", label: "Thường" },
  { value: "18px", label: "Lớn" },
  { value: "20px", label: "Rất lớn" },
] as const;

type Props = {
  editor: Editor;
  variant: "full" | "inline";
  disabled?: boolean;
  onUploadImage?: (file: File) => Promise<{ src: string }>;
};

export function RichTextToolbar({
  editor,
  variant,
  disabled = false,
  onUploadImage,
}: Props) {
  const [panel, setPanel] = useState<"link" | "image" | null>(null);
  const [href, setHref] = useState("");
  const [image, setImage] = useState({ src: "", alt: "", caption: "" });
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState("");
  const selection = useRef<{ from: number; to: number } | null>(null);

  useEffect(() => {
    if (!panel) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPanel(null);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [panel]);

  const full = variant === "full";
  const insideTable = editor.isActive("table");

  function openLink() {
    selection.current = {
      from: editor.state.selection.from,
      to: editor.state.selection.to,
    };
    setHref(editor.getAttributes("link").href ?? "");
    setNotice("");
    setPanel("link");
  }

  function applyLink() {
    const target = normalizeRichHref(href);
    if (target === null) {
      setNotice("Đường dẫn phải bắt đầu bằng /, https://, mailto: hoặc tel:.");
      return;
    }
    const saved = selection.current;
    const chain = editor.chain().focus();
    if (saved) chain.setTextSelection(saved);
    if (!target) {
      chain.extendMarkRange("link").unsetLink().run();
    } else if (saved && saved.from === saved.to && !editor.isActive("link")) {
      // No selected text: insert the address as its own link.
      chain
        .insertContent({
          type: "text",
          text: target,
          marks: [{ type: "link", attrs: { href: target } }],
        })
        .run();
    } else {
      chain.extendMarkRange("link").setLink({ href: target }).run();
    }
    setPanel(null);
  }

  function insertImage() {
    const src = normalizeRichImageSrc(image.src);
    if (!src) {
      setNotice("Chọn ảnh trong thư viện hoặc dán đường dẫn https://…");
      return;
    }
    editor
      .chain()
      .focus()
      .insertContent({
        type: "figureImage",
        attrs: {
          src,
          alt: image.alt.trim() || image.caption.trim() || null,
          caption: image.caption.trim() || null,
        },
      })
      .run();
    setImage({ src: "", alt: "", caption: "" });
    setPanel(null);
  }

  async function upload(file: File | undefined) {
    if (!file || !onUploadImage) return;
    setUploading(true);
    setNotice("");
    try {
      const uploaded = await onUploadImage(file);
      setImage((current) => ({ ...current, src: uploaded.src }));
    } catch {
      setNotice("Tải ảnh chưa thành công. Thử lại hoặc dán đường dẫn.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="rte-toolbar" role="toolbar" aria-label="Định dạng nội dung">
      <div className="rte-group">
        <select
          className="rte-select"
          aria-label="Kiểu đoạn"
          value={
            editor.isActive("heading", { level: 2 })
              ? "h2"
              : editor.isActive("heading", { level: 3 })
                ? "h3"
                : editor.isActive("heading", { level: 4 })
                  ? "h4"
                  : "paragraph"
          }
          disabled={disabled}
          onChange={(event) => {
            const value = event.target.value;
            if (value === "paragraph") {
              editor.chain().focus().setParagraph().run();
              return;
            }
            const level = Number(value.slice(1)) as 2 | 3 | 4;
            editor.chain().focus().setHeading({ level }).run();
          }}
        >
          {BLOCKS.map((block) => (
            <option key={block.value} value={block.value}>
              {block.label}
            </option>
          ))}
        </select>
        <select
          className="rte-select rte-select--size"
          aria-label="Cỡ chữ"
          value={editor.getAttributes("textStyle").fontSize ?? ""}
          disabled={disabled}
          onChange={(event) => {
            const size = event.target.value;
            if (!size) editor.chain().focus().unsetFontSize().run();
            else editor.chain().focus().setFontSize(size).run();
          }}
        >
          {SIZES.map((size) => (
            <option key={size.value} value={size.value}>
              {size.label}
            </option>
          ))}
        </select>
      </div>

      <div className="rte-group">
        <Button
          label="Đậm"
          shortcut="Ctrl+B"
          active={editor.isActive("bold")}
          disabled={disabled}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <BoldIcon />
        </Button>
        <Button
          label="Nghiêng"
          shortcut="Ctrl+I"
          active={editor.isActive("italic")}
          disabled={disabled}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <ItalicIcon />
        </Button>
        <Button
          label="Gạch chân"
          shortcut="Ctrl+U"
          active={editor.isActive("underline")}
          disabled={disabled}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
        >
          <UnderlineIcon />
        </Button>
        <Button
          label="Gạch ngang"
          active={editor.isActive("strike")}
          disabled={disabled}
          onClick={() => editor.chain().focus().toggleStrike().run()}
        >
          <StrikeIcon />
        </Button>
      </div>

      {full ? (
        <div className="rte-group">
          <Button
            label="Căn trái"
            active={editor.isActive({ textAlign: "left" })}
            disabled={disabled}
            onClick={() => editor.chain().focus().setTextAlign("left").run()}
          >
            <AlignLeftIcon />
          </Button>
          <Button
            label="Căn giữa"
            active={editor.isActive({ textAlign: "center" })}
            disabled={disabled}
            onClick={() => editor.chain().focus().setTextAlign("center").run()}
          >
            <AlignCenterIcon />
          </Button>
          <Button
            label="Căn phải"
            active={editor.isActive({ textAlign: "right" })}
            disabled={disabled}
            onClick={() => editor.chain().focus().setTextAlign("right").run()}
          >
            <AlignRightIcon />
          </Button>
          <Button
            label="Căn đều hai bên"
            shortcut="Ctrl+Shift+J"
            active={editor.isActive({ textAlign: "justify" })}
            disabled={disabled}
            onClick={() => editor.chain().focus().setTextAlign("justify").run()}
          >
            <AlignJustifyIcon />
          </Button>
        </div>
      ) : null}

      {full ? (
        <div className="rte-group">
          <Button
            label="Danh sách dấu chấm"
            active={editor.isActive("bulletList")}
            disabled={disabled}
            onClick={() => editor.chain().focus().toggleBulletList().run()}
          >
            <BulletListIcon />
          </Button>
          <Button
            label="Danh sách số"
            active={editor.isActive("orderedList")}
            disabled={disabled}
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
          >
            <OrderedListIcon />
          </Button>
          <Button
            label="Trích dẫn"
            active={editor.isActive("blockquote")}
            disabled={disabled}
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
          >
            <QuoteIcon />
          </Button>
        </div>
      ) : null}

      <div className="rte-group">
        <Button
          label="Thêm hoặc sửa liên kết"
          active={editor.isActive("link")}
          disabled={disabled}
          onClick={openLink}
        >
          <LinkIcon />
        </Button>
        {full ? (
          <Button
            label="Bỏ liên kết"
            disabled={disabled || !editor.isActive("link")}
            onClick={() => editor.chain().focus().unsetLink().run()}
          >
            <UnlinkIcon />
          </Button>
        ) : null}
      </div>

      {full ? (
        <div className="rte-group">
          <Button
            label="Đường phân cách"
            disabled={disabled}
            onClick={() => editor.chain().focus().setHorizontalRule().run()}
          >
            <RuleIcon />
          </Button>
          <Button
            label="Chèn ảnh"
            disabled={disabled}
            onClick={() => {
              setNotice("");
              setPanel("image");
            }}
          >
            <ImageIcon />
          </Button>
          <Button
            label="Chèn bảng 3×3"
            disabled={disabled}
            onClick={() =>
              editor
                .chain()
                .focus()
                .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                .run()
            }
          >
            <TableIcon />
          </Button>
        </div>
      ) : null}

      {full && insideTable ? (
        <div className="rte-group rte-group--table">
          <button
            type="button"
            className="rte-text-btn"
            onClick={() => editor.chain().focus().addRowAfter().run()}
          >
            + Dòng
          </button>
          <button
            type="button"
            className="rte-text-btn"
            onClick={() => editor.chain().focus().addColumnAfter().run()}
          >
            + Cột
          </button>
          <button
            type="button"
            className="rte-text-btn"
            onClick={() => editor.chain().focus().deleteRow().run()}
          >
            − Dòng
          </button>
          <button
            type="button"
            className="rte-text-btn"
            onClick={() => editor.chain().focus().deleteColumn().run()}
          >
            − Cột
          </button>
          <button
            type="button"
            className="rte-text-btn"
            onClick={() => editor.chain().focus().deleteTable().run()}
          >
            Xoá bảng
          </button>
        </div>
      ) : null}

      <div className="rte-group rte-group--end">
        <Button
          label="Xoá định dạng"
          disabled={disabled}
          onClick={() =>
            editor.chain().focus().unsetAllMarks().clearNodes().run()
          }
        >
          <ClearIcon />
        </Button>
        <Button
          label="Hoàn tác"
          active={false}
          disabled={disabled || !editor.can().undo()}
          onClick={() => editor.chain().focus().undo().run()}
        >
          <UndoIcon />
        </Button>
        <Button
          label="Làm lại"
          active={false}
          disabled={disabled || !editor.can().redo()}
          onClick={() => editor.chain().focus().redo().run()}
        >
          <RedoIcon />
        </Button>
      </div>

      {panel === "link" ? (
        <div className="rte-panel" role="dialog" aria-label="Liên kết">
          <label className="rte-panel-label">
            Đường dẫn
            <input
              autoFocus
              value={href}
              placeholder="https://… hoặc /lien-he"
              onChange={(event) => {
                setHref(event.target.value);
                setNotice("");
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  applyLink();
                }
              }}
            />
          </label>
          {notice ? (
            <p className="rte-panel-notice" role="alert">
              {notice}
            </p>
          ) : null}
          <div className="rte-panel-actions">
            {editor.isActive("link") ? (
              <button
                type="button"
                className="rte-text-btn"
                onClick={() => {
                  editor.chain().focus().unsetLink().run();
                  setPanel(null);
                }}
              >
                Bỏ liên kết
              </button>
            ) : null}
            <button
              type="button"
              className="rte-text-btn"
              onClick={() => setPanel(null)}
            >
              Huỷ
            </button>
            <button
              type="button"
              className="rte-primary-btn"
              onClick={applyLink}
            >
              Áp dụng
            </button>
          </div>
        </div>
      ) : null}

      {panel === "image" ? (
        <div className="rte-panel" role="dialog" aria-label="Chèn ảnh">
          <label className="rte-panel-label">
            Đường dẫn ảnh
            <input
              autoFocus
              value={image.src}
              placeholder="/api/media/… hoặc https://…"
              onChange={(event) =>
                setImage((current) => ({
                  ...current,
                  src: event.target.value,
                }))
              }
            />
          </label>
          {onUploadImage ? (
            <label className="rte-panel-label">
              Hoặc tải ảnh lên
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/avif"
                disabled={uploading}
                onChange={(event) => void upload(event.target.files?.[0])}
              />
            </label>
          ) : null}
          <label className="rte-panel-label">
            Mô tả ảnh (alt)
            <input
              value={image.alt}
              maxLength={300}
              onChange={(event) =>
                setImage((current) => ({
                  ...current,
                  alt: event.target.value,
                }))
              }
            />
          </label>
          <label className="rte-panel-label">
            Chú thích dưới ảnh
            <input
              value={image.caption}
              maxLength={300}
              onChange={(event) =>
                setImage((current) => ({
                  ...current,
                  caption: event.target.value,
                }))
              }
            />
          </label>
          {notice ? (
            <p className="rte-panel-notice" role="alert">
              {notice}
            </p>
          ) : null}
          <div className="rte-panel-actions">
            <button
              type="button"
              className="rte-text-btn"
              onClick={() => setPanel(null)}
            >
              Huỷ
            </button>
            <button
              type="button"
              className="rte-primary-btn"
              disabled={uploading}
              onClick={insertImage}
            >
              Chèn ảnh
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Button({
  label,
  shortcut,
  active = false,
  disabled,
  onClick,
  children,
}: {
  label: string;
  shortcut?: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      className="rte-btn"
      title={shortcut ? `${label} (${shortcut})` : label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      // Keep the editor selection when the button takes the press.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
