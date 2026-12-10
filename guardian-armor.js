'use strict';

async function mountCodexArmor({previewRoot,previewJoints,joints,armorParts}){
 const loader=new THREE.GLTFLoader();
 const chunkPaths=Array.from({length:9},(_,i)=>'assets/models/dead-guard-b64/part-'+String(i).padStart(2,'0')+'.txt?v=190');
 const encodedParts=await Promise.all(chunkPaths.map(async path=>{
  const response=await fetch(path);
  if(!response.ok)throw new Error('Не удалось загрузить часть модели: '+path+' · HTTP '+response.status);
  return (await response.text()).trim();
 }));
 const binary=atob(encodedParts.join(''));
 const bytes=new Uint8Array(binary.length);
 for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
 const gltf=await new Promise((resolve,reject)=>loader.parse(bytes.buffer,'',resolve,reject));
 const parts={
  Torso:joints.torso,Hips:joints.hips,Head:joints.head,
  Upper_R:joints.right.shoulder,Fore_R:joints.right.elbow,
  Upper_L:joints.left.shoulder,Fore_L:joints.left.elbow,
  Thigh_R:joints.knightLegs[0].leg,Shin_R:joints.knightLegs[0].knee,Foot_R:joints.knightLegs[0].foot,
  Thigh_L:joints.knightLegs[1].leg,Shin_L:joints.knightLegs[1].knee,Foot_L:joints.knightLegs[1].foot
 };
 const sources=[];
 gltf.scene.traverse(node=>{
  if(node.userData.guardAttachment&&node.name.startsWith('Armor_'))sources.push(node);
 });
 if(sources.length<15)throw new Error('В модели Codex найдено слишком мало деталей брони: '+sources.length);
 const prepared=sources.map(source=>{
  const targetName=source.name.slice(6,source.name.lastIndexOf('_'));
  const target=parts[targetName];
  if(!target)throw new Error('Не найден сустав для детали '+source.name+' ('+targetName+')');
  // The GLB attachment is already authored in its donor bone's local space.
  // Copy that local transform directly: world-space conversion would include
  // the battle enemy's scene offset and place armor near the player/camera.
  const obj=source.clone(true);
  obj.position.copy(source.position);
  obj.quaternion.copy(source.quaternion);
  obj.scale.copy(source.scale);
  obj.updateMatrix();
  obj.userData.codexArmor=true;
  obj.traverse(mesh=>{
   if(mesh.isMesh){mesh.castShadow=true;mesh.receiveShadow=true;mesh.frustumCulled=false;}
  });
  return {source,target,obj,targetName};
 });
 // Keep the old procedural armor as a fallback until the replacement is ready.
 for(const old of armorParts){
  old.obj.visible=false;
  if(previewRoot)corresponding(previewRoot,old.obj).visible=false;
 }
 armorParts.length=0;
 for(const {source,target,obj,targetName} of prepared){
  target.add(obj);
  armorParts.push({id:source.name,obj,parent:target,p:obj.position.clone(),
   q:obj.quaternion.clone(),s:obj.scale.clone(),off:false});
  if(previewRoot){
   const previewTarget=previewJoints?.[targetName] || corresponding(previewRoot,target);
   if(!previewTarget)throw new Error('Не найдена кость превью для детали '+source.name);
   const previewObj=source.clone(true);
   previewObj.position.copy(source.position);
   previewObj.quaternion.copy(source.quaternion);
   previewObj.scale.copy(source.scale);
   previewObj.updateMatrix();
   previewObj.userData.codexArmor=true;
   previewObj.traverse(mesh=>{if(mesh.isMesh){mesh.castShadow=true;mesh.receiveShadow=true;mesh.frustumCulled=false;}});
   previewTarget.add(previewObj);
  }
 }
 return prepared.length;
}
