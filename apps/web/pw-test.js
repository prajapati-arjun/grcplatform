const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  page.on('response', async r => {
    if (r.url().includes('/auth/login')) {
      process.stdout.write('[network] ' + r.url() + ' -> ' + r.status() + '\n');
    }
  });

  await page.goto('http://localhost:3000/login', { waitUntil: 'networkidle' });

  // List all buttons to debug
  const buttons = await page.locator('button').all();
  for (const btn of buttons) {
    const text = await btn.textContent();
    console.log('Button text:', JSON.stringify(text ? text.trim() : ''));
  }

  await page.screenshot({ path: 'C:/Users/arjun/Desktop/login-page.png', fullPage: true });

  // Try clicking the first quick-login button (the demo section buttons)
  // They're small buttons inside the demo section
  const demoSection = page.locator('div').filter({ hasText: 'Demo mode' }).first();
  const demoButtons = demoSection.locator('button[type="button"]');
  const demoCount = await demoButtons.count();
  console.log('Demo section buttons:', demoCount);

  if (demoCount > 0) {
    await demoButtons.first().click();
    await page.waitForTimeout(4000);
    console.log('Clicked first demo button');
  } else {
    // Try direct credential login
    console.log('No demo buttons, trying manual login');
    await page.fill('input[type="email"]', 'admin@secureline.in');
    await page.fill('input[type="password"]', 'Admin@2026');
    await page.click('button[type="submit"]');
    await page.waitForTimeout(4000);
  }

  const url = page.url();
  console.log('After login URL:', url);
  await page.screenshot({ path: 'C:/Users/arjun/Desktop/after-login.png', fullPage: true });

  if (!url.includes('/login')) {
    // Navigate to policies
    await page.goto('http://localhost:3000/policies', { waitUntil: 'networkidle' });
    await page.screenshot({ path: 'C:/Users/arjun/Desktop/policies-dashboard.png', fullPage: true });
    console.log('Policies dashboard screenshot saved');
  }

  await browser.close();
})().catch(e => { console.error('Error:', e.message); process.exit(1); });
