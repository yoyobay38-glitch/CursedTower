'use strict';

const guardianThree=THREE;
const guardianDir='assets/models/guardian/';
const guardianVersion='185';
let guardianPresentation;

// Source times in seconds. Combo clips supply individual cuts. Damage and
// warnings continue to use the original encounter clock.
const guardCuts={
  normal:[
    ['A097_Left_Slash',.28,.77,1.05],
    ['A219_Right_hand_Sword_Slash',.20,.60,1.06],
    ['A240_Thrust_Slash',.42,.87,1.16],
    ['A092_Double_Combo_Attack',.34,.70,1.03],
    ['A105_Triple_Combo_Attack',.43,.77,1.03],
    ['A105_Triple_Combo_Attack',1.22,1.57,1.97],
    ['A092_Double_Combo_Attack',1.40,1.77,2.14]
  ],
  heavy:[
    ['A242_Charged_Slash',.65,1.20,1.68],
    ['A221_Charged_Upward_Slash',.66,1.067,1.34],
    ['A220_Shield_Push_Left',.73,1.167,1.44]
  ]
};
const guardBlocks=['A138_Block1','A139_Block2','A140_Block3','A141_Block4','A142_Block5',
  'A143_Block6','A144_Block8','A145_Block9','A146_Block10'];
const guardHits=['A171_Hit_Reaction_to_Waist','A178_Hit_Reaction','A179_Hit_Reaction_1'];
const smoothGuardian=t=>{t=Math.min(1,Math.max(0,t));return t*t*(3-2*t);};

function loadGuardianPresentation(config){
  const loader=new guardianThree.GLTFLoader();
  const url=name=>guardianDir+name+'?v='+guardianVersion;
  return Promise.all([
    loader.loadAsync(url('guard.glb')), loader.loadAsync(url('guard-motions.glb')),
    loader.loadAsync(url('guard-gear.glb')), new guardianThree.TextureLoader().loadAsync(url('guard-parts.png'))
  ]).then(([body,motion,gear,parts])=>{
    guardianPresentation=new GuardianPresentation(config,body,motion,gear,parts);
    return guardianPresentation;
  }).catch(error=>{console.error('Не удалось загрузить модель стражника',error);return null;});
}

class GuardianPresentation {
  constructor(config,body,motion,gear,parts){
    const T=guardianThree;
    this.config=config;
    this.model=body.scene;
    this.model.name='GuardianMotion';
    this.model.traverse(node=>{if(node.isSkinnedMesh)this.skin=node;});
    this.bones=new Map(this.skin.skeleton.bones.map(bone=>[bone.name,bone]));
    this.model.updateMatrixWorld(true);
    this.rest=new Map([...this.bones].map(([name,node])=>[name,{
      p:node.position.clone(),q:node.quaternion.clone(),s:node.scale.clone(),
      world:node.getWorldPosition(new T.Vector3()), orientation:node.getWorldQuaternion(new T.Quaternion())
    }]));
    this.hip=this.bones.get('Hips');
    this.model.visible=false;
    config.scene.add(this.model);

    this.parts=parts;
    parts.flipY=false;parts.minFilter=T.NearestFilter;parts.magFilter=T.NearestFilter;
    parts.generateMipmaps=false;parts.needsUpdate=true;
    this.armorHidden=new Float32Array(11);
    this.cutHidden=new Float32Array(4);
    this.sourceMaterial=this.skin.material;
    this.skin.material=this.partMaterial(this.armorHidden,this.cutHidden);
    this.skin.frustumCulled=false;

    this.mixer=new T.AnimationMixer(this.model);
    this.clips=new Map(motion.animations.map(clip=>[clip.name,clip]));
    if(this.clips.size!==23)throw Error('Ожидалось 23 клипа стражника');
    for(const clip of this.clips.values()){
      const action=this.mixer.clipAction(clip);
      action.setLoop(T.LoopOnce,1);
      action.clampWhenFinished=true;
    }
    this.sword=gear.scene.getObjectByName('Weapon');
    this.shield=gear.scene.getObjectByName('Shield');
    this.sword.removeFromParent?.();
    this.shield.removeFromParent?.();
    this.swordMount=new T.Group();
    this.swordMount.position.set(2.6,13.4,.4);
    this.swordMount.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),new T.Vector3(.10,-.05,-1).normalize());
    this.swordMount.rotateZ(.50);
    this.swordMount.scale.setScalar(100);
    this.bones.get('RightHand').add(this.swordMount);
    this.swordMount.add(this.sword);
    this.shield.position.set(-3.1,12.6,.3);
    this.shield.scale.setScalar(100);this.shield.rotation.set(-.12,1.69,-.22);
    this.bones.get('LeftHand').add(this.shield);

    this.v=new T.Vector3();this.w=new T.Vector3();this.p=new T.Vector3();this.scale=new T.Vector3();
    this.q=new T.Quaternion();this.r=new T.Quaternion();this.headRotation=new T.Quaternion();
    this.hostPosition=new T.Vector3();this.hostOrientation=new T.Quaternion();
    this.detached=new Map();this.lastClock=0;this.nextNormal=-1;this.nextHeavy=-1;this.nextBlock=-1;this.nextHit=-1;
    this.guardTime=0;this.hitTime=0;this.combat=false;
    this.cut=guardCuts.normal[0];
    const attr=this.skin.geometry.attributes;
    this.soles=[];
    for(let i=0;i<attr.position.count;i++){
      if(attr.position.getY(i)<.067 && i%4===0)this.soles.push(i);
    }

    this.cuffs=new Map();
    for(const [joint,slot] of [['RightForeArm',6],['LeftForeArm',7]]){
      const armor=config.armor.find(part=>config.slots.get(part.parent)===slot);
      const cuff=armor.obj.clone(true);
      cuff.traverse(node=>{node.visible=true;});
      cuff.scale.setScalar(100);cuff.rotateX(Math.PI);
      this.bones.get(joint).add(cuff);
      this.cuffs.set(slot,cuff);
    }
    // Keep the original bounds, visibility checks and interaction raycasts.
    const proxyMaterial=new T.MeshBasicMaterial({visible:false});
    for(const root of [config.root,config.staged.model]){
      root.traverse(node=>{
        if(node.isMesh&&!config.staged.emblem.getObjectById(node.id))node.material=proxyMaterial;
      });
    }
    this.retgt=config.rootParts;
    this.stagedRetgt=Object.fromEntries(Object.entries(this.retgt).map(([name,node])=>[name,config.staged.clones.get(node)]));
  }

  partMaterial(armor,cut,slot=0,region=0){
    const material=this.sourceMaterial.clone();
    const parts=this.parts;
    material.onBeforeCompile=shader=>{
      shader.uniforms.guardParts={value:parts};
      shader.uniforms.guardArmor={value:armor};
      shader.uniforms.guardCut={value:cut};
      shader.uniforms.guardOnly={value:new guardianThree.Vector2(slot,region)};
      shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 guardUv;')
        .replace('#include <uv_vertex>','#include <uv_vertex>\nguardUv=uv;');
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>',
        '#include <common>\nvarying vec2 guardUv; uniform sampler2D guardParts; uniform float guardArmor[11]; uniform float guardCut[4]; uniform vec2 guardOnly;')
        .replace('#include <alphatest_fragment>',`#include <alphatest_fragment>
          vec2 ids=floor(texture2D(guardParts,guardUv).rg*vec2(255.0/16.0,255.0/64.0)+0.5);
          if (guardOnly.x>0.0 && abs(ids.x-guardOnly.x)>0.1) discard;
          if (guardOnly.y>0.0 && abs(ids.y-guardOnly.y)>0.1) discard;
          for(int i=1;i<11;i++){if(abs(ids.x-float(i))<0.1 && guardArmor[i]>0.5) discard;}
          for(int i=1;i<4;i++){if(abs(ids.y-float(i))<0.1 && guardCut[i]>0.5) discard;}
        `);
    };
    return material;
  }

  poseClip(name,time){
    if(this.action?.getClip().name!==name){
      this.mixer.stopAllAction();
      const clip=this.clips.get(name);
      this.action=this.mixer.clipAction(clip).reset().play();
    }
    this.action.paused=false;
    this.action.enabled=true;
    this.mixer.setTime(Math.min(time,this.action.getClip().duration));
    for(const bone of this.bones.values())bone.quaternion.normalize();
    this.sampledClip=name;
  }

  resetPose(){
    if(this.action){this.mixer.stopAllAction();this.action=null;}
    for(const [name,bone] of this.bones){
      const rest=this.rest.get(name);
      bone.position.copy(rest.p);bone.quaternion.copy(rest.q);bone.scale.copy(rest.s);
    }
    this.sampledClip=null;
  }

  anchor(host,offset=0){
    host.updateWorldMatrix(true,false);
    host.matrixWorld.decompose(this.hostPosition,this.hostOrientation,this.scale);
    this.model.position.copy(this.hostPosition);
    this.model.position.y+=offset;
    this.model.quaternion.copy(this.hostOrientation);
    this.model.scale.setScalar(1);
    this.model.updateMatrixWorld(true);
  }

  baseBody(host,rootPose){
    this.resetPose();this.anchor(host);
    const H=rootPose.Hips;
    this.hip.position.x+=H.position.x*100;
    this.hip.position.y+=(H.position.y-.94)*100;
    this.hip.position.z+=H.position.z*100;
    this.bodyRotation('Spine',rootPose.Torso.quaternion);
    this.headRotation.multiplyQuaternions(rootPose.Torso.quaternion,rootPose.Head.quaternion);
    this.bodyRotation('Head',this.headRotation);
    this.model.updateMatrixWorld(true);
  }

  bodyRotation(name,relative){
    const node=this.bones.get(name);
    this.q.copy(relative).multiply(this.rest.get(name).orientation);
    this.q.premultiply(this.hostOrientation);
    node.parent.getWorldQuaternion(this.r).invert();
    node.quaternion.copy(this.q).premultiply(this.r);
    node.updateWorldMatrix(true,true);
  }

  aimJoint(name,next,worldTarget){
    const node=this.bones.get(name);
    const child=this.bones.get(next);
    node.getWorldPosition(this.v);
    child.getWorldPosition(this.w).sub(this.v).normalize();
    this.p.copy(worldTarget).sub(this.v).normalize();
    if(this.p.lengthSq()<.5)return;
    this.q.setFromUnitVectors(this.w,this.p);
    node.getWorldQuaternion(this.r);
    this.q.multiply(this.r);
    node.parent.getWorldQuaternion(this.r).invert();
    node.quaternion.copy(this.q).premultiply(this.r);
    node.updateWorldMatrix(true,true);
  }

  legacyPose(host,pose,weapon){
    this.baseBody(host,pose);
    const target=new guardianThree.Vector3();
    for(const side of ['Left','Right']){
      const arm=pose[side+'Arm'],fore=pose[side+'ForeArm'];
      fore.getWorldPosition(target);
      this.aimJoint(side+'Arm',side+'ForeArm',target);
      fore.localToWorld(target.set(0,-.29,0));
      this.aimJoint(side+'ForeArm',side+'Hand',target);
      const shin=pose[side+'Leg'],foot=pose[side+'Foot'];
      shin.getWorldPosition(target);
      this.aimJoint(side+'UpLeg',side+'Leg',target);
      foot.getWorldPosition(target);
      this.aimJoint(side+'Leg',side+'Foot',target);
      this.bodyRotation(side+'Foot',foot.quaternion);
    }
    this.sword.visible=false;
    this.shield.visible=host===this.config.root&&!this.cutHidden[2];
    this.floorSword(host,weapon);
  }

  floorSword(host,weapon){
    if(!this.stagedSword){
      this.stagedSword=this.sword.clone(true);
      this.config.scene.add(this.stagedSword);
    }
    this.stagedSword.visible=Boolean(weapon);
    if(weapon){
      weapon.updateWorldMatrix(true,false);
      weapon.matrixWorld.decompose(this.stagedSword.position,this.stagedSword.quaternion,this.stagedSword.scale);
      const {model,held}=this.config.staged;
      const pickup=host===model?1-smoothGuardian(held.getWorldPosition(this.v).distanceTo(this.stagedSword.position)/.16):1;
      if(pickup>0){
        const hand=this.bones.get('RightHand');
        this.q.copy(this.swordMount.quaternion).invert().premultiply(this.stagedSword.quaternion);
        hand.parent.getWorldQuaternion(this.r).invert();
        hand.quaternion.slerp(this.q.premultiply(this.r),pickup);
        this.sword.getWorldPosition(this.v);
        this.stagedSword.position.lerp(this.v,pickup);
      }
      this.stagedSword.updateMatrixWorld(true);
    }
  }

  sampleCombat(state){
    const {clock,heavy,dt,hit,stagger,flash,recoil}=state;
    if(!this.combat||clock<this.lastClock && !stagger){
      const count=heavy?'nextHeavy':'nextNormal';
      const cuts=heavy?guardCuts.heavy:guardCuts.normal;
      this.cut=cuts[(++this[count])%cuts.length];
    }
    this.combat=true;
    this.lastClock=clock;
    if(hit&&!this.lastHit){
      this.hitTime=.48;this.hitClip=guardHits[(++this.nextHit)%guardHits.length];
    }
    this.lastHit=hit;
    this.hitTime=Math.max(0,this.hitTime-dt);
    this.guardTime=Math.max(0,this.guardTime-dt);
    const [cut,start,contact,end]=this.cut;
    let clip,time;
    if(stagger){
      clip='A147_Sword_Parry';
      time=this.clips.get(clip).duration*smoothGuardian(1-stagger/1.03);
    }else if(this.guardTime>0 && clock>2.39){
      clip=this.guardClip;
      time=this.clips.get(clip).duration*.60*smoothGuardian(1-this.guardTime/.52);
    }else if(this.hitTime>0 && clock<1.6){
      clip=this.hitClip;time=this.clips.get(clip).duration*smoothGuardian(1-this.hitTime/.48);
    }else if(clock<1.60){
      clip=clock<1?'A000_Idle':'A002_Alert';
      time=clock<1?clock:clock-1;
    }else{
      clip=cut;
      time=clock<2.39
        ? start+(contact-start)*Math.min(1,(clock-1.6)/.79)
        : contact+(end-contact)*Math.min(1,(clock-2.39)/.71);
    }
    // Fade between clip poses on presentation time. Time and damage in the
    // encounter are independent from this layer.
    const transition=this.staged||(this.sampledClip&&this.sampledClip!==clip);
    if(transition){
      this.blendPose=[...this.bones.values()].map(bone=>[bone.position.clone(),bone.quaternion.clone(),bone.scale.clone()]);
      this.blendElapsed=0;
    }
    this.poseClip(clip,time);
    if(this.blendPose){
      this.blendElapsed+=dt;
      const weight=1-smoothGuardian(this.blendElapsed/.15);
      let i=0;
      for(const bone of this.bones.values()){
        const [p,q,s]=this.blendPose[i++];
        bone.position.lerp(p,weight);bone.quaternion.slerp(q,weight);bone.scale.lerp(s,weight);
      }
      if(weight===0)this.blendPose=null;
    }
    // The existing controller owns the ground-plane root translation.
    const hip=this.rest.get('Hips').p;
    const clamp=offset=>Math.min(6,Math.max(-6,offset));
    this.hip.position.x=hip.x+clamp(this.hip.position.x-hip.x)*.5;
    this.hip.position.z=hip.z+clamp(this.hip.position.z-hip.z)*.5;
    this.bones.get('Spine').rotateZ(recoil*.20);
    this.anchor(this.config.root);
    let floor=Infinity;
    const attr=this.skin.geometry.attributes.position;
    for(const i of this.soles){
      this.v.fromBufferAttribute(attr,i);
      this.skin.boneTransform(i,this.v).applyMatrix4(this.skin.matrixWorld);
      floor=Math.min(floor,this.v.y);
    }
    if(floor<0 || floor>.035){
      this.model.position.y-=Math.min(.18,Math.max(-.18,floor-.012));
      this.model.updateMatrixWorld(true);
    }
    this.sword.visible=true;this.shield.visible=true;
    if(this.stagedSword)this.stagedSword.visible=false;
    this.skin.material.emissive.setRGB(flash*.17,flash*.065,flash*.035);
  }

  noteBlock(){
    this.guardClip=guardBlocks[(++this.nextBlock)%guardBlocks.length];
    this.guardTime=.52;
  }

  sync(state){
    const {staged,combat,legacy}=state;
    this.model.visible=staged||combat;
    if(!this.model.visible){
      this.combat=false;this.staged=false;this.blendPose=null;
      if(this.stagedSword)this.stagedSword.visible=false;
      return;
    }
    if(staged){
      this.combat=false;this.blendPose=null;
      this.armorHidden.fill(0);this.cutHidden.fill(0);
      this.legacyPose(this.config.staged.model,this.stagedRetgt,this.config.staged.swordRest);
    }else{
      if(legacy)this.legacyPose(this.config.root,this.retgt,this.cutHidden[1]?null:this.config.rootParts.Sword);
      else this.sampleCombat(state);
      this.syncDrops();
    }
    this.staged=staged;
    for(const [slot,cuff] of this.cuffs)cuff.visible=!this.armorHidden[slot]&&!this.cutHidden[slot===6?1:2];
  }

  snapshot(target,slot=0,region=0){
    const T=guardianThree;
    target.updateWorldMatrix(true,false);
    const geometry=this.skin.geometry.clone();
    const position=geometry.attributes.position;
    const inv=new T.Matrix4().copy(target.matrixWorld).invert();
    this.model.updateMatrixWorld(true);
    for(let i=0;i<position.count;i++){
      this.v.fromBufferAttribute(this.skin.geometry.attributes.position,i);
      this.skin.boneTransform(i,this.v).applyMatrix4(this.skin.matrixWorld).applyMatrix4(inv);
      position.setXYZ(i,this.v.x,this.v.y,this.v.z);
    }
    geometry.deleteAttribute('skinIndex');geometry.deleteAttribute('skinWeight');
    geometry.computeVertexNormals();geometry.computeBoundingSphere();
    const mesh=new T.Mesh(geometry,this.partMaterial(this.armorHidden.slice(),this.cutHidden.slice(),slot,region));
    mesh.frustumCulled=false;
    return mesh;
  }

  detach(proxy,slot=0,region=0){
    if(!this.model.visible)return;
    let mesh;
    if(slot===6||slot===7){
      const cuff=this.cuffs.get(slot);
      cuff.updateWorldMatrix(true,true);proxy.updateWorldMatrix(true,true);
      mesh=cuff.clone(true);
      mesh.traverse(node=>{node.visible=true;});
      const relative=new guardianThree.Matrix4().copy(proxy.matrixWorld).invert().multiply(cuff.matrixWorld);
      const group=new guardianThree.Group();
      relative.decompose(mesh.position,mesh.quaternion,mesh.scale);
      group.add(mesh);mesh=group;
    }else{
      mesh=this.snapshot(proxy,slot,region);
      if(region===1||region===2){
        const gear=region===2?this.shield:this.stagedSword?.visible?this.stagedSword:this.sword;
        const copy=gear.clone(true);
        gear.updateWorldMatrix(true,true);
        const relative=new guardianThree.Matrix4().copy(proxy.matrixWorld).invert().multiply(gear.matrixWorld);
        relative.decompose(copy.position,copy.quaternion,copy.scale);
        copy.visible=true;mesh.add(copy);
      }
    }
    this.detached.set(proxy,mesh);
    this.config.scene.add(mesh);
    mesh.matrixAutoUpdate=false;
    if(slot)this.armorHidden[slot]=1;
    if(region)this.cutHidden[region]=1;
    this.syncDrops();
  }

  syncDrops(){
    for(const [proxy,mesh] of this.detached){
      proxy.updateWorldMatrix(true,false);
      mesh.matrix.copy(proxy.matrixWorld);mesh.matrixWorldNeedsUpdate=true;
    }
  }

  aftermath(target){
    const body=this.snapshot(target);
    target.add(body);
    this.syncDrops();
    target.updateWorldMatrix(true,false);
    for(const mesh of this.detached.values()){
      const copy=mesh.clone(true);
      target.add(copy);
      copy.matrix.copy(target.matrixWorld).invert().multiply(mesh.matrix);
      copy.matrixWorldNeedsUpdate=true;
    }
    this.detached.forEach(mesh=>this.config.scene.remove(mesh));
    this.detached.clear();this.armorHidden.fill(0);this.cutHidden.fill(0);
    this.combat=false;
  }
}
