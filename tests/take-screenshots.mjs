import { chromium } from 'playwright';
import { mkdirSync } from 'fs';

const BASE = 'http://localhost:3000';
const OUT = '/workshop/magilchi-nut/tests/screenshots';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ headless: true });

// Desktop context
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'en-IN' });
const page = await ctx.newPage();

async function shot(name, url) {
  try {
    await page.goto(BASE + url, { waitUntil: 'networkidle', timeout: 12000 });
  } catch {
    await page.goto(BASE + url, { waitUntil: 'domcontentloaded', timeout: 12000 });
  }
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: false });
  console.log(`✓ ${name}: ${url}`);
}

await shot('01-login-desktop', '/login');
await shot('02-billing-desktop', '/billing');
await shot('03-dashboard-desktop', '/dashboard');
await shot('04-products-desktop', '/products');
await shot('05-inventory-desktop', '/inventory');
await shot('06-orders-desktop', '/orders');
await shot('07-analytics-desktop', '/analytics');
await shot('08-settings-desktop', '/settings');

// Mobile
const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-IN' });
const mobilePage = await mobileCtx.newPage();
for (const [name, url] of [
  ['09-login-mobile', '/login'],
  ['10-billing-mobile', '/billing'],
  ['11-dashboard-mobile', '/dashboard'],
]) {
  await mobilePage.goto(BASE + url, { waitUntil: 'domcontentloaded', timeout: 12000 });
  await mobilePage.waitForTimeout(1200);
  await mobilePage.screenshot({ path: `${OUT}/${name}.png` });
  console.log(`✓ ${name}`);
}

// Tablet landscape
const tabCtx = await browser.newContext({ viewport: { width: 1024, height: 768 }, locale: 'en-IN' });
const tabPage = await tabCtx.newPage();
for (const [name, url] of [
  ['12-billing-tablet', '/billing'],
  ['13-dashboard-tablet', '/dashboard'],
]) {
  await tabPage.goto(BASE + url, { waitUntil: 'domcontentloaded', timeout: 12000 });
  await tabPage.waitForTimeout(1200);
  await tabPage.screenshot({ path: `${OUT}/${name}.png` });
  console.log(`✓ ${name}`);
}

await browser.close();
console.log('\nAll screenshots saved to', OUT);
