const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=process.env.SCREENSHOT_DIR;
const root=process.env.GAME_SERVER||'http://127.0.0.1:8769';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox','--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:960,height:600}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))errors.push(r.status()+' '+r.url());});
  await page.addInitScript(()=>requestAnimationFrame=()=>1);
  await page.goto(root+'/cursedtower.html');
  assert.equal(await page.evaluate(()=>guardModelReady),true);
  await page.evaluate(quality=>{
    preferences.quality=quality;
    applyGraphics();
  },process.env.TEST_QUALITY||'low');
  await page.locator('[data-start="guardroom"]').click();
  const advance=(expr,max=4000)=>page.evaluate(({expr,max})=>{
    const test=Function('return ('+expr+')');
    for(let i=0;i<max&&!test();i++){
      if(exploring){st.time+=1/60;updateDungeon(1/60);}
      else if(st.started)tickCombat(1/60);
    }
    scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);
    if(!test())throw Error(expr+' / '+JSON.stringify({room,heading,stage:guardAwakening?.stage,
      pre:guardAwakening?.pre, enemyClock,hp:enemy.hp,health:st.hp,finisher:finisher?.i,msg:$('msg').textContent}));
  },{expr,max});
  const step=count=>page.evaluate(count=>{
    for(let i=0;i<count&&st.started;i++)tickCombat(1/60);
  },count);
  const capture=async name=>{
    if(!path)return;
    await page.evaluate(()=>renderer.render(scene,camera));
    await page.screenshot({path:path+'/'+name+'.png'});
  };
  async function checkFootContact(staged,label) {
    const heights=await page.evaluate(staged=>{
      const rig=staged?rooms[15].guardRig:guardModel;
      rig.model?.updateMatrixWorld(true);
      rig.root?.updateMatrixWorld(true);
      return rig.legs.map(({footMesh})=>{
        let bottom=Infinity;
        footMesh.traverseVisible(mesh=>{
          if(!mesh.isMesh)return;
          const points=mesh.geometry.getAttribute('position');
          const world=mesh.matrixWorld.elements;
          for(let i=0;i<points.count;i++){
            const y=world[1]*points.getX(i)+world[5]*points.getY(i)+world[9]*points.getZ(i)+world[13];
            bottom=Math.min(bottom,y);
          }
        });
        return bottom;
      });
    },staged);
    assert.ok(heights.every(y=>Number.isFinite(y)&&y>=-.007),label+' penetrates the floor: '+heights);
    assert.ok(Math.min(...heights)<.018,label+' has neither foot in reach of the floor: '+heights);
  }
  await advance('room===15&&exploring&&camera.position.distanceTo(new T.Vector3(rooms[15].x,CFG.eye,rooms[15].z))<.01');
  assert.ok(await page.evaluate(()=>rooms[15].guardRig.clones.get(head).getObjectByName('Head_mesh')));
  await checkFootContact(true,'Seated pose');
  await capture('game-seated');
  const click=await page.evaluate(()=>{
    for(let y=250;y<520;y+=5)for(let x=390;x<750;x+=5){
      const operation=queryDungeon(x,y);
      if(operation?.label==='Половина эмблемы'||operation?.label==='Приблизиться к стражнику')return {x,y,label:operation.label};
    }
    return null;
  });
  assert.ok(click);
  await page.mouse.click(click.x,click.y);
  await advance("guardAwakening?.stage==='listen'");
  console.log('Triggered by',click.label);
  for(const stage of ['reach','look','rise','step','stand']){
    await advance("guardAwakening?.stage==='"+stage+"'&&guardAwakening.age>.4");
    if(stage==='rise'||stage==='step')await checkFootContact(true,stage);
    await capture('game-'+stage);
  }
  await advance('st.started&&!exploring');
  assert.ok(await page.evaluate(()=>enemy.root.visible&&armorParts.length===20));
  await checkFootContact(false,'Combat stance');
  await capture('game-fight');
  const guardFit=await page.evaluate(()=>{
    const saved=enemyClock;
    const bladeStart=new T.Vector3(),bladeEnd=new T.Vector3(),last=new T.Vector3();
    const tip=new T.Vector3(),motion=new T.Vector3(),wrist=new T.Vector3(),socket=new T.Vector3();
    const axis=new T.Quaternion(),handRotation=new T.Quaternion(),ray=new T.Raycaster(),targets=[];
    function collect(node){
      if(node===esw||node===right.hand||node.isSprite||eyes.includes(node))return;
      if(node.isMesh)targets.push(node);
      for(const child of node.children)collect(child);
    }
    collect(enemy.root);
    let positionError=0,rotationError=0,worstEdge=1,averaged=0;
    const crossings=[];
    for(let i=0;i<=372;i++){
      enemyClock=i/120;drawKnight(0,0,0,false);
      torso.rotation.x=knightLean;torso.rotation.y=knightTurn;
      enemy.root.updateMatrixWorld(true);
      positionError=Math.max(positionError,esw.getWorldPosition(socket).distanceTo(right.hand.getWorldPosition(wrist)));
      esw.getWorldQuaternion(axis);right.hand.getWorldQuaternion(handRotation);
      rotationError=Math.max(rotationError,axis.angleTo(handRotation));
      esw.localToWorld(tip.set(0,0,.61));
      if(enemyClock>=2.33&&enemyClock<=2.485){
        motion.copy(tip).sub(last).applyQuaternion(axis.invert());
        worstEdge=Math.min(worstEdge,Math.abs(motion.x)/Math.hypot(motion.x,motion.y));
        averaged++;
      }
      last.copy(tip);
      for(const edge of [-.034,-.017,0,.017,.034]){
        esw.localToWorld(bladeStart.set(edge,0,.122));
        esw.localToWorld(bladeEnd.set(edge*.07,0,.853));
        ray.far=bladeStart.distanceTo(bladeEnd);
        ray.set(bladeStart,bladeEnd.sub(bladeStart).normalize());
        const overlap=ray.intersectObjects(targets,false)[0];
        if(overlap)crossings.push([enemyClock,edge,overlap.object.name]);
      }
    }
    enemyClock=saved;drawKnight(0,0,0,false);
    torso.rotation.x=knightLean;torso.rotation.y=knightTurn;
    return {positionError,rotationError,worstEdge,averaged,crossings};
  });
  assert.equal(guardFit.positionError,0);
  assert.ok(guardFit.rotationError<.000001);
  assert.ok(guardFit.averaged>10&&guardFit.worstEdge>.90);
  assert.deepEqual(guardFit.crossings,[]);
  console.log('Guard fit',guardFit);
  await page.mouse.move(490,307);
  await page.mouse.down({button:'right'});
  await advance("$('msg').textContent.startsWith('БЛОК')");
  await page.mouse.up({button:'right'});
  await advance('enemyClock<.10&&!heavyEnemy');
  await advance('enemyClock>=2.27&&enemyClock<2.39');
  await page.mouse.down({button:'right'});
  await advance('guardStagger>0');
  await page.mouse.up({button:'right'});
  await capture('game-parry');
  for(let i=0;i<94&&!await page.evaluate(()=>!!finisher);i++){
    await page.mouse.click(482,300);
    await step(8);
  }
  assert.ok(await page.evaluate(()=>finisher&&armorParts.some(part=>part.off)));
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
  assert.ok(await page.evaluate(()=>left.shoulder.parent===scene&&right.shoulder.parent===scene&&head.parent===scene));
  await advance('enemy.dead>=2.4');
  await checkFootContact(false,'Fallen pose');
  await capture('game-death');
  await advance('exploring&&cleared.has(15)');
  assert.ok(await page.evaluate(()=>rooms[15].aftermath&&armorParts.every(a=>!a.off)));
  assert.deepEqual(errors,[]);
  console.log('Awakening, combat, block/parry, armor loss, three cut gestures, death, restored rig: passed.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
