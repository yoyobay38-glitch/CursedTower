'use strict';

let ratBattle = null;
let runXP = 0;
let guardRaisedAt = -Infinity;
const ratBlade = new THREE.Vector3();

function beginRat() {
  loadSwing();
  loadBlock();
  const r = rooms[room];
  const model = r.ratModel;
  const config = enemyTypes.rat;
  const home = model.position.clone();
  const homeScale = model.scale.clone();
  const worldScale = model.getWorldScale(new THREE.Vector3());
  scene.add(model);
  model.scale.copy(worldScale);
  model.rotation.y = 0;
  ratBattle = {model, home, homeScale, worldScale, tail: r.ratTail, config, hp: config.hp,
    age: 0, stage: 'idle', flash: 0, entryHeading: heading, scare: .30, drift: 0};

  exploring = false;
  toolsPanel.style.display = 'none';
  $('bagPanel').style.display = 'none';
  st.started = true;
  st.trk = null;
  st.cur = {...POSE.idle, v: new THREE.Vector3()};
  view.visible = true;
  heading = 0;
  dungeon.rotation.y = Math.PI;
  dungeon.position.set(r.x, 0, r.z);
  model.position.set(0,.2,-.89);
  markers.clear();
  $('explore').style.display = 'none';
  $('en').style.display = 'block';
  $('eh').style.width = '100%';
  camera.position.set(0, CFG.eye, .9);
  camera.rotation.set(-.42, 0, 0, 'YXZ');
  $('enemyName').textContent = config.name;
  document.body.classList.add('in-combat');
  say(config.name);
  model.position.set(0,.64,-.78);
  ratStage('teachBlock');
  say('Нажми ПКМ, чтобы блокировать удар',Infinity);
}

function tickRat(dt) {
  const battle = ratBattle;
  const {config, model} = battle;
  if(battle.stage==='teachBlock'||battle.stage==='teachAttack'){
    battle.drift+=dt;
    if(battle.stage==='teachBlock'){const t=1-Math.exp(-battle.drift*.65);model.position.set(0,.64+.12*t,-.78+.22*t);model.rotation.x=-.10*t;}
    else {model.position.y=.2+.012*Math.sin(battle.drift*6);battle.tail.rotation.z=.12*Math.sin(battle.drift*8);}
    return;
  }
  if(battle.stage==='teachImpact'){
    battle.age+=dt;
    const t=cl(battle.age/.24,0,1);
    model.position.lerpVectors(battle.impactStart,new THREE.Vector3(0,.82,-.12),t);
    if(t>=1){playBlock();blockShake=.19;burst(model.position.clone(),12,ratUp);ratStage('teachRecoil');}
    return;
  }
  if(battle.stage==='teachRecoil'){
    battle.age+=dt;
    const t=E.outSine(cl(battle.age/.48,0,1));
    model.position.set(0,.82-.62*t,-.12-.77*t);model.rotation.x=-.1*(1-t);
    if(battle.age>=.48){guardHeld=guarding=false;guardMove(POSE.idle);ratStage('teachAttack');say('Нажми ЛКМ, чтобы атаковать',Infinity);}
    return;
  }
  if(battle.stage==='teachStrike'){
    const k=battle.teachTrack;
    if(k.t>=k.segs[1].t1||st.trk!==k){
      battle.deathStart=model.position.clone();battle.hp=0;$('eh').style.width='0%';dungeonSound('impact');burst(model.position.clone(),8,ratUp);ratStage('dead');
    }
    return;
  }
  battle.age += dt;
  battle.flash = Math.max(0, battle.flash - dt * 5);
  const u = battle.age;
  const phase = battle.stage;

  let z = -.89;
  let y = .2 + Math.sin(u * 7) * .014;
  let roll = 0;
  let x = Math.sin(u * 3) * .082;
  if (phase === 'windup') {
    y -= .06 * cl(u / config.windup, 0, 1);
    z -= .11 * cl(u / config.windup, 0, 1);
    x = 0;
  } else if (phase === 'leap') {
    const t = cl(u / config.leap, 0, 1);
    y += .72 * Math.sin(Math.PI * t);
    z = -1 + 1.25 * t;
    x = 0;
  } else if (phase === 'recover') {
    z += 1.14 * (1 - E.outSine(cl(u / .55, 0, 1)));
  } else if (phase === 'stunned') {
    z += .3;
    roll = Math.sin(u * 24) * .21;
  } else if (phase === 'dead') {
    y = .2-.06*E.out3(cl(u/.48,0,1));
    if(battle.deathStart)z=battle.deathStart.z;
    roll = E.out3(cl(u / .48, 0, 1)) * 1.46;
    x = 0;
  }
  model.position.set(x, y, z);
  model.rotation.z = roll + battle.flash * .17;
  model.scale.y = battle.worldScale.y * (1 + (phase === 'dead' ? 0 : .055 * Math.sin(u * 8)));
  battle.tail.rotation.z = phase === 'dead' ? 0 : Math.sin(u * 13) * .32;

  if (phase === 'idle' && u >= .75 || phase === 'recover' && u >= config.recovery ||
      phase === 'stunned' && u >= .68) {
    ratStage('windup');
    dungeonSound('rat');
  } else if (phase === 'windup' && u >= config.windup) {
    ratStage('leap');
  } else if (phase === 'leap' && u >= config.leap) {
    if (guarding && st.stam >= 10) {
      st.stam -= 10;
      st.stamT = .55;
      const parry = st.time - guardRaisedAt <= .24;
      playBlock();
      say(parry ? 'ПАРИРОВАНИЕ' : 'БЛОК', .75);
      ratStage(parry ? 'stunned' : 'recover');
    } else {
      const [min, max] = config.damage;
      damagePlayer(min + Math.floor(Math.random() * (max - min + 1)));
      ratStage('recover');
    }
  } else if (phase === 'dead' && u >= .72) {
    // Keep the fallen pose in an unscaled coordinate system inside the room.
    const parent = rooms[room].group;
    const corpse = new THREE.Group();
    parent.add(corpse);
    corpse.position.copy(battle.home);
    corpse.position.y = .14;
    const deathWorld=model.getWorldPosition(new THREE.Vector3());
    corpse.position.copy(parent.worldToLocal(deathWorld));
    const parentScale = parent.getWorldScale(new THREE.Vector3());
    corpse.scale.set(1/parentScale.x,1/parentScale.y,1/parentScale.z);
    corpse.add(model);
    model.position.set(0,0,0);
    model.scale.copy(battle.worldScale);
    model.rotation.set(0,0,1.46);
    heading = battle.entryHeading;
    turnTarget = null; edgeVelocity = 0;
    cleared.add(room);
    runXP += config.xp;
    ratBattle = null;
    st.trk = null;
    st.buffer = 0;
    guarding = guardHeld = false;
    lookPitch = -.42; pitchTarget = 0;
    enterDungeon();
    say('Крыса повержена. Опыт +' + config.xp, 2);
  }
}

function ratStage(stage) {
  ratBattle.stage = stage;
  ratBattle.drift=0;
  ratBattle.age = 0;
}

function tryHitRat() {
  const strike = st.trk;
  const battle = ratBattle;
  if (!st.started || !strike || strike.rec || strike.hit ||
      strike.t < strike.hA || strike.t > strike.hB || battle.stage === 'dead') return;
  for (let q = .34; q <= 1.01; q += .11) {
    ratBlade.set(0, 0, S.hilt + S.blade * q);
    sword.localToWorld(ratBlade);
    const p = battle.model.position;
    if (Math.abs(ratBlade.x - p.x) > .49 || Math.abs(ratBlade.z - p.z) > .62 ||
        ratBlade.y < p.y - .24 || ratBlade.y > p.y + .58) continue;
    strike.hit = true;
    battle.hp = Math.max(0, battle.hp - CFG.slash.damage);
    battle.flash = 1;
    st.freeze = .045;
    $('eh').style.width = (100 * battle.hp / battle.config.hp) + '%';
    burst(ratBlade, 8, ratUp);
    dungeonSound('impact');
    if (!battle.hp) ratStage('dead');
    else if (battle.stage === 'leap' || battle.stage === 'windup') ratStage('stunned');
    return;
  }
}

const ratUp = new THREE.Vector3(0, 1, 0);

function ratTutorialSlow(){return ratBattle&&['teachBlock','teachAttack'].includes(ratBattle.stage);}
function ratTutorialGuard(){
 if(!ratBattle||!ratBattle.stage.startsWith('teach'))return false;
 if(ratBattle.stage==='teachBlock'){guarding=true;guardHeld=true;guardMove(guardPose);ratBattle.impactStart=ratBattle.model.position.clone();ratStage('teachImpact');say('БЛОК',.7);}
 return true;
}
function ratTutorialAttack(){
 if(!ratBattle||!ratBattle.stage.startsWith('teach'))return false;
 if(ratBattle.stage==='teachAttack'){guarding=guardHeld=false;startAttack(false);if(st.trk){st.trk.hit=true;ratBattle.teachTrack=st.trk;ratStage('teachStrike');say('УДАР',.6);}}
 return true;
}
