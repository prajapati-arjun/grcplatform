import { chromium } from './node_modules/playwright/index.mjs';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
page.on('console', m => process.stdout.write('[console] ' + m.text() + '\n'));
page.on('response', r => {
  if (r.url().includes('/auth/login')) {
    process.stdout.write('[network] ' + r.url() + ' → ' + r.status() + '\n');
  }
});

await page.goto('http://localhost:3000/login', { waitUntil: 'networkidle' });
await page.screenshot({ path: 'C:/Users/arjun/Desktop/login-page.png', fullPage: true });
console.log('Login page screenshot saved');

// Click the Admin quick-login button
const adminBtn = page.locator('button').filter({ hasText: /^Admin$/ }).first();
await adminBtn.click();
await page.waitForTimeout(4000);
const url = page.url();
console.log('After login URL:', url);
await page.screenshot({ path: 'C:/Users/arjun/Desktop/after-login.png', fullPage: true });

await browser.close();
