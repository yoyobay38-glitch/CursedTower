'use strict';

const skeletonModelPath='assets/models/dead-guard.glb?v=174';
let guardAsset;
const skeletonReflectionTargets=new WeakMap();

function makeGuardRig(){
  const T=THREE,parts={};
  function joint(id,parent,x=0,y=0,z=0){
    const group=new T.Group();
    group.name=id;
    group.position.set(x,y,z);
    if(parent)parent.add(group);
    parts[id]=group;
    return group;
  }
  const root=joint('Guard');
  const hips=joint('Hips',root,0,.94);
  const torso=joint('Torso',hips);
  const cloth=joint('Cloth',hips,0,.055,0);
  const head=joint('Head',torso,0,.83);
  const jaw=joint('Jaw',head,0,-.052,-.014);
  const legs=[-1,1].map(side=>{
    const n=side<0?'R':'L';
    const leg=joint('Thigh_'+n,hips,side*.13,-.04);
    leg.rotation.z=side*.09;
    const knee=joint('Shin_'+n,leg,0,-.44);
    const foot=joint('Foot_'+n,knee,0,-.422);
    const thighMesh=joint('ThighMesh_'+n,hips,side*.13,-.04);
    const shinMesh=joint('ShinMesh_'+n,thighMesh,0,-.44);
    const footMesh=joint('FootMesh_'+n,shinMesh,0,-.422);
    return {leg,knee,foot,thighMesh,shinMesh,footMesh};
  });
  function arm(side,n){
    const shoulder=joint('Upper_'+n,torso,side*.255,.56);
    shoulder.rotation.set(-.3,0,side*.22);
    const elbow=joint('Fore_'+n,shoulder,0,-.3);
    elbow.rotation.x=-.8;
    if(n==='R'){
      const hand=joint('Hand_R',elbow,0,-.29);
      const thumb=joint('Thumb_R',hand);
      const fingers=Array.from({length:4},(_,i)=>joint('Finger_R'+i,hand,-.033,.036,.046-i*.024));
      return {shoulder,elbow,hand,thumb,fingers};
    }
    const fingers=Array.from({length:4},(_,i)=>joint('Finger_L'+i,elbow,(i-1.5)*.0165,-.337,.012));
    return {shoulder,elbow,fingers};
  }
  const right=arm(-1,'R'),left=arm(1,'L');
  const weapon=joint('Weapon',right.elbow,0,-.29);
  weapon.name='WeaponSocket';
  weapon.rotation.x=-.25;
  right.hand.quaternion.copy(weapon.quaternion);
  const eyeGeometry=new T.SphereGeometry(.006,9,6);
  const eyeMaterial=new T.MeshBasicMaterial({color:0xb4aaa0});
  const eyes=[-1,1].map(side=>{
    const eye=new T.Mesh(eyeGeometry,eyeMaterial);
    eye.position.set(side*.047,.029,.100);
    eye.visible=false;
    head.add(eye);
    return eye;
  });
  return {root,parts,hips,torso,cloth,head,jaw,legs,right,left,weapon,eyes};
}

function setGuardHand(hand,weapon,fingers,grip){
  hand.quaternion.copy(weapon.quaternion);
  for(let i=0;i<fingers.length;i++){
    fingers[i].rotation.z=(1-grip)*(.58+i*.09);
  }
}

const soleEnvelope=[[-.048,-.034,-.065],[.048,-.034,-.065],
  [-.061,-.034,.073],[.061,-.034,.073],[-.054,-.034,.209],[.054,-.034,.209],
  [-.015,-.034,.247],[.015,-.034,.247]];
const legHip=new THREE.Vector3(),legKnee=new THREE.Vector3(),legAnkle=new THREE.Vector3();
const authoredHip=new THREE.Vector3();
const legAim=new THREE.Vector3(),legBend=new THREE.Vector3(),legTarget=new THREE.Vector3();
const legBefore=new THREE.Vector3(),legAfter=new THREE.Vector3(),legForward=new THREE.Vector3();
const legRotation=new THREE.Quaternion(),legParent=new THREE.Quaternion(),legSwing=new THREE.Quaternion();
const ankleRotation=new THREE.Quaternion(),soleLevel=new THREE.Quaternion();
const upDirection=new THREE.Vector3(0,1,0);

function pointLegMesh(object,parent,rotation){
  parent.getWorldQuaternion(legParent);
  object.quaternion.copy(rotation).premultiply(legParent.invert());
}

function positionGuardLeg({leg,knee,foot,thighMesh,shinMesh,footMesh},floor,planted){
  thighMesh.position.copy(leg.position);
  leg.updateWorldMatrix(true,true);
  foot.getWorldQuaternion(ankleRotation);
  const world=foot.matrixWorld.elements;
  let bottom=Infinity;
  for(const [x,y,z] of soleEnvelope)bottom=Math.min(bottom,world[1]*x+world[5]*y+world[9]*z+world[13]);
  if(!planted&&bottom>=floor-.001){
    thighMesh.quaternion.copy(leg.quaternion);
    shinMesh.quaternion.copy(knee.quaternion);
    footMesh.quaternion.copy(foot.quaternion);
    return;
  }

  authoredHip.setFromMatrixPosition(leg.matrixWorld);
  legHip.copy(authoredHip);
  legKnee.setFromMatrixPosition(knee.matrixWorld);
  legAnkle.setFromMatrixPosition(foot.matrixWorld);
  // Only the rendered leg receives the floor constraint; gameplay joints
  // retain their authored curves, including the fall and finishing poses.
  const straighten=THREE.MathUtils.smoothstep(floor-bottom,.012,.080);
  if(straighten>0){
    legForward.set(0,0,1).applyQuaternion(ankleRotation).setY(0);
    soleLevel.setFromAxisAngle(upDirection,Math.atan2(legForward.x,legForward.z));
    ankleRotation.slerp(soleLevel,straighten);
  }
  legTarget.copy(legAnkle);
  let support=Infinity;
  for(const [x,y,z] of soleEnvelope){
    support=Math.min(support,legAfter.set(x,y,z).applyQuaternion(ankleRotation).y);
  }
  legTarget.y=floor-support+.001;
  legAim.subVectors(legTarget,legHip);
  // If the authored pelvis lifts beyond a straight support leg, seat the
  // mesh under its fauld instead of stretching the shaft or dragging the toe.
  const verticalReach=Math.sqrt(Math.max(0,.860*.860-legAim.x*legAim.x-legAim.z*legAim.z));
  const hipDrop=planted?THREE.MathUtils.clamp(-legAim.y-verticalReach,0,.13):0;
  if(hipDrop>0){
    legHip.y-=hipDrop;
    legAim.y+=hipDrop;
    thighMesh.parent.getWorldQuaternion(legParent);
    thighMesh.position.add(legAfter.set(0,-hipDrop,0).applyQuaternion(legParent.invert()));
  }
  const distance=THREE.MathUtils.clamp(legAim.length(),.025,.860);
  legAim.normalize();
  legTarget.copy(legHip).addScaledVector(legAim,distance);
  legBend.subVectors(legKnee,legHip);
  legBend.addScaledVector(legAim,-legBend.dot(legAim));
  if(legBend.lengthSq()<1e-7)legBend.set(0,0,1).addScaledVector(legAim,-legAim.z);
  const along=(.44*.44-.422*.422+distance*distance)/(2*distance);
  legBend.normalize().multiplyScalar(Math.sqrt(Math.max(0,.44*.44-along*along)));
  legAfter.copy(legAim).multiplyScalar(along).add(legBend);
  legBefore.subVectors(legKnee,authoredHip).normalize();
  leg.getWorldQuaternion(legRotation);
  legSwing.setFromUnitVectors(legBefore,legAfter.normalize());
  pointLegMesh(thighMesh,thighMesh.parent,legRotation.premultiply(legSwing));

  legAfter.multiplyScalar(.44).add(legHip);
  legAfter.subVectors(legTarget,legAfter).normalize();
  legBefore.subVectors(legAnkle,legKnee).normalize();
  knee.getWorldQuaternion(legRotation);
  legSwing.setFromUnitVectors(legBefore,legAfter);
  pointLegMesh(shinMesh,thighMesh,legRotation.premultiply(legSwing));
  pointLegMesh(footMesh,shinMesh,ankleRotation);
}

function poseGuardWeapon(socket,arm,time,windup,followThrough){
  const smooth=THREE.MathUtils.smoothstep;
  // Pronation brings the edge into the cutting plane. The small pitch/yaw
  // offsets let the blade clear the new shoulder and brow plates.
  const clearance=smooth(time,1.97,2.104)*(1-smooth(time,2.610,2.84));
  const pitch=.145*clearance*(1-smooth(time,2.476,2.53));
  const outside=-.12*smooth(time,2.485,2.523)*(1-smooth(time,2.575,2.64));
  const roll=-1.48*smooth(time,1.92,2.29)*(1-smooth(time,2.53,2.90));
  socket.rotation.set(-.25-.35*windup+.35*followThrough+pitch,-.15*clearance+outside,roll);
  setGuardHand(arm.hand,socket,arm.fingers,1);
}

function getSkeletonReflection(renderer){
  if(skeletonReflectionTargets.has(renderer))return skeletonReflectionTargets.get(renderer).texture;
  const T=THREE,canvas=document.createElement('canvas');
  canvas.width=128;canvas.height=64;
  const ctx=canvas.getContext('2d');
  const tone=ctx.createLinearGradient(0,0,0,64);
  tone.addColorStop(0,'#555863');tone.addColorStop(.48,'#2b3038');tone.addColorStop(1,'#191716');
  ctx.fillStyle=tone;ctx.fillRect(0,0,128,64);
  for(const [x,y,w,h,core,edge] of [
    [32,15,24,15,'#ffdfa9','#e4b27a00'],
    [95,24,13,20,'#ccd7ee','#869fb400'],[61,7,25,10,'#bfc4c8','#a2b1cb00']
  ]){
    ctx.save();ctx.translate(x,y);ctx.scale(w,h);
    const panel=ctx.createRadialGradient(0,0,.18,0,0,1);
    panel.addColorStop(0,core);panel.addColorStop(1,edge);
    ctx.fillStyle=panel;ctx.fillRect(-1,-1,2,2);ctx.restore();
  }
  const texture=new T.CanvasTexture(canvas);
  texture.encoding=T.sRGBEncoding;
  texture.mapping=T.EquirectangularReflectionMapping;
  const pmrem=new T.PMREMGenerator(renderer);
  const result=pmrem.fromEquirectangular(texture);
  pmrem.dispose();texture.dispose();
  skeletonReflectionTargets.set(renderer,result);
  return result.texture;
}

function loadGuardAsset(){
  if(!guardAsset)guardAsset=new THREE.GLTFLoader().loadAsync(skeletonModelPath);
  return guardAsset;
}

function assetPartTarget(name){
  if(!name.startsWith('Armor_'))return name;
  return name.slice(6,name.lastIndexOf('_'));
}

async function mountGuardAsset(rig,renderer,reflectionStrength=1.45){
  const {scene}=await loadGuardAsset();
  const reflection=getSkeletonReflection(renderer);
  const materials=new Set();
  const armor=[],attachments=[];
  scene.traverse(node=>{if(node.userData.guardAttachment)attachments.push(node);});
  if(!attachments.length)throw new Error('В GLB отсутствуют точки крепления стражника.');
  for(const source of attachments){
    const part=assetPartTarget(source.name);
    const target=rig.parts[part.replace(/^(Thigh|Shin|Foot)_/, '$1Mesh_')];
    if(!target)throw new Error('Неизвестный узел модели стражника: '+source.name);
    const model=source.clone(true);
    model.userData.guardAsset=true;
    model.traverse(object=>{
      if(!object.isMesh)return;
      for(const material of (Array.isArray(object.material)?object.material:[object.material])){
        material.envMap=reflection;
        material.envMapIntensity=reflectionStrength;
        if(reflectionStrength>2&&material.metalness>.6&&material.map){
          material.emissiveMap=material.map;
          material.userData.guardAmbient=[.23,.27,.31];
        }
        materials.add(material);
      }
    });
    target.add(model);
    if(source.name.startsWith('Armor_')){
      armor.push({id:source.name,obj:model,parent:target,
        p:model.position.clone(),q:model.quaternion.clone(),s:model.scale.clone(),off:false});
    }
  }
  return {armor,materials:[...materials]};
}

function mirrorGuardAppearance(rig,cloneMap,swordRest){
  for(const part of Object.values(rig.parts)){
    const destination=cloneMap.get(part);
    if(!destination)continue;
    for(const child of part.children){
      if(cloneMap.has(child))continue;
      if(!child.userData.guardAsset)continue;
      const piece=child.clone(true);
      destination.add(piece);
      if(part===rig.weapon)swordRest.add(child.clone(true));
    }
  }
}
