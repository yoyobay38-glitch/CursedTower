'use strict';

let ratBattle = null;
let runXP = 0;
let guardRaisedAt = -Infinity;
const ratBounds = new THREE.Box3();
const ratBladeOffset = new THREE.Vector3();
const ratUp = new THREE.Vector3(0,1,0);
const ratTiming = {rustle:1.65, flash:2.65, leap:2.98, slow:.21, gate:.34, impact:.23, recoil:.54, settle:.48, lower:.60};
const ratSmooth = u => {u=cl(u,0,1);return u*u*(3-2*u);};
const ratMix = (a,b,u) => a+(b-a)*u;

function beginRat() {
  if(window.TowerVerticalMusic)TowerVerticalMusic.enterCombat();
  loadSwing();
  loadBlock();
  const cell=rooms[room],model=cell.ratModel;
  model.updateWorldMatrix(true,false);
  scene.attach(model);
  const base=new THREE.Vector3(cell.x,CFG.eye,cell.z-.9);
  const start=model.position.clone();
  const yaw=Math.atan2(base.x-start.x,base.z-start.z);
  const targetYaw=heading+Math.atan2(Math.sin(yaw-heading),Math.cos(yaw-heading));
  const entryHeading=heading;
  const towards=start.clone().sub(base).setY(0).normalize();
  const side=new THREE.Vector3(-towards.z,0,towards.x);
  const floor=cell.group.getWorldPosition(new THREE.Vector3()).y;
  const flare=new THREE.Sprite(new THREE.SpriteMaterial({map:warningTexture('66,155,255'),
    opacity:0,depthWrite:false,depthTest:false,transparent:true,blending:THREE.AdditiveBlending,toneMapped:false}));
  flare.scale.set(1.9,.29,1);
  flare.renderOrder=90;
  scene.add(flare);
  const rim=new THREE.PointLight(0xb6c8df,0,2.25,2);
  scene.add(rim);
  const vignette=document.createElement('div');
  vignette.className='rat-dark';
  document.body.append(vignette);
  model.rotation.set(0,yaw,0,'YXZ');
  model.position.y=floor+.20;
  start.y=model.position.y;
  model.visible=false;
  rim.position.copy(start);
  ratBattle={model,cell,rim,flare,vignette,parts:cell.ratRig,config:enemyTypes.rat,
    hp:enemyTypes.rat.hp,base,start,towards,side,floor,yaw,targetYaw,entryHeading,entryPitch:lookPitch,
    stage:'dark',age:0,clock:0,motionClock:0,flight:0,speed:1,draw:0,back:0,pitch:lookPitch,roll:0,
    homeFov:camera.fov,land:base.clone().addScaledVector(towards,1.44).setY(floor+.25)};
  exploring=false;
  guardHeld=guarding=false;
  st.started=true;
  st.trk=null;st.buffer=0;st.freeze=0;st.drag=0;st.lunge=0;
  st.cur={p:POSE.idle.p.clone(),q:POSE.idle.q.clone(),v:new THREE.Vector3()};
  view.visible=false;
  toolsPanel.style.display='none';
  $('bagPanel').style.display='none';
  $('explore').style.display='none';
  $('en').style.display='none';
  $('potion').style.display='none';
  markers.clear();
  document.body.classList.add('rat-cinematic');
  camera.position.copy(base);
  say('',0);
  $('msg').style.opacity='0';
}

function ratStage(stage){
  ratBattle.stage=stage;
  ratBattle.age=0;
  document.body.classList.toggle('rat-block-prompt',stage==='teachBlock');
}

function ratTutorialSlow(){return ratBattle?.speed??1;}

function ratTutorialGuard(){
  if(!ratBattle)return false;
  if(ratBattle.stage==='teachBlock'){
    guarding=guardHeld=true;
    guardMove(guardPose);
    ratBattle.from=ratBattle.model.position.clone();
    ratStage('teachImpact');
    say('',0);
  }else if(ratBattle.stage!=='teachImpact')guardHeld=false;
  return true;
}

function ratTutorialAttack(){
  if(!ratBattle)return false;
  if(ratBattle.stage==='teachAttack'){
    guarding=guardHeld=false;
    startAttack(false);
    if(st.trk){
      ratBattle.teachTrack=st.trk;
      ratStage('teachStrike');
      say('',0);
    }
  }
  return true;
}

function ratNose(battle){
  battle.model.updateWorldMatrix(true,false);
  return battle.model.localToWorld(new THREE.Vector3(0,.018,.405));
}
function poseRat(battle,crouch,spread,mouth,tail,front=0){
  const {legs,jaw,tailLinks,head}=battle.parts;
  for(const leg of legs){
    leg.pivot.rotation.x=leg.front?(-.64*spread+.35*crouch+front):(.82*spread-.74*crouch);
    leg.pivot.rotation.z=leg.side*(.08+.22*spread);
    leg.foot.rotation.x=leg.front?.42*spread:-.43*spread;
  }
  if(jaw)jaw.rotation.x=mouth*.58;
  if(head){head.rotation.x=-.11*spread+.15*crouch+.035*Math.sin(battle.motionClock*15)*spread;head.rotation.y=.035*Math.sin(battle.motionClock*12)*spread;}
  for(let i=0;i<tailLinks.length;i++){
    const link=tailLinks[i];
    link.rotation.y=tail*Math.sin(i*.66+battle.motionClock*8)*(.12+i*.025);
    link.rotation.x=-spread*(.07+i*.015)+front*.12;
  }
}
function ratFloor(battle,minimum=0){
  battle.model.updateWorldMatrix(true,true);
  const bottom=ratBounds.setFromObject(battle.model).min.y;
  if(bottom<battle.floor+minimum)battle.model.position.y+=battle.floor+minimum-bottom;
}

function tickRat(realDt){
  const b=ratBattle,{model}=b;
  const t=b.age+=realDt;
  b.clock+=realDt;
  b.motionClock+=realDt*b.speed;
  if(b.nestBurst!==undefined&&b.nestBurst<3){const debrisSpeed=b.stage==='teachBlock'?0:b.stage==='teachImpact'?ratMix(0,1,ratSmooth(t/.16)):b.stage==='flight'?ratMix(1,.16,ratSmooth((t-ratTiming.slow)/.17)):b.speed;const dt=Math.min(realDt,.05)*debrisSpeed;b.nestBurst+=dt;for(const n of b.cell.ratNest||[]){if(!n.velocity)continue;const p=n.piece;p.position.addScaledVector(n.velocity,dt);n.velocity.y-=5.8*dt;p.rotation.x+=n.spin.x*dt;p.rotation.y+=n.spin.y*dt;p.rotation.z+=n.spin.z*dt;p.position.x=cl(p.position.x,-2.65,.45);p.position.z=cl(p.position.z,-1.45,1.05);if(p.position.y<n.half+.025){p.position.y=n.half+.025;n.velocity.y=Math.abs(n.velocity.y)*.23;n.velocity.x*=.55;n.velocity.z*=.55;n.spin.multiplyScalar(.45);if(++n.bounces>2){p.rotation.x=0;p.rotation.z=0;n.velocity=null;}}}}
  switch(b.stage){
    case 'dark': {
      if(!b.rustle&&t>=ratTiming.rustle){b.rustle=true;dungeonSound('rustle',model);}
      const hold=ratSmooth((t-.97)/.46);
      poseRat(b,hold,0,0,.20);
      model.position.copy(b.start).addScaledVector(b.towards,-.13*hold);
      model.position.y-=.095*hold;
      const flash=t-ratTiming.flash;
      model.updateWorldMatrix(true,false);
      if(flash>=0){
        b.flare.position.copy(model.localToWorld(new THREE.Vector3(0,.06,.31)));
        b.flare.material.opacity=Math.min(1,flash/.009)*Math.exp(-Math.max(0,flash-.024)/.058);
      }
      if(t>=ratTiming.leap-.16&&b.nestBurst===undefined){
        b.nestBurst=0;
        for(const [i,n] of (b.cell.ratNest||[]).entries()){const a=i*2.39996;n.velocity=new THREE.Vector3(-.25+Math.cos(a)*.35,.35+(i%5)*.13,(i%2?1:-1)*(1.65+.65*Math.abs(Math.sin(a))));n.spin=new THREE.Vector3(2+i%4,3-i%5,2.5*Math.sin(a));n.bounces=0;}
      }
      if(t>=ratTiming.leap){
        model.visible=true;
        b.flare.material.opacity=0;
        b.launch=model.position.clone();
        b.approach=b.base.clone().addScaledVector(b.towards,1.38).setY(b.floor+.69);
        ratStage('flight');
        dungeonSound('rat',model);
      }
      break;
    }
    case 'flight': {
      const slow=ratSmooth((t-ratTiming.slow)/.17);
      b.speed=ratMix(1,.16,slow);
      b.flight=Math.min(ratTiming.gate,b.flight+realDt*b.speed);
      const u=b.flight/ratTiming.gate;
      model.position.lerpVectors(b.launch,b.approach,u*u*(2.7-1.7*u));
      model.position.y+=.43*Math.sin(Math.PI*u*.83);
      model.rotation.x=-.12*Math.sin(Math.PI*u)+.06*u;
      poseRat(b,1-ratSmooth(u/.35),Math.sin(Math.PI*.65*u),ratSmooth(u/.72),.95);
      if(u>=1){
        b.hold=model.position.clone();
        ratStage('teachBlock');
        say('ПКМ — Блокировать удар',Infinity);
      }
      break;
    }
    case 'teachBlock': {
      b.speed+=(.16-b.speed)*(1-Math.exp(-realDt*16));
      model.position.copy(b.hold);
      poseRat(b,0,.72+.06*Math.sin(t*3),.73+.09*Math.sin(t*4),.55,Math.sin(t*3)*.09);
      break;
    }
    case 'teachImpact': {
      b.speed=ratMix(.16,1,ratSmooth(t/.16));
      const end=ratGuardPoint();
      const nose=ratNose(b).sub(model.position);
      end.sub(nose);
      const k=st.trk;
      const u=cl(t/ratTiming.impact,0,1);
      model.position.lerpVectors(b.from,end,u*u);
      poseRat(b,0,.72,1,.6);
      if(u>=1&&(!k||!k.guard||k.t>=.155))b.blockContact=true;
      break;
    }
    case 'recoil': {
      const u=cl((t-.042)/ratTiming.recoil,0,1);
      model.position.lerpVectors(b.from,b.land,1-(1-u)**2);
      model.position.addScaledVector(b.side,.16*Math.sin(Math.PI*u));
      model.position.y+=.24*Math.sin(Math.PI*u);
      model.rotation.y=Math.atan2(b.base.x-model.position.x,b.base.z-model.position.z);
      model.rotation.x=.36*Math.sin(Math.PI*u);
      model.rotation.z=.70*Math.sin(Math.PI*u);
      poseRat(b,0,.5*(1-u),.5*(1-u),1);
      ratFloor(b);
      b.speed=1;
      if(u>=1){
        ratStage('teachAttack');
        guarding=guardHeld=false;
        guardMove(POSE.idle);
        b.rearProgress=0;
        say('ЛКМ — Атаковать',Infinity);
      }
      break;
    }
    case 'teachAttack': {
      b.rearProgress=Math.min(1,(b.rearProgress||0)+realDt*b.speed*4.5);
      const rear=ratSmooth(b.rearProgress);
      b.speed=ratMix(1,.12,ratSmooth(b.rearProgress/.65));
      const facing=Math.atan2(camera.position.x-model.position.x,camera.position.z-model.position.z);
      model.rotation.set(-1.02*rear,facing,.012*Math.sin(b.motionClock*4),'YXZ');
      poseRat(b,0,.65*rear,.85*rear,.65,.7*rear);
      model.position.y=b.floor+.13+.20*rear;ratFloor(b);
      break;
    }
    case 'teachStrike':
      b.speed=ratMix(.12,1,ratSmooth(t/.10));
      break;
    case 'dead': {
      const u=cl(t/ratTiming.settle,0,1),fall=1-(1-u)**2.3;
      model.position.copy(b.from).addScaledVector(b.side,(b.deathSide??.12)*fall).addScaledVector(b.towards,.14*fall);
      model.rotation.set(.20*fall,b.yaw-.35*fall,-1.42*fall,'YXZ');
      poseRat(b,0,.13*(1-fall),.25*(1-fall),.5*(1-fall));
      model.position.y=b.floor+.16;
      ratFloor(b);
      if(u>=1){guardMove(POSE.idle);ratStage('lower');}
      break;
    }
    case 'lower':
      for(let i=0;i<b.parts.tailLinks.length;i++){b.parts.tailLinks[i].rotation.y=.12*Math.sin(t*18-i*.7)*Math.exp(-t*8);}
      if(t>=ratTiming.lower)b.complete=true;
      break;
  }
}

function ratGuardPoint(){
  // Use the section of the guarded blade closest to the centre of the player's view.
  let best=null,score=Infinity;
  for(let fraction=.03;fraction<=.65;fraction+=.06){
    const point=guardPose.p.clone().add(ratBladeOffset.set(0,0,S.hilt+S.blade*fraction).applyQuaternion(guardPose.q));
    const world=view.localToWorld(point);
    const projected=world.clone().project(camera);
    const error=Math.hypot(projected.x+.12,projected.y-.10);
    if(error<score){score=error;best=world;}
  }
  return best;
}

function drawRatCamera(realDt){
  const b=ratBattle;
  const launchAge=b.clock-ratTiming.leap;
  const fright=launchAge>0?(1-Math.exp(-launchAge*22))*Math.exp(-launchAge*1.65):0;
  const aimed=ratSmooth((b.clock-ratTiming.flash)/.33);
  const scan=b.clock<.62?.62*ratSmooth(b.clock/.62):b.clock<1.05?.62:b.clock<1.85?ratMix(.62,-.68,ratSmooth((b.clock-1.05)/.80)):-.68*(1-aimed);
  const scanPitch=b.stage==='dark'?-.10*Math.sin(Math.PI*cl(b.clock/2.15,0,1)):0;
  const lower=b.stage==='lower'?ratSmooth(b.age/ratTiming.lower):0;
  const follow=['recoil','teachAttack','teachStrike','dead','lower'].includes(b.stage);
  const targetPitch=follow?-.56:-.38;
  const impulse=b.impactClock===undefined?0:Math.max(0,b.clock-b.impactClock);
  const jolted=b.impactClock===undefined?0:Math.sin(Math.PI*cl(impulse/.25,0,1))*Math.exp(-impulse*5);
  b.pitch+=(ratMix(b.entryPitch,targetPitch,aimed)-b.pitch)*(1-Math.exp(-realDt*9));
  if(b.stage==='teachStrike')b.counterLean=.28*ratSmooth(b.age/.42);
  else if(b.stage==='teachAttack')b.counterLean=0;
  const lean=(b.counterLean||0)*(1-lower);
  // Startle, transfer weight onto the rear foot, then plant it.
  const stepAge=launchAge-.055;
  const stepU=cl(stepAge/.38,0,1);
  const step=ratSmooth(stepU);
  const plant=Math.sin(Math.PI*cl((stepAge-.29)/.19,0,1));
  const retreat=.42*step;
  const recover=follow?ratSmooth(b.stage==='recoil'?b.age/.54:1):0;
  camera.position.copy(b.base).addScaledVector(b.towards,lean-(retreat*(1-recover)+.09*fright+.105*jolted)*(1-lower));
  camera.position.addScaledVector(b.side,.055*Math.sin(Math.PI*stepU)*(1-lower));
  camera.position.y-=((.045*fright+.055*Math.sin(Math.PI*stepU)+.035*plant)*(1-lower)+.023*jolted);
  camera.rotation.set(ratMix(b.pitch+scanPitch+.085*fright+.03*jolted,b.entryPitch,lower),
    ratMix(b.entryHeading,b.targetYaw,aimed)+scan,(-.045*fright-.025*Math.sin(Math.PI*stepU)+.020*jolted)*(1-lower),'YXZ');
  const fov=b.homeFov+(3.2*fright+1.8*jolted)*(1-lower);
  if(Math.abs(camera.fov-fov)>.001){camera.fov=fov;camera.updateProjectionMatrix();}
  const reveal=ratSmooth((launchAge+.014)/.29);
  const draw=ratSmooth((launchAge-.045)/.39)*(1-lower);
  view.visible=draw>.01;
  view.position.set(.38*(1-draw),-1.19*(1-draw),-.06*(1-draw)+.08*jolted);
  view.rotation.set(-.24*(1-draw),.18*(1-draw),-.62*(1-draw)+.09*jolted);
  b.rim.position.copy(b.model.position).addScaledVector(b.towards,-.56);
  b.rim.position.y+=.81;
  b.rim.intensity=.24*reveal*(1-lower);
  b.vignette.style.opacity=String(ratMix(.08,.04,reveal)*(1-lower)*(1-.8*b.flare.material.opacity));
  if(audioMix){
    audioMix.ambient.gain.setTargetAtTime(preferences.ambient*ratMix(.32,1,b.speed),hitAudio.currentTime,.06);
  }
}

function tryHitRat(){
  const b=ratBattle;
  if(!b)return;
  if(b.blockContact){
    b.blockContact=false;
    b.speed=1;b.impactClock=b.clock;
    b.from=b.model.position.clone();
    playBlock();
    burst(ratNose(b),12,ratUp);
    st.freeze=.045;
    ratStage('recoil');
  }else if(b.stage==='teachStrike'){
    const k=b.teachTrack;
    if(k.t<k.hA)return;
    if(k.t>k.hB&&st.trk!==k){ratStage('teachAttack');say('ЛКМ — Атаковать',Infinity);return;}
    const a=sword.localToWorld(new THREE.Vector3(0,0,S.hilt+.10));
    const z=sword.localToWorld(new THREE.Vector3(0,0,S.hilt+S.blade));
    const center=b.model.position.clone().add(new THREE.Vector3(0,.15,0));
    const contact=new THREE.Line3(a,z).closestPointToPoint(center,true,new THREE.Vector3());
    if(contact.distanceTo(center)>.28||k.t>k.hB+.025)return;
    b.from=b.model.position.clone();
    b.deathSide=cl(-st.cur.v.x*.19,-.33,.33);
    b.hp=0;
    burst(contact,9,ratUp);
    dungeonSound('impact',b.model);
    st.freeze=.045;
    ratStage('dead');
  }
}

function endRat(){
  if(window.TowerVerticalMusic)TowerVerticalMusic.exitCombat();
  const b=ratBattle;
  const parent=b.cell.group;
  const mount=new THREE.Group();
  const parentScale=parent.getWorldScale(new THREE.Vector3());
  mount.scale.set(1/parentScale.x,1/parentScale.y,1/parentScale.z);
  parent.add(mount);
  mount.attach(b.model);
  ratFloor(b);
  scene.remove(b.rim,b.flare);
  b.flare.material.map.dispose();
  b.flare.material.dispose();
  b.vignette.remove();
  camera.fov=b.homeFov;
  camera.updateProjectionMatrix();
  camera.position.copy(b.base);
  heading=b.targetYaw;
  turnTarget=null;edgeVelocity=0;
  lookPitch=pitchTarget=b.entryPitch;
  cleared.add(room);
  runXP+=b.config.xp;
  ratBattle=null;
  st.trk=null;st.buffer=0;st.freeze=0;
  guarding=guardHeld=false;
  document.body.classList.remove('rat-cinematic','rat-block-prompt');
  syncAudioMix();
  enterDungeon();
  say('Крыса повержена. Опыт +'+b.config.xp,2);
}
