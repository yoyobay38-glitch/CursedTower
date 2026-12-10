'use strict';

const guardPhases = [
  ['listen', 1.65], ['reach', 2.45], ['look', 1.85],
  ['rise', 2.8], ['step', 1.72], ['stand', 1.53]
];
const guardOrigin = {x:1.04,z:-2.59};
let guardAwakening = null;
const guardBody = new THREE.Vector3();
const guardForward = new THREE.Vector3();
const guardGrip = new THREE.Vector3();
const guardBladePose = new THREE.Quaternion();
const guardLocalSword = new THREE.Quaternion().setFromEuler(new THREE.Euler(-.25,0,0));
const guardDown=new THREE.Vector3(0,-1,0);
const guardAnkle=new THREE.Vector3();
const guardArmAim=new THREE.Vector3();
const guardArmJoint=new THREE.Vector3();
const guardArmBend=new THREE.Vector3();
const guardArmFore=new THREE.Vector3();
const guardArmPose=new THREE.Quaternion();
const guardArmLower=new THREE.Quaternion();
const guardRestGrip=new THREE.Vector3(-.44,.415,.265);
const guardKnee=new THREE.Vector3();
const guardBend=new THREE.Vector3();
const guardShin=new THREE.Vector3();
const guardPitch=new THREE.Quaternion();
const guardIdentity=new THREE.Quaternion();
const guardPlant={...guardOrigin,roomX:0,roomZ:0};
const guardGroundSword = new THREE.Quaternion().setFromEuler(new THREE.Euler(.50,-.31,.10));

function buildGuardTrail(){
  const cell=rooms[15], depot=rooms[6];
  for(const area of [depot,cell]){
    const props=new THREE.Group();
    props.scale.set(8/area.width,1,8/area.depth);
    area.group.add(props);
    const blood=M(0x210f0e,0,.98);
    const stain=new THREE.Shape();
    for(let i=0;i<10;i++){
      const a=i/10*Math.PI*2,r=.67+.32*Math.sin(i*2.7)**2;
      if(i)stain.lineTo(Math.cos(a)*r,Math.sin(a)*r);
      else stain.moveTo(Math.cos(a)*r,Math.sin(a)*r);
    }
    const decal=new THREE.ShapeGeometry(stain);
    for(let i=0;i<18;i++){
      const u=i/17,x=area.foe?.72*u:.27+.22*Math.sin(u*4),z=area.foe?1.8-4.25*u:1.55-3*u;
      const mark=part(decal,blood,x+Math.sin(i*2.7)*.15,.011+i*.0002,z,props);
      mark.rotation.set(-Math.PI/2,0,i*1.7);
      mark.scale.set(.034+.16*u*(i%3===0?1:.3),.019+.19*u*(i%3===0?1:.32),1);
    }
    const chair=new THREE.Group();props.add(chair);
    chair.position.set(area.foe?-1.27:.95,.12,area.foe?-1.7:-.96);
    chair.rotation.set(Math.PI*.48,area.foe?.41:-.43,.17);
    block(chair,0,.28,0,.40,.067,.37,wood);
    for(const x of [-.15,.15]){
      for(const z of [-.13,.13])block(chair,x,.13,z,.057,.29,.057,wood);
      block(chair,x,.53,-.14,.043,.47,.045,wood);
    }
    block(chair,0,.73,-.14,.35,.070,.051,wood);
    for(let i=0;i<5;i++){
      const plank=block(props,-1.23+(i%3)*.14,.035,1.08+i*.13,.055,.064,.30+i*.03,wood);
      plank.rotation.set(.05,i*.55,.08);
    }
    const dropped=new THREE.Group();props.add(dropped);
    dropped.position.set(area.foe?-1.24:1.20,.045,.02);
    dropped.rotation.set(0,area.foe?-.57:1.14,.17);
    block(dropped,0,0,-.28,.035,.037,1.06,wood);
    const spear=part(new THREE.ConeGeometry(.049,.22,4),iron,0,0,.30,dropped);
    spear.rotation.x=Math.PI/2;spear.scale.z=.28;
    if(area.foe){
      const chain=new THREE.Group();chain.position.set(1.43,.08,.86);props.add(chain);
      const linkGeo=new THREE.TorusGeometry(.045,.012,5,8);
      for(let i=0;i<5;i++){
        const link=part(linkGeo,iron,.057*i,0,Math.sin(i*.7)*.05,chain);
        link.rotation.set(Math.PI/2,i%2*Math.PI/2,.27*i);
      }
      area.guardNoise=chain;
      block(props,1.06,.312,-2.81,.96,.13,.60,wallMat);
      for(const x of [.76,1.36])block(props,x,.124,-2.83,.20,.25,.44,edgeMat);
      for(let i=0;i<9;i++){
        const a=i*Math.PI/8;
        const stone=block(props,Math.cos(a)*.95,2.14+Math.sin(a)*.72,-2.68,.22,.33,.23,i===4?edgeMat:wallMat);
        stone.rotation.z=a-Math.PI/2;
      }
      for(const x of [-1.87,1.87])for(const z of [-1.18,1.37]){
        block(props,x,1.18,z,.38,2.38,.49,wallMat);
        for(const y of [.12,.28,2.31,2.47])block(props,x,y,z,.50,.16,.60,edgeMat);
      }
      const debris=new THREE.DodecahedronGeometry(1,0);
      for(let i=0;i<13;i++){
        const chip=part(debris,i%2?edgeMat:wallMat,-1.77+(.69+i*.54)%1.03,.055,-2.61+(i*.247)%1.12,props);
        chip.scale.setScalar(.046+i%4*.030);chip.rotation.set(i*.8,i*.58,i*.2);
      }
    }
  }
  const rim=new THREE.PointLight(0xb4c6cf,.44,3.8,2);
  rim.position.set(cell.x+1.62,1.38,cell.z-1.42);dungeon.add(rim);
  cell.guardRim=rim;
}

function installGuardPreview(){
  const room=rooms[15],model=enemy.root.clone(true);
  dungeon.add(model);model.visible=true;
  const joints=[hips,torso,head,jaw,right.shoulder,right.elbow,left.shoulder,left.elbow,esw,right.hand,right.thumb,guardModel.cloth,
    ...knightLegs.flatMap(leg=>Object.values(leg)),...right.fingers,...left.fingers,...eyes];
  const clones=new Map(joints.map(joint=>[joint,corresponding(model,joint)]));
  const held=clones.get(esw);
  const swordRest=held.clone(true);model.add(swordRest);held.visible=false;
  swordRest.position.copy(guardRestGrip);swordRest.quaternion.copy(guardGroundSword);
  part(new THREE.BoxGeometry(.78,1.09,.62),new THREE.MeshBasicMaterial({visible:false}),0,.63,.1,model);
  const emblem=new THREE.Group();clones.get(left.elbow).add(emblem);emblem.position.set(0,-.31,.045);makeEmblemHalf(emblem,1);emblem.rotation.x=-.5;
  const rig={model,clones,swordRest,held,room,emblem,gripFingers:right.fingers.map(joint=>clones.get(joint)),
    legs:knightLegs.map(leg=>Object.fromEntries(Object.entries(leg).map(([key,node])=>[key,clones.get(node)])))};
  interactables.push({obj:emblem,room:room.id,label:'Половина эмблемы',action:()=>{if(cleared.has(room.id)){guardEmblemFound=true;emblemFound=cellEmblemFound;emblem.visible=false;updatePotion();dungeonSound('pickup');say(emblemFound?'Эмблема собрана':'Получена половина эмблемы',2);}else beginGuardAwakening('emblem');}});
  room.guardRig=rig;
  interactables.push({obj:model,room:room.id,label:'Приблизиться к стражнику',action:beginGuardAwakening});
  model.position.set(room.x+guardOrigin.x,0,room.z+guardOrigin.z);
  model.rotation.y=-.19;
  poseGuard(rig,0,0,0,0,0);
}

function beginGuardAwakening(mode='emblem'){
  const roomData=rooms[room];
  if(!roomData.guardRig||guardAwakening||cleared.has(room)||travel||!exploring)return;
  guardAwakening={rig:roomData.guardRig,stage:'listen',phase:0,age:0,time:0,mode,pre:0,
    cameraStart:camera.position.clone(),yaw:Math.atan2(Math.sin(camera.rotation.y),Math.cos(camera.rotation.y)),pitch:camera.rotation.x};
  releaseGuard();
  st.trk=null;st.buffer=0;st.cur={p:POSE.idle.p.clone(),q:POSE.idle.q.clone(),v:new THREE.Vector3()};
  lastMouseX=null;turnTarget=null;edgeVelocity=0;markers.clear();
  $('explore').style.display='none';$('potion').style.display='none';
  $('bagPanel').style.display='none';toolsPanel.style.display='none';
  document.body.classList.add('guard-cinematic');
  preloadGuardAudio();
  playGuardSound('scrape',roomData.guardNoise);
}

function guardEase(t){return easeKnight(t);}
function guardLerp(a,b,u){return a+(b-a)*u;}

function guardLeg(leg,knee,foot,hip,model,origin,progress,step,stand){
  const upper=.44,lower=.422;
  // Each ankle remains in place until its own phase of the step.
  const side=Math.sign(leg.position.x);
  const spread=.131*side;
  const x=guardLerp(origin.x-.19*(side<0?.42:.31)+spread,spread,progress);
  const z=guardLerp(origin.z+(side<0?.43:.32),-CFG.enemyDist,progress);
  const deltaX=x-(model.position.x-origin.roomX);
  const deltaZ=z-(model.position.z-origin.roomZ);
  const sin=Math.sin(model.rotation.y),cos=Math.cos(model.rotation.y);
  guardAnkle.set(cos*deltaX-sin*deltaZ-leg.position.x,.080+step-hip.position.y-leg.position.y,
    sin*deltaX+cos*deltaZ-hip.position.z);
  const reach=cl(guardAnkle.length(),.02,upper+lower-.002);
  guardAnkle.setLength(reach);
  const along=(upper*upper-lower*lower+reach*reach)/(2*reach);
  guardKnee.copy(guardAnkle).setLength(along);
  guardBend.set(0,0,1).addScaledVector(guardAnkle,-guardAnkle.z/(reach*reach))
    .setLength(Math.sqrt(Math.max(0,upper*upper-along*along)));
  guardKnee.add(guardBend);
  leg.quaternion.setFromUnitVectors(guardDown,guardKnee.normalize());
  guardKnee.multiplyScalar(upper);
  guardShin.copy(guardAnkle).sub(guardKnee).normalize();
  knee.quaternion.setFromUnitVectors(guardDown,guardShin);
  foot.quaternion.copy(knee.quaternion).invert();
  knee.quaternion.premultiply(guardPitch.copy(leg.quaternion).invert());
  guardPitch.setFromAxisAngle(guardForward.set(0,0,1),side*.09);
  leg.quaternion.slerp(guardPitch,stand);
  knee.quaternion.slerp(guardIdentity,stand);foot.quaternion.slerp(guardIdentity,stand);
}

function reachGuardSword(body,arm,forearm,model,weight){
  body.updateWorldMatrix(true,false);
  model.localToWorld(guardArmAim.copy(guardRestGrip));
  body.worldToLocal(guardArmAim).sub(arm.position);
  const reach=cl(guardArmAim.length(),.04,.588);
  guardArmAim.setLength(reach);
  const along=(.30*.30-.29*.29+reach*reach)/(2*reach);
  guardArmJoint.copy(guardArmAim).setLength(along);
  guardArmBend.set(-1,0,0).addScaledVector(guardArmAim,guardArmAim.x/(reach*reach))
    .setLength(Math.sqrt(Math.max(0,.09-along*along)));
  guardArmJoint.add(guardArmBend);
  guardArmPose.setFromUnitVectors(guardDown,guardArmFore.copy(guardArmJoint).normalize());
  guardArmLower.setFromUnitVectors(guardDown,guardArmAim.sub(guardArmJoint).normalize());
  guardArmLower.premultiply(guardLocalRotation.copy(guardArmPose).invert());
  arm.quaternion.slerp(guardArmPose,weight);
  forearm.quaternion.slerp(guardArmLower,weight);
}

function poseGuard(rig,reach,look,rise,step,stand){
  const {clones,swordRest,held,model,room}=rig;
  const H=clones.get(hips),body=clones.get(torso),face=clones.get(head);
  const first=guardEase(step/.50),second=guardEase((step-.48)/.52);
  const stride=(first+second)*.5;
  const brace=Math.sin(Math.PI*rise);
  model.position.set(room.x+guardOrigin.x*(1-stride),0,room.z+guardLerp(guardOrigin.z,-CFG.enemyDist,stride));
  model.rotation.y=-.19*(1-stride);
  H.position.set(0,guardLerp(.48,.94,rise)-.058*brace-.016*Math.sin(Math.PI*step),-.064*(1-rise));
  body.rotation.set((.38+.10*reach)*(1-rise)+.47*brace,-.12*(1-rise),-.04*(1-rise)+.16*brace);
  face.rotation.set(.82*(1-look)-.17*look*(1-stand),-.22*look*(1-stand),.071*look*(1-stand));
  clones.get(jaw).rotation.x=.075*look*(1-stand);
  const rightArm=clones.get(right.shoulder),rightElbow=clones.get(right.elbow);
  const leftArm=clones.get(left.shoulder),leftElbow=clones.get(left.elbow);
  rightArm.rotation.set(-.35-.58*reach+.08*stand,-.12+.19*reach-.22*stand,-.28-.29*reach+.27*stand);
  rightElbow.rotation.x=-.25-.35*reach-.25*stand;
  leftArm.rotation.set(.20-.50*rise,.12*(1-rise),.32-.07*rise);
  leftElbow.rotation.x=-.12-.31*rise+.34*brace;
  for(let i=0;i<4;i++){
    clones.get(left.fingers[i]).rotation.x=.44-.24*rise;
  }
  guardPlant.roomX=room.x;guardPlant.roomZ=room.z;
  for(const [i,limb] of rig.legs.entries()){
    const progress=i===0?first:second;
    const lift=.105*Math.sin(Math.PI*progress);
    guardLeg(limb.leg,limb.knee,limb.foot,H,model,guardPlant,progress,lift,stand);
    positionGuardLeg(limb,lift,true);
  }
  for(const eye of eyes)clones.get(eye).visible=look>.87&&stand<.73;
  const grip=guardEase((reach-.16)/.68)*(1-guardEase(look/.51));
  if(grip>.001)reachGuardSword(body,rightArm,rightElbow,model,grip);
  model.updateMatrixWorld(true);
  // Blend the fallen sword into the wrist locally so the pickup cannot jump to the hand.
  const grab=guardEase(look/.47);
  model.worldToLocal(held.getWorldPosition(guardGrip));
  swordRest.position.copy(guardRestGrip).lerp(guardGrip,grab);
  held.quaternion.copy(guardLocalSword);
  held.getWorldQuaternion(guardBladePose);
  guardBladePose.premultiply(model.getWorldQuaternion(guardLocalRotation).invert());
  swordRest.quaternion.copy(guardGroundSword).slerp(guardBladePose,grab);
  const hand=clones.get(right.hand);
  const fingers=rig.gripFingers;
  setGuardHand(hand,held,fingers,guardEase((grab-.24)/.76));
  clones.get(guardModel.cloth).rotation.x=-1.16*(1-rise);
  if(grab>0&&grab<1){
    swordRest.getWorldQuaternion(guardBladePose);
    rightElbow.getWorldQuaternion(guardLocalRotation).invert();
    hand.quaternion.slerp(guardBladePose.premultiply(guardLocalRotation),1-grab);
  }
}

const guardLocalRotation=new THREE.Quaternion();
function applyGuardPhase(rig,index,u){
  const phase=guardPhases[index][0];
  const reach=phase==='listen'?0:phase==='reach'?guardEase(u):1;
  const look=index<2?0:phase==='look'?guardEase(u):1;
  const rise=index<3?0:phase==='rise'?guardEase(u):1;
  const step=index<4?0:phase==='step'?u:1;
  const stand=index<5?0:guardEase(u);
  poseGuard(rig,reach,look,rise,step,stand);
  return {rise,stand};
}

function tickGuardAwakening(dt){
  const g=guardAwakening, r=g.rig.room;
  if(g.pre<12.5){
    g.pre=Math.min(12.5,g.pre+dt);
    const door=g.mode==='door';
    dungeon.updateMatrixWorld(true);
    const emblem=g.rig.emblem.getWorldPosition(new THREE.Vector3());
    const doorTarget=new THREE.Vector3(rooms[16].x,CFG.eye,rooms[16].z);
    const skeletonTarget=g.rig.model.position.clone();skeletonTarget.y+=1.05;
    const startPos=g.cameraStart;
    const flatDir=(target)=>{const v=target.clone().sub(startPos);v.y=0;return v.lengthSq()>.0001?v.normalize():new THREE.Vector3(0,0,-1);};
    const doorDir=flatDir(doorTarget),emblemDir=flatDir(emblem);
    const doorPos=startPos.clone().addScaledVector(doorDir,Math.min(.42,Math.max(0,doorTarget.distanceTo(startPos)-.85)));
    const emblemPos=startPos.clone().addScaledVector(emblemDir,Math.min(door?.68:.40,Math.max(0,emblem.distanceTo(startPos)-.82)));
    // Camera inertia: a tiny dead-start, acceleration, controlled overshoot, then spring settling.
    const smooth=(value)=>{
      // Slow quintic ease: very gentle acceleration and deceleration, no oscillatory snap at phase boundaries.
      const t=cl((value-.12)/.88,0,1);
      return t*t*t*(t*(t*6-15)+10);
    };
    const dropAt=door?2.2:.78;
    const fallDuration=Math.sqrt(Math.max(.01,emblem.y-.055)/4.9);
    const fallEnd=dropAt+fallDuration;
    const centerDuration=2.25;
    const pauseDuration=1.2;
    const retreatDuration=3.8;
    const centerEnd=fallEnd+centerDuration;
    const retreatStart=centerEnd+pauseDuration;
    const finishAt=retreatStart+retreatDuration;
    let camPos,lookTarget;

    if(door){
      // Hold the door composition while the skeleton releases and drops the emblem.
      if(g.pre<2.2){
        const u=smooth(g.pre/2.2);
        camPos=startPos.clone().lerp(doorPos,u);
        lookTarget=doorTarget;
      }else if(g.pre<fallEnd){
        camPos=doorPos;
        lookTarget=doorTarget;
      }else if(g.pre<centerEnd){
        const u=smooth((g.pre-fallEnd)/centerDuration);
        camPos=doorPos.clone().lerp(emblemPos,u);
        lookTarget=doorTarget.clone().lerp(emblem,u);
      }else if(g.pre<retreatStart){
        camPos=emblemPos;
        lookTarget=emblem;
      }else{
        const u=smooth((g.pre-retreatStart)/retreatDuration);
        camPos=emblemPos.clone().lerp(startPos,u);
        lookTarget=emblem.clone().lerp(skeletonTarget,u);
      }
    }else{
      // Begin exactly from the current view, reach toward the emblem, then wait for it to land.
      if(g.pre<1.35){
        const u=smooth(g.pre/1.35);
        camPos=startPos.clone().lerp(emblemPos,u);
        lookTarget=startPos.clone().add(new THREE.Vector3(0,0,-1)).lerp(emblem,u*.28);
      }else if(g.pre<fallEnd){
        camPos=emblemPos;
        lookTarget=emblem;
      }else if(g.pre<centerEnd){
        const u=smooth((g.pre-fallEnd)/centerDuration);
        camPos=emblemPos;
        lookTarget=emblem;
      }else if(g.pre<retreatStart){
        camPos=emblemPos;
        lookTarget=emblem;
      }else{
        const u=smooth((g.pre-retreatStart)/retreatDuration);
        camPos=emblemPos.clone().lerp(startPos,u);
        lookTarget=emblem.clone().lerp(skeletonTarget,u);
      }
    }

    // Slower, continuous camera travel; preserve the exact initial view at t=0.
    camera.position.copy(camPos);
    const aim=lookTarget.clone().sub(camera.position);
    const targetYaw=Math.atan2(-aim.x,-aim.z);
    const targetPitch=Math.atan2(aim.y,Math.hypot(aim.x,aim.z));
    const angleLerp=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;
    const viewAngles=(from,to)=>{
      const v=to.clone().sub(from);
      return {yaw:Math.atan2(-v.x,-v.z),pitch:Math.atan2(v.y,Math.hypot(v.x,v.z))};
    };
    const doorView=viewAngles(doorPos,doorTarget);
    const emblemView=viewAngles(emblemPos,emblem);
    const skeletonView=viewAngles(startPos,skeletonTarget);
    let yaw,pitch;
    if(door){
      if(g.pre<2.2){
        const u=smooth(g.pre/2.2);
        yaw=angleLerp(g.yaw,doorView.yaw,u);pitch=guardLerp(g.pitch,doorView.pitch,u);
      }else if(g.pre<fallEnd){
        yaw=doorView.yaw;pitch=doorView.pitch;
      }else if(g.pre<centerEnd){
        const u=smooth((g.pre-fallEnd)/centerDuration);
        yaw=angleLerp(doorView.yaw,emblemView.yaw,u);pitch=guardLerp(doorView.pitch,emblemView.pitch,u);
      }else if(g.pre<retreatStart){
        yaw=emblemView.yaw;pitch=emblemView.pitch;
      }else{
        const u=smooth((g.pre-retreatStart)/retreatDuration);
        yaw=angleLerp(emblemView.yaw,skeletonView.yaw,u);pitch=guardLerp(emblemView.pitch,skeletonView.pitch,u);
      }
    }else{
      if(g.pre<fallEnd){
        yaw=g.yaw;pitch=g.pitch;
      }else if(g.pre<centerEnd){
        const u=smooth((g.pre-fallEnd)/centerDuration);
        yaw=angleLerp(g.yaw,emblemView.yaw,u);pitch=guardLerp(g.pitch,emblemView.pitch,u);
      }else if(g.pre<retreatStart){
        yaw=emblemView.yaw;pitch=emblemView.pitch;
      }else{
        const u=smooth((g.pre-retreatStart)/retreatDuration);
        yaw=angleLerp(emblemView.yaw,skeletonView.yaw,u);pitch=guardLerp(emblemView.pitch,skeletonView.pitch,u);
      }
    }
    camera.rotation.set(pitch,yaw,0,'YXZ');

    if(g.pre>=dropAt&&!g.dropped){
      g.dropped=true;dungeon.updateMatrixWorld(true);dungeon.attach(g.rig.emblem);
      g.dropStart=g.rig.emblem.position.clone();g.dropQ=g.rig.emblem.quaternion.clone();
      g.dropEnd=g.dropStart.clone();g.dropEnd.y=.055;
      for(const f of left.fingers)g.rig.clones.get(f).rotation.x=.06;
      g.rig.emblem.add(new THREE.Mesh(new THREE.BoxGeometry(.48,.48,.18),new THREE.MeshBasicMaterial({visible:false})));
    }
    if(g.dropped){
      const t=g.pre-dropAt,fall=Math.sqrt(Math.max(.01,g.dropStart.y-.055)/4.9),slide=guardEase((t-fall)/.65);
      const p=g.rig.emblem.position;p.copy(g.dropStart).lerp(g.dropEnd,slide);
      p.y=t<fall?Math.max(.055,g.dropStart.y-4.9*t*t):.055+.035*Math.sin(Math.PI*slide);
      g.rig.emblem.quaternion.copy(g.dropQ).slerp(new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI/2,0,.4)),guardEase(t/.65));
      if(t>=fall&&!g.clink){g.clink=true;playGuardSound('plate',g.rig.emblem);}
    }
    if(g.pre>=finishAt){
      g.yaw=camera.rotation.y;g.pitch=camera.rotation.x;
      g.pre=12.5;
    }
    return;
  }
  g.age+=dt;g.time+=dt;
  const [phase,duration]=guardPhases[g.phase];
  const u=cl(g.age/duration,0,1),t=g.time;
  const {rise,stand}=applyGuardPhase(g.rig,g.phase,u);
  const weight=Math.sin(Math.PI*guardEase((t-8.1)/1.12));
  // Keep the original awakening choreography, but do not dolly the camera toward the skeleton.
  camera.position.copy(g.cameraStart);
  camera.position.y=CFG.eye-.038*weight;
  guardBody.copy(g.rig.model.position);guardBody.y=.81+.71*rise;
  guardForward.copy(guardBody).sub(camera.position);
  const yaw=Math.atan2(-guardForward.x,-guardForward.z);
  const pitch=Math.atan2(guardForward.y,Math.hypot(guardForward.x,guardForward.z));
  // Hold the final reveal pitch until the skeleton actually begins rising.
  const turn=g.phase<3?0:g.phase===3?guardEase(g.age/1.20):1;
  const targetYaw=g.yaw+Math.atan2(Math.sin(yaw-g.yaw),Math.cos(yaw-g.yaw));
  camera.rotation.set(guardLerp(guardLerp(g.pitch,pitch,turn),-POSE.idle.p.y*.06-.02,stand),
    guardLerp(targetYaw,-POSE.idle.p.x*.10,stand),.035*weight-POSE.idle.p.x*.08*stand,'YXZ');
  camera.updateMatrixWorld(true);
  const draw=guardEase((t-8.95)/1.37);
  view.visible=draw>.002;
  view.position.set(.29*(1-draw),-1.04*(1-draw),-.05*(1-draw));
  view.rotation.set(-.25*(1-draw),.13*(1-draw),-.37*(1-draw));
  const p=guardGrip.copy(POSE.idle.p);solveArms(p,POSE.idle.q);sword.position.copy(p);sword.quaternion.copy(POSE.idle.q);
  r.guardRim.intensity=guardLerp(.44,.94,rise);
  updateGuardCues(g,phase,u);
  if(u>=1){
    if(++g.phase===guardPhases.length)finishGuardAwakening();
    else {g.stage=guardPhases[g.phase][0];g.age=0;}
  }
}

function finishGuardAwakening(){
  const g=guardAwakening;
  for(const [joint,clone] of g.rig.clones){
    joint.position.copy(clone.position);
    joint.quaternion.copy(clone.quaternion);
  }
  esw.quaternion.copy(guardLocalSword);
  g.rig.model.visible=false;
  guardAwakening=null;
  stopGuardHum();
  document.body.classList.remove('guard-cinematic');
  beginEncounter();
}

const guardAudioFiles={
  scrape:'gear-4',chain:'gear-2',finger:'bone-2',neck:'bone-4',plate:'gear-1',
  draw:'draw-2',step:'foot-3',breath:'breath-2',hum:'cave-1',parry:'parry-2'
};
const guardSamples=new Map();
let guardHum=null;
function preloadGuardAudio(){
  if(!hitAudio)return;
  for(const name of Object.values(guardAudioFiles)){
    if(!guardSamples.has(name)){
      guardSamples.set(name,fetch('assets/audio/'+name+'.mp3')
        .then(response=>response.ok?response.arrayBuffer():null)
        .then(data=>data?hitAudio.decodeAudioData(data):null)
        .catch(()=>null));
    }
  }
}

function playGuardSound(kind,object){
  if(hitAudio?.state!=='running')return;
  preloadGuardAudio();
  const c=hitAudio;
  const point=object?.getWorldPosition(new THREE.Vector3());
  const shot=guardAwakening;
  guardSamples.get(guardAudioFiles[kind])?.then(buffer=>{
    if(!buffer||shot&&guardAwakening!==shot)return;
    const source=c.createBufferSource(),gain=c.createGain();
    source.buffer=buffer;gain.gain.value=kind==='parry'?.78:kind==='hum'?.13:point?.53:.30;
    source.connect(gain);
    if(point){
      const pan=c.createPanner();pan.panningModel='HRTF';pan.refDistance=1.35;
      pan.positionX.value=point.x;pan.positionY.value=point.y;pan.positionZ.value=point.z;
      gain.connect(pan).connect(audioMix.combat);
      source.onended=()=>{source.disconnect();gain.disconnect();pan.disconnect();};
    }else if(kind==='hum'){
      const low=c.createBiquadFilter();low.type='lowpass';low.frequency.value=158;
      gain.connect(low).connect(audioMix.combat);source.loop=true;guardHum={source,gain};
      gain.gain.setValueAtTime(0,c.currentTime);gain.gain.linearRampToValueAtTime(.13,c.currentTime+1.5);
      source.onended=()=>{source.disconnect();gain.disconnect();low.disconnect();};
    }else {
      gain.connect(audioMix.combat);
      source.onended=()=>{source.disconnect();gain.disconnect();};
    }
    source.start();
  });
}

function stopGuardHum(){
  if(!guardHum)return;
  const {source,gain}=guardHum,t=hitAudio.currentTime;
  gain.gain.cancelScheduledValues(t);
  gain.gain.setTargetAtTime(0,t,.10);source.stop(t+.45);guardHum=null;
}

const guardCues={
  listen:[[.41,'hum']],reach:[[.16,'finger']],
  look:[[.11,'scrape'],[.60,'neck']],rise:[[.51,'plate']],step:[[.21,'breath'],[.34,'draw'],[.44,'step'],[.91,'step']],
  stand:[]
};
function updateGuardCues(g,phase,u){
  for(const [at,kind] of guardCues[phase]){
    const id=phase+':'+at;
    if(u<at||g[id])continue;
    g[id]=true;
    const emitter=kind==='scrape'?g.rig.swordRest:kind==='neck'?g.rig.clones.get(head):g.rig.model;
    playGuardSound(kind,kind==='hum'||kind==='breath'||kind==='draw'?null:emitter);
  }
  if(phase==='step'&&u>.55&&!g.heroFoot){
    g.heroFoot=true;playGuardSound('step',camera);
  }
}

const guardParryWindow=.225;
let guardLesson=null,guardStagger=0,guardStaggerFrom=0;
const guardStaggerDuration=1.03;
function startGuardLesson(){
  if(!rooms[room].foe)return;
  heavyEnemy=false;guardRaisedAt=-Infinity;
  guardStagger=0;guardLesson=null;
}
function resetGuardLesson(){
  guardLesson=null;guardStagger=0;
}
function guardLessonSpeed(){
  return guardLesson&&guardLesson.attempts<2&&enemyClock>=1.94&&enemyClock<2.39?.48:1;
}

function guideGuardParry(){
  if(!guardLesson||guardLesson.attempts>=2||guardLesson.prompt||enemyClock<1.965)return;
  guardLesson.prompt=true;
  const touch=matchMedia('(pointer:coarse)').matches;
  const text=touch?'Удерживай «Блок» для защиты. Нажми перед ударом для парирования.':
    'Удерживай ПКМ для блока. Нажми ПКМ перед ударом для парирования.';
  say(text,3.8);
  $('msg').classList.add('tutorial');
}

function resolveGuardStrike(){
  const lesson=guardLesson;
  if(lesson){lesson.attempts++;lesson.prompt=false;}
  if(guarding&&st.stam>=(heavyEnemy?24:12)){
    const perfect=!heavyEnemy&&st.time-guardRaisedAt<=guardParryWindow;
    st.stam-=perfect?6:heavyEnemy?24:12;
    st.stamT=.6;st.freeze=.065;blockShake=perfect?.12:.19;
    const impact=new THREE.Vector3(0,1.45,-1.05);
    if(perfect){
      guardStagger=guardStaggerDuration;
      guardStaggerFrom=enemy.root.position.z;
      enemy.fv-=4.2;
      st.kick.vy+=.72;
      playGuardSound('parry');
      burst(impact,34,new THREE.Vector3(0,1,0));
      if(!guardHeld)releaseGuard(true);
      say('ПАРИРОВАНИЕ',1.25);
      guardLesson=null;
    }else{
      playBlock();burst(impact,22,new THREE.Vector3(0,1,0));
      say(lesson?.attempts===1?'БЛОК · Для парирования нажми перед контактом':'БЛОК',1.45);
    }
  }else damagePlayer(heavyEnemy?22:12);
  if(st.stam<12)releaseGuard();
}

function tickGuardStagger(dt){
  guardStagger=Math.max(0,guardStagger-dt);
  enemyClock=0;
  drawKnight(0,0,0,false);
  const elapsed=guardStaggerDuration-guardStagger;
  const extension=guardLerp(guardStaggerFrom,-CFG.enemyDist+.37,guardEase(elapsed/.24));
  enemy.root.position.z=guardLerp(extension,-CFG.enemyDist,guardEase((elapsed-.69)/.34));
  const recoil=1-Math.exp(-11*guardStagger);
  left.shoulder.rotation.z+=.34*recoil;
  right.shoulder.rotation.x-=.40*recoil;
  knightLean-=.19*recoil;
  knightTurn+=.22*recoil;
}


function makeGuardViewerBridge(){
  const rig=rooms[15].guardRig;
  const joints=Object.entries(guardModel.parts).filter(([id])=>id!=='Guard');
  applyGuardPhase(rig,guardPhases.length-1,1);
  const bindPose=joints.map(([,node])=>{
    const source=rig.clones.get(node);
    return [node,source.position.clone(),source.quaternion.clone()];
  });
  const localOrigin=new THREE.Vector3(rig.room.x,0,rig.room.z-CFG.enemyDist);
  return {
    wakeDuration:guardPhases.reduce((sum,[,duration])=>sum+duration,0),
    sample(clip,time){
      const staging=clip==='wake'||clip==='seated';
      let source=enemy.root;
      let floorSword=null;
      if(staging){
        let t=clip==='seated'?0:time;
        let i=0;
        for(;i<guardPhases.length-1&&t>guardPhases[i][1];i++)t-=guardPhases[i][1];
        applyGuardPhase(rig,i,cl(t/guardPhases[i][1],0,1));
        source=rig.model;
        floorSword=rig.swordRest;
      }else{
        for(const [node,position,rotation] of bindPose){
          node.position.copy(position);node.quaternion.copy(rotation);
        }
        enemyClock=clip==='strike'?time:0;
        drawKnight(0,0,0,enemyClock>=1.965&&enemyClock<2.39);
        torso.rotation.x=knightLean;torso.rotation.y=knightTurn;
        if(clip==='fall'){
          enemy.dead=.001;fallAngle=fallVelocity=neckFall=0;
          for(let dt=time;dt>0;dt-=1/120)advanceGuardFall(Math.min(dt,1/120));
          enemy.dead=0;
        }
        for(const limb of knightLegs)positionGuardLeg(limb,0,clip!=='fall');
      }
      const rootPosition=source.position.clone();
      if(staging)rootPosition.sub(localOrigin);else rootPosition.z+=CFG.enemyDist;
      return {
        position:rootPosition.toArray(),rotation:source.quaternion.toArray(),
        joints:joints.map(([id,base])=>{
          const node=staging?rig.clones.get(base):base;
          return [id,node.position.toArray(),node.quaternion.toArray()];
        }),
        eyes:staging&&rig.clones.get(eyes[0]).visible,
        warning:!staging&&warningFlares[0].visible,
        floorSword:floorSword&&[floorSword.position.toArray(),floorSword.quaternion.toArray()]
      };
    }
  };
}
