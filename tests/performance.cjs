const {chromium} = require('playwright');

const url = process.env.GAME_URL || 'http://127.0.0.1:8765/cursedtower.html';
const sampleCount = +(process.env.FRAME_SAMPLES || 60);

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--no-sandbox', '--enable-unsafe-swiftshader']
  });
  const errors = [];
  try {
    const page = await browser.newPage({viewport: {width: 1280, height: 720}});
    if (process.env.THREE_LOCAL) {
      await page.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js',
        route => route.fulfill({path: process.env.THREE_LOCAL, contentType: 'application/javascript'}));
    }
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(url);
    await page.locator('#start [data-start=begin]').click();
    if (process.env.PERF_PRESET) {
      await page.locator('#settingsBtn').click();
      await page.selectOption('#quality', process.env.PERF_PRESET);
      await page.getByRole('button', {name:'Закрыть', exact:true}).click();
    }
    await page.mouse.move(640, 350);
    await page.evaluate(() => new Promise(resolve => {
      let frames = 0;
      const warmup = () => ++frames >= 7 ? resolve() : requestAnimationFrame(warmup);
      requestAnimationFrame(warmup);
    }));
    if (process.env.PERF_SCREENSHOT) await page.screenshot({path: process.env.PERF_SCREENSHOT});
    const result = await page.evaluate(async count => {
      const samples = [];
      let previous;
      await new Promise(resolve => {
        function frame(time) {
          if (previous != null) samples.push(time - previous);
          previous = time;
          if (samples.length < count) requestAnimationFrame(frame);
          else resolve();
        }
        requestAnimationFrame(frame);
      });
      const mean = samples.reduce((a, b) => a + b) / count;
      samples.sort((a, b) => a - b);
      let activeObjects = 0;
      scene.traverseVisible(() => activeObjects++);
      const gl = renderer.getContext();
      const debug = gl.getExtension('WEBGL_debug_renderer_info');
      return {
        version: T.REVISION, count, device: debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL),
        viewport: [innerWidth, innerHeight], pixelRatio: renderer.getPixelRatio(),
        fps: 1000 / mean, averageMs: mean, p95: samples[Math.ceil(.95 * count) - 1],
        p99: samples[Math.ceil(.99 * count) - 1], activeObjects,
        render: {...renderer.info.render}, memory: {...renderer.info.memory},
        heapEstimateBytes: performance.memory?.usedJSHeapSize,
        navigation: performance.getEntriesByType('navigation').map(n => ({
          loadMs: n.loadEventEnd, htmlBytes: n.encodedBodySize
        })), resources: performance.getEntriesByType('resource').map(r => ({
          file: r.name, bytes: r.encodedBodySize
        }))
      };
    }, sampleCount);
    console.log(JSON.stringify({result, errors}, null, 2));
    if (errors.length) process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

main().catch(error => {console.error(error); process.exitCode = 1;});
