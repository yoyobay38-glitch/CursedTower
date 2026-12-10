'use strict';

const GUARD = THREE;
const bindNames = {
  Hips: 'Hips', Spine: 'Torso', Head: 'Head',
  LeftArm: 'Upper_L', LeftForeArm: 'Fore_L', LeftHand: 'Hand_L',
  RightArm: 'Upper_R', RightForeArm: 'Fore_R', RightHand: 'Hand_R',
  LeftUpLeg: 'ThighMesh_L', LeftLeg: 'ShinMesh_L', LeftFoot: 'FootMesh_L',
  RightUpLeg: 'ThighMesh_R', RightLeg: 'ShinMesh_R', RightFoot: 'FootMesh_R'
};

function indexGuardModel(gltf, mask) {
  const scene = gltf.scene;
  scene.name = 'GuardianMotion';
  const bones = new Map(), meshes = [];
  const clothing = {value: new GUARD.Vector3()};
  scene.traverse(node => {
    if (node.isBone) bones.set(node.name, node);
    if (!node.isSkinnedMesh) return;
    node.frustumCulled = false;
    const original = node.material;
    const clay = new GUARD.MeshStandardMaterial({color: 0x8f8e8b, roughness: .89,
      side: original.side, skinning:true});
    for (const material of [original, clay]) {
      material.onBeforeCompile = shader => {
        shader.uniforms.guardParts = {value: mask};
        shader.uniforms.guardHide = clothing;
        shader.vertexShader = shader.vertexShader.replace('#include <common>',
          '#include <common>\nvarying vec2 guardUv;').replace('#include <uv_vertex>',
          '#include <uv_vertex>\nguardUv = uv;');
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>',
          '#include <common>\nvarying vec2 guardUv; uniform sampler2D guardParts; uniform vec3 guardHide;')
          .replace('#include <alphatest_fragment>',
            '#include <alphatest_fragment>\nif (dot(step(vec3(.5), texture2D(guardParts, guardUv).rgb), guardHide) > .5) discard;');
      };
    }
    meshes.push({node, original, clay});
  });
  const skeleton = new GUARD.SkeletonHelper(scene);
  skeleton.material.depthTest = false;
  skeleton.material.transparent = true;
  skeleton.material.opacity = .74;
  skeleton.renderOrder = 5;
  const mixer = new GUARD.AnimationMixer(scene);
  return {scene, bones, meshes, clothing, skeleton, mixer};
}

function guardShield() {
  const group = new GUARD.Group();
  group.name = 'ShieldSocket';
  const metal = new GUARD.MeshStandardMaterial({color: 0x343c43, roughness: .65, metalness: .42});
  const band = new GUARD.MeshStandardMaterial({color: 0x91704a, roughness: .58, metalness: .44});
  const hide = new GUARD.MeshStandardMaterial({color: 0x342921, roughness: .95});

  const outline = [
    [0,.29],[-.104,.274],[-.186,.228],[-.198,.070],[-.161,-.104],[-.098,-.228],[0,-.33],
    [.098,-.228],[.161,-.104],[.198,.070],[.186,.228],[.104,.274],
  ];
  const outer = outline.map(([x,y]) => new GUARD.Vector3(x, y, .075 - .24*Math.abs(x)));
  const inner = outer.map(v => v.clone().set(v.x*.89, v.y*.90, v.z+.009));
  const back = outer.map(v => v.clone().setZ(v.z-.030));
  const verts = [...outer,...inner,...back,new GUARD.Vector3(0,0,.119),new GUARD.Vector3(0,0,.051)];
  const n = outline.length, triangles = [[], [], []];

  for (let i=0;i<n;i++) {
    const j=(i+1)%n;
    triangles[0].push(3*n,n+i,n+j);
    triangles[1].push(i,j,n+j,i,n+j,n+i, i,2*n+i,2*n+j,i,2*n+j,j);
    triangles[2].push(3*n+1,2*n+j,2*n+i);
  }
  const shell = new GUARD.BufferGeometry();
  shell.setAttribute('position',new GUARD.Float32BufferAttribute(verts.flatMap(v=>v.toArray()),3));
  shell.setIndex(triangles.flat());
  let offset=0;
  triangles.forEach((list,i)=>{shell.addGroup(offset,list.length,i);offset+=list.length;});
  shell.computeVertexNormals();
  group.add(new GUARD.Mesh(shell,[metal,band,hide]));
  const hub = new GUARD.Mesh(new GUARD.SphereGeometry(.052,14,8),band);
  hub.position.z=.109;hub.scale.z=.48;group.add(hub);
  const grip = new GUARD.Mesh(new GUARD.BoxGeometry(.047,.122,.045),hide);
  grip.rotation.z=.16;grip.position.set(.014,0,.006);
  group.add(grip);
  for (let i=0;i<n;i++) {
    const rivet=new GUARD.Mesh(new GUARD.SphereGeometry(.007,8,6),band);
    rivet.position.copy(outer[i]).lerp(inner[i],.52); rivet.position.z+=.003;
    group.add(rivet);
  }
  return group;
}

function mountLabEquipment(actor, swordTemplate) {
  const sword = swordTemplate.clone(true);
  sword.position.set(2.6,13.4,.4);
  sword.scale.setScalar(100);
  sword.quaternion.setFromUnitVectors(new GUARD.Vector3(0,0,1),new GUARD.Vector3(.10,-.05,-1).normalize());
  sword.rotateZ(.50);
  actor.bones.get('RightHand').add(sword);
  actor.sword = sword;
  const shield = guardShield();
  shield.position.set(-3.1,12.6,.3);
  shield.scale.setScalar(100);
  shield.rotation.set(-.12,1.69,-.22);
  actor.bones.get('LeftHand').add(shield);
  actor.shield = shield;
  actor.equipmentMaterials=new Map();
  for (const item of [sword,shield]) item.traverse(node=>{
    if (node.isMesh) actor.equipmentMaterials.set(node,node.material);
  });
}

function mountOldLabRig(rig, appearance, original) {
  const {root, parts, right, left, legs, weapon} = rig;
  const armL = new GUARD.Group();
  armL.position.set(0,-.29,0);left.elbow.add(armL);parts.Hand_L=armL;
  const shield = guardShield();
  shield.position.set(.010,-.035,.011);shield.rotation.y=.7;
  armL.add(shield);
  root.updateMatrixWorld(true);
  original.scene.updateMatrixWorld(true);
  for (const {leg,knee,foot,thighMesh,shinMesh,footMesh} of legs) {
    thighMesh.quaternion.copy(leg.quaternion);
    shinMesh.quaternion.copy(knee.quaternion);
    footMesh.quaternion.copy(foot.quaternion);
  }
  const q = () => new GUARD.Quaternion();
  const v = () => new GUARD.Vector3();
  const links = Object.entries(bindNames).map(([name,target]) => {
    const src = original.bones.get(name), dst = parts[target];
    const inverse = src.getWorldQuaternion(q()).invert();
    const rest = dst.getWorldQuaternion(q());
    return {src,dst,inverse,rest,local:dst.quaternion.clone()};
  });
  const originalHip=original.bones.get('Hips');
  const reference=originalHip.getWorldPosition(v());
  const oldHips=rig.hips.position.clone();
  const matrix = q(), parent = q(), hip = v();
  const meshMaterials = new Map();
  root.traverse(node=>{if(node.isMesh)meshMaterials.set(node,node.material);});
  const debugBones = new GUARD.BufferGeometry();
  const boneStarts=[...links.map(({dst})=>dst.parent),rig.torso,rig.torso];
  const boneEnds=[...links.map(({dst})=>dst),right.shoulder,left.shoulder];
  const segments=new Float32Array(boneStarts.length*6);
  debugBones.setAttribute('position',new GUARD.BufferAttribute(segments,3));
  const skeleton=new GUARD.LineSegments(debugBones,
    new GUARD.LineBasicMaterial({color:0xd6a55b,depthTest:false,transparent:true,opacity:.78}));
  skeleton.frustumCulled=false;
  skeleton.renderOrder=5;

  const restPosition=root.position.clone();
  function pose(active, showBones) {
    if (active) {
      root.quaternion.copy(original.scene.quaternion);
      root.position.copy(original.scene.position);
      originalHip.getWorldPosition(hip).sub(root.position).applyQuaternion(parent.copy(root.quaternion).invert()).sub(reference);
      rig.hips.position.copy(oldHips).add(hip);
    } else {
      root.position.copy(restPosition);root.quaternion.identity();
      rig.hips.position.copy(oldHips);
    }
    for (const {src,dst,inverse,rest,local} of links) {
      if (active) {
        src.getWorldQuaternion(matrix).multiply(inverse).multiply(rest);
        dst.parent.getWorldQuaternion(parent).invert();
        dst.quaternion.copy(matrix).premultiply(parent);
      } else dst.quaternion.copy(local);
    }
    weapon.quaternion.copy(right.hand.quaternion);
    root.updateMatrixWorld(true);
    if (showBones) {
      for (let i=0;i<boneStarts.length;i++) {
        boneStarts[i].getWorldPosition(hip).toArray(segments,i*6);
        boneEnds[i].getWorldPosition(hip).toArray(segments,i*6+3);
      }
      debugBones.attributes.position.needsUpdate=true;
    }
  }
  return {scene:root,skeleton,sword:weapon,shield,head:rig.head,hand:right.hand,armor:appearance.armor,meshMaterials,pose};
}
