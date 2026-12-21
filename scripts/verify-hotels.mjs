/**
 * Browser verification for the hotel module.
 *
 * Boots the production build against a throwaway database, seeds demo rows with
 * `scripts/lib/hotels-fixture.ts`, then checks the public flow, the admin flow
 * and the feature-flag boundary. Screenshots land in `verify-screenshots/hotels`
 * (gitignored) for manual review.
 *
 *   npm run build && npm run verify:hotels
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright";

const PORT = Number(process.env.VERIFY_HOTELS_PORT ?? 3131);
const BASE = `http://127.0.0.1:${PORT}`;
const SHOT_DIR = path.resolve("verify-screenshots/hotels");
const ADMIN_PASSWORD = "hotel-verify-password-2026";

const results = [];
let failures = 0;

function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
  if (!ok) failures += 1;
  console.log(`  [${ok ? "PASS" : "FAIL"}] ${name}${detail ? ` - ${detail}` : ""}`);
}

function isoOffset(offset) {
  const today = new Date();
  const date = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() + offset,
  );
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

async function waitForServer(timeoutMs = 60_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(`${BASE}/api/health`);
      if (response.ok) return true;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return false;
}

function seed(dbPath, mode) {
  const result = spawnSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "--conditions=react-server",
      "scripts/lib/hotels-fixture.ts",
      dbPath,
      mode,
    ],
    {
      env: {
        ...process.env,
        HOTELS_FIXTURE_OK: "1",
        CMS_ENABLED: "1",
        NODE_OPTIONS: "",
      },
      encoding: "utf8",
    },
  );
  if (result.status !== 0) {
    console.error(result.stdout, result.stderr);
    throw new Error(`Fixture failed (${mode})`);
  }
}

async function overflowOf(page) {
  return page.evaluate(
    () =>
      Math.max(
        document.documentElement.scrollWidth,
        document.body.scrollWidth,
      ) - document.documentElement.clientWidth,
  );
}

async function main() {
  if (!existsSync(".next/BUILD_ID")) {
    console.error("No production build found. Run `npm run build` first.");
    process.exit(1);
  }

  const directory = mkdtempSync(path.join(tmpdir(), "seatrip-verify-hotels-"));
  const dbPath = path.join(directory, "hotels.sqlite");
  const uploadDir = path.join(directory, "uploads");
  mkdirSync(uploadDir, { recursive: true });
  mkdirSync(SHOT_DIR, { recursive: true });

  seed(dbPath, "on");

  const server = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "--hostname",
      "127.0.0.1",
      "--port",
      String(PORT),
    ],
    {
      env: {
        ...process.env,
        NODE_ENV: "production",
        NEXT_PUBLIC_SITE_URL: BASE,
        SITE_URL: BASE,
        CMS_ENABLED: "1",
        CMS_DB_PATH: dbPath,
        CMS_UPLOAD_DIR: uploadDir,
        LEAD_ENCRYPTION_KEY: "ab".repeat(32),
        ADMIN_USERNAME: "verify-admin",
        ADMIN_PASSWORD,
        ADMIN_COOKIE_SECURE: "false",
        MAIL_TRANSPORT: "log",
        SALES_RECIPIENTS: "sales@example.com",
        LEAD_HASH_SALT: "hotel-verify-salt",
        LEAD_RATE_LIMIT_STORE: "memory",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  server.stdout.on("data", () => {});
  server.stderr.on("data", (chunk) => {
    const text = String(chunk);
    if (/error/i.test(text)) process.stderr.write(`  [server] ${text.trim()}\n`);
  });

  let browser;
  try {
    if (!(await waitForServer()))
      throw new Error(`next start did not become ready on ${BASE}`);
    console.log(`Hotel verification server ready on ${BASE}\n`);

    browser = await chromium.launch(
      process.env.CHROMIUM_EXECUTABLE_PATH
        ? {
            executablePath: process.env.CHROMIUM_EXECUTABLE_PATH,
            args: ["--no-sandbox", "--disable-dev-shm-usage"],
          }
        : { channel: "chrome" },
    );

    const desktop = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: "vi-VN",
    });
    const page = await desktop.newPage();

    /* ---------------------------------------------------------------- public */
    console.log("1. Public catalogue");
    const listResponse = await page.goto(`${BASE}/khach-san`, {
      waitUntil: "load",
    });
    check("list page returns 200", listResponse?.status() === 200);
    const cards = await page.locator(".stt-hotel-card").count();
    check("published hotel is listed", cards >= 1, `${cards} card(s)`);
    const priceText = (await page.locator(".stt-hotel-card-price").first().innerText()).trim();
    check("card shows a reference price", /₫/.test(priceText), priceText);
    await page.screenshot({
      path: path.join(SHOT_DIR, "list-1440.png"),
      fullPage: true,
    });

    await page.goto(`${BASE}/khach-san?q=khong-co-khach-san-nao`, {
      waitUntil: "load",
    });
    check(
      "empty search shows guidance, not an error",
      (await page.locator(".stt-hotel-empty").count()) === 1,
    );

    await page.goto(`${BASE}/khach-san?star=5`, { waitUntil: "load" });
    check(
      "filter that matches nothing is distinguishable from a load error",
      (await page.locator(".stt-hotel-empty h2").innerText()).includes("Chưa có"),
    );

    await page.goto(`${BASE}/khach-san?star=4`, { waitUntil: "load" });
    await page.locator(".stt-hotel-card-title a").first().click();
    await page.waitForURL(/\/khach-san\/.+/, { timeout: 20_000 });
    await page.goBack({ waitUntil: "load" });
    check(
      "Back restores the filtered list from the URL",
      page.url().includes("star=4") &&
        (await page.locator(".stt-hotel-card").count()) >= 1,
      page.url(),
    );

    const sitemap = await (await fetch(`${BASE}/sitemap.xml`)).text();
    check(
      "sitemap lists the catalogue and the published hotel",
      sitemap.includes("/khach-san</loc>") &&
        sitemap.includes("/khach-san/demo-quy-nhon-resort</loc>"),
    );

    console.log("2. Detail, rooms and availability");
    const checkIn = isoOffset(30);
    const checkOut = isoOffset(32);
    const detailResponse = await page.goto(
      `${BASE}/khach-san/demo-quy-nhon-resort?checkIn=${checkIn}&checkOut=${checkOut}`,
      { waitUntil: "load" },
    );
    check("detail page returns 200", detailResponse?.status() === 200);
    check(
      "detail shows the room list",
      (await page.locator(".stt-hotel-room").count()) >= 2,
    );
    check(
      "rooms without photos show a dedicated placeholder",
      (await page.locator(".stt-room-photo-empty").count()) >= 1,
    );
    const mapsHref = await page.getByRole("link", { name: "Mở trong Maps", exact: true }).getAttribute("href");
    check("hotel location links to Maps even without an admin URL",
      mapsHref?.startsWith("https://www.google.com/maps/search/?api=1&query="));
    const galleryTile = page.locator(".stt-photo-gallery .stt-photo-tile").first();
    await galleryTile.click();
    const gallery = page.locator("dialog.stt-hotel-lightbox[open]");
    await gallery.waitFor();
    check("the hotel photo opens in a modal", await gallery.isVisible());
    await page.keyboard.press("Escape");
    await gallery.waitFor({ state: "hidden" });
    check(
      "closing the gallery restores focus to the photo",
      await galleryTile.evaluate((tile) => tile === document.activeElement),
    );
    await galleryTile.click();
    await gallery.waitFor();
    await gallery.locator(".stt-hotel-lightbox-row > img").click();
    check("clicking the photo keeps the gallery open", await gallery.isVisible());
    await page.mouse.click(5, 5);
    await gallery.waitFor({ state: "hidden" });
    check("clicking the backdrop closes the gallery", !(await gallery.isVisible()));

    const dateTrigger = page.locator(".stt-room-filter-date button[aria-haspopup]").first();
    await dateTrigger.click();
    const calendar = page.locator(".stt-room-filter-date [role=dialog]");
    check("room filter opens the themed calendar", await calendar.isVisible());
    await page.keyboard.press("Escape");
    await calendar.waitFor({ state: "hidden" });

    const availability = await page
      .locator(".stt-hotel-room-state")
      .allInnerTexts();
    check(
      "nightly availability uses the tightest night (2)",
      availability.some((text) => text.includes("2 phòng")),
      availability.join(" | "),
    );
    await page.screenshot({
      path: path.join(SHOT_DIR, "detail-1440.png"),
      fullPage: true,
    });

    const quoteResponse = await fetch(
      `${BASE}/api/hotels/quote?hotel=hotel_demo_quynhon&rooms=room_demo_deluxe:2&checkIn=${checkIn}&checkOut=${checkOut}`,
    );
    const quote = await quoteResponse.json();
    check("quote API returns 200", quoteResponse.status === 200);
    check(
      "quote is server-computed from stored rules",
      typeof quote?.quote?.lodgingTotal === "number" ||
        quote?.quote?.status === "needs_quote",
      JSON.stringify(quote?.quote?.status ?? null),
    );

    console.log("2b. Room prices and the merged consultation form");
    check(
      "hotel page lists room prices instead of a contact form",
      (await page.locator(".stt-hotel-form").count()) === 0 &&
        (await page.locator(".stt-hotel-request-room").count()) >= 2,
    );
    const hotelDetailUrl = page.url();
    const firstRoom = page.locator(".stt-hotel-room").first();
    const roomTitle = await firstRoom.getByRole("heading", { level: 3 }).innerText();
    await firstRoom.getByRole("button", { name: "Hỏi phòng và giá" }).click();
    await page.waitForURL(/\/lien-he/, { timeout: 20_000 });
    await page.locator("[data-hotel-chip]").waitFor();
    check(
      "room card carries the selected room to the consultation form",
      (await page.locator("[data-hotel-chip]").innerText()).includes(roomTitle),
    );
    await page.goto(hotelDetailUrl, { waitUntil: "load" });
    await page.locator(".stt-hotel-request-room").first().click();
    const assignDialog = page.getByRole("dialog");
    await assignDialog.waitFor({ timeout: 20_000 });
    check("room confirmation stays above the page", await assignDialog.evaluate((dialog) => dialog.matches(":modal")));
    check(
      "choosing a room confirms it was added to the contact form",
      (await assignDialog.innerText()).includes("Đã gán vào form liên hệ"),
    );
    await page.screenshot({
      path: path.join(SHOT_DIR, "assign-dialog-1440.png"),
    });
    await assignDialog.getByRole("link", { name: "Tới form liên hệ" }).click();
    await page.waitForURL(/\/lien-he/, { timeout: 20_000 });
    check(
      "the dialog lands on the contact page",
      new URL(page.url()).pathname === "/lien-he",
    );
    await page.locator("[data-hotel-chip]").first().waitFor();
    check(
      "the contact form shows only the chosen hotel",
      (await page.locator("[data-hotel-chip]").count()) === 1 &&
        (await page.locator("[data-hotel-chip]").innerText()).includes(
          "Demo Quy Nhơn",
        ),
    );
    await page.locator('input[name="fullName"]').first().fill("Khách Kiểm Thử");
    await page.locator('input[name="phone"]').first().fill("0987 654 321");
    await page.locator('input[name="consent"]').check();
    await page.getByRole("button", { name: "Gửi yêu cầu tư vấn" }).click();
    await page
      .getByRole("heading", { name: /Cảm ơn bạn đã chọn SEA TRIP/ })
      .waitFor({ timeout: 20_000 });
    check(
      "the merged form submits the hotel enquiry without promising a booking",
      (await page.getByText("Mã yêu cầu:").count()) === 1,
    );
    await page.screenshot({
      path: path.join(SHOT_DIR, "contact-success-1440.png"),
    });

    await page.goto(`${BASE}/lien-he`, { waitUntil: "load" });
    await page.locator("[data-hotel-chip]").first().waitFor();
    await page.getByRole("button", { name: "Bỏ khách sạn" }).click();
    await page.waitForFunction(() => !document.querySelector("[data-hotel-chip]"), {
      timeout: 10_000,
    });
    check(
      "the attached hotel can be removed from the form",
      (await page.locator("[data-hotel-chip]").count()) === 0,
    );
    await page.getByRole("button", { name: "Gửi yêu cầu tư vấn" }).click();
    const needOne = page
      .getByText(/Chọn một tour\/điểm đến hoặc một khách sạn/)
      .first();
    await needOne.waitFor({ timeout: 10_000 });
    check(
      "the form refuses a request with neither tour nor hotel",
      await needOne.isVisible(),
    );

    const enResponse = await page.goto(`${BASE}/en/khach-san`, {
      waitUntil: "load",
    });
    check("English catalogue returns 200", enResponse?.status() === 200);
    check(
      "English page uses English copy",
      (await page.locator("h1").first().innerText()).toLowerCase().includes("hotel"),
    );

    await page.goto(`${BASE}/`, { waitUntil: "load" });
    check(
      "home shows the hotel section when enabled",
      (await page.locator(".stt-hotel-home").count()) === 1,
    );

    console.log("3. Mobile layout");
    const mobile = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      locale: "vi-VN",
    });
    const mobilePage = await mobile.newPage();
    await mobilePage.goto(`${BASE}/khach-san`, { waitUntil: "load" });
    const listOverflow = await overflowOf(mobilePage);
    check("mobile list has no horizontal scroll", listOverflow <= 0, `${listOverflow}px`);
    const mobileCatalogDates = mobilePage.locator(".stt-hotel-filters-head button[aria-haspopup=dialog]");
    for (const trigger of await mobileCatalogDates.all()) {
      await trigger.tap();
      const calendar = mobilePage.locator(".stt-hotel-filters-head [role=dialog]");
      const bounds = await calendar.boundingBox();
      check("mobile catalogue calendar fits within the viewport",
        Boolean(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 390));
      await mobilePage.keyboard.press("Escape");
      await calendar.waitFor({ state: "hidden" });
    }
    await mobilePage.screenshot({
      path: path.join(SHOT_DIR, "list-390.png"),
      fullPage: true,
    });
    await mobilePage.goto(
      `${BASE}/khach-san/demo-quy-nhon-resort?checkIn=${checkIn}&checkOut=${checkOut}`,
      { waitUntil: "load" },
    );
    const detailOverflow = await overflowOf(mobilePage);
    check("mobile detail has no horizontal scroll", detailOverflow <= 0, `${detailOverflow}px`);
    await mobilePage.screenshot({
      path: path.join(SHOT_DIR, "detail-390.png"),
      fullPage: true,
    });
    const mobileCheckIn = mobilePage.locator(".stt-room-filter-date button[aria-haspopup]").first();
    await mobileCheckIn.tap();
    const mobileCalendar = mobilePage.locator(".stt-room-filter-date [role=dialog]");
    await mobileCalendar.getByRole("button", { name: "Hôm nay", exact: true }).tap();
    const selectedCheckIn = await mobilePage.locator('input[name="checkIn"]').inputValue();
    check("mobile check-in calendar accepts a tap", /^\d{4}-\d{2}-\d{2}$/.test(selectedCheckIn) && selectedCheckIn !== checkIn);
    await mobile.close();

    /* ----------------------------------------------------------------- admin */
    console.log("4. Studio");
    await page.goto(`${BASE}/admin/login`, { waitUntil: "load" });
    await page.fill('input[name="username"]', "verify-admin");
    await page.fill('input[name="password"]', ADMIN_PASSWORD);
    await Promise.all([
      page.waitForURL(/\/admin(\?|$)/, { timeout: 20_000 }),
      page.click('form button[type="submit"], form .adm-primary'),
    ]);
    await page.goto(`${BASE}/admin/hotels`, { waitUntil: "load" });
    await page.waitForSelector(".stt-hotel-table tbody tr", { timeout: 20_000 });
    check(
      "Studio lists the hotel",
      (await page.locator(".stt-hotel-table tbody tr").count()) >= 1,
    );
    await page.screenshot({
      path: path.join(SHOT_DIR, "admin-hotels-1440.png"),
      fullPage: true,
    });

    await page.locator(".stt-hotel-table button", { hasText: "Sửa" }).first().click();
    await page.waitForSelector(".stt-hotel-tabs", { timeout: 20_000 });
    check("editor opens with five tabs", (await page.locator(".stt-hotel-tab").count()) === 5);
    const localization = page.locator(".stt-hotel-localization");
    await localization.locator("summary").click();
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      check(`SEO and English groups fit at ${width}px`, await localization.evaluate(
        (section) => section.querySelectorAll("fieldset").length === 2 &&
          section.scrollWidth <= section.clientWidth + 1,
      ));
    }
    await localization.locator("summary").click();

    const preview = await desktop.newPage();
    await preview.goto(`${BASE}/admin/preview/hotels/hotel_demo_quynhon`, {
      waitUntil: "load",
    });
    check(
      "preview renders the saved hotel for the owner",
      (await preview.locator("h1").innerText()).includes("Demo Quy Nhơn"),
    );
    await preview.close();
    const highlightField = page.getByLabel("Điểm nổi bật", { exact: true });
    const highlights = highlightField.locator(".ProseMirror").first();
    await highlights.fill("Gần biển");
    await highlights.press("End");
    await highlights.press("Enter");
    await page.keyboard.type("Có hồ bơi");
    const highlightText = await highlights.innerText();
    check("hotel highlights preserve a second line while typing",
      /Gần biển\s*\n+\s*Có hồ bơi/.test(highlightText),
      JSON.stringify(highlightText));

    await page.locator(".stt-hotel-tab", { hasText: "Hạng phòng" }).click();
    await page.getByRole("button", { name: "Sửa hạng phòng", exact: true }).first().click();
    check("Studio previews the room facts shown below its photos",
      (await page.locator(".stt-hotel-room-facts-preview").innerText()).includes("người lớn"));
    const dropzone = page.getByRole("button", { name: /kéo thả.*thêm ảnh hạng phòng/i });
    check("room uploader shows the recommended dimensions",
      await page.getByText(/1600 × 1200 px \(4:3\)/).first().isVisible());
    const imageBytes = Array.from(readFileSync("public/images/hotels/st-apartment-flc-seatower/2-9494d5a4.webp"));
    await dropzone.evaluate((target, bytes) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(bytes)], "room.webp", { type: "image/webp" }));
      target.dispatchEvent(new DragEvent("drop", { dataTransfer: transfer, bubbles: true, cancelable: true }));
    }, imageBytes);
    const savedPreview = page.locator(".stt-hotel-gallery-row .adm-dropzone img").first();
    await savedPreview.waitFor();
    check("dropping a room photo adds a preview", await savedPreview.isVisible());

    await page.locator(".stt-hotel-tab", { hasText: "Giá & tình trạng" }).click();
    await page.waitForSelector(".stt-hotel-grid", { timeout: 20_000 });
    check(
      "price calendar renders a day grid",
      (await page.locator(".stt-hotel-day").count()) >= 28,
    );
    await page.locator(".stt-hotel-calendar button.adm-primary").first().click();
    await page.getByText("Đã lưu giá").waitFor({ timeout: 20_000 });
    check(
      "saving prices reports success in the editor",
      (await page.locator(".adm-notice").first().innerText()).includes("Đã lưu giá"),
    );
    await page.screenshot({
      path: path.join(SHOT_DIR, "admin-rates-1440.png"),
      fullPage: true,
    });

    await page.getByRole("tab", { name: /Thông tin/ }).click();
    const hotelName = page.getByLabel("Tên khách sạn", { exact: true });
    const hotelSlug = page.getByLabel("Slug", { exact: true });
    await hotelSlug.fill("");
    await hotelName.fill("Khách sạn Đà Nẵng");
    check("hotel slug follows the Vietnamese name", await hotelSlug.inputValue() === "khach-san-da-nang");
    await hotelSlug.fill("Biển Đẹp");
    await hotelName.fill("Khách sạn Biển Đẹp");
    check("a custom slug survives a later name edit", await hotelSlug.inputValue() === "Biển Đẹp");
    await page.getByRole("button", { name: "Lưu và xuất bản", exact: true }).click();
    await page.getByText(/Đã xuất bản khách sạn/).first().waitFor();
    check("the saved custom slug is normalized", await hotelSlug.inputValue() === "bien-dep");
    const oldHotel = await desktop.request.get(
      `${BASE}/khach-san/demo-quy-nhon-resort?checkIn=${checkIn}&checkOut=${checkOut}`,
      { maxRedirects: 0 },
    );
    const redirected = new URL(oldHotel.headers().location ?? BASE, BASE);
    check("the old hotel URL permanently redirects with booking dates",
      oldHotel.status() === 308 && redirected.pathname === "/khach-san/bien-dep" &&
      redirected.searchParams.get("checkIn") === checkIn &&
      redirected.searchParams.get("checkOut") === checkOut);
    const renamedHotel = await desktop.request.get(redirected.href);
    check("the new hotel URL is public", renamedHotel.ok() && (await renamedHotel.text()).includes("Khách sạn Biển Đẹp"));

    await page.getByRole("button", { name: "Về danh sách", exact: true }).click();
    await page.locator(".stt-hotel-table").waitFor();
    check("return to list closes the hotel editor", !(await page.locator(".stt-hotel-tabs").isVisible()));

    console.log("4b. Sales flow");
    await page.goto(`${BASE}/admin/leads`, { waitUntil: "load" });
    await page.locator(".adm-chip-btn", { hasText: "Khách sạn" }).first().click();
    await page.waitForSelector(".stt-hotel-lead", { timeout: 20_000 });
    check(
      "hotel request appears in the existing inbox",
      (await page.locator(".stt-hotel-lead").count()) >= 1,
    );
    await page
      .locator(".stt-hotel-lead button", { hasText: "Chi tiết lưu trú" })
      .first()
      .click();
    await page.getByLabel("Báo giá cuối cùng (VND)").fill("4200000");
    await page.getByLabel("Nội dung báo giá / điều kiện").fill("Đã kiểm tra còn phòng (demo)");
    await page
      .locator(".stt-hotel-lead-plan button", { hasText: "Lưu báo giá" })
      .click();
    await page.waitForSelector(".stt-hotel-lead-plan .adm-field-success", {
      timeout: 20_000,
    });
    check(
      "sales can save a quote on the hotel request",
      (await page.locator(".stt-hotel-lead-plan .adm-field-success").innerText()).includes(
        "Đã lưu",
      ),
    );

    /* ------------------------------------------------------------ flag off */
    console.log("5. Feature flag boundary");
    seed(dbPath, "off");
    const offList = await page.goto(`${BASE}/khach-san`, { waitUntil: "load" });
    check("catalogue returns 404 while the module is off", offList?.status() === 404);
    const offQuote = await fetch(
      `${BASE}/api/hotels/quote?hotel=hotel_demo_quynhon&rooms=room_demo_deluxe:1&checkIn=${checkIn}&checkOut=${checkOut}`,
    );
    check("quote API is closed while the module is off", offQuote.status === 404);
    await page.goto(`${BASE}/`, { waitUntil: "load" });
    check(
      "home section disappears with the module",
      (await page.locator(".stt-hotel-home").count()) === 0,
    );
    const offSitemap = await (await fetch(`${BASE}/sitemap.xml`)).text();
    check(
      "sitemap drops hotel URLs while the module is off",
      !offSitemap.includes("/khach-san"),
    );
    await page.goto(`${BASE}/admin/hotels`, { waitUntil: "load" });
    await page.waitForSelector(".stt-hotel-table tbody tr", { timeout: 20_000 });
    check(
      "admin keeps the data while the module is off",
      (await page.locator(".stt-hotel-table tbody tr").count()) >= 1,
    );

    await page.getByRole("button", { name: "Thêm khách sạn", exact: true }).first().click();
    await page.waitForSelector(".stt-hotel-tabs");
    await page.getByRole("button", { name: "Lưu và xuất bản", exact: true }).click();
    const province = page.getByLabel("Tỉnh / thành");
    await page.waitForSelector(".adm-toast--error");
    check("publishing an incomplete hotel shows inline errors and a toast",
      await province.getAttribute("aria-invalid") === "true" &&
      await page.getByLabel("Địa chỉ", { exact: true }).getAttribute("aria-invalid") === "true" &&
      await page.getByLabel("Giới thiệu ngắn").getAttribute("aria-invalid") === "true" &&
      (await page.locator(".adm-toast--error").last().innerText()).includes("Nhập tỉnh/thành phố"));
    await province.fill("Bình Định");
    check("editing the province clears its own error", await province.getAttribute("aria-invalid") === null);
    await page.goto(`${BASE}/admin/hotels`, { waitUntil: "load" });
    const newHotel = page.getByRole("row").filter({ hasText: "Khách sạn mới" });
    await newHotel.getByRole("button", { name: "Lưu trữ", exact: true }).click();
    await page.getByRole("button", { name: "Thùng rác (1)", exact: true }).click();
    await page.getByRole("button", { name: "Khôi phục", exact: true }).click();
    await page.getByText("Thùng rác đang trống.").waitFor();
    await page.getByRole("button", { name: "Về danh sách khách sạn" }).click();
    await newHotel.getByRole("button", { name: "Lưu trữ", exact: true }).click();
    await page.getByRole("button", { name: "Thùng rác (1)", exact: true }).click();
    await page.getByRole("button", { name: "Dọn sạch thùng rác" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Xóa vĩnh viễn" }).click();
    await page.getByText("Thùng rác đang trống.").waitFor();
    check("hotel trash supports restore and confirmed permanent deletion",
      await page.getByText("Đã xóa vĩnh viễn 1 khách sạn.").isVisible());

    console.log("6. Promotion campaign");
    await page.goto(`${BASE}/admin/promotions`, { waitUntil: "load" });
    await page.getByRole("button", { name: "Dùng mẫu lịch để bàn" }).click();
    await page.getByRole("button", { name: "Xem trước mobile" }).click();
    await page.locator(".stt-gift-preview").getByRole("img", { name: "Lịch Sea Trip Travel 2027 với đầy đủ 12 tháng, tông hồng và viền vàng", exact: true }).evaluate((image) => image.decode());
    await page.getByRole("button", { name: "Lưu nháp", exact: true }).click();
    const sample = page.locator(".stt-hotel-trash-list li").filter({ hasText: "Mẫu quà lịch Sea Trip" });
    await sample.waitFor();
    await sample.getByRole("button", { name: "Xóa", exact: true }).click();
    const trashConfirm = page.getByRole("alertdialog", { name: "Chuyển chiến dịch vào Thùng rác?" });
    await trashConfirm.getByRole("button", { name: "Chuyển vào Thùng rác" }).click();
    await page.getByRole("button", { name: "Thùng rác (1)", exact: true }).click();
    const promotionTrash = page.getByRole("region", { name: "Thùng rác chiến dịch" });
    await promotionTrash.getByRole("button", { name: "Khôi phục", exact: true }).click();
    await promotionTrash.getByText("Thùng rác đang trống.").waitFor();
    await promotionTrash.getByRole("button", { name: "Về danh sách chiến dịch" }).click();
    await sample.getByRole("button", { name: "Sửa", exact: true }).waitFor();
    check("calendar template previews, saves, deletes and restores as draft",
      (await (await fetch(`${BASE}/api/promotions`)).json()) === null);
    await page.getByRole("button", { name: "Tạo chiến dịch" }).click();
    await page.getByLabel("Tên quản lý nội bộ").fill("QA quà khuyến mãi");
    const tourRows = await (await page.request.get(`${BASE}/api/admin/content/tours`)).json();
    const tour = tourRows.find((row) => row.id === "tour_qn_py_4n3d")?.data.slug;
    check("promotion fixture resolves the same tour by stable ID", typeof tour === "string" && tour.length > 0);
    await page.getByLabel("Tour áp dụng").selectOption(tour);
    const pickedTour = page.getByRole("list", { name: "Các tour đã chọn" });
    await pickedTour.getByRole("button", { name: /^Bỏ tour/ }).click();
    check("admin can add a tour from the dropdown and remove its chip", await pickedTour.count() === 0);
    await page.getByRole("button", { name: "Lưu nháp", exact: true }).click();
    const campaign = page.locator(".stt-hotel-trash-list li").filter({ hasText: "QA quà khuyến mãi" });
    await campaign.waitFor();
    check("draft promotion stays private", (await (await fetch(`${BASE}/api/promotions`)).json()) === null);
    const csrf = await page.evaluate(async () => (await (await fetch("/api/admin/auth")).json()).csrf);
    const local = (offset) => new Date(Date.now() + 7 * 3600_000 + offset).toISOString().slice(0, 16);
    const records = await (await page.request.get(`${BASE}/api/admin/content/promotions`)).json();
    const draft = records.find((row) => row.data.name === "QA quà khuyến mãi");
    const id = draft.id;
    const gift = {
      ...draft.data, title: "Quà kiểm thử Quy Nhơn", intro: "Quà kiểm thử của Studio.",
      terms: "Mỗi người nhận tối đa một phần quà.", image: "/images/promotions/lich-de-ban-sea-trip.webp", alt: "Ảnh lịch để bàn Sea Trip",
      background: "#fff8ec", buttonColor: "#6c3b22", accent: "#b97842",
      starts: local(-3600_000), ends: local(3600_000), featured: false, tours: [tour],
      selectionMode: "random", winnerCount: 1, reserveCount: 1, entriesPerWinner: 2,
    };
    const publish = async (data, revision) => {
      const result = await page.request.post(`${BASE}/api/admin/content/promotions`, {
        data: { data, revision, action: "publish" }, headers: { "x-csrf-token": csrf, origin: BASE },
      });
      if (!result.ok()) throw new Error(`Promotion fixture rejected: ${await result.text()}`);
    };
    await publish({ ...gift, starts: local(1800_000) }, draft.revision);
    check("scheduled gift stays hidden before its start", (await (await fetch(`${BASE}/api/promotions`)).json()) === null);
    await page.goto(`${BASE}/`, { waitUntil: "load" });
    await publish(gift, draft.revision + 1);
    check("unrelated tours do not get the gift", (await (await fetch(`${BASE}/api/promotions?tour=other-tour`)).json()) === null);
    await page.getByRole("button", { name: "Xem quà", exact: true }).waitFor({ timeout: 20_000 });
    check("an already-open home shows the published gift without requiring featured or reload", true);
    const giftButton = await page.getByRole("button", { name: "Quà tặng", exact: true }).boundingBox();
    check("the floating gift button sits on the left", giftButton && giftButton.x < 50);
    check("gift does not auto-open by default", await page.locator(".stt-gift-dialog[open]").count() === 0);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.getByRole("button", { name: "Xem quà", exact: true }).click();
      const dialog = page.getByRole("dialog", { name: gift.title });
      await dialog.waitFor();
      await dialog.getByText("Điều kiện nhận quà", { exact: true }).click();
      check(`published gift conditions are visible at ${width}px`, await dialog.getByText(gift.terms, { exact: true }).isVisible());
      await dialog.getByText("Điều kiện nhận quà", { exact: true }).click();
      check(`gift registration is visible immediately at ${width}px`,
        await dialog.getByLabel("Họ và tên").isVisible() &&
        await dialog.getByRole("button", { name: gift.button, exact: true }).getAttribute("type") === "submit");
      const image = dialog.getByRole("img", { name: gift.alt });
      check(`calendar image loads at 4:3 at ${width}px`, await image.evaluate(async (element) => {
        await element.decode();
        return Math.abs(element.naturalWidth * 3 / 4 - element.naturalHeight) <= 1;
      }));
      check(`gift image fits its frame without cropping at ${width}px`, await image.evaluate((element) => {
        const imageBox = element.getBoundingClientRect();
        const frame = element.closest(".stt-gift-frame");
        const frameBox = frame.getBoundingClientRect();
        return getComputedStyle(element).objectFit === "contain" && imageBox.width > 200 &&
          Math.abs(imageBox.width - frameBox.width) < 1 &&
          Math.abs(imageBox.height - frameBox.height) < 1 &&
          Math.abs(frame.clientHeight - frame.clientWidth * 3 / 4) <= 1;
      }));
      check(`legacy gift colors use the site palette at ${width}px`, await dialog.evaluate((element) => {
        const art = element.querySelector(".stt-gift-art");
        const probe = document.createElement("span");
        probe.style.backgroundColor = "var(--color-background)";
        art.append(probe);
        const matches = getComputedStyle(art).backgroundColor === getComputedStyle(probe).backgroundColor;
        probe.remove();
        return matches && getComputedStyle(element.querySelector(".stt-gift-primary")).backgroundColor ===
          getComputedStyle(document.querySelector(".stt-gift-banner button")).backgroundColor;
      }));
      check(`gift dialog fits at ${width}px`, await dialog.evaluate((element) =>
        element.scrollWidth <= element.clientWidth + 1 &&
        Math.abs(element.clientWidth - element.querySelector(".stt-gift-art").getBoundingClientRect().width) <= 1));
      await page.screenshot({ path: path.join(SHOT_DIR, `promotion-${width}.png`) });
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
    }
    await page.goto(`${BASE}/tour/${tour}`, { waitUntil: "load" });
    await page.getByRole("button", { name: "Xem quà", exact: true }).click();
    const giftForm = page.getByRole("dialog", { name: gift.title });
    await giftForm.getByRole("button", { name: gift.button, exact: true }).click();
    await giftForm.locator("#gift-phone-error").waitFor();
    check("invalid gift form shows errors under the fields", await giftForm.locator("#gift-name-error").isVisible() && await giftForm.locator("#gift-consent-error").isVisible());
    await giftForm.getByLabel("Họ và tên").fill("Khách QA");
    await page.setViewportSize({ width: 1440, height: 900 });
    await giftForm.locator("#gift-name-error").waitFor({ state: "hidden" });
    check("gift inputs stay aligned when only the phone has an error", await giftForm.evaluate((dialog) => {
      const name = dialog.querySelector('input[name="fullName"]').getBoundingClientRect();
      const phone = dialog.querySelector('input[name="phone"]').getBoundingClientRect();
      return Math.abs(name.top - phone.top) < 1 && Math.abs(name.height - phone.height) < 1;
    }));
    await giftForm.locator('[name="phone"]').fill("0901234567");
    await giftForm.getByRole("checkbox", { name: /Tôi đồng ý/ }).check();
    await giftForm.getByRole("button", { name: gift.button, exact: true }).click();
    await page.getByText(gift.confirmation, { exact: true }).waitFor();
    const repeat = await fetch(`${BASE}/api/promotions/entries`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ promotionId: id, tourSlug: tour, fullName: "Khách QA", phone: "+84901234567", consent: true }),
    });
    check("a retry with a normalized phone succeeds without adding a participant", repeat.ok);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Xem quà", exact: true }).click();
    check("a completed registration cannot be submitted again in the same browser",
      await page.getByText(gift.confirmation, { exact: true }).isVisible());
    await page.goto(`${BASE}/admin/promotions`, { waitUntil: "load" });
    await page.setViewportSize({ width: 1440, height: 900 });
    const unreadGiftBadge = page.locator('[aria-label="1 đăng ký quà chưa xem"]');
    await unreadGiftBadge.waitFor();
    await campaign.getByRole("button", { name: "Xem đăng ký (1)", exact: true }).click();
    await page.getByText("Khách QA", { exact: true }).waitFor();
    check("Studio shows the participant in the campaign", await page.getByText("Khách QA", { exact: true }).count() === 1);
    await unreadGiftBadge.waitFor({ state: "detached", timeout: 20_000 });
    check("opening registrations clears their unread sidebar badge", true);
    const leadsAfterGift = await (await page.request.get(`${BASE}/api/admin/leads`)).json();
    check("gift registration does not create a consultation lead", !JSON.stringify(leadsAfterGift).includes("Khách QA"));
    await page.goto(`${BASE}/admin/promotions`, { waitUntil: "load" });
    await campaign.getByRole("button", { name: "Nhân bản", exact: true }).click();
    check("duplicating keeps content and clears the schedule",
      await page.getByLabel("Tiêu đề khách thấy").inputValue() === gift.title &&
      !(await page.getByLabel("Bắt đầu", { exact: true }).textContent())?.match(/\d{2}\/\d{2}/) &&
      !(await page.getByLabel("Kết thúc", { exact: true }).textContent())?.match(/\d{2}\/\d{2}/));
    await publish({ ...gift, autoOpen: true }, draft.revision + 2);
    const freshVisitor = await browser.newPage();
    const scrollForGift = () => freshVisitor.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight);
      window.dispatchEvent(new Event("scroll"));
    });
    await freshVisitor.goto(BASE, { waitUntil: "load" });
    await freshVisitor.getByRole("button", { name: "Xem quà", exact: true }).waitFor();
    await scrollForGift();
    await freshVisitor.locator(".stt-gift-dialog[open]").waitFor();
    await freshVisitor.reload({ waitUntil: "load" });
    await freshVisitor.getByRole("button", { name: "Xem quà", exact: true }).waitFor();
    await scrollForGift();
    check("auto-open is capped across reloads for the same campaign",
      await freshVisitor.locator(".stt-gift-dialog[open]").count() === 0);
    await freshVisitor.close();
    await publish({ ...gift, starts: local(-7200_000), ends: local(-3600_000) }, draft.revision + 3);
    check("expired gifts are unavailable from the public endpoint", (await (await fetch(`${BASE}/api/promotions`)).json()) === null);
    await publish(gift, draft.revision + 4);
    await publish({ ...gift, id: "promo_tour_override", name: "QA tour riêng", home: false, featured: false, starts: local(-900_000) }, 0);
    check("overlapping tour campaigns leave the featured home selection intact",
      (await (await fetch(`${BASE}/api/promotions`)).json())?.id === id &&
      (await (await fetch(`${BASE}/api/promotions?tour=${tour}`)).json())?.id === "promo_tour_override");
    const act = (data) => page.request.post(`${BASE}/api/admin/promotions/${id}`, {
      data, headers: { origin: BASE, "x-csrf-token": csrf },
    });
    const submitGift = (phone) => fetch(`${BASE}/api/promotions/entries`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ promotionId: id, fullName: "Khách dự phòng", phone, consent: true }),
    });
    check("the public cannot read campaign participant details", (await fetch(`${BASE}/api/admin/promotions/${id}`)).status === 401);
    check("a second participant can enter the active home campaign", (await submitGift("0912345678")).ok);
    check("a draw cannot run before registration closes", (await act({ action: "random", count: 1 })).status() === 409);
    check("the administrator can close registration", (await act({ action: "close" })).ok());
    check("a closed campaign rejects new registrations", (await submitGift("0932345678")).status === 409);
    const outcomes = await Promise.all([act({ action: "random", count: 1 }), act({ action: "random", count: 1 })]);
    check("concurrent draws commit exactly one winner result", outcomes.filter((outcome) => outcome.ok()).length === 1 &&
      outcomes.filter((outcome) => outcome.status() === 409).length === 1);
    const campaignResult = async () => (await (await page.request.get(`${BASE}/api/admin/promotions/${id}`)).json()).result;
    const result = await campaignResult();
    check("the draw records one distinct winner and alternate", result.selected.length === 1 &&
      result.alternates.length === 1 && result.selected[0] !== result.alternates[0]);
    check("a winner can be replaced by the next alternate with a reason",
      (await act({ action: "replace", id: result.selected[0], reason: "Khách từ chối nhận quà" })).ok() &&
      (await campaignResult()).selected[0] === result.alternates[0]);
    check("award delivery can be recorded", (await act({ action: "fulfill", id: result.alternates[0], status: "delivered" })).ok() &&
      (await campaignResult()).fulfillment[result.alternates[0]] === "delivered");

    const expiredGift = { ...gift, id: "promo_expired_draw", name: "QA bốc thăm hết hạn", entriesPerWinner: undefined };
    await publish(expiredGift, 0);
    const expiredEntry = await fetch(`${BASE}/api/promotions/entries`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ promotionId: expiredGift.id, fullName: "Khách bốc thăm", phone: "0952345678", consent: true }),
    });
    if (!expiredEntry.ok) throw new Error(`Expired draw fixture rejected: ${await expiredEntry.text()}`);
    await page.goto(`${BASE}/admin/promotions`, { waitUntil: "load" });
    const expiredRow = page.locator(".stt-hotel-trash-list li").filter({ hasText: expiredGift.name });
    await expiredRow.getByRole("button", { name: "Xem đăng ký (1)", exact: true }).click();
    const drawButton = page.getByRole("button", { name: "Bốc thăm và chốt kết quả" });
    await drawButton.waitFor();
    check("Studio shows the disabled draw button and deadline during registration",
      await drawButton.isDisabled() && await page.getByText(/Hạn đăng ký .+giờ Việt Nam/).isVisible());
    await publish({ ...expiredGift, starts: local(-7200_000), ends: local(-3600_000) }, 1);
    await page.goto(`${BASE}/admin/promotions`, { waitUntil: "load" });
    await expiredRow.getByRole("button", { name: "Xem đăng ký (1)", exact: true }).click();
    const help = page.locator('summary[aria-label="Hướng dẫn chọn người nhận quà"]');
    await help.click();
    check("the question-mark help explains expired draws", await page.getByText(/Khi hết hạn hoặc đã đóng đăng ký/).isVisible());
    check("the help panel has an opaque background in Studio",
      await page.locator(".stt-promo-help-panel").evaluate((panel) => getComputedStyle(panel).backgroundColor === "rgb(255, 255, 255)"));
    await help.click();
    await page.getByRole("button", { name: "Bốc thăm và chốt kết quả" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Đồng ý" }).click();
    await page.getByText("Đã chốt 1 người trúng bằng bốc thăm.").waitFor();
    const expiredResult = await (await page.request.get(`${BASE}/api/admin/promotions/${expiredGift.id}`)).json();
    check("Studio draws an expired campaign without a separate close action",
      Boolean(expiredResult.closedAt) && expiredResult.result.selected[0] === expiredResult.entries[0].id);

    const manual = { ...gift, id: "promo_manual_qa", name: "QA chọn thủ công", selectionMode: "manual",
      reserveCount: 0, entriesPerWinner: undefined };
    await publish(manual, 0);
    const manualEntry = await fetch(`${BASE}/api/promotions/entries`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ promotionId: manual.id, fullName: "Khách chọn tay", phone: "0942345678", consent: true }),
    });
    if (!manualEntry.ok) throw new Error(`Manual campaign entry rejected: ${await manualEntry.text()}`);
    await page.goto(`${BASE}/admin/promotions`, { waitUntil: "load" });
    const manualRow = page.locator(".stt-hotel-trash-list li").filter({ hasText: manual.name });
    await manualRow.getByRole("button", { name: "Xem đăng ký (1)", exact: true }).click();
    const manualRules = page.getByRole("region", { name: "Thể lệ trao quà" });
    await manualRules.waitFor();
    check("Studio shows the published conditions and manual method",
      await manualRules.getByText(manual.terms, { exact: true }).isVisible() &&
      await manualRules.getByText("Admin chọn thủ công", { exact: true }).isVisible());
    await page.getByRole("checkbox", { name: "Chọn Khách chọn tay" }).check();
    await page.getByRole("button", { name: "Đóng đăng ký", exact: true }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Đồng ý" }).click();
    await page.getByLabel("Lý do chọn (1/1 người)").fill("Đã đối chiếu điều kiện.");
    await page.getByRole("button", { name: "Chốt người nhận quà" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Đồng ý" }).click();
    await page.getByText("Đã chốt 1 người trúng bằng chọn thủ công.").waitFor();
    check("Studio records the manually chosen recipient", await page.getByLabel("Trao quà cho Khách chọn tay").isVisible());

    seed(dbPath, "on");
    await desktop.close();
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.kill();
    await new Promise((resolve) => setTimeout(resolve, 500));
    rmSync(directory, { recursive: true, force: true });
  }

  console.log(
    `\nHotel verification: ${results.length - failures}/${results.length} checks passed.`,
  );
  console.log(`Screenshots: ${SHOT_DIR}`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
