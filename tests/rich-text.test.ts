import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  RICH_TEXT_PREFIX,
  fromEditorHtml,
  isEmptyRichText,
  isRichText,
  plainTextToHtml,
  richTextToPlain,
  toEditorHtml,
  unwrapRichText,
  wrapRichText,
  normalizeRichHref,
  normalizeRichImageSrc,
} from "@/lib/rich-text/format";
import { sanitizeRichText, sanitizeRichValues } from "@/lib/rich-text/sanitize";

describe("rich text storage", () => {
  it("marks only values the editor wrote", () => {
    assert.equal(isRichText("Ghi chú cũ"), false);
    assert.equal(isRichText("<p>trông như HTML</p>"), false);
    assert.equal(isRichText(wrapRichText("<p>mới</p>")), true);
    assert.equal(unwrapRichText(wrapRichText("<p>mới</p>")), "<p>mới</p>");
    assert.equal(wrapRichText("<p>x</p>").startsWith(RICH_TEXT_PREFIX), true);
  });

  it("keeps legacy plain text as text with its line breaks", () => {
    const legacy = "Dòng một\nDòng hai\n\nĐoạn mới: Quy Nhơn – Phú Yên";
    assert.equal(toEditorHtml(legacy).includes("<script>"), false);
    assert.equal(plainTextToHtml("a & b < c"), "<p>a &amp; b &lt; c</p>");
    assert.equal(
      plainTextToHtml("một\ndòng\n\nđoạn hai"),
      "<p>một<br>dòng</p><p>đoạn hai</p>",
    );
    // A plain value is never parsed as HTML on the way out.
    assert.equal(richTextToPlain(legacy), legacy);
  });

  it("extracts readable text from rich values", () => {
    const rich = wrapRichText(
      "<h2>Tiêu đề</h2><p><strong>Đậm</strong> &amp; nghiêng</p><ul><li>Một</li><li>Hai</li></ul>",
    );
    assert.equal(
      richTextToPlain(rich),
      "Tiêu đề\nĐậm & nghiêng\nMột\nHai",
    );
  });

  it("treats empty editor output as empty", () => {
    assert.equal(isEmptyRichText("<p></p>"), true);
    assert.equal(isEmptyRichText("<p><br></p>"), true);
    assert.equal(isEmptyRichText("<p>&nbsp;</p>"), true);
    assert.equal(isEmptyRichText("<p>có chữ</p>"), false);
    // Media and rules are content even without text.
    assert.equal(isEmptyRichText('<figure class="rich-figure"><img src="/x.webp" alt=""></figure>'), false);
    assert.equal(isEmptyRichText("<hr>"), false);
    assert.equal(fromEditorHtml("<p></p>"), "");
    assert.equal(fromEditorHtml("<p><br></p>"), "");
    assert.equal(
      fromEditorHtml('<figure class="rich-figure"><img src="/x.webp" alt=""></figure>'),
      wrapRichText('<figure class="rich-figure"><img src="/x.webp" alt=""></figure>'),
    );
    assert.equal(fromEditorHtml("<p>có chữ</p>"), wrapRichText("<p>có chữ</p>"));
  });
});

describe("rich text sanitising", () => {
  it("removes scripts, event handlers and unsafe URLs", () => {
    const dirty = [
      '<p onclick="alert(1)">Giữ chữ</p>',
      '<script>alert("x")</script>',
      '<img src="x" onerror="alert(1)">',
      '<a href="javascript:alert(1)">bấm</a>',
      '<iframe src="https://evil.example"></iframe>',
      '<p style="position:fixed;color:red">style lạ</p>',
    ].join("");
    const clean = sanitizeRichText(dirty);
    assert.equal(clean.includes("<script"), false);
    assert.equal(clean.includes("onerror"), false);
    assert.equal(clean.includes("onclick"), false);
    assert.equal(clean.includes("javascript:"), false);
    assert.equal(clean.includes("<iframe"), false);
    assert.equal(clean.includes("position"), false);
    assert.equal(clean.includes("<p>Giữ chữ</p>"), true);
  });

  it("keeps the formats the toolbar offers", () => {
    const html =
      '<h2 style="text-align: center">Tiêu đề</h2>' +
      '<p><strong>Đậm</strong> <em>Nghiêng</em> <u>Gạch chân</u> <s>Gạch ngang</s></p>' +
      '<p><span style="font-size: 18px">Cỡ chữ</span></p>' +
      '<ul><li>Một</li></ul><ol><li>Hai</li></ol><blockquote>Trích</blockquote><hr>' +
      '<a href="https://example.com" target="_blank" rel="opener">Liên kết</a>' +
      '<img src="/api/media/x.webp" alt="Mô tả">';
    const clean = sanitizeRichText(html);
    assert.match(clean, /text-align:\s*center/);
    for (const fragment of [
      "<strong>Đậm</strong>",
      "<em>Nghiêng</em>",
      "<u>Gạch chân</u>",
      "<s>Gạch ngang</s>",
      "<ul><li>Một</li></ul>",
      "<ol><li>Hai</li></ol>",
      "<blockquote>Trích</blockquote>",
      "<hr",
      'href="https://example.com"',
      'alt="Mô tả"',
    ]) {
      assert.equal(clean.includes(fragment), true, fragment);
    }
    assert.match(clean, /font-size:\s*18px/);
    // Target _blank always gets a safe rel.
    assert.equal(clean.includes("noopener"), true);
    assert.equal(clean.includes('rel="opener"'), false);
  });

  it("preserves justified paragraphs through storage and sanitising", () => {
    const html = '<p style="text-align: justify">Nội dung căn đều hai bên</p>';
    const saved = sanitizeRichValues({ body: fromEditorHtml(html) });
    assert.match(toEditorHtml(saved.body), /text-align:\s*justify/);
    assert.match(sanitizeRichText(unwrapRichText(saved.body)), /text-align:\s*justify/);
  });

  it("wraps tables so they scroll on phones", () => {
    const clean = sanitizeRichText(
      "<table><tbody><tr><th>Ô</th></tr></tbody></table>",
    );
    assert.equal(clean.includes('<div class="rich-table-wrap">'), true);
  });

  it("sanitises every rich value in a record and leaves the rest alone", () => {
    const record = {
      title: "Tiêu đề",
      notes: ['<p onclick="x">Một</p>', "hai"],
      nested: { body: wrapRichText('<p><script>alert(1)</script>Nội dung</p>') },
      count: 3,
    };
    const clean = sanitizeRichValues(record);
    assert.equal(clean.title, "Tiêu đề");
    assert.equal(clean.count, 3);
    assert.equal(clean.notes[1], "hai");
    // Legacy plain values are never rewritten.
    assert.equal(clean.notes[0], '<p onclick="x">Một</p>');
    assert.equal(clean.nested.body.includes("<script"), false);
    assert.equal(clean.nested.body.startsWith(RICH_TEXT_PREFIX), true);
    assert.equal(clean.nested.body.includes("Nội dung"), true);
  });
});

describe("editor link and image sources", () => {
  it("accepts the schemes the site allows", () => {
    assert.equal(normalizeRichHref(""), "");
    assert.equal(normalizeRichHref("/lien-he"), "/lien-he");
    assert.equal(normalizeRichHref("#tu-van"), "#tu-van");
    assert.equal(normalizeRichHref("https://example.com/a"), "https://example.com/a");
    assert.equal(normalizeRichHref("mailto:a@b.vn"), "mailto:a@b.vn");
    assert.equal(normalizeRichHref("tel:+84969"), "tel:+84969");
    assert.equal(normalizeRichHref("example.com/a"), "https://example.com/a");
  });

  it("rejects executable and unknown schemes", () => {
    assert.equal(normalizeRichHref("javascript:alert(1)"), null);
    assert.equal(normalizeRichHref(" JavaScript:alert(1)"), null);
    assert.equal(normalizeRichHref("data:text/html,<script>"), null);
    assert.equal(normalizeRichHref("vbscript:msgbox"), null);
    assert.equal(normalizeRichHref("//evil.example"), null);
    assert.equal(normalizeRichHref("ftp://example.com"), null);
  });

  it("accepts only local media or https images", () => {
    assert.equal(normalizeRichImageSrc("/api/media/x.webp"), "/api/media/x.webp");
    assert.equal(
      normalizeRichImageSrc("https://cdn.example/x.webp"),
      "https://cdn.example/x.webp",
    );
    assert.equal(normalizeRichImageSrc(""), null);
    assert.equal(normalizeRichImageSrc("//evil.example/x.webp"), null);
    assert.equal(normalizeRichImageSrc("javascript:alert(1)"), null);
    assert.equal(normalizeRichImageSrc("data:image/png;base64,AAAA"), null);
  });
});
