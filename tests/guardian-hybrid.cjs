const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const base = process.env.GAME_SERVER || 'http://127.0.0.1:8781';

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--no-sandbox', '--enable-unsafe-swiftshader']
  });
  try {
    const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
    const errors = new Set();
    page.on('pageerror', error => errors.add(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.add(message.text()); });
    page.on('requestfailed', request => errors.add(request.failure().errorText + ' ' + request.url()));
    page.on('response', response => {
      if (response.status() >= 400) errors.add(response.status() + ' ' + response.url());
      assert.doesNotMatch(response.url(), /guard-motions|GLTFLoader|guardian-render/);
    });
    await page.goto(base + '/guardian-hybrid-lab.html');
    await page.locator('#motion:enabled').waitFor();
    await page.selectOption('#motion', 'attack');
    await page.locator('#time').evaluate(input => {
      input.value = 2.4;
      input.dispatchEvent(new Event('input'));
    });
    const snapshots = [];
    for (const frame of page.frames().slice(1)) {
      await frame.waitForFunction(() => document.body.dataset.pose === 'attack:body:2.4');
      snapshots.push(await frame.evaluate(() => {
        const joints = [hips, torso, head, right.shoulder, left.shoulder, right.elbow, left.elbow, esw,
          ...knightLegs.flatMap(({ leg, knee, foot }) => [leg, knee, foot])];
        return {
          pose: joints.map(joint => joint.matrixWorld.toArray()),
          armor: armorParts.map(({ obj }) => obj.children.map(mesh => [mesh.matrixWorld.toArray(), mesh.geometry.attributes.position.count])),
          anatomy: ['skull', 'right', 'left'].map(name => Boolean(enemy.root.getObjectByName('Guardian ' + name))),
          webgl: renderer.getContext().getError()
        };
      }));
    }
    assert.equal(snapshots.length, 2);
    assert.deepEqual(snapshots[0].pose, snapshots[1].pose);
    assert.deepEqual(snapshots[0].armor, snapshots[1].armor);
    assert.deepEqual(snapshots.map(model => model.anatomy), [[false, false, false], [true, true, true]]);
    assert.deepEqual(snapshots.map(model => model.webgl), [0, 0]);
    console.log('Same legacy attack pose, body proportions and armor mounts in both viewports.');

    await page.addInitScript(() => { requestAnimationFrame = () => 1; });
    await page.goto(base + '/cursedtower.html');
    await page.locator('[data-start="guardroom"]').click();
    await page.mouse.move(480, 300);
    const advance = (expression, frames = 3500) => page.evaluate(({ expression, frames }) => {
      const check = Function('return (' + expression + ')');
      for (let i = 0; i < frames && !check(); i++) {
        if (exploring) updateDungeon(1 / 60);
        else if (st.started) tickCombat(1 / 60);
      }
      if (!check()) throw Error(expression + ' / ' + JSON.stringify({ room, stage: guardAwakening?.stage,
        enemyClock, health: st.hp, finisher: finisher?.i, msg: $('msg').textContent }));
    }, { expression, frames });
    const render = async () => {
      assert.deepEqual(await page.evaluate(() => {
        renderer.render(scene, camera);
        return [renderer.getContext().getError(), renderer.getContext().isContextLost()];
      }), [0, false]);
    };
    await advance('room===15&&exploring&&!travel&&camera.position.distanceTo(new T.Vector3(rooms[15].x,CFG.eye,rooms[15].z))<.01');
    const target = await page.evaluate(() => {
      renderer.render(scene, camera);
      for (let y = 230; y < 510; y += 5) for (let x = 390; x < 740; x += 5) {
        const label = queryDungeon(x, y)?.label;
        if (label === 'Приблизиться к стражнику' || label === 'Половина эмблемы') return { x, y };
      }
      return null;
    });
    assert.ok(target);
    await page.mouse.click(target.x, target.y);
    for (const stage of ['reach', 'look', 'rise', 'step', 'stand']) {
      await advance(`guardAwakening?.stage==='${stage}'&&guardAwakening.age>.4`);
      await render();
    }
    await advance('st.started&&!guardAwakening');
    assert.ok(await page.evaluate(() => {
      const skull = enemy.root.getObjectByName('Guardian skull');
      const rightHand = enemy.root.getObjectByName('Guardian right');
      const leftHand = enemy.root.getObjectByName('Guardian left');
      const stagedHand = rooms[15].guardRig.model.getObjectByName('Guardian right');
      return skull.parent === head && rightHand.parent === right.elbow && leftHand.parent === left.elbow &&
        esw.parent === right.elbow && stagedHand.geometry !== rightHand.geometry;
    }));
    await page.mouse.move(480, 300);
    await page.mouse.down({ button: 'right' });
    await advance("$('msg').textContent.startsWith('БЛОК')");
    await page.mouse.up({ button: 'right' });
    await advance('enemyClock<.10');
    await page.evaluate(() => { heavyEnemy = false; });
    await advance('enemyClock>=2.30&&enemyClock<2.39');
    await page.mouse.down({ button: 'right' });
    await advance('guardStagger>0');
    await page.mouse.up({ button: 'right' });
    await render();
    const healthBeforeHeavy = await page.evaluate(() => {
      guardStagger = 0; enemyClock = 0; heavyEnemy = true;
      return st.hp;
    });
    await advance('enemyClock>=2.40');
    assert.equal(await page.evaluate(() => st.hp), healthBeforeHeavy - 22);
    for (let i = 0; i < 97 && !await page.evaluate(() => Boolean(finisher)); i++) {
      await page.mouse.click(482, 300);
      await page.evaluate(() => { for (let frame = 0; frame < 8; frame++) tickCombat(1 / 60); });
    }
    assert.ok(await page.evaluate(() => finisher && armorParts.some(part => part.off) && fallen.some(part => part.armor)));
    for (let i = 0; i < 3; i++) {
      await advance('finisher?.i===' + i + '&&!finisher.strike');
      const points = await page.evaluate(() => {
        const [x0, y0, x1, y1] = $('finishLine').getAttribute('d').match(/-?\d+(?:\.\d+)?/g).map(Number);
        return [[x0 * innerWidth / 1000, y0 * innerHeight / 600], [x1 * innerWidth / 1000, y1 * innerHeight / 600]];
      });
      await page.mouse.move(...points[0]);
      await page.mouse.down();
      await page.mouse.move(...points[1], { steps: 5 });
      await page.mouse.up();
      await advance('!finisher||finisher.i>' + i);
      await render();
    }
    await advance('exploring&&cleared.has(15)');
    assert.ok(await page.evaluate(() => rooms[15].aftermath && armorParts.every(part => !part.off)));
    await render();
    assert.deepEqual([...errors], []);
    console.log('Awakening, adaptation to both wrists, block, parry, 22 heavy damage, armor detachment and finishers passed. No JS, network or WebGL errors.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
