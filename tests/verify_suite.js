const path = require('path');
const fs = require('fs');
const { chromium } = require(path.resolve(__dirname, '../frontend/node_modules/playwright'));

async function runVerification() {
  console.log("Starting PodcastOS — The Cutting Room Playwright Verification...");

  const screenshotsDir = path.join(__dirname, 'screenshots');
  if (!fs.existsSync(screenshotsDir)) {
    fs.mkdirSync(screenshotsDir, { recursive: true });
  }

  const browser = await chromium.launch({
    headless: true,
    channel: 'msedge',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  });

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => consoleErrors.push(err.message));

  const results = [];

  try {
    // 1. Studio Home
    await page.goto('http://127.0.0.1:3000/', { waitUntil: 'networkidle', timeout: 25000 });
    await page.waitForSelector('text=What are you cutting next?', { timeout: 10000 });
    const homeShot = path.join(screenshotsDir, '01_studio_home.png');
    await page.screenshot({ path: homeShot, fullPage: true });
    results.push({ screen: 'Studio Home', status: 'PASS', screenshot: homeShot });

    // 2. One-Click Curated Demo -> Cutting Room
    await page.click('button:has-text("Open Curated Demo")');
    await page.waitForSelector('text=The Cutting Room', { timeout: 15000 });
    await page.waitForSelector('text=Episode Transcript Timeline', { timeout: 15000 });
    await page.waitForTimeout(500);
    const cuttingRoomShot = path.join(screenshotsDir, '02_cutting_room_demo.png');
    await page.screenshot({ path: cuttingRoomShot, fullPage: true });
    results.push({ screen: 'Cutting Room (Demo Timeline)', status: 'PASS', screenshot: cuttingRoomShot });

    // 3. Test Conversation Search inside Cutting Room
    await page.click('button[role="tab"]:has-text("Transcript & Search")');
    await page.fill('input[placeholder="Search exact quotes or topics..."]', 'drywall reflections');
    await page.click('button:has-text("Find")');
    await page.waitForSelector('text=Closest retrieved passage', { timeout: 10000 });
    const searchShot = path.join(screenshotsDir, '03_cutting_room_search.png');
    await page.screenshot({ path: searchShot });
    results.push({ screen: 'Cutting Room Search', status: 'PASS', screenshot: searchShot });

    // 4. Shortlist & Export Tab
    await page.click('button:has-text("Add to Shortlist")');
    await page.click('button[role="tab"]:has-text("Shortlist (")');
    await page.waitForSelector('text=Download .SRT', { timeout: 5000 });
    results.push({ screen: 'Shortlist & SRT Export', status: 'PASS' });

    // 5. Prepare: The Interview Wall
    await page.goto('http://127.0.0.1:3000/prepare', { waitUntil: 'networkidle', timeout: 20000 });
    await page.click('button:has-text("Load Fictional Demo Guest")');
    await page.waitForSelector('text=Factual Research & Sources', { timeout: 10000 });
    await page.waitForSelector('text=Interview Shortlist', { timeout: 10000 });
    await page.waitForTimeout(400);
    const prepareShot = path.join(screenshotsDir, '04_prepare_interview_wall.png');
    await page.screenshot({ path: prepareShot, fullPage: true });
    results.push({ screen: 'Prepare (Interview Wall)', status: 'PASS', screenshot: prepareShot });

    // 6. Repurpose
    await page.goto('http://127.0.0.1:3000/repurpose', { waitUntil: 'networkidle', timeout: 20000 });
    await page.click('button:has-text("Load Demo Passage")');
    await page.waitForSelector('text=Original Transcript Source', { timeout: 10000 });
    await page.waitForTimeout(400);
    const repurposeShot = path.join(screenshotsDir, '05_repurpose.png');
    await page.screenshot({ path: repurposeShot, fullPage: true });
    results.push({ screen: 'Repurpose', status: 'PASS', screenshot: repurposeShot });

    // 7. Partnerships
    await page.goto('http://127.0.0.1:3000/partnerships', { waitUntil: 'networkidle', timeout: 20000 });
    await page.click('button:has-text("Load Fictional Demo Sponsor")');
    await page.waitForSelector('text=Brand Facts vs Suggestions', { timeout: 10000 });
    const partnershipsShot = path.join(screenshotsDir, '06_partnerships.png');
    await page.screenshot({ path: partnershipsShot, fullPage: true });
    results.push({ screen: 'Partnerships', status: 'PASS', screenshot: partnershipsShot });

    // 8. Supporting Tools: KB, Prompts, Analytics, Settings
    for (const tool of [
      { route: '/kb', selector: 'text=Supported formats:' },
      { route: '/prompts', selector: 'text=Prompt Library' },
      { route: '/analytics', selector: 'text=Provider Token Usage' },
      { route: '/settings', selector: 'text=Service Health' },
    ]) {
      await page.goto(`http://127.0.0.1:3000${tool.route}`, { waitUntil: 'networkidle', timeout: 20000 });
      await page.waitForSelector(tool.selector, { timeout: 10000 });
      results.push({ screen: tool.route, status: 'PASS' });
    }

    // 9. Mobile Viewport (390x844) Check
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('http://127.0.0.1:3000/cutting-room', { waitUntil: 'networkidle', timeout: 20000 });
    await page.click('button:has-text("Load Curated Demo")');
    await page.waitForSelector('text=Episode Transcript Timeline', { timeout: 10000 });
    await page.waitForTimeout(400);
    const mobileShot = path.join(screenshotsDir, '07_mobile_cutting_room.png');
    await page.screenshot({ path: mobileShot, fullPage: true });
    results.push({ screen: 'Mobile Cutting Room (390px)', status: 'PASS', screenshot: mobileShot });

    console.log("VERIFICATION RESULTS:", JSON.stringify({ results, consoleErrors }, null, 2));
  } catch (err) {
    console.error("Verification failed:", err);
    process.exit(1);
  } finally {
    await browser.close();
  }
}

runVerification();
