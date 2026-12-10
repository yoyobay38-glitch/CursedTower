const assert = require('node:assert/strict');
const { chromium } = require('playwright');

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--no-sandbox', '--enable-unsafe-swiftshader']
  });
  const errors = [];
  try {
    const page = await browser.newPage({viewport: {width: 1280, height: 720}});
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(process.env.GAME_URL || 'http://127.0.0.1:8765/cursedtower.html');
    await page.locator('#start [data-start=begin]').click();
    await page.locator('#settingsBtn').click();
    await page.selectOption('#quality', 'low');
    await page.getByRole('button', {name: 'Закрыть', exact: true}).click();
    for (const [width, height] of [[1280, 720], [1920, 1080], [2560, 1440], [3840, 2160], [390, 844]]) {
      await page.setViewportSize({width, height});
      await page.keyboard.press('KeyI');
      const fit = await page.evaluate(() => {
        const panel = $('bagPanel').getBoundingClientRect();
        const bag = $('potion').getBoundingClientRect();
        return panel.width > 0 && panel.left >= 0 && panel.right <= innerWidth &&
          panel.top >= 0 && panel.bottom <= bag.top && bag.bottom <= innerHeight;
      });
      assert.equal(fit, true, width + '×' + height);
      await page.keyboard.press('KeyI');
      console.log(width + '×' + height + ' OK');
    }
    await page.reload();
    await page.waitForFunction(() => preferences.quality === 'low');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

main().catch(error => {console.error(error); process.exitCode = 1;});
