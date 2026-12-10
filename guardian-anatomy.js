'use strict';

// The body and animation hierarchy come from the game. Only the indexed
// donor surfaces are mounted at the existing head, jaw and forearms.
function graftGuardianAnatomy({head,jaw,oldSkull,oldMandible,right,left,weapon,material,skullMaterial}){
 const mount=(name,parent,surface=material)=>{
  const mesh=new THREE.Mesh(guardianPartGeometry(name),surface);
  mesh.name=`Guardian ${name}`;
  mesh.raycast=()=>{};
  parent.add(mesh);
  return mesh;
 };
 mountGuardianJaw(mount('skull',head,skullMaterial),jaw);
 mountGuardianHand(mount('right',right.elbow),right,weapon);
 mountGuardianHand(mount('left',left.elbow),left,null);
 // Keep the old shapes in interaction raycasts; the graft is visual only.
 const proxy=new THREE.MeshBasicMaterial({visible:false});
 for(const mesh of [...oldSkull,...oldMandible,right.palm,left.palm])mesh.material=proxy;
 for(const finger of [...right.fingers,...left.fingers])for(const mesh of finger.children)mesh.material=proxy;
}

const guardianPartCache=new Map();
function guardianPartGeometry(name){
 if(!guardianPartCache.has(name)){
  const bytes=encoded=>Uint8Array.from(atob(encoded),character=>character.charCodeAt(0)).buffer;
  const [positions,normals,indices,shade]=guardianAnatomyData[name].map(bytes);
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(positions),3));
  geometry.setAttribute('normal',new THREE.BufferAttribute(new Float32Array(normals),3));
  geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(indices),1));
  if(shade){
   const occlusion=new Uint8Array(shade),colors=new Float32Array(occlusion.length*3);
   for(let i=0;i<occlusion.length;i++)colors.fill(occlusion[i]/255,i*3,i*3+3);
   geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
  }
  guardianPartCache.set(name,geometry);
 }
 return guardianPartCache.get(name).clone();
}

function mountGuardianJaw(mesh,jaw){
 const T=THREE;
 const position=mesh.geometry.attributes.position,normal=mesh.geometry.attributes.normal;
 const rest=position.array.slice(),restNormals=normal.array.slice();
 const weight=[];
 const p=new T.Vector3(),n=new T.Vector3(),moved=new T.Vector3();
 const q=new T.Quaternion(),axis=new T.Vector3(1,0,0);
 let angle=Infinity;
 for(let i=0;i<position.count;i++){
  p.fromBufferAttribute(position,i);
  const limit=-.077+.017*Math.max(0,Math.min(1,(.085-p.z)/.06));
  weight.push(Math.max(0,Math.min(1,(limit-p.y)/.024)));
 }
 mesh.onBeforeRender=()=>{
  if(angle===jaw.rotation.x)return;
  angle=jaw.rotation.x;q.setFromAxisAngle(axis,angle);
  for(let i=0;i<weight.length;i++){
   if(!weight[i])continue;
   p.fromArray(rest,i*3);n.fromArray(restNormals,i*3);
   p.lerp(moved.copy(p).sub(jaw.position).applyQuaternion(q).add(jaw.position),weight[i]);
   n.lerp(moved.copy(n).applyQuaternion(q),weight[i]).normalize();
   position.setXYZ(i,p.x,p.y,p.z);normal.setXYZ(i,n.x,n.y,n.z);
  }
  position.needsUpdate=true;normal.needsUpdate=true;
 };
}

function mountGuardianHand(mesh,{fingers},weapon){
 const T=THREE;
 const position=mesh.geometry.attributes.position,normal=mesh.geometry.attributes.normal;
 const smooth=value=>{const t=Math.max(0,Math.min(1,value));return t*t*(3-2*t);};
 const neutralSword=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),-.25);
 const sourceGrip=new T.Vector3(.026,.134,.004);
 const oldGrip=new T.Vector3(0,0,.026).applyQuaternion(neutralSword).add(new T.Vector3(0,-.29,0));
 const rotation=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),Math.PI);
 if(weapon){
  const sourceAxis=new T.Vector3(.10,-.05,-1).normalize().applyQuaternion(rotation);
  rotation.premultiply(new T.Quaternion().setFromUnitVectors(sourceAxis,new T.Vector3(0,0,1).applyQuaternion(neutralSword)));
 }
 const scale=weapon ? .72 : .62;
 const wrist=new T.Vector3(0,-.267,0);
 const center=weapon?oldGrip:wrist;
 const origin=weapon?sourceGrip:new T.Vector3();
 const wristShift=wrist.clone().sub(origin.clone().negate().applyQuaternion(rotation).multiplyScalar(scale).add(center));
 const pivot=weapon?.position||center;
 const base=[],gripWeights=[],fingerWeights=[],digits=[];
 const p=new T.Vector3(),n=new T.Vector3();
 for(let i=0;i<position.count;i++){
  p.fromBufferAttribute(position,i);
  const distance=p.y,thumb=weapon?p.x>.047:p.x<-.047;
  p.sub(origin).applyQuaternion(rotation).multiplyScalar(scale).add(center);
  p.addScaledVector(wristShift,1-smooth(distance/.094));
  n.fromBufferAttribute(normal,i).applyQuaternion(rotation);
  base.push(p.clone(),n.clone());
  gripWeights.push(smooth((distance-.023)/.080));
  fingerWeights.push(thumb?0:smooth((distance-.111)/.096));
  digits.push(Math.min(3,Math.max(0,Math.round(p.x/.023+1.5))));
 }
 const neutralInverse=neutralSword.clone().invert();
 const previous=new T.Quaternion();
 const gripRotation=new T.Quaternion(),tmp=new T.Vector3();
 const bends=fingers.map(()=>new T.Quaternion());
 const angles=fingers.map(()=>Infinity);
 const axis=new T.Vector3(1,0,0);
 // The old finger groups still supply flexion. Rigid grip motion is taken
 // from the existing sword joint and fades out at the fixed wrist seam.
 function update(){
  if(angles.every((angle,i)=>angle===fingers[i].rotation.x)&&(!weapon||previous.equals(weapon.quaternion)))return;
  if(weapon){previous.copy(weapon.quaternion);gripRotation.multiplyQuaternions(previous,neutralInverse);}
  for(let i=0;i<fingers.length;i++){
   angles[i]=fingers[i].rotation.x;
   const rest=weapon ? .57 : .20;
   bends[i].setFromAxisAngle(axis,(angles[i]-rest)*(weapon ? .30 : .67));
  }
  for(let i=0;i<position.count;i++){
   const finger=digits[i],weight=fingerWeights[i];
   p.copy(base[i*2]);n.copy(base[i*2+1]);
   if(weight){
    const joint=fingers[finger].position;
    p.lerp(tmp.copy(p).sub(joint).applyQuaternion(bends[finger]).add(joint),weight);
    n.lerp(tmp.copy(n).applyQuaternion(bends[finger]),weight);
   }
   if(weapon&&gripWeights[i]){
    const grip=gripWeights[i];
    p.lerp(tmp.copy(p).sub(pivot).applyQuaternion(gripRotation).add(pivot),grip);
    n.lerp(tmp.copy(n).applyQuaternion(gripRotation),grip);
   }
   n.normalize();
   position.setXYZ(i,p.x,p.y,p.z);
   normal.setXYZ(i,n.x,n.y,n.z);
  }
  position.needsUpdate=true;
  normal.needsUpdate=true;
 }
 update();
 mesh.onBeforeRender=update;
 mesh.frustumCulled=false;
}
