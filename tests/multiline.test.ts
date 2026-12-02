import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MULTILINE_FIELDS, isMultilineField } from "@/lib/multiline";

/**
 * The Studio must offer a textarea wherever the owner may type several lines.
 * An `<input type="text">` drops those newlines silently, which is how notes and
 * descriptions used to reach the website as one long paragraph.
 */
describe("multiline field policy", () => {
  it("treats every prose field as multiline, even when the value is short", () => {
    for (const name of MULTILINE_FIELDS) {
      assert.equal(isMultilineField(name, ""), true, `${name} must be a textarea`);
      assert.equal(isMultilineField(name, "một dòng"), true, name);
    }
  });

  it("keeps identity and link fields on one line", () => {
    const singleLine = [
      "title",
      "name",
      "slug",
      "id",
      "href",
      "path",
      "label",
      "eyebrow",
      "q",
      "tag",
      "alt",
      "email",
      "hotline",
      "tourCode",
    ];
    for (const name of singleLine) {
      assert.equal(isMultilineField(name, "Giá trị ngắn"), false, name);
      assert.equal(isMultilineField(name, ""), false, `${name} must stay single line`);
    }
  });

  it("keeps the old length fallback for unknown fields", () => {
    assert.equal(isMultilineField("custom", "x".repeat(90)), false);
    assert.equal(isMultilineField("custom", "x".repeat(91)), true);
  });

  it("does not normalise whitespace or Vietnamese characters", () => {
    const value = "Dòng một\nDòng hai\n\nĐoạn tiếng Việt: Quy Nhơn – Phú Yên";
    assert.equal(isMultilineField("notes", value), true);
    assert.equal(value.includes("\n\n"), true);
  });
});
