'use strict';

const skeletonModelPath='assets/models/dead-guard.glb?v=173';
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
    return {leg,knee,foot};
  });
  function arm(side,n){
    const shoulder=joint('Upper_'+n,torso,side*.255,.56);
    shoulder.rotation.set(-.3,0,side*.22);
    const elbow=joint('Fore_'+n,shoulder,0,-.3);
    elbow.rotation.x=-.8;
    if(n==='R'){
      const hand=joint('Hand_R',elbow,0,-.29);
      const thumb=joint('Thumb_R',hand);
      const fingers=Array.from({length:4},(_,i)=>joint('Finger_R'+i,hand,-.023,.029,.034-i*.022));
      return {shoulder,elbow,hand,thumb,fingers};
    }
    const fingers=Array.from({length:4},(_,i)=>joint('Finger_L'+i,elbow,(i-1.5)*.016,-.337,.012));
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
    const target=rig.parts[assetPartTarget(source.name)];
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
