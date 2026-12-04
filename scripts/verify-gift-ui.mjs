import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { get } from 'node:http';
const base = 'http://127.0.0.1:3197';
const folder = mkdtempSync(path.join(tmpdir(), 'seatrip-gift-'));
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3197'], {
  env: { ...process.env, CMS_DB_PATH: path.join(folder, 'cms.sqlite'), CMS_UPLOAD_DIR: path.join(folder, 'uploads'), NEXT_PUBLIC_SITE_URL: base, SITE_URL: base },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let browser;
let output = '';
server.stderr.on('data', chunk => { output += chunk; });
const item = {
  id: 'promo_ui_test', title: 'Lịch để bàn Sea Trip Travel',
  intro: 'Đón năm mới cùng bộ lịch Sea Trip Travel 2027.',
  image: '/images/promotions/lich-sea-trip-2027.webp', alt: 'Lịch Sea Trip Travel 2027',
  background: '#f8f4f1', accent: '#a81455', buttonColor: '#a81455',
  terms: 'Nội dung điều kiện mẫu dùng để kiểm tra giao diện.',
  button: 'Đăng ký nhận quà', confirmation: 'Đã ghi nhận lượt tham gia.',
  floating: true, home: true, autoOpen: false, tours: [],
};
try {
  let ready = false;
  for (let i = 0; i < 150; i++) {
    try {
      ready = await new Promise((resolve, reject) => {
        // A fixed loopback probe: no credentials, redirects or remote destinations.
        const request = get({ hostname: '127.0.0.1', port: 3197, path: '/', timeout: 2000 }, response => {
          response.resume();
          resolve(response.statusCode === 200);
        });
        request.on('timeout', () => request.destroy(new Error('Local server startup probe timed out')));
        request.on('error', reject);
      });
      if (ready) break;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  assert.ok(ready, output);
  browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/promotions', route => route.fulfill({ json: item }));
  let submissions = 0;
  await page.route('**/api/promotions/entries', route => {
    submissions++;
    return route.fulfill({ json: { ok: false, issues: [{ path: 'phone', message: 'Số điện thoại chưa hợp lệ.' }] }, status: 400 });
  });
  await page.goto(base);
  await page.getByRole('button', { name: 'Quà tặng', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: item.title });
  const image = dialog.locator('img');
  const terms = dialog.locator('.stt-gift-eligibility');
  await terms.locator('summary').focus();
  await page.keyboard.press('Enter');
  assert.equal(await terms.evaluate(el => el.open), true);
  assert.ok(await terms.locator('p').isVisible());
  await page.keyboard.press('Enter');
  assert.equal(await terms.evaluate(el => el.open), false);
  await image.evaluate(el => el.decode());
  assert.equal(await image.evaluate(el => getComputedStyle(el).objectFit), 'contain');
  assert.ok(await image.evaluate(el => el.naturalWidth > 0));
  const frame = dialog.locator('.stt-gift-frame');
  assert.ok(await frame.evaluate(el => {
    const style = getComputedStyle(el);
    const image = el.querySelector('img');
    return style.backgroundColor === 'rgba(0, 0, 0, 0)' &&
      style.borderTopWidth === '0px' && style.overflow === 'hidden' &&
      image.getBoundingClientRect().height > el.getBoundingClientRect().height &&
      el.getBoundingClientRect().width > 620;
  }), 'calendar is enlarged and its outer white margin is masked');
  const rest = await frame.evaluate(el => getComputedStyle(el).transform);
  await dialog.locator('.stt-gift-image').hover();
  await page.waitForFunction(rest => getComputedStyle(document.querySelector('.stt-gift-frame')).transform.startsWith('matrix3d') && getComputedStyle(document.querySelector('.stt-gift-frame')).transform !== rest, rest);
  await page.mouse.move(0, 0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await frame.evaluate(el => getComputedStyle(el).transform), 'none');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  mkdirSync('verify-screenshots', { recursive: true });
  for (const [width, height] of [[1440, 1000], [1024, 768], [390, 844], [360, 740]]) {
    await page.setViewportSize({ width, height });
    assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth));
    await page.screenshot({ path: `verify-screenshots/gift-${width}.png` });
    await dialog.getByRole('button', { name: item.button }).scrollIntoViewIfNeeded();
    assert.ok(await dialog.getByRole('button', { name: item.button }).isVisible());
    await dialog.evaluate(el => { el.scrollTop = 0; });
    console.log(`PASS gift layout and reachable submit at ${width}px`);
  }
  await dialog.getByLabel('Họ và tên', { exact: true }).fill('Khách kiểm thử');
  await dialog.getByLabel('Số điện thoại', { exact: true }).fill('123');
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: item.button }).click();
  await dialog.getByRole('alert').waitFor();
  assert.equal(await dialog.getByLabel('Họ và tên', { exact: true }).inputValue(), 'Khách kiểm thử');
  assert.equal(await dialog.locator('input[name="phone"]').getAttribute('aria-invalid'), 'true');
  assert.equal(submissions, 1);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  assert.equal(await page.getByRole('button', { name: 'Quà tặng', exact: true }).evaluate(el => el === document.activeElement), true);
  assert.deepEqual(errors, []);
  console.log('PASS image loads uncropped, 3D hover, reduced motion, error recovery, Escape and focus return; no JavaScript errors. No real registrations sent.');
} finally {
  await browser?.close();
  server.kill();
}
