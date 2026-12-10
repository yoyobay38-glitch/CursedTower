const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const url = process.env.GAME_URL || 'http://127.0.0.1:8765/cursedtower.html';
const stepped=process.env.TEST_STEPPED==='1';
const waitOptions = {timeout: 90000};
const screenshotDir = process.env.SCREENSHOT_DIR;
const width = +(process.env.TEST_WIDTH || 800), height = +(process.env.TEST_HEIGHT || 450);

async function screenshot(page, name) {
  if (screenshotDir && stepped) await page.evaluate(()=>renderer.render(scene,camera));
  if (screenshotDir) await page.screenshot({path: screenshotDir + '/' + name + '.png'});
  if (process.env.ROUTE_METRICS === '1') {
    const metrics = await page.evaluate(() => {
      const gl = renderer.getContext();
      return {drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
        geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures,
        resolution: [gl.drawingBufferWidth, gl.drawingBufferHeight]};
    });
    console.log('Render', name, JSON.stringify(metrics));
  }
}

function updateFrames(count){
  for(let i=0;i<count;i++){
    if(exploring){
      st.time+=1/60;
      if(st.stamT>0)st.stamT-=1/60;
      else st.stam=Math.min(ringEquipped?110:100,st.stam+CFG.stamina.regen/60);
      updatePlayerHud(1/60);updateDungeon(1/60);
    }
    else if(st.started)tickCombat(1/60);
  }
  scene.updateMatrixWorld(true);
  camera.updateMatrixWorld(true);
}

async function until(page, expression, args) {
  if(!stepped)return page.waitForFunction(expression,args,waitOptions);
  return page.evaluate(({source,args,update})=>{
    const check=Function('return ('+source+')')(),run=Function('return ('+update+')')();
    for(let i=0;i<3200&&!check(args);i++)run(1);
    if(!check(args))throw Error(source+' / '+JSON.stringify([room,heading,guardAwakening?.stage,ratBattle?.stage,enemyClock,st.hp,$('msg').textContent]));
  },{source:expression.toString(),args,update:updateFrames.toString()});
}

async function pause(page,ms){
  if(stepped)await page.evaluate(({ms,source})=>Function('return ('+source+')')()(Math.ceil(ms*.06)),
    {ms,source:updateFrames.toString()});
  else await page.waitForTimeout(ms);
}

async function aim(page, heading) {
  // Cardinal camera turns use the actual keyboard controls.
  const current = await page.evaluate(() => heading);
  const delta = Math.atan2(Math.sin(heading - current), Math.cos(heading - current));
  const turns = Math.round(delta / (Math.PI / 2));
  if (!turns && Math.abs(delta) > .005) {
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowRight');
  }
  for (let i = 0; i < Math.abs(turns); i++) {
    await page.keyboard.press(turns > 0 ? 'ArrowLeft' : 'ArrowRight');
  }
  await until(page, angle => Math.abs(Math.sin(camera.rotation.y - angle)) < .015 &&
    Math.cos(camera.rotation.y - angle) > .99 && turnTarget === null, heading);
}

async function clickModel(page, type, value, attempts = 0) {
  const point = await page.evaluate(({type, value}) => {
    const objects = type === 'gate' ? [gates.find(d => d.i === value)?.gate] :
      type === 'chest' ? [chestGroup] : interactables
        .filter(it => it.room === room && it.obj.visible && it.label.includes(value)).map(it => it.obj);
    if (!objects[0]) throw Error('Object not found: ' + value);
    const points = [];
    for (const object of objects) object.traverse(mesh => {
      if (!mesh.isMesh || !mesh.visible) return;
      mesh.geometry.computeBoundingBox();
      points.push(mesh.geometry.boundingBox.getCenter(new T.Vector3()).applyMatrix4(mesh.matrixWorld));
    });
    const projectedPoints=points.map(pos=>pos.project(camera));
    projectedPoints.sort((a,b)=>a.x*a.x+a.y*a.y-b.x*b.x-b.y*b.y);
    for (const projected of projectedPoints) {
      const centerX=Math.round((1+projected.x)*innerWidth/2);
      const centerY=Math.round((1-projected.y)*innerHeight/2);
      if(projected.z<=0||projected.z>=1)continue;
      for(const [dx,dy] of [[0,0],[4,0],[-4,0],[0,4],[0,-4],[8,0],[-8,0],[0,8],[0,-8]]){
        const x=centerX+dx,y=centerY+dy;
        if(x<10||y<10||x>=innerWidth-10||y>=innerHeight-10)continue;
        if(document.elementFromPoint(x,y)!==renderer.domElement)continue;
        const selected=queryDungeon(x,y);
        if(selected&&(type==='gate'?selected.label==='Решётка':
          type==='chest'?selected.label==='Открыть сундук':selected.label.includes(value)))return {x,y};
      }
    }
    return null;
  }, {type, value});
  if (!point && attempts < 2) {
    await page.mouse.move(attempts===0?width-2:2,height*.47);
    await pause(page,attempts===0?275:550);
    await page.mouse.move(width/2,height*.47);
    return clickModel(page,type,value,attempts+1);
  }
  assert.ok(point, 'Visible target ' + type + ' ' + value);
  const intercept = await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.tagName,point);
  assert.equal(intercept,'CANVAS','Target is obscured by UI at '+JSON.stringify(point));
  await page.mouse.click(point.x, point.y);
  console.log('Interacted',type,value??'');
  await page.mouse.move(width/2, height*.28);
}

async function open(page, id) {
  await clickModel(page, 'gate', id);
  await until(page, id => gatePassable(gates.find(d => d.i === id)), id);
}

async function go(page, dest, direction, {startsFight = false} = {}) {
  await aim(page, direction);
  while (await page.evaluate(() => pitchTarget < -.1)) await page.keyboard.press('ArrowUp');
  await until(page, () => Math.abs(lookPitch) < .1);
  const target = await page.evaluate(({x,y,dest}) => {
    const expected=rooms[dest].name;
    for(const dy of [0, -20, 20, -45, 45, 80, 120]) {
      for(const dx of [0, -20, 20, -45, 45]) {
        if (document.elementFromPoint(x+dx,y+dy)!==renderer.domElement) continue;
        if(queryDungeon(x+dx,y+dy)?.label===expected)return {x:x+dx,y:y+dy};
      }
    }
    const label=queryDungeon(x,y)?.label;
    const hit=queryHits.find(h=>visibleHit(h.object));
    return {heading,label,position:camera.position.toArray(),pitch:camera.rotation.x,
      first:hit&&[hit.point.toArray(),hit.object.parent?.position.toArray(),hit.object.type]};
  },{x:width/2,y:Math.round(height*.493),dest});
  console.log('Moving',dest,target);
  assert.ok(target.x,'Visible route to '+dest);
  await page.mouse.click(target.x, target.y);
  await until(page, id => room === id && !travel, dest);
  if (!startsFight) await until(page, () => exploring && !guardAwakening && !ratBattle);
  console.log('Room ' + dest);
}

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--no-sandbox', '--enable-unsafe-swiftshader']
  });
  const errors = [];
  try {
    const page = await browser.newPage({viewport: {width, height},
      deviceScaleFactor: +(process.env.TEST_DPR || 1)});
    page.on('pageerror', e => {console.error(e.message);errors.push(e.message);});
    page.on('response', r => {if (r.status() >= 400 && !r.url().endsWith('/favicon.ico')) errors.push(r.status() + ' ' + r.url());});
    page.on('requestfailed', r => errors.push(r.url() + ' ' + r.failure()?.errorText));
    if(stepped)await page.addInitScript(()=>requestAnimationFrame=()=>1);
    await page.goto(url);
    console.log('Loaded');
    await page.locator('#start [data-start=begin]').click();
    console.log('Started');
    await page.locator('#settingsBtn').click();
    console.log('Settings opened');
    await page.selectOption('#quality', 'low');
    await page.selectOption('#frameLimit', '30');
    await page.getByRole('button', {name: 'Закрыть', exact: true}).click();
    console.log('Settings tested');
    await page.keyboard.press('F3');
    if(stepped)await page.evaluate(()=>drawDungeonFrame(performance.now()+5000));
    await until(page, () => !diagnostics.hidden && diagnostics.textContent.includes('Низкие'));
    await page.keyboard.press('F3');
    await screenshot(page, '055-reception');
    await aim(page,Math.PI);
    await clickModel(page,'item','Читать журнал дежурного');
    assert.match(await page.locator('#storyDialog p').textContent(),/Прошло шесть часов\. Никто не вернулся/);
    await page.getByRole('button',{name:'Закрыть',exact:true}).click();
    await aim(page,0);
    await page.mouse.click(width/2, height*.493);
    await until(page, () => $('msg').textContent === 'Нужен ключ');
    assert.equal(await page.evaluate(() => room), 0);
    await aim(page, -Math.PI / 2);
    await clickModel(page, 'item', 'Ключ от коридора');
    await until(page, () => corridorKey);
    console.log('Corridor key acquired');
    await page.keyboard.press('KeyI');
    await page.getByRole('button', {name: 'Ключи', exact: true}).click();
    await until(page, () => $('bagSlots').textContent.includes('Ключ'));
    const prevHeading = await page.evaluate(() => heading);
    await page.keyboard.press('ArrowLeft');
    assert.equal(await page.evaluate(() => heading), prevHeading);
    await page.keyboard.press('KeyI');
    await aim(page, Math.PI / 2);
    await clickModel(page, 'item', 'Разбить бочку');
    await until(page, () => resources === 1 && rubble.length > 0);
    while (await page.evaluate(() => pitchTarget < -.1)) await page.keyboard.press('ArrowUp');
    await aim(page, 0);
    await open(page, 1);
    await go(page, 1, 0);
    await go(page, 2, Math.PI / 2);
    await screenshot(page, '055-corridor');
    await aim(page, 0);
    await open(page, 7);
    await go(page, 7, 0);
    await screenshot(page, '055-prisoner');
    await clickModel(page, 'item', 'Поговорить');
    await page.getByRole('button', {name: 'Кто охраняет лифт?', exact: true}).click();
    for(const text of ['Там, у лифта, остался один из стражников...', 'Я видел, как он умер.', 'Но иногда я всё ещё слышу его шаги.']){
      assert.equal(await page.locator('#storyDialog p').textContent(),text);
      await page.getByRole('button',{name:'Продолжить',exact:true}).click();
    }
    await page.getByRole('button', {name: 'Понятно', exact: true}).click();
    await aim(page,-Math.PI/2);
    for(let i=0;i<3;i++){
      await clickModel(page,'item','Пнуть расшатанный камень');
      await until(page,()=>kickWall===0);
    }
    await clickModel(page,'item','Эмблема лифта');
    assert.equal(await page.evaluate(()=>emblemFound),true);
    await go(page, 2, Math.PI);
    if (process.env.TEST_FINISH_TIMEOUT !== '1') {
      await go(page, 11, Math.PI, {startsFight:true});
      await until(page, () => !!ratBattle);
      await page.waitForFunction(()=>hitAudio?.state==='running'&&!!swingBuffer&&!!blockBuffer,null,{...waitOptions,polling:100});
      await until(page, () => ratBattle?.stage === 'teachBlock');
      await screenshot(page, '109-rat-block');
      await page.mouse.click(width/2, height*.535, {button:'right'});
      await until(page, () => ratBattle?.stage === 'teachAttack');
      await screenshot(page, '109-rat-counter');
      await page.mouse.click(width/2, height*.535);
      await until(page, () => cleared.has(11) && exploring && !travel);
      assert.equal(await page.evaluate(() => room), 11);
      assert.equal(await page.evaluate(() => runXP), 15);
      await aim(page, Math.PI / 2);
      await clickModel(page, 'chest');
      await until(page, () => looted && potions === 1);
      await page.mouse.click(width * .59, height * .8, {clickCount: 2});
      assert.equal(await page.evaluate(() => potions), 1);
      await aim(page,-Math.PI/2);
      for(let i=1;i<=3;i++){
        await clickModel(page,'item','Пнуть повреждённую стену');
        await until(page,n=>secretHits===n&&kickWall===0,i);
      }
      await clickModel(page,'item','Старинное кольцо');
      await page.keyboard.press('KeyI');
      await page.getByRole('button',{name:'Экипировка',exact:true}).click();
      await page.locator('#item-ring').click();
      await until(page,()=>ringEquipped&&st.stam>100);
      await page.keyboard.press('KeyI');
      const injured=await page.evaluate(()=>{damagePlayer(12);return st.hp;});
      await page.keyboard.press('KeyQ');
      await until(page,hp=>potions===0&&st.hp>hp,injured);
      await go(page, 2, 0);
    }
    for (let id = 3; id <= 5; id++) {
      await go(page, id, Math.PI / 2);
      for (const direction of [0, Math.PI]) {
        await aim(page, direction);
        await page.mouse.click(width/2, height*.493);
        await until(page, () => $('msg').textContent.includes('Нужна отмычка'));
        assert.equal(await page.evaluate(() => room), id);
      }
    }
    await go(page, 6, Math.PI / 2);
    await go(page,15,0);
    await pause(page,900);
    assert.ok(await page.evaluate(()=>exploring&&!guardAwakening&&!st.started&&rooms[15].guardRig.model.visible));
    await screenshot(page,'125-seated-guard');
    await clickModel(page,'gate',16);
    await until(page,()=>guardAwakening?.stage==='listen');
    for(const phase of ['reach','look','rise','step','stand'])await until(page,p=>guardAwakening?.stage===p,phase);
    await until(page, () => st.started && !exploring && !guardAwakening);
    if (process.env.TEST_DEATH === '1') {
      await until(page,()=>st.hp===0);
      await page.locator('#start').waitFor({state:'visible', timeout:180000});
      await page.locator('#start [data-start=begin]').click();
      await until(page, () => exploring && room === 0 && st.hp === 100 && !corridorKey);
      await aim(page,-Math.PI/2);
      await clickModel(page,'item','Ключ от коридора');
      await until(page,()=>corridorKey);
      await aim(page,0);
      await open(page,1);
      await go(page,1,0);
      assert.deepEqual(errors, []);
      console.log('Death and restart through the reception gate passed.');
      return;
    }
    await screenshot(page, '055-skeleton');
    await page.mouse.move(width/2, height*.535);
    await page.mouse.down({button:'right'});
    await until(page, () => $('msg').textContent.startsWith('БЛОК'));
    await page.mouse.up({button:'right'});
    await until(page,()=>enemyClock<.10&&!heavyEnemy);
    await until(page,()=>enemyClock>=2.28&&enemyClock<2.39);
    assert.equal(await page.evaluate(()=>guardLesson),null);
    await page.mouse.down({button:'right'});
    await until(page,()=>guardStagger>0);
    await page.mouse.up({button:'right'});
    assert.match(await page.locator('#msg').textContent(),/ПАРИРОВАНИЕ/);
    assert.equal(await page.evaluate(()=>guarding),false);
    for (let i = 0; i < 85 && await page.evaluate(() => !finisher && st.started); i++) {
      await page.mouse.click(width/2, height*.535);
      await pause(page,130);
    }
    await until(page, () => !!finisher);
    assert.ok(await page.evaluate(() => armorParts.some(part => part.off)));
    await screenshot(page, '055-finisher');
    for (let i = 0; i < 3; i++) {
      await until(page, i => finisher?.i === i && !finisher.strike, i);
      console.log('Finisher step', i + 1);
      if (i === 1 && process.env.TEST_FINISH_TIMEOUT === '1') {
        const detached = await page.evaluate(() => ({
          arm: left.shoulder.parent !== torso, armor: armorParts.filter(item => item.off).length
        }));
        assert.ok(detached.arm && detached.armor > 0);
        await until(page, () => !finisher && $('msg').textContent === 'Добивание сорвано');
        const result = await page.evaluate(() => ({
          arm: left.shoulder.parent !== torso, armor: armorParts.filter(item => item.off).length
        }));
        assert.deepEqual(result, detached);
        assert.deepEqual(errors, []);
        console.log('Finisher timeout preserves damage.');
        return;
      }
      const points = await page.evaluate(() => {
        const line = $('finishLine');
        const match = line.getAttribute('d').match(/-?\d+(?:\.\d+)?/g).map(Number);
        return [[match[0] * innerWidth / 1000, match[1] * innerHeight / 600],
          [match[2] * innerWidth / 1000, match[3] * innerHeight / 600]];
      });
      await page.mouse.move(...points[0]);
      await page.mouse.down();
      await page.mouse.move(...points[1], {steps: 4});
      await page.mouse.up();
      const cut = await page.evaluate(() => ({
        index: finisher?.i, strike: !!finisher?.strike, left: finisher?.left,
        stage: $('finishUI').style.display, message: $('msg').textContent
      }));
      assert.ok(cut.strike || cut.index > i, 'Gesture rejected ' + JSON.stringify(cut));
    }
    await until(page, () => cleared.has(15) && exploring);
    assert.ok(await page.evaluate(() => rooms[15].aftermath.children.length > 1));
    await aim(page, 0);
    await open(page, 16);
    await go(page, 16, 0);
    await clickModel(page,'item','Рычаг лифта');
    assert.equal(await page.evaluate(()=>descending),0);
    await clickModel(page,'item','Гнездо эмблемы');
    assert.equal(await page.evaluate(()=>emblemInserted),true);
    while(!await page.evaluate(()=>emblemSolved)){
      await page.getByRole('button',{name:'Повернуть на 90°',exact:true}).click();
    }
    await clickModel(page,'item','Рычаг лифта');
    await until(page,()=>descending===5);
    await page.getByRole('heading', {name: 'Этаж −2', exact: true}).waitFor(waitOptions);
    await screenshot(page, '055-lift');
    await page.getByRole('button', {name: 'Вернуться', exact: true}).click();
    await page.setViewportSize({width: 390, height: 844});
    await screenshot(page, '055-mobile');
    assert.deepEqual(errors, []);
    console.log('First-floor route passed.');
  } finally {
    await browser.close();
  }
}
main().catch(error => {console.error(error); process.exitCode = 1;});
