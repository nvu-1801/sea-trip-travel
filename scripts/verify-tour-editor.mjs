import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { chromium } from "playwright";
const folder = mkdtempSync(path.join(tmpdir(), "seatrip-browser-")),
  port = Number(process.env.TOUR_EDITOR_VERIFY_PORT ?? 3196),
  base = `http://127.0.0.1:${port}`;
const password = randomBytes(18).toString("hex");
const env = {
  ...process.env,
  CMS_ENABLED: "1",
  CMS_DB_PATH: path.join(folder, "cms.sqlite"),
  CMS_UPLOAD_DIR: path.join(folder, "uploads"),
  ADMIN_PASSWORD: password,
  ADMIN_USERNAME: "qa-owner",
  ADMIN_COOKIE_SECURE: "false",
  LEAD_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
  NEXT_PUBLIC_SITE_URL: base,
  SITE_URL: base,
  MAIL_TRANSPORT: "smtp",
  SMTP_HOST: "127.0.0.1",
  SMTP_PORT: "1",
  LEAD_RATE_LIMIT_STORE: "memory",
  NODE_ENV: "production",
};
const setup = spawnSync(process.execPath, ["scripts/admin.mjs", "bootstrap"], {
  env,
  encoding: "utf8",
});
assert.equal(setup.status, 0, setup.stderr);
const server = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "--hostname",
    "127.0.0.1",
    "--port",
    String(port),
  ],
  { env, stdio: ["ignore", "pipe", "pipe"] },
);
let browser;
let checks = 0;
const check = (name, ok) => {
  assert.ok(ok, name);
  checks++;
  console.log(`PASS ${name}`);
};
let stderr = "";
server.stderr.on("data", (chunk) => {
  stderr += chunk;
});
try {
  let ready = false;
  for (let i = 0; i < 200; i++) {
    try {
      if ((await fetch(`${base}/api/health`)).ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(ready, stderr);
  browser = await chromium.launch(
    process.env.CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH }
      : { channel: "chrome" },
  );
  const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
    }),
    page = await context.newPage(),
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${base}/admin`);
  await page.getByLabel("Tên đăng nhập", { exact: true }).fill("qa-owner");
  await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
  const signIn = page.getByRole("button", { name: "Vào SEA TRIP Studio" });
  await signIn.click();
  const adminNav = page.getByRole("navigation", { name: "Quản trị" });
  try {
    await adminNav.waitFor({ timeout: 12000 });
  } catch (error) {
    if (!(await signIn.isVisible().catch(() => false))) throw error;
    await signIn.click();
    await adminNav.waitFor({ timeout: 20000 });
  }
  const tours = await (
    await context.request.get(`${base}/api/admin/content/tours`)
  ).json();
  const editedTour =
    tours.find((row) => row.data.slug === "ha-noi-ha-long-4-ngay-3-dem") ??
    tours[0];
  const samples = [
    tours.find((r) => r.data.duration.days === 1),
    tours.find((r) => r.data.duration.days > 1),
    tours.find((r) => r.data.duration.days > 3),
  ].filter(Boolean);
  const visitor = await context.newPage();
  for (const tour of samples) {
    for (const width of [1440, 390]) {
      await visitor.setViewportSize({ width, height: 1000 });
      await visitor.goto(`${base}/tour/${tour.data.slug}`);
      const stage = visitor.locator("#tour-gallery-panel > div").first();
      await stage.waitFor();
      const box = await stage.boundingBox();
      const expectedRatio = width >= 640 ? 16 / 10 : 4 / 3;
      const measuredRatio = box ? box.width / box.height : 0;
      check(
        `public ${tour.data.slug} ${width}px keeps a photo card at most 500px with the editorial ratio`,
        Boolean(box) &&
          box.width <= 500.5 &&
          Math.abs(measuredRatio - expectedRatio) < 0.04,
      );
    }
  }
  await page.goto(`${base}/admin/tours?edit=${editedTour.data.slug}`);
  const title = page.locator("#tour-field-title");
  await title.waitFor();
  const originalTitle = await title.inputValue();
  check(
    "editor masthead shows the opened tour name",
    (await page.locator(".adm-masthead h1").innerText()).trim() ===
      originalTitle,
  );
  check(
    "editor masthead names the section and edit mode",
    (await page.locator(".adm-masthead-label").innerText()).includes(
      "Tour du lịch / Sửa tour",
    ),
  );
  check(
    "editor topbar also shows the opened tour name",
    (await page.locator(".adm-topbar-section").innerText()).trim() ===
      originalTitle,
  );
  const draftTitle = "Tour đang sửa xem trước chưa lưu";
  await title.fill(draftTitle);
  await page.waitForFunction(
    (expected) =>
      document.querySelector(".adm-masthead h1")?.textContent?.trim() ===
      expected,
    draftTitle,
  );
  check(
    "editor masthead follows a title being typed",
    (await page.locator(".adm-masthead h1").innerText()).trim() === draftTitle,
  );
  await page
    .getByRole("button", { name: "Xem trước đang sửa", exact: true })
    .click();
  const preview = page.getByRole("article", {
    name: "Bản xem trước nội dung đang sửa",
  });
  await preview
    .getByRole("heading", { name: draftTitle, exact: true })
    .waitFor();
  const stored = await (
    await context.request.get(`${base}/api/admin/content/tours`)
  ).json();
  check(
    "preview uses unsaved content without writing a revision",
    stored.find((r) => r.id === editedTour.id).revision ===
      editedTour.revision &&
      stored.find((r) => r.id === editedTour.id).data.title === originalTitle,
  );
  await page.locator("#tour-section-media").evaluate((el) => (el.open = true));
  const frame = page.locator(".adm-tour-image-row .adm-dropzone").first();
  if (await frame.count()) {
    await frame.scrollIntoViewIfNeeded();
    let box = await frame.boundingBox();
    check(
      "admin tour image stage is square and at most 500px",
      box && box.width <= 500.5 && Math.abs(box.width - box.height) < 2,
    );
    const sharp = (await import("sharp")).default;
    const image = await sharp({
      create: { width: 120, height: 240, channels: 3, background: "#e0005a" },
    })
      .png()
      .toBuffer();
    let releaseUpload;
    const uploadGate = new Promise((resolve) => {
      releaseUpload = resolve;
    });
    await page.route("**/api/admin/media", async (route) => {
      if (route.request().method() === "POST") await uploadGate;
      await route.continue();
    });
    await page
      .locator(".adm-tour-image-row input[type=file]")
      .first()
      .setInputFiles({
        name: "preview.png",
        mimeType: "image/png",
        buffer: image,
      });
    await frame.locator('img[src^="blob:"]').waitFor();
    check("selected file previews immediately while upload is pending", true);
    check(
      "save and cancel wait for pending uploads",
      (await page
        .getByRole("button", { name: "Lưu bản nháp", exact: true })
        .isDisabled()) &&
        (await page
          .getByRole("button", { name: "Hủy các thay đổi", exact: true })
          .isDisabled()),
    );
    const duringUpload = "Nội dung nhập khi ảnh đang tải phải được giữ";
    await title.fill(duringUpload);
    releaseUpload();
    await frame.locator('img[src^="/api/media/"]').waitFor();
    await page
      .getByRole("button", { name: "Xem trước đang sửa", exact: true })
      .click();
    await preview.locator('.adm-draft-photo img[src^="/api/media/"]').waitFor();
    check("uploaded photo is reflected in the unsaved content preview", true);
    check(
      "upload completion preserves edits made while uploading",
      (await title.inputValue()) === duringUpload,
    );
  }
  for (const width of [1440, 768, 390, 360]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.evaluate(async () => {
      await document.fonts.ready;
      if (document.activeElement instanceof HTMLElement)
        document.activeElement.blur();
      window.scrollTo({
        top: document.body.scrollHeight / 2,
        behavior: "instant",
      });
    });
    // Resizing can reflow the wrapped toolbar. Wait for ResizeObserver and
    // browser layout to settle instead of assuming a fixed 300ms is enough.
    await page
      .waitForFunction(
        () => {
          const bar = document
            .querySelector(".adm-edit-actions")
            .getBoundingClientRect();
          const toolbar = document
            .querySelector(".adm-topbar")
            .getBoundingClientRect();
          return (
            bar.top >= toolbar.bottom &&
            bar.bottom <= innerHeight &&
            bar.left >= 0 &&
            bar.right <= innerWidth &&
            document.documentElement.scrollWidth <= innerWidth + 1
          );
        },
        null,
        { timeout: 10000 },
      )
      .catch(async (error) => {
        console.error(
          "Unsettled editor layout",
          await page.evaluate(() => ({
            bar: document
              .querySelector(".adm-edit-actions")
              .getBoundingClientRect()
              .toJSON(),
            toolbar: document
              .querySelector(".adm-topbar")
              .getBoundingClientRect()
              .toJSON(),
            scrollWidth: document.documentElement.scrollWidth,
            width: innerWidth,
          })),
        );
        throw error;
      });
    const geometry = await page.evaluate(() => {
      const bar = document.querySelector(".adm-edit-actions");
      const toolbar = document.querySelector(".adm-topbar");
      const a = bar.getBoundingClientRect(),
        t = toolbar.getBoundingClientRect();
      return {
        bar: a.toJSON(),
        toolbar: t.toJSON(),
        width: innerWidth,
        height: innerHeight,
        scrollWidth: document.documentElement.scrollWidth,
        position: getComputedStyle(bar).position,
      };
    });
    console.log(`Editor geometry ${width}px: ${JSON.stringify(geometry)}`);
    check(
      `save/cancel remain visible below toolbar after scroll at ${width}px`,
      geometry.bar.top >= geometry.toolbar.bottom &&
        geometry.bar.bottom <= geometry.height &&
        geometry.bar.left >= 0 &&
        geometry.bar.right <= geometry.width &&
        geometry.position === "sticky" &&
        geometry.scrollWidth <= geometry.width + 1,
    );
  }
  mkdirSync("verify-screenshots", { recursive: true });
  await page.screenshot({ path: "verify-screenshots/tour-editor-mobile.png" });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page
    .getByRole("button", { name: "Hủy các thay đổi", exact: true })
    .click();
  const dialog = page.getByRole("alertdialog");
  await dialog
    .getByRole("button", { name: "Hủy các thay đổi", exact: true })
    .click();
  await page.waitForFunction(
    (expected) =>
      document.querySelector("#tour-field-title")?.value === expected,
    originalTitle,
  );
  check(
    "cancel restores saved content and keeps editor open",
    (await title.inputValue()) === originalTitle,
  );
  check(
    "editor masthead follows the restored title",
    (await page.locator(".adm-masthead h1").innerText()).trim() ===
      originalTitle,
  );
  await title.fill("Tour thử lưu nháp từ thanh bám cuộn");
  await page
    .locator("#tour-section-itinerary")
    .evaluate((el) => (el.open = true));
  const summaryEditor = page
    .locator(".rte")
    .filter({ has: page.locator('[id="tour-field-itinerary.0.summary"]') });
  for (const width of [1440, 768, 390, 360]) {
    await page.setViewportSize({ width, height: 1000 });
    await summaryEditor.scrollIntoViewIfNeeded();
    const geometry = await summaryEditor.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const icons = [...el.querySelectorAll(".rte-btn svg")].map((svg) => {
        const r = svg.getBoundingClientRect();
        return (
          r.width >= 16 &&
          r.height >= 16 &&
          r.left >= box.left &&
          r.right <= box.right
        );
      });
      return {
        icons: icons.length > 10 && icons.every(Boolean),
        border: parseFloat(getComputedStyle(el).borderTopWidth) >= 1,
        background: getComputedStyle(el).backgroundColor !== "rgba(0, 0, 0, 0)",
        overflow: el.scrollWidth > el.clientWidth + 1,
      };
    });
    check(
      `rich toolbar ${width}px has visible icons, a styled frame and no overflow`,
      geometry.icons &&
        geometry.border &&
        geometry.background &&
        !geometry.overflow,
    );
    await summaryEditor.screenshot({
      path: `verify-screenshots/rich-editor-${width}.png`,
    });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  const paragraph = summaryEditor.getByRole("combobox", { name: "Kiểu đoạn" });
  const writing = summaryEditor.locator('[contenteditable="true"]');
  await writing.fill('Dòng kiểm tra toolbar khi cuộn.\n'.repeat(60));
  await summaryEditor.evaluate((el) => {
    window.scrollTo(0, window.scrollY + el.getBoundingClientRect().top + 300);
  });
  await page.waitForTimeout(200);
  check('toolbar sticks below the save actions while editing long content', await summaryEditor.evaluate((el) => {
    const chrome = el.querySelector('.rte-chrome');
    return getComputedStyle(chrome).position === 'sticky' &&
      Math.abs(chrome.getBoundingClientRect().top - parseFloat(getComputedStyle(chrome).top)) < 2;
  }));
  await writing.fill("Nội dung định dạng kiểm thử");
  await paragraph.focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  check(
    "paragraph dropdown supports keyboard selection",
    (await paragraph.inputValue()) === "h2",
  );
  await paragraph.selectOption("paragraph");
  await writing.focus();
  await page.keyboard.press("ControlOrMeta+a");
  await summaryEditor.getByRole("button", { name: "Đậm", exact: true }).click();
  await summaryEditor
    .getByRole("combobox", { name: "Cỡ chữ" })
    .selectOption("18px");
  await summaryEditor
    .getByRole("button", { name: "Căn giữa", exact: true })
    .click();
  const justify = summaryEditor.getByRole("button", {
    name: "Căn đều hai bên", exact: true,
  });
  await justify.click();
  check(
    "justify button applies alignment and shows its active state",
    (await justify.getAttribute("aria-pressed")) === "true" &&
      (await writing.locator("p").first().evaluate((el) => getComputedStyle(el).textAlign)) === "justify",
  );
  check(
    "HTML controls are absent from the editor",
    (await summaryEditor
      .getByRole("button", { name: "HTML", exact: true })
      .count()) === 0,
  );
  const supportsPicker = await page.evaluate(() =>
    CSS.supports("appearance", "base-select"),
  );
  if (supportsPicker) {
    check(
      "all Studio native dropdowns use the themed picker",
      await page
        .locator("select")
        .evaluateAll(
          (items) =>
            items.length > 0 &&
            items.every(
              (el) =>
                el.multiple ||
                getComputedStyle(el).appearance === "base-select",
            ),
        ),
    );
    await paragraph.click();
    await page.screenshot({ path: "verify-screenshots/rich-dropdown.png" });
    await page.keyboard.press("Escape");
  }
  await summaryEditor
    .getByRole("button", { name: "Xem trước", exact: true })
    .click();
  check(
    "preview keeps bold, size and alignment",
    await summaryEditor.evaluate((el) => {
      const strong = el.querySelector(".ProseMirror strong");
      return (
        strong &&
        getComputedStyle(strong).fontWeight >= 700 &&
        getComputedStyle(strong).fontSize === "18px" &&
        getComputedStyle(strong.closest("p")).textAlign === "justify"
      );
    }),
  );
  await page.getByRole("button", { name: "Lưu bản nháp", exact: true }).click();
  await page
    .getByRole("status")
    .filter({ hasText: /Đã lưu .+/ })
    .waitFor();
  check(
    "saving keeps the editor open and names the updated tour",
    (await page.locator(".adm-masthead h1").innerText()).trim() ===
      "Tour thử lưu nháp từ thanh bám cuộn",
  );
  const saved = await (
    await context.request.get(`${base}/api/admin/content/tours`)
  ).json();
  check(
    "saving from preview persists rich formatting",
    saved
      .find((r) => r.id === editedTour.id)
      .data.itinerary[0].summary.includes("<strong>") &&
      saved
        .find((r) => r.id === editedTour.id)
        .data.itinerary[0].summary.includes("18px"),
  );
  check(
    "sticky save persists only a draft and preserves public snapshot",
    saved.find((r) => r.id === editedTour.id).data.title ===
      "Tour thử lưu nháp từ thanh bám cuộn",
  );
  await page.getByRole("button", { name: "← Danh sách", exact: true }).click();
  await page
    .getByRole("button", { name: /Chỉnh sửa/ })
    .first()
    .waitFor();
  await page.locator(".adm-tour-card").first().waitFor();
  check(
    "returning to the list restores the masthead to Tour du lịch",
    (await page.locator(".adm-masthead h1").innerText()).trim() ===
      "Tour du lịch",
  );
  await visitor.goto(`${base}/tour/${editedTour.data.slug}`);
  await visitor
    .getByRole("heading", { level: 1, name: originalTitle, exact: true })
    .waitFor();
  check("public tour retains the published title after draft save", true);
  const currentRow = saved.find((r) => r.id === editedTour.id);
  const auth = await (
    await context.request.get(`${base}/api/admin/auth`)
  ).json();
  const published = await context.request.post(
    `${base}/api/admin/content/tours`,
    {
      headers: { origin: base, "x-csrf-token": auth.csrf },
      data: {
        revision: currentRow.revision,
        action: "publish",
        data: { ...currentRow.data, title: originalTitle },
      },
    },
  );
  check(
    "formatted content publishes to the isolated test site",
    published.status() === 200,
  );
  await visitor.reload();
  const formatted = visitor
    .locator(".rich-text strong")
    .filter({ hasText: "Nội dung định dạng kiểm thử" });
  await formatted.waitFor();
  check(
    "landing page preserves saved bold, font size and alignment",
    await formatted.evaluate(
      (el) =>
        getComputedStyle(el).fontWeight >= 700 &&
        getComputedStyle(el).fontSize === "18px" &&
        getComputedStyle(el.closest("p")).textAlign === "justify",
    ),
  );
  await formatted.scrollIntoViewIfNeeded();
  await visitor.screenshot({ path: "verify-screenshots/rich-public.png" });
  await page.goto(`${base}/admin/articles`);
  await page
    .getByRole("button", { name: /Chỉnh sửa/ })
    .first()
    .click();
  const disclosure = page.locator(".adm-form-disclosure").filter({
    has: page.locator("summary", { hasText: /^Nội dung$/ }),
  }).first();
  const disclosureHead = disclosure.locator(":scope > summary");
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    if (width === 390) {
      await page.waitForFunction(() =>
        document.querySelector("#adm-sidebar").getBoundingClientRect().right <= 0,
      );
    }
    await disclosureHead.scrollIntoViewIfNeeded();
    check(`form disclosure has a visible full-width header at ${width}px`,
      await disclosureHead.evaluate((el) => {
        const style = getComputedStyle(el);
        return el.getBoundingClientRect().height >= 44 &&
          style.backgroundColor !== "rgba(0, 0, 0, 0)" &&
          getComputedStyle(el, "::after").borderRightStyle === "solid" &&
          document.documentElement.scrollWidth <= innerWidth;
      }));
    const initiallyOpen = await disclosure.evaluate((el) => el.open);
    await disclosureHead.focus();
    await page.keyboard.press("Enter");
    check(`form disclosure supports keyboard toggle at ${width}px`,
      (await disclosure.evaluate((el) => el.open)) !== initiallyOpen);
    await page.screenshot({ path: `verify-screenshots/form-disclosure-${width}.png` });
    await page.keyboard.press("Enter");
  }
  await page
    .getByRole("button", { name: "Xem trước đang sửa", exact: true })
    .click();
  await page
    .getByRole("article", { name: "Bản xem trước nội dung đang sửa" })
    .waitFor();
  check("article editor also provides local content preview", true);
  const articleRows = await (await context.request.get(`${base}/api/admin/content/articles`)).json();
  const articleSource = articleRows.find((row) => row.data.excerpt);
  for (const id of ["art_slug_ui_a", "art_slug_ui_b"]) {
    const created = await context.request.post(`${base}/api/admin/content/articles`, {
      headers: { origin: base, "x-csrf-token": auth.csrf },
      data: { data: { ...articleSource.data, id, title: "Bài viết kiểm tra slug", slug: "bai-viet-kiem-tra-slug", slugMode: "auto" }, revision: 0, action: "publish" },
    });
    check(`creates generated article ${id}`, created.ok());
  }
  await page.goto(`${base}/admin/articles?edit=art_slug_ui_b`);
  const articleSlug = page.getByLabel("Slug (đường dẫn)", { exact: true });
  await articleSlug.waitFor();
  await page.locator("#record-field-author input").fill("Sea Trip kiểm thử");
  check("article numeric slug suffix survives unrelated field edits", await articleSlug.inputValue() === "bai-viet-kiem-tra-slug-2");
  await page.locator("#record-field-title input").first().fill("Bài viết đã đổi tên");
  check("saved article slug follows an automatic title edit", await articleSlug.inputValue() === "bai-viet-da-doi-ten");
  await articleSlug.fill("slug-bai-viet-nhap-tay");
  await page.locator("#record-field-title input").first().fill("Tiêu đề bài viết khác");
  check("custom article slug survives a title edit", await articleSlug.inputValue() === "slug-bai-viet-nhap-tay");
  await page.getByRole("button", { name: "Lưu bản nháp", exact: true }).click();
  await page.getByRole("status").filter({ hasText: /Đã lưu .+/ }).waitFor();
  await page.reload();
  await articleSlug.waitFor();
  await page.locator("#record-field-title input").first().fill("Đổi tên sau khi tải lại");
  check("custom article slug survives reload", await articleSlug.inputValue() === "slug-bai-viet-nhap-tay");
  await page.getByRole("button", { name: "Tạo từ tiêu đề", exact: true }).click();
  check("article can return to automatic slugs", await articleSlug.inputValue() === "doi-ten-sau-khi-tai-lai");
  await page.getByRole("button", { name: "Lưu bản nháp", exact: true }).click();
  await page.getByRole("status").filter({ hasText: /Đã lưu .+/ }).waitFor();
  const slugFixture = {
    ...editedTour.data, id: "tour_slug_ui_check", title: "Tour Kỳ Co - Eo Gió 1 Ngày",
    slug: "tour-ky-co-eo-gio-1-ngay-ui", slugMode: "manual",
  };
  const createdSlugTour = await context.request.post(`${base}/api/admin/content/tours`, {
    headers: { origin: base, "x-csrf-token": auth.csrf },
    data: { data: slugFixture, revision: 0, action: "publish" },
  });
  check("creates an isolated tour for slug checks", createdSlugTour.status() === 200);
  await page.goto(`${base}/admin/tours?edit=${slugFixture.id}`);
  const slugInput = page.locator("#tour-field-slug");
  await slugInput.waitFor();
  check("saved tour slug is editable in General, with only one field", await slugInput.count() === 1 &&
    await slugInput.evaluate((el) => !el.disabled && !el.readOnly && el.closest("#tour-section-general") !== null));
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    if (width < 768) await page.waitForFunction(() =>
      document.querySelector("#adm-sidebar").getBoundingClientRect().right <= 0);
    await slugInput.scrollIntoViewIfNeeded();
    check(`slug field fits at ${width}px`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    check(`subheadings have at least 10px below them at ${width}px`, await page.locator(".adm-subhead").evaluateAll((heads) =>
      heads.length >= 2 && heads.every((head) => {
        const next = head.nextElementSibling;
        return next && next.getBoundingClientRect().top - head.getBoundingClientRect().bottom >= 9.5;
      })));
    await page.screenshot({ path: `verify-screenshots/tour-slug-${width}.png` });
    await page.locator(".adm-subhead").first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: `verify-screenshots/tour-spacing-${width}.png` });
  }
  await page.locator("#tour-section-general").getByRole("button", { name: "Tạo từ tiêu đề", exact: true }).click();
  check("generate slug keeps Tour and Vietnamese title words", await slugInput.inputValue() === "tour-ky-co-eo-gio-1-ngay");
  await slugInput.fill("ky-co-slug-nhap-tay");
  await page.getByRole("button", { name: "Lưu bản nháp", exact: true }).click();
  await page.getByRole("status").filter({ hasText: /Đã lưu .+/ }).waitFor();
  await page.reload();
  await slugInput.waitFor();
  await page.locator("#tour-field-title").fill("Tour Kỳ Co đổi tên sau khi lưu");
  check("manual slug survives save, reload and a title edit", await slugInput.inputValue() === "ky-co-slug-nhap-tay");
  const slugRows = await (await context.request.get(`${base}/api/admin/content/tours`)).json();
  const slugRow = slugRows.find((row) => row.id === slugFixture.id);
  const liveBeforePublish = await context.request.get(`${base}/tour/${slugFixture.slug}`, { maxRedirects: 0 });
  check("draft slug keeps the previous public URL", liveBeforePublish.status() === 200);
  const publishSlugTour = await context.request.post(`${base}/api/admin/content/tours`, {
    headers: { origin: base, "x-csrf-token": auth.csrf },
    data: { data: slugRow.data, revision: slugRow.revision, action: "publish" },
  });
  check("publishes the changed slug", publishSlugTour.status() === 200);
  for (const locale of ["vi", "en"]) {
    const old = await context.request.get(`${base}${locale === "en" ? "/en" : ""}/tour/${slugFixture.slug}`, { maxRedirects: 0 });
    check(`old ${locale} URL permanently redirects to the new slug`, old.status() === 308 &&
      old.headers().location?.endsWith(`${locale === "en" ? "/en" : ""}/tour/ky-co-slug-nhap-tay`));
  }
  check("no browser JavaScript errors", errors.length === 0);
  console.log(`Tour editor verification: ${checks}/${checks} checks passed.`);
} finally {
  await browser?.close();
  server.kill();
}
