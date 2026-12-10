const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const url=process.env.GAME_URL||'http://127.0.0.1:8776/CursedTower/cursedtower.html';

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox','--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:960,height:600}});
  const errors=new Set();
  const assets=new Map();
  page.on('pageerror',error=>errors.add(error.message));
  page.on('console',message=>{
   if(message.type()==='error')errors.add(`${message.text()} ${message.location().url}`);
  });
  page.on('requestfailed',request=>errors.add(`${request.failure().errorText} ${request.url()}`));
  page.on('response',response=>{
   if(response.status()>=400)errors.add(`${response.status()} ${response.url()}`);
   if(response.url().includes('/assets/models/guardian/'))assets.set(response.url(),response.status());
  });
  await page.addInitScript(()=>requestAnimationFrame=()=>1);
  await page.goto(url);
  assert.ok(await page.evaluate(async()=>Boolean(await guardianReady)));
  assert.equal(assets.size,4);
  for(const [asset,status] of assets){
   assert.ok(asset.startsWith(new URL('assets/models/guardian/',url).href),asset);
   assert.equal(status,200);
  }
  await page.locator('[data-start="guardroom"]').click();
  await page.mouse.move(480,300);
  const advance=(expression,frames=3500)=>page.evaluate(({expression,frames})=>{
   const check=Function('return ('+expression+')');
   for(let i=0;i<frames&&!check();i++){
    if(exploring)updateDungeon(1/60);else if(st.started)tickCombat(1/60);
    syncGuardianPresentation(1/60);
   }
   if(!check())throw Error(expression+' / '+JSON.stringify({room,stage:guardAwakening?.stage,enemyClock,health:st.hp,finisher:finisher?.i,clip:guardianPresentation.sampledClip,msg:$('msg').textContent}));
  },{expression,frames});
  const render=async name=>{
   const drawn=await page.evaluate(()=>{
    renderer.render(scene,camera);
    const gl=renderer.getContext();
    return [gl.isContextLost(),gl.getError(),renderer.info.render.triangles];
   });
   assert.deepEqual(drawn.slice(0,2),[false,0],name);
   assert.ok(drawn[2]>0,name);
   if(process.env.SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.SCREENSHOT_DIR,name+'.png')});
  };
  await advance('room===15&&exploring&&camera.position.distanceTo(new T.Vector3(rooms[15].x,CFG.eye,rooms[15].z))<.01');
  await render('seated');
  const target=await page.evaluate(()=>{
   for(let y=230;y<510;y+=5)for(let x=390;x<740;x+=5){
    const operation=queryDungeon(x,y);
    if(operation?.label==='Приблизиться к стражнику'||operation?.label==='Половина эмблемы')return {x,y,label:operation.label};
   }
   return null;
  });
  assert.ok(target,'The staged guardian can be selected with the normal cursor');
  await page.mouse.click(target.x,target.y);
  await advance("guardAwakening?.stage==='listen'");
  console.log('Awakening triggered by',target.label);
  for(const stage of ['reach','look','rise','step','stand']){
   await advance("guardAwakening?.stage==='"+stage+"'&&guardAwakening.age>.4");
   await render(stage);
  }
  await advance('st.started&&!guardAwakening&&guardianPresentation.sampledClip===\'A000_Idle\'');
  assert.ok(await page.evaluate(()=>guardianPresentation.model.visible&&guardianPresentation.skin.isSkinnedMesh));
  await render('combat');

  // Sample the supplied bank on the same live rig, including poses that a single
  // encounter need not cycle through. The real input path is exercised below.
  const names=await page.evaluate(()=>{
   const guard=guardianPresentation;
   const movement=[];
   const localSword=guard.sword.position.clone(),localShield=guard.shield.position.clone();
   for(const [name,clip] of guard.clips){
    const snapshots=[];
    for(const fraction of [.1,.35,.60,.85]){
     guard.poseClip(name,clip.duration*fraction);
     guard.model.updateMatrixWorld(true);
     snapshots.push([...guard.bones.values()].map(bone=>bone.quaternion.toArray().map(n=>n.toFixed(5)).join(',')).join('|'));
     if(guard.sword.parent!==guard.swordMount||guard.swordMount.parent!==guard.bones.get('RightHand')||guard.shield.parent!==guard.bones.get('LeftHand'))throw Error('Grip socket '+name);
     if(!guard.sword.position.equals(localSword)||!guard.shield.position.equals(localShield))throw Error('Grip shift '+name);
     renderer.render(scene,camera);
    }
    if(new Set(snapshots).size<2)throw Error('Static animation '+name);
    movement.push(name);
   }
   guard.resetPose();syncGuardianPresentation(1/60);
   return movement;
  });
  assert.equal(names.length,23);
  console.log(`All ${names.length} imported clips moved the game rig. Both weapon sockets stayed attached.`);

  await page.mouse.move(480,300);
  await page.mouse.down({button:'right'});
  await advance("$('msg').textContent.startsWith('БЛОК')");
  await page.mouse.up({button:'right'});
  await advance("guardianPresentation.sampledClip==='A138_Block1'");
  await render('block');
  await advance('enemyClock<.10&&!heavyEnemy');
  await advance('enemyClock>=2.30&&enemyClock<2.39');
  await page.mouse.down({button:'right'});
  await advance('guardStagger>0');
  await page.mouse.up({button:'right'});
  await advance("guardianPresentation.sampledClip==='A147_Sword_Parry'");
  await render('parry');
  // Put the existing AI in its heavy cycle without waiting for the random roll.
  await page.evaluate(()=>{guardStagger=0;enemyClock=0;heavyEnemy=true;syncGuardianPresentation(1/60);});
  await advance('enemyClock>=2.32');
  assert.ok(await page.evaluate(()=>['A242_Charged_Slash','A221_Charged_Upward_Slash','A220_Shield_Push_Left'].includes(guardianPresentation.sampledClip)));
  await render('heavy');
  await page.mouse.down({button:'right'});
  await advance('enemyClock>=2.40');
  await page.mouse.up({button:'right'});

  for(let i=0;i<97&&!await page.evaluate(()=>Boolean(finisher));i++){
   await page.mouse.click(482,300);
   await page.evaluate(()=>{
    for(let i=0;i<8;i++){
     tickCombat(1/60);
     syncGuardianPresentation(1/60);
    }
   });
  }
  assert.ok(await page.evaluate(()=>finisher&&armorParts.some(part=>part.off)&&guardianPresentation.detached.size>0));
  for(let i=0;i<3;i++){
   await advance('finisher?.i==='+i+'&&!finisher.strike');
   const points=await page.evaluate(()=>{
    const line=$('finishLine').getAttribute('d').match(/-?\d+(?:\.\d+)?/g).map(Number);
    return [[line[0]*innerWidth/1000,line[1]*innerHeight/600],[line[2]*innerWidth/1000,line[3]*innerHeight/600]];
   });
   await page.mouse.move(...points[0]);
   await page.mouse.down();
   await page.mouse.move(...points[1],{steps:5});
   await page.mouse.up();
   await advance('!finisher||finisher.i>'+i);
  }
  assert.deepEqual(await page.evaluate(()=>Array.from(guardianPresentation.cutHidden)),[0,1,1,1]);
  await advance('enemy.dead>=2.4');
  await render('defeated');
  await advance('exploring&&cleared.has(15)');
  assert.ok(await page.evaluate(()=>rooms[15].aftermath&&armorParts.every(part=>!part.off)&&guardianPresentation.detached.size===0));
  await render('aftermath');
  assert.deepEqual([...errors],[]);
  console.log('Awakening, combat, block, parry, heavy attack, armor loss, all three finishers, aftermath, HTTP and WebGL passed.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
