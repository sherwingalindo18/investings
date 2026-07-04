/* Optional smoke test for the local dev harness.
 * Requires Playwright:  npm install -D playwright
 * Run the dev server first (npm start), then:  node dev/verify.js
 */
const os = require('os');
const path = require('path');
const { chromium } = require('playwright');
const shot = (name) => path.join(os.tmpdir(), name);
(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const page = await browser.newPage({ viewport: { width: 900, height: 1300 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));

  await page.goto('http://localhost:8080/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });

  // Log in as admin
  await page.fill('#inUser', 'admin');
  await page.fill('#inPass', 'admin123');
  await page.click('#btnLogin');
  await page.waitForSelector('#adminView:not(.hidden)', { timeout: 5000 });
  await page.waitForTimeout(400);

  const usernames = await page.$$eval('.member-user', els => els.map(e => e.textContent));
  const hasYouBadge = await page.$$eval('.member-name .next-you', els => els.length);
  const totalBefore = await page.textContent('#aTotal');

  // Add a hulog to the admin's own card
  const adminCard = page.locator('.member-row', { has: page.locator('.member-user', { hasText: 'admin' }) });
  await adminCard.locator('button[data-act="add"]').click();
  await page.waitForSelector('#modalBack:not(.hidden)');
  await page.fill('#modalAmt', '750');
  await page.click('#modalConfirm');
  await page.waitForSelector('#modalBack.hidden', { state: 'attached', timeout: 5000 });
  await page.waitForTimeout(300);

  const totalAfter = await page.textContent('#aTotal');
  const adminBal = await adminCard.locator('.member-bal').textContent();
  await page.screenshot({ path: shot('04-admin-participates.png'), fullPage: true });

  console.log(JSON.stringify({
    memberUsernames: usernames,
    adminHasYouBadge: hasYouBadge > 0,
    totalBefore, totalAfter, adminBalanceAfterHulog: adminBal, errors
  }, null, 2));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
