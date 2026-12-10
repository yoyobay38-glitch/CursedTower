const assert = require('node:assert/strict');
const {chromium} = require('playwright');

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--no-sandbox', '--enable-unsafe-swiftshader']
  });
  try {
    const page = await browser.newPage({viewport:{width:1280,height:850}});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type()==='error' && !message.text().includes('404')) errors.push(message.text());
    });
    await page.goto((process.env.GAME_SERVER || 'http://127.0.0.1:8771') + '/guardian-lab.html');
    assert.equal(await page.evaluate(()=>guardianLabReady),true,'prepare the Guardian files first');
    const clips = page.locator('[data-clip]');
    assert.equal(await clips.count(),23);
    const hasNative=await page.evaluate(()=>Boolean(native));
    if (process.env.CHECK_NATIVE==='1') assert.ok(hasNative,'prepare the Native prefab ZIP first');

    await page.getByRole('button',{name:/A097_Left_Slash/}).click();
    await page.waitForFunction(()=>time>.1 && playing);
    await page.locator('#play').click();
    const pausedAt = await page.evaluate(()=>time);
    if (hasNative) {
      await page.locator('#model').selectOption('compareParts');
      await page.waitForFunction(()=>byId('labels').textContent.includes('Череп и кисти Unity'));
      assert.equal(await page.evaluate(()=>time),pausedAt);
      await page.locator('#model').selectOption('native');
      assert.equal(await page.evaluate(()=>time),pausedAt);
    }
    await page.locator('#model').selectOption('compare');
    await page.locator('#labels').waitFor({state:'visible'});
    assert.equal(await page.evaluate(()=>time),pausedAt);
    await page.locator('#model').selectOption('old');
    assert.equal(await page.evaluate(()=>active.name),'A097_Left_Slash');
    assert.equal(await page.evaluate(()=>time),pausedAt);
    await page.locator('#model').selectOption('variant');

    await page.locator('#next').click();
    assert.ok(Math.abs((await page.evaluate(()=>time))-pausedAt-1/30)<.00001);
    await page.locator('#previous').click();
    assert.ok(Math.abs((await page.evaluate(()=>time))-pausedAt)<.00001);
    await page.locator('#speed').selectOption('.1');
    await page.locator('#play').click();
    await page.waitForFunction(t=>time>t+.02,pausedAt);
    await page.locator('#play').click();
    await page.locator('#speed').selectOption('2');
    await page.locator('#loop').uncheck();
    await page.evaluate(()=>transportSeek(active.duration-.05));
    await page.locator('#play').click();
    await page.waitForFunction(()=>!playing && time===active.duration);
    await page.locator('#previous').click();
    assert.ok(await page.evaluate(()=>time<active.duration && original.action.time<active.duration));
    await page.locator('#loop').check();
    await page.evaluate(()=>transportSeek(active.duration-.03));
    await page.locator('#play').click();
    await page.waitForFunction(()=>playing && time<.6);
    await page.locator('#play').click();

    await page.locator('#phasePanel summary').click();
    assert.equal(await page.locator('#phases input').count(),8);
    const contact = page.getByRole('spinbutton',{name:'Возможный контакт (с)',exact:true});
    await contact.fill('0.800');
    await contact.press('Tab');
    assert.equal(await contact.inputValue(),'0.800');
    const downloadPromise = page.waitForEvent('download');
    await page.locator('#exportPhases').click();
    assert.equal((await downloadPromise).suggestedFilename(),'guardian-phases.json');
    await page.getByRole('button',{name:/A105_Triple_Combo_Attack/}).click();
    assert.equal(await page.locator('#phases input').count(),10);
    await page.locator('#play').click();

    await page.locator('#helmet').uncheck();
    await page.locator('#armor').uncheck();
    await page.locator('#sword').uncheck();
    await page.locator('#shield').uncheck();
    await page.locator('#clay').check();
    await page.locator('#bones').check();
    for (const view of ['head','side','back','front','grip']) await page.locator('[data-view='+view+']').click();
    assert.equal(await page.evaluate(()=>variant.meshes[0].node.material===variant.meshes[0].clay &&
      variant.clothing.value.x===1 && variant.clothing.value.y===1 &&
      !variant.sword.visible && !variant.shield.visible && variant.skeleton.visible),true);
    for (const id of ['armor','helmet','sword','shield']) await page.locator('#'+id).check();
    for (const id of ['clay','bones']) await page.locator('#'+id).uncheck();

    const result = await page.evaluate(()=>{
      let poses=0, worstDifference=0, worstJointLength=0, clipStartDrift=0;
      const pos=new T.Vector3(), other=new T.Vector3(), current=new T.Vector3(), qA=new T.Quaternion(),qB=new T.Quaternion();
      const names=['LeftLeg','RightLeg','LeftFoot','RightFoot','LeftForeArm','RightForeArm','LeftHand','RightHand'];
      const lengthOf=bone=>bone.getWorldPosition(pos).distanceTo(bone.parent.getWorldPosition(other));
      const expected=names.map(name=>lengthOf(original.bones.get(name)));
      const clipNames=[];
      for (const clip of menu) {
        const button=document.querySelector('[data-clip="'+clip.name+'"]');
        button.click();
        if (!playing || active!==clip || clip.animation.tracks.length!==75 ||
            Math.abs(clip.duration-clip.animation.duration)>.00001) throw Error(clip.name);
        setPlaying(false);
        clipNames.push(clip.name);
        for(let frame=0;frame<=Math.round(clip.duration*60);frame++) {
          seek(frame/60);
          poses++;
          for (const [name,bone] of original.bones) {
            bone.getWorldPosition(pos);
            bone.getWorldQuaternion(qA).normalize();
            for (const actor of animatedModels.slice(1)) {
              const equivalent=actor.bones.get(name);
              equivalent.getWorldPosition(other);
              equivalent.getWorldQuaternion(qB).normalize();
              worstDifference=Math.max(worstDifference,pos.distanceTo(other),qA.angleTo(qB));
            }
            if (!pos.toArray().every(Number.isFinite) || !Number.isFinite(worstDifference)) throw Error(clip.name+' / '+name);
          }
          for (const actor of animatedModels) {
            for (const [node,bone,anchor] of [[actor.sword,'RightHand',[2.6,13.4,.4]],[actor.shield,'LeftHand',[-3.1,12.6,.3]]]) {
              if (node.parent!==actor.bones.get(bone)) throw Error('Wrong equipment parent '+clip.name);
              node.getWorldPosition(current);
              node.parent.worldToLocal(current);
              clipStartDrift=Math.max(clipStartDrift,current.distanceTo(pos.fromArray(anchor)));
            }
          }
          names.forEach((name,i)=>{
            const distance=lengthOf(original.bones.get(name));
            worstJointLength=Math.max(worstJointLength,Math.abs(distance/expected[i]-1));
          });
        }
      }
      return {clipNames,poses,worstDifference,worstJointLength,clipStartDrift};
    });
    console.log(JSON.stringify(result,null,2));
    assert.ok(result.worstDifference < .00001, 'the variants must share a pose');
    assert.ok(result.worstJointLength < .015, 'limb length changed');
    assert.ok(result.clipStartDrift < .00001, 'attachment moved relative to the hand');
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.deepEqual(errors,[]);
  } finally {
    await browser.close();
  }
}

main().catch(error=>{console.error(error);process.exitCode=1;});
