import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {clone as cloneRig} from 'three/addons/utils/SkeletonUtils.js';
import {TransformControls} from 'three/addons/controls/TransformControls.js';

const host=window.parent,doc=host.document;
const $=id=>doc.getElementById(id);
const FPS=30, STORAGE='cursed-tower-rig-project-v1', BRIDGE='cursed-tower-editor-clip';
const slots=['Idle_01','Attack_R1','Attack_L1','Attack_R2','Attack_L2','Attack_R3D','Attack_L3D',
  'Attack_VDown','Attack_VUp','Defense','Parry_01','Attack_Lab_R2','Attack_Lab_L3D'];
const transitionSlot='Transition';
const modes=['linear','in','out','inout','smooth','step'];
const clipSelect=$('clips'),objectSelect=$('objects'),viewport=$('viewport');
const defaultSettings={ik:true,grip:'both',right:true,left:true,view:'first',space:'local',
  skeleton:true,arms:true,sword:true,edge:false,path:false,onion:false,dummy:false,loop:true,auto:false,speed:1};
const vector=a=>new T.Vector3().fromArray(a);
const rotation=a=>new T.Quaternion().fromArray(a).normalize();
const clamp=T.MathUtils.clamp;
const message=value=>{$('status').textContent=value;};
const makeClip=(source,name,duration,slot)=>({source,name,duration,slot,transitionFrom:'Idle_01',transitionTo:'Attack_R2',tracks:{},labels:{}});
let project={version:1,clips:[],settings:{...defaultSettings}};
let editor, active='AS_Attack_R2_Katana', selected='weapon', time=0;
let clip, playing=false, busy=false, keyClipboard=null, drag=null;
const undo=[], redo=[];
const settingsIds=Object.keys(defaultSettings);
const local=value=>JSON.parse(JSON.stringify(value));

function sourceSlot(name){
  const key=name.replace(/^AS_/,'').replace(/_Katana(?:_2h)?$/,'');
  return slots.includes(key)?key:'Attack_R2';
}
function objectTransform(obj){
  return {p:obj.position.toArray(),q:obj.quaternion.toArray(),s:obj.scale.toArray()};
}
function assignTransform(obj,value){
  obj.position.fromArray(value.p);obj.quaternion.fromArray(value.q).normalize();obj.scale.fromArray(value.s);
}
function poseCurve(value,kind,power){
  switch(kind){
    case 'in':return value**power;
    case 'out':return 1-(1-value)**power;
    case 'inout':return value<.5?(2*value)**power/2:1-(2*(1-value))**power/2;
    case 'smooth':return value*value*(3-2*value);
    case 'step':return 0;
    default:return value;
  }
}
function drawCurve(){
  const chart=$('curveView'),ctx=chart.getContext('2d');
  const w=chart.width,h=chart.height;
  ctx.clearRect(0,0,w,h);
  ctx.strokeStyle='#4b4d55';
  ctx.beginPath();ctx.moveTo(6,5);ctx.lineTo(6,h-6);ctx.lineTo(w-6,h-6);ctx.stroke();
  const kind=$('curve').value,power=clamp(+$('power').value||2,1,6);
  ctx.beginPath();
  for(let i=0;i<=60;i++){
    const u=i/60,x=6+u*(w-12),y=h-6-(i===60?1:poseCurve(u,kind,power))*(h-12);
    if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
  }
  ctx.strokeStyle='#e7b76a';ctx.lineWidth=2;ctx.stroke();
}

function interpolate(keys,frame,fallback){
  if(!keys?.length)return fallback;
  const next=keys.findIndex(key=>key.frame>=frame);
  if(next<0)return keys.at(-1);
  if(next===0||keys[next].frame===frame)return keys[next];
  const a=keys[next-1],b=keys[next];
  const u=poseCurve((frame-a.frame)/(b.frame-a.frame),a.curve,a.power);
  return {p:vector(a.p).lerp(vector(b.p),u).toArray(),
    q:rotation(a.q).slerp(rotation(b.q),u).toArray(),s:vector(a.s).lerp(vector(b.s),u).toArray()};
}

function detachSword(rig){
  const relative=new T.Matrix4().copy(rig.viewRig.matrixWorld).invert().multiply(rig.sword.matrixWorld);
  rig.viewRig.add(rig.sword);
  relative.decompose(rig.sword.position,rig.sword.quaternion,rig.sword.scale);
}

function rigPosition(rig,obj){
  return rig.viewRig.worldToLocal(obj.getWorldPosition(new T.Vector3()));
}
function rigRotation(rig,obj){
  const q=new T.Quaternion();
  for(let node=obj;node&&node!==rig.viewRig;node=node.parent)q.premultiply(node.quaternion);
  return q.normalize();
}
function setRigRotation(rig,obj,quat){
  obj.quaternion.copy(rigRotation(rig,obj.parent).invert().multiply(quat)).normalize();
  obj.updateWorldMatrix(true,true);
}

function applyIK(){
  if(!project.settings.ik)return;
  const {rig,objects}=editor;
  const sword=rig.sword;
  const grip=project.settings.grip;
  const arms=[];
  for(const [side,name,offset] of [['r','right',rig.handInSword],['l','left',rig.offHandInSword]]){
    if(!project.settings[name]||(grip!=='both'&&grip!==name))continue;
    const root=objects.get('upperarm_'+side),middle=objects.get('lowerarm_'+side),end=objects.get('hand_'+side);
    if(!root||!middle||!end)continue;
    const a=rigPosition(rig,root),b=rigPosition(rig,middle),c=rigPosition(rig,end);
    arms.push({root,middle,end,a,b,upper:a.distanceTo(b),lower:b.distanceTo(c),
      offset:offset.clone().applyQuaternion(sword.quaternion),
      pole:objects.get('elbow_'+side).position.clone(),side});
  }
  for(let pass=0;pass<18;pass++)for(const arm of arms){
    const target=sword.position.clone().add(arm.offset);
    const reach=target.sub(arm.a),distance=reach.length();
    const bounded=clamp(distance,Math.abs(arm.upper-arm.lower)+.1,(arm.upper+arm.lower)*.993);
    if(distance>.001&&bounded!==distance)sword.position.addScaledVector(reach,(bounded-distance)/distance);
  }
  for(const arm of arms){
    const {root,middle,end,a,b,upper,lower,offset,pole,side}=arm;
    const target=sword.position.clone().add(offset);
    const delta=target.clone().sub(a);
    const distance=clamp(delta.length(),Math.abs(upper-lower)+.1,upper+lower-.05);
    const axis=delta.normalize();
    const bend=pole.sub(a);
    bend.addScaledVector(axis,-bend.dot(axis));
    // Keep an elbow plane even when the pole crosses the shoulder-to-hand axis.
    if(bend.lengthSq()<.001){bend.copy(b).sub(a);bend.addScaledVector(axis,-bend.dot(axis));}
    if(bend.lengthSq()<.001)bend.set(0,0,1).cross(axis);
    bend.normalize();
    const along=(upper*upper-lower*lower+distance*distance)/(2*distance);
    const joint=a.clone().addScaledVector(axis,along).addScaledVector(bend,Math.sqrt(Math.max(0,upper*upper-along*along)));
    for(const [bone,child,destination] of [[root,middle,joint],[middle,end,target]]){
      const base=rigPosition(rig,bone);
      const from=rigPosition(rig,child).sub(base).normalize(),to=destination.clone().sub(base).normalize();
      setRigRotation(rig,bone,new T.Quaternion().setFromUnitVectors(from,to).multiply(rigRotation(rig,bone)));
    }
    const wrist=sword.quaternion.clone().multiply(rig.handFromSword);
    if(side==='l')wrist.multiply(rig.leftRelativeQ);
    setRigRotation(rig,end,wrist);
  }
}

function sample(frame,applyConstraints=true){
  const {rig,objects,first}=editor;
  const seconds=clamp(frame/FPS,0,rig.clips[clip.source].duration);
  // Source clips are sampled with the same fixed game camera as the original exporter.
  rig.sample(clip.source,seconds);
  rig.scene.updateMatrixWorld(true);
  detachSword(rig);
  for(const side of ['r','l']){
    const elbow=objects.get('lowerarm_'+side);
    if(elbow)objects.get('elbow_'+side).position.copy(rigPosition(rig,elbow));
  }
  first.position.set(0,0,0);first.quaternion.identity();first.fov=rig.camera.fov;
  for(const [name,keys] of Object.entries(clip.tracks)){
    const object=objects.get(name);
    if(object)assignTransform(object,interpolate(keys,frame,objectTransform(object)));
  }
  rig.scene.updateMatrixWorld(true);
  if(applyConstraints)applyIK();
  rig.scene.updateMatrixWorld(true);
}

function chooseCamera(reset=false){
  const {rig,first,orbitCamera,orbit,gizmo}=editor;
  const name=project.settings.view;
  editor.camera=name==='first'?first:orbitCamera;
  gizmo.camera=editor.camera;
  orbit.enabled=name!=='first'&&!gizmo.dragging;
  if(reset&&name!=='first'){
    const positions={front:[0,.32,-3.4],side:[2.8,.15,-.9],top:[0,2.7,-1.1],free:[2.15,.85,1.55]};
    orbit.target.set(0,-.45,-.88);
    orbitCamera.position.fromArray(positions[name]);
    orbitCamera.lookAt(orbit.target);
    orbit.update();
  }
  rig.renderer.domElement.style.cursor=name==='first'?'default':'grab';
  resize();
}
function resize(){
  if(!editor)return;
  const w=Math.max(1,viewport.clientWidth),h=Math.max(1,viewport.clientHeight);
  editor.rig.renderer.setSize(w,h,false);
  for(const cam of [editor.first,editor.orbitCamera]){cam.aspect=w/h;cam.updateProjectionMatrix();}
}

function draw(){
  const {rig,helper,points,dummy,gizmo,trail,ghosts,camera}=editor;
  const settings=project.settings;
  helper.visible=settings.skeleton;
  points.visible=settings.skeleton;
  rig.mesh.visible=settings.arms;
  rig.sword.visible=settings.sword;
  for(const edge of rig.edgeLines)edge.visible=false;
  rig.edgeLines[rig.sword.userData.strikingEdgeLocal?.[2]>0?1:0].visible=settings.edge&&settings.sword;
  dummy.visible=settings.dummy;
  trail.visible=settings.path;
  ghosts.visible=settings.onion;
  gizmo.getHelper().visible=gizmo.object!==undefined;
  const positions=points.geometry.attributes.position;
  editor.pickable.forEach((name,i)=>{
    const point=editor.objects.get(name).getWorldPosition(new T.Vector3());
    positions.setXYZ(i,point.x,point.y,point.z);
  });
  positions.needsUpdate=true;points.geometry.computeBoundingSphere();
  rig.scene.background=new T.Color('#303741');
  rig.renderer.setClearColor(0x303741,1);
  rig.renderer.render(rig.scene,camera);
}

function storeDisplayedPose(){
  const {rig,objects}=editor;
  return {root:rig.viewRig.position.clone(),values:[...objects].map(([name,obj])=>[name,objectTransform(obj)])};
}
function restoreDisplayedPose(pose){
  editor.rig.viewRig.position.copy(pose.root);
  for(const [name,value] of pose.values)assignTransform(editor.objects.get(name),value);
  editor.rig.scene.updateMatrixWorld(true);
}
function clearGhosts(){
  for(const child of [...editor.ghosts.children]){
    child.traverse(obj=>{if(obj.userData.editorGhostMaterial)for(const m of [obj.material].flat())m.dispose();});
    editor.ghosts.remove(child);
  }
}
function refreshOverlays(){
  const {rig,trail,ghosts}=editor;
  if(!project.settings.path&&!project.settings.onion)return;
  const saved=storeDisplayedPose();
  const geometry=trail.geometry;
  if(project.settings.path){
    const pts=[];
    for(let i=0;i<=36;i++){
      sample(i*clip.duration/36);
      pts.push(rig.sword.localToWorld(new T.Vector3(-101,0,0)));
    }
    trail.geometry=new T.BufferGeometry().setFromPoints(pts);
    geometry.dispose();
  }
  if(project.settings.onion){
    clearGhosts();
    const available=[...new Set(Object.values(clip.tracks).flat().map(x=>x.frame))].sort((a,b)=>a-b);
    const previous=available.findLast(x=>x<time),next=available.find(x=>x>time);
    for(const [frame,color] of [[previous,0x71bfff],[next,0xffbb75]]){
      if(frame===undefined)continue;
      sample(frame);
      const group=new T.Group();
      group.matrix.copy(rig.viewRig.matrixWorld);
      group.matrixAutoUpdate=false;
      for(const model of [rig.mesh,rig.sword]){
        const copy=cloneRig(model);
        copy.visible=true;
        copy.traverse(obj=>{
          if(!obj.isMesh||!obj.material)return;
          const tint=material=>{
            const colorMaterial=new T.MeshBasicMaterial({color,transparent:true,opacity:.22,
              depthWrite:false,side:T.DoubleSide});
            colorMaterial.visible=material.visible;
            return colorMaterial;
          };
          obj.material=Array.isArray(obj.material)?obj.material.map(tint):tint(obj.material);
          obj.userData.editorGhostMaterial=true;
        });
        group.add(copy);
      }
      ghosts.add(group);
    }
  }
  restoreDisplayedPose(saved);
}

function editorSnapshot(){
  return {project:local(project),active,time,selected,camera:cameraState(),pose:storeDisplayedPose()};
}
function cameraState(){
  return {position:editor.orbitCamera.position.toArray(),quaternion:editor.orbitCamera.quaternion.toArray(),
    target:editor.orbit.target.toArray(),zoom:editor.first.zoom};
}
function remember(){
  undo.push(editorSnapshot());
  if(undo.length>60)undo.shift();
  redo.length=0;
}
function persist(silent=true){
  try{
    localStorage.setItem(STORAGE,JSON.stringify({...project,active,camera:cameraState()}));
    if(!silent)message('Проект сохранён в браузере');
  }catch{message('Хранилище заполнено. Скачайте проект JSON.');}
}
function restore(state){
  project=state.project;active=state.active;time=state.time;selected=state.selected;
  if(state.camera){
    editor.orbitCamera.position.fromArray(state.camera.position);
    editor.orbitCamera.quaternion.fromArray(state.camera.quaternion);
    editor.orbit.target.fromArray(state.camera.target);
    editor.first.zoom=state.camera.zoom??1;
  }
  syncProject();
  if(state.pose){restoreDisplayedPose(state.pose);syncInspector();draw();}
  select(selected);
}
function rebuildClips(){
  clipSelect.replaceChildren();
  const edits=doc.createElement('optgroup');edits.label='Проект';
  project.clips.forEach((item,i)=>edits.append(new Option(item.name,'edit:'+i)));
  if(edits.children.length)clipSelect.append(edits);
  const originals=doc.createElement('optgroup');originals.label='Исходные клипы';
  for(const name of Object.keys(editor.rig.clips))originals.append(new Option(name,name));
  clipSelect.append(originals);clipSelect.value=active;
}
function syncProject(){
  rebuildClips();
  if(active.startsWith('edit:'))clip=project.clips[Number(active.slice(5))];
  else if(editor.rig.clips[active]){
    clip=makeClip(active,active,Math.max(1,Math.ceil(editor.rig.clips[active].duration*FPS)),sourceSlot(active));
  }
  if(!clip||!editor.rig.clips[clip.source]){active='AS_Attack_R2_Katana';return syncProject();}
  for(const name of settingsIds){
    const field=$(name);
    if(field.type==='checkbox')field.checked=project.settings[name];
    else if(name==='speed')field.value=[...field.options].find(option=>+option.value===+project.settings[name])?.value||'1';
    else field.value=project.settings[name];
  }
  $('clipName').value=clip.name;$('slot').value=clip.slot;
  renderTransitionFields();
  $('duration').value=clip.duration;$('scrub').max=$('frame').max=clip.duration;
  editor.gizmo.setSpace(project.settings.space);
  chooseCamera();
  seek(time);
}
function renderTransitionFields(){
  $('transitionFields').hidden=clip.slot!==transitionSlot;
  $('transitionFrom').value=clip.transitionFrom;
  $('transitionTo').value=clip.transitionTo;
}
function forkClip(name=clip.name+' · копия'){
  clip={...local(clip),name};
  project.clips.push(clip);
  active='edit:'+(project.clips.length-1);
  rebuildClips();$('clipName').value=name;
}
function ensureEditable(){
  if(!active.startsWith('edit:'))forkClip();
}
function seek(value,overlays=true){
  time=clamp(Number(value)||0,0,clip.duration);
  sample(time);
  $('scrub').value=$('frame').value=Math.round(time);
  if(overlays){refreshOverlays();drawTimeline();}
  syncInspector();draw();
}

function selection(){
  return editor.objects.get(selected);
}
function select(name){
  if(!editor.objects.has(name))return;
  selected=name;
  if(Object.values([...objectSelect.options].map(x=>x.value)).includes(name))objectSelect.value=name;
  const object=selection();
  $('selected').textContent=editor.labels.get(name);
  if(name==='camera'&&project.settings.view==='first'){
    project.settings.view='free';$('view').value='free';chooseCamera(true);
  }
  editor.gizmo.attach(object);
  syncInspector();drawTimeline();draw();
}
function syncInspector(){
  const object=selection();
  if(!object)return;
  const world=project.settings.space==='world';
  const position=(world?object.getWorldPosition(new T.Vector3()):object.position).toArray();
  const quat=world?object.getWorldQuaternion(new T.Quaternion()):object.quaternion;
  const angles=new T.Euler().setFromQuaternion(quat,'XYZ').toArray().slice(0,3).map(T.MathUtils.radToDeg);
  for(const [kind,values] of [['position',position],['rotation',angles]]){
    values.forEach((value,i)=>{
      const field=doc.querySelector('[data-axis="'+kind+i+'"]');
      if(doc.activeElement!==field)field.value=+(value.toFixed(3));
    });
  }
}
function refreshObjects(){
  const query=$('filter').value.toLowerCase();
  objectSelect.replaceChildren();
  for(const [name,label] of editor.labels){
    if(label.toLowerCase().includes(query))objectSelect.append(new Option(label,name));
  }
  objectSelect.value=selected;
}
function afterEdit(){
  // First-person camera movement is keyed but does not move the arm rig.
  editor.rig.scene.updateMatrixWorld(true);
  applyIK();editor.rig.scene.updateMatrixWorld(true);
  if(project.settings.auto)saveKeys([selected],false);
  refreshOverlays();syncInspector();draw();
}

function putKey(name,frame,value){
  const keys=clip.tracks[name]??=[];
  const item={...local(value),frame};
  const old=keys.findIndex(key=>key.frame===frame);
  if(old>=0)keys[old]=item;
  else keys.push(item);
  keys.sort((a,b)=>a.frame-b.frame);
}
function saveKeys(names,history=true){
  if(history)remember();
  ensureEditable();
  const frame=Math.round(time);
  const curve=$('curve').value,power=clamp(+$('power').value||2,1,6);
  for(const name of names)putKey(name,frame,{...objectTransform(editor.objects.get(name)),curve,power});
  const label=$('poseName').value.trim();
  if(label)clip.labels[frame]=label;
  drawTimeline();persist();
  message('Ключ сохранён · кадр '+frame);
}
function drawTimeline(){
  const panel=$('tracks');
  if(editor.draggingKey)return;
  panel.replaceChildren();
  const rows=[selected,...Object.keys(clip.tracks).filter(k=>k!==selected&&clip.tracks[k].length)];
  for(const name of rows){
    const wrapper=doc.createElement('div'),label=doc.createElement('span'),ruler=doc.createElement('div');
    wrapper.className='track';
    label.textContent=editor.labels.get(name)||name;
    wrapper.append(label,ruler);
    panel.append(wrapper);
    for(const key of clip.tracks[name]||[]){
      const button=doc.createElement('button');
      button.type='button';button.className='key';
      button.classList.toggle('selected',name===selected&&key.frame===Math.round(time));
      button.title=label.textContent+' · '+key.frame+(clip.labels[key.frame]?' · '+clip.labels[key.frame]:'');
      button.setAttribute('aria-label',button.title);
      button.style.left=100*key.frame/clip.duration+'%';
      ruler.append(button);
      button.addEventListener('pointerdown',event=>{
        if(event.button!==0)return;
        editor.draggingKey=true;button.setPointerCapture(event.pointerId);
        pause();
        const original=key.frame;
        let destination=original,moved=false;
        const bounds=ruler.getBoundingClientRect();
        const move=e=>{
          if(Math.abs(e.clientX-event.clientX)<3&&!moved)return;
          moved=true;
          destination=clamp(Math.round((e.clientX-bounds.left)/bounds.width*clip.duration),0,clip.duration);
          button.style.left=100*destination/clip.duration+'%';
        };
        const release=e=>{
          button.removeEventListener('pointermove',move);editor.draggingKey=false;
          if(e.type==='pointerup'&&moved&&destination!==original){
            remember();
            const row=clip.tracks[name];
            if(row.some(x=>x!==key&&x.frame===destination)){
              message('В дорожке уже есть ключ на этом кадре');destination=original;
            }else{
              key.frame=destination;row.sort((a,b)=>a.frame-b.frame);
              if(clip.labels[original])clip.labels[destination]=clip.labels[original];
              persist();
            }
          }
          select(name);
          $('curve').value=key.curve;$('power').value=key.power;drawCurve();
          $('poseName').value=clip.labels[key.frame]||'';
          seek(destination);
        };
        button.addEventListener('pointermove',move);
        button.addEventListener('pointerup',release,{once:true});
        button.addEventListener('pointercancel',release,{once:true});
      });
    }
  }
}

function pause(){
  playing=false;$('play').textContent='▶';$('play').setAttribute('aria-label','Воспроизвести');
}
function playback(now){
  const dt=Math.min(.05,(now-editor.last)/1000);
  editor.last=now;
  if(playing&&!busy){
    let frame=time+dt*FPS*project.settings.speed;
    if(frame>clip.duration){
      if(project.settings.loop)frame%=clip.duration;
      else{frame=clip.duration;pause();}
    }
    seek(frame,false);
  }
  host.requestAnimationFrame(playback);
}

function validArray(a,n){
  return Array.isArray(a)&&a.length===n&&a.every(Number.isFinite);
}
function cleanProject(input){
  if(input?.version!==1||!Array.isArray(input.clips)||input.clips.length>80)throw Error('Неверный формат проекта');
  const clean={version:1,clips:[],settings:{...defaultSettings}};
  for(const item of input.clips){
    if(!editor.rig.clips[item.source]||!Number.isInteger(item.duration)||item.duration<1||item.duration>900)
      throw Error('Клип содержит неизвестный риг или недопустимую длительность');
    const copy=makeClip(item.source,String(item.name||'Анимация').slice(0,64),item.duration,
      [...slots,transitionSlot].includes(item.slot)?item.slot:sourceSlot(item.source));
    for(const name of ['transitionFrom','transitionTo'])if(slots.includes(item[name]))copy[name]=item[name];
    for(const [name,keys] of Object.entries(item.tracks||{})){
      if(!editor.objects.has(name)||!Array.isArray(keys)||keys.length>901)continue;
      const seen=new Set();
      copy.tracks[name]=keys.map(k=>{
        if(!Number.isInteger(k.frame)||k.frame<0||k.frame>copy.duration||seen.has(k.frame)||
          !validArray(k.p,3)||!validArray(k.q,4)||Math.hypot(...k.q)<.0001||!validArray(k.s,3)||k.s.some(v=>Math.abs(v)<.0001))throw Error('Недопустимый ключ');
        seen.add(k.frame);
        return {p:k.p,q:k.q,s:k.s,frame:k.frame,curve:modes.includes(k.curve)?k.curve:'smooth',power:clamp(+k.power||2,1,6)};
      }).sort((a,b)=>a.frame-b.frame);
    }
    for(const [frame,text] of Object.entries(item.labels||{})){
      if(/^\d+$/.test(frame)&&+frame<=item.duration)copy.labels[frame]=String(text).slice(0,64);
    }
    clean.clips.push(copy);
  }
  for(const name of settingsIds){
    const value=input.settings?.[name],fallback=defaultSettings[name],field=$(name);
    if(typeof fallback==='boolean')clean.settings[name]=typeof value==='boolean'?value:fallback;
    else if(field.options&&[...field.options].some(o=>typeof fallback==='number'?+o.value===value:o.value===value))clean.settings[name]=value;
  }
  return clean;
}

async function importSkyrim(file){
  const xml=new DOMParser().parseFromString(await file.text(),'application/xml');
  if(xml.querySelector('parsererror')||xml.documentElement.tagName!=='blender-hkx')throw Error('Нужен XML из blender-hkx unpack');
  const count=Number(xml.querySelector('int[name="frames"]')?.textContent),fps=Number(xml.querySelector('int[name="frameRate"]')?.textContent);
  if(!Number.isInteger(count)||count<2||count>901||fps!==30)throw Error('Поддерживаются 2–901 кадров, 30 FPS');
  const sk=xml.querySelector('skeleton'),anim=xml.querySelector('animation');
  if(!sk||!anim||anim.querySelector('string[name="referenceFrame"]')?.textContent!=='BONE')throw Error('Нужен скелет и BONE referenceFrame');
  const parse=e=>{
    const a=e?.textContent.trim().split(/\s+/).map(Number);
    if(!a||a.length!==10||!a.every(Number.isFinite))throw Error('Некорректная матрица XML');
    return new T.Matrix4().compose(new T.Vector3(...a.slice(0,3)),new T.Quaternion(a[4],a[5],a[6],a[3]).normalize(),new T.Vector3(...a.slice(7)));
  };
  const bones=new Map(),tracks=new Map();
  for(const e of sk.querySelectorAll('bone')){
    const name=e.getAttribute('name'),parent=e.parentElement.closest('bone')?.getAttribute('name');
    const ref=parse(e.querySelector(':scope > transform[name="ref"]'));
    bones.set(name,{parent,ref});
  }
  for(const e of anim.querySelectorAll('track[type="transform"]')){
    const keys=new Map([...e.querySelectorAll('transform')].map(k=>[Number(k.getAttribute('name')),parse(k)]));
    tracks.set(e.getAttribute('name'),keys);
  }
  const names={};
  for(const side of ['l','r'])for(const [target,source] of [['clavicle','Clavicle'],['upperarm','UpperArm'],['lowerarm','Forearm'],['hand','Hand']]){
    const n=[...bones.keys()].find(k=>k.startsWith('NPC '+side.toUpperCase()+' '+source+' ['));
    if(!n||!editor.objects.has(target+'_'+side))throw Error('Не найдена кость '+target+'_'+side);
    names[target+'_'+side]=n;
  }
  const {rig,objects}=editor;
  pause();remember();
  const previous=storeDisplayedPose();
  const result=makeClip('AS_Idle_01_Katana','CFPAO · '+file.name.replace(/\.xml$/i,''),count-1,'Attack_R2');
  const mirror=new T.Matrix4().makeScale(-1,1,1);
  const orient=m=>new T.Quaternion().setFromRotationMatrix(mirror.clone().multiply(m).multiply(mirror)).normalize();
  const point=m=>new T.Vector3().setFromMatrixPosition(m).multiply(new T.Vector3(-1,1,1));
  try{
    rig.sample(result.source,0);rig.scene.updateMatrixWorld(true);detachSword(rig);
    const hand=objects.get('hand_r');
    const handQ=rigRotation(rig,hand),handP=rigPosition(rig,hand);
    const swordOffset=rig.sword.position.clone().sub(handP).applyQuaternion(handQ.clone().invert());
    const swordQ=handQ.clone().invert().multiply(rig.sword.quaternion);
    const initial=new Map([...objects].map(([n,o])=>[n,objectTransform(o)]));
    const wristBase={},sourceBase={};
    for(let frame=0;frame<count;frame++){
      const world=new Map();
      for(const [name,b] of bones){
        const parent=bones.get(b.parent);
        const localRef=parent?parent.ref.clone().invert().multiply(b.ref):b.ref.clone();
        const keys=tracks.get(name);
        const delta=keys?.get(frame)||keys?.get(0);
        if(delta)localRef.multiply(delta);
        world.set(name,b.parent&&world.has(b.parent)?world.get(b.parent).clone().multiply(localRef):localRef);
      }
      for(const [n,v] of initial)assignTransform(objects.get(n),v);
      rig.scene.updateMatrixWorld(true);
      for(const side of ['r','l']){
        for(const [a,b] of [['clavicle','upperarm'],['upperarm','lowerarm'],['lowerarm','hand']]){
          const root=objects.get(a+'_'+side),child=objects.get(b+'_'+side);
          const from=rigPosition(rig,child).sub(rigPosition(rig,root)).normalize();
          const to=point(world.get(names[b+'_'+side])).sub(point(world.get(names[a+'_'+side]))).normalize();
          if(to.lengthSq()>.5&&from.lengthSq()>.5)setRigRotation(rig,root,new T.Quaternion().setFromUnitVectors(from,to).multiply(rigRotation(rig,root)));
        }
        const wrist=objects.get('hand_'+side),q=orient(world.get(names['hand_'+side]));
        if(frame===0){sourceBase[side]=q.clone();wristBase[side]=rigRotation(rig,wrist);}
        setRigRotation(rig,wrist,q.clone().multiply(sourceBase[side].clone().invert()).multiply(wristBase[side]));
        objects.get('elbow_'+side).position.copy(rigPosition(rig,objects.get('lowerarm_'+side)));
      }
      const q=rigRotation(rig,hand);
      rig.sword.position.copy(swordOffset.clone().applyQuaternion(q).add(rigPosition(rig,hand)));
      rig.sword.quaternion.copy(q.clone().multiply(swordQ));
      for(const n of [...Object.keys(names),'weapon','elbow_r','elbow_l']){
        (result.tracks[n]??=[]).push({...objectTransform(objects.get(n)),frame,curve:'linear',power:2});
      }
    }
  }finally{restoreDisplayedPose(previous);}
  project.clips.push(result);active='edit:'+(project.clips.length-1);time=0;
  project.settings.ik=false;
  syncProject();persist();message('CFPAO импортирован · '+count+' кадров · экспериментальный перенос, IK выключен');
}

function download(name,data){
  const link=doc.createElement('a');
  const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
  link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}

function projectedBlade(camera){
  const sword=editor.rig.sword;
  const points=[-24,-101].map(x=>camera.worldToLocal(sword.localToWorld(new T.Vector3(x,0,0))));
  const plane=-camera.near*1.05;
  if(points.every(x=>x.z>plane))return null;
  points.forEach((point,index)=>{
    const other=points[1-index];
    if(point.z>plane)point.lerp(other,(plane-point.z)/(other.z-point.z));
  });
  return points.flatMap(point=>{point.applyMatrix4(camera.projectionMatrix);return [(point.x+1)/2,(1-point.y)/2];});
}
async function bake(){
  if(clip.duration>360)throw Error('Для одного игрового клипа допустимо до 360 кадров');
  pause();
  const {rig,first,helper,points,dummy,gizmo,trail,ghosts}=editor;
  const visible=[helper,points,dummy,gizmo.getHelper(),trail,ghosts,...rig.edgeLines];
  const saved=storeDisplayedPose(), hidden=visible.map(o=>o.visible);
  const surface=doc.createElement('canvas'),out=surface.getContext('2d');
  surface.width=640;surface.height=360;
  const frames=[],bladePath=[];
  busy=true;
  try{
    doc.querySelector('main').inert=true;
    doc.querySelector('header').inert=true;
    rig.renderer.setSize(640,360,false);
    rig.mesh.visible=rig.sword.visible=true;
    for(let i=0;i<=clip.duration;i++){
      sample(i);
      for(const object of visible)object.visible=false;
      first.aspect=16/9;first.updateProjectionMatrix();first.updateMatrixWorld();
      rig.scene.background=null;rig.renderer.setClearColor(0,0);
      rig.renderer.render(rig.scene,first);
      out.clearRect(0,0,640,360);out.drawImage(rig.renderer.domElement,0,0);
      frames.push(surface.toDataURL('image/webp',.88));bladePath.push(projectedBlade(first));
      if(i%8===0){message('Экспорт · '+i+'/'+clip.duration);await new Promise(r=>setTimeout(r,0));}
    }
    const contact=Object.entries(clip.labels).find(([,label])=>/контакт|попадание/i.test(label));
    const key={frames,bladePath,duration:clip.duration/FPS,entryFrame:0,endFrame:clip.duration};
    if(clip.duration>2)key.contactFrame=clamp(contact?+contact[0]:Math.round(clip.duration*.61),1,clip.duration-1);
    const pack={version:2,fps:30,width:640,height:360,partial:true,clips:{},transitions:{}};
    if(clip.slot===transitionSlot)pack.transitions[clip.transitionFrom+'>'+clip.transitionTo]=frames;
    else pack.clips[clip.slot]=key;
    return pack;
  }finally{
    restoreDisplayedPose(saved);visible.forEach((obj,i)=>obj.visible=hidden[i]);
    resize();draw();doc.querySelector('main').inert=false;doc.querySelector('header').inert=false;busy=false;
  }
}

// Independent procedural draft: no CFPAO animation data is sampled.
function createCTAttackRL01(){
  if(busy)return;
  if(project.clips.length>=80){message('Максимум 80 клипов.');return;}
  pause();remember();
  const {rig,objects}=editor,saved=storeDisplayedPose();
  const result=makeClip('AS_Idle_01_Katana','CT_Attack_RL_01 · B003',34,'Attack_R1');
  try{
    rig.sample(result.source,0);rig.scene.updateMatrixWorld(true);detachSword(rig);
    const base=new Map([...objects].map(([n,o])=>[n,objectTransform(o)]));
    const hand=objects.get('hand_r');
    const handQ=rigRotation(rig,hand),handP=rigPosition(rig,hand);
    const offset=rig.sword.position.clone().sub(handP).applyQuaternion(handQ.clone().invert());
    const relative=handQ.clone().invert().multiply(rig.sword.quaternion);
    const inv=rig.viewRig.matrixWorld.clone().invert();
    const vec=(a)=>new T.Vector3(...a).transformDirection(inv);
    // Each pose specifies anatomical segment directions in the fixed first-person view.
    const poses=[
      {f:0},
      {f:2,r:[[.86,-.10,-.50],[-.12,.36,-.92],[.90,.12,-.42]],l:[[-.62,-.48,-.62],[.25,.25,-.94]]},
      {f:5,r:[[.57,-.06,-.82],[-.12,.10,-.99],[.65,.03,-.76]],l:[[-.65,-.48,-.60],[.30,.16,-.94]]},
      {f:7,r:[[.05,-.08,-.99],[-.43,.12,-.89],[0,0,-1]],l:[[-.70,-.42,-.57],[.28,.20,-.94]]},
      {f:9,r:[[-.47,-.10,-.87],[-.80,.08,-.59],[-.86,0,-.51]],l:[[-.65,-.48,-.60],[.24,.15,-.96]]},
      {f:15,r:[[-.75,-.22,-.62],[-.88,.12,-.45],[-.99,-.04,.10]],l:[[-.62,-.48,-.62],[.25,.25,-.94]]},
      {f:24,r:[[-.75,-.22,-.62],[-.88,.12,-.45],[-.99,-.04,.10]],l:[[-.62,-.48,-.62],[.25,.25,-.94]]},
      {f:34}
    ];
    function aim(name,child,direction){
      const o=objects.get(name),c=objects.get(child);
      const current=rigPosition(rig,c).sub(rigPosition(rig,o)).normalize();
      const q=new T.Quaternion().setFromUnitVectors(current,vec(direction)).multiply(rigRotation(rig,o));
      setRigRotation(rig,o,q);
    }
    const authored=[];
    for(const p of poses){
      for(const [n,v] of base)assignTransform(objects.get(n),v);
      rig.scene.updateMatrixWorld(true);
      if(p.r){
        aim('upperarm_r','lowerarm_r',p.r[0]);aim('lowerarm_r','hand_r',p.r[1]);
        aim('upperarm_l','lowerarm_l',p.l[0]);aim('lowerarm_l','hand_l',p.l[1]);
        const direction=vec(p.r[2]),q=rigRotation(rig,hand).multiply(relative);
        q.premultiply(new T.Quaternion().setFromUnitVectors(new T.Vector3(-1,0,0).applyQuaternion(q),direction));
        const edge=rig.sword.userData.strikingEdgeLocal;
        if(Array.isArray(edge)&&edge.length===3){
          const e=new T.Vector3(...edge).applyQuaternion(q),t=vec([-1,0,0]);
          e.addScaledVector(direction,-e.dot(direction));t.addScaledVector(direction,-t.dot(direction));
          if(e.lengthSq()>.0001&&t.lengthSq()>.0001){e.normalize();t.normalize();q.premultiply(new T.Quaternion().setFromAxisAngle(direction,Math.atan2(direction.dot(e.clone().cross(t)),e.dot(t))));}
        }
        setRigRotation(rig,hand,q.multiply(relative.clone().invert()));
      }
      authored.push({f:p.f,values:new Map([...objects].map(([n,o])=>[n,objectTransform(o)]))});
    }
    for(let frame=0;frame<=34;frame++){
      const j=authored.findIndex(p=>p.f>=frame),b=authored[j],a=authored[Math.max(0,j-1)];
      let u=a===b?0:(frame-a.f)/(b.f-a.f);
      if(a.f===0||a.f>=24)u=u*u*(3-2*u);else if(a.f===9)u=1-(1-u)**3;
      for(const [n,o] of objects){
        const x=a.values.get(n),y=b.values.get(n);
        o.position.fromArray(x.p).lerp(new T.Vector3().fromArray(y.p),u);
        o.quaternion.fromArray(x.q).slerp(new T.Quaternion().fromArray(y.q),u);
        o.scale.fromArray(x.s);
      }
      rig.scene.updateMatrixWorld(true);
      const hq=rigRotation(rig,hand);
      rig.sword.position.copy(rigPosition(rig,hand)).add(offset.clone().applyQuaternion(hq));
      rig.sword.quaternion.copy(hq).multiply(relative);
      for(const side of ['r','l'])objects.get('elbow_'+side).position.copy(rigPosition(rig,objects.get('lowerarm_'+side)));
      rig.scene.updateMatrixWorld(true);
      for(const [n,o] of objects)(result.tracks[n]??=[]).push({...objectTransform(o),frame,curve:'linear',power:2});
    }
    result.labels={0:'Стойка',2:'Начало',7:'Контакт',9:'Торможение',15:'Конец',24:'Возврат',34:'Стойка'};
  }catch(e){message('CT_Attack_RL_01: '+e.message);return;}
  finally{restoreDisplayedPose(saved);}
  project.clips.push(result);active='edit:'+(project.clips.length-1);time=0;
  project.settings.ik=false;syncProject();persist();message('CT_Attack_RL_01 · B003 · FK');
}

function init(rig){
  const first=new T.PerspectiveCamera(rig.camera.fov,1,.035,80);
  const orbitCamera=new T.PerspectiveCamera(54,1,.015,80);
  rig.scene.add(first,orbitCamera);
  const canvas=doc.createElement('canvas');
  rig.renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,preserveDrawingBuffer:true});
  rig.renderer.setPixelRatio(1);
  viewport.prepend(canvas);
  const gizmo=new TransformControls(first,canvas),orbit=new OrbitControls(orbitCamera,canvas);
  orbit.enableDamping=false;orbit.enabled=false;
  gizmo.setSize(.75);
  rig.scene.add(gizmo.getHelper());
  const objects=new Map(rig.bones.map(bone=>[bone.name,bone]));
  const labels=new Map([['weapon','Меч · рукоять'],['camera','Камера от первого лица'],
    ['elbow_r','Локоть · правая цель IK'],['elbow_l','Локоть · левая цель IK']]);
  for(const [name] of objects)labels.set(name,name);
  objects.set('weapon',rig.sword);objects.set('camera',first);
  for(const side of ['r','l']){
    const pole=new T.Object3D();
    rig.viewRig.add(pole);objects.set('elbow_'+side,pole);
  }
  const pickable=[...labels.keys()].filter(name=>/^(weapon|elbow_|upperarm_|lowerarm_|clavicle_|hand_)/.test(name));
  const helper=new T.Group();
  for(const name of ['clavicle_l','clavicle_r']){
    const branch=objects.get(name);
    if(!branch)continue;
    const overlay=new T.SkeletonHelper(branch);
    overlay.material.depthTest=false;
    helper.add(overlay);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(pickable.length*3),3));
  const points=new T.Points(geometry,new T.PointsMaterial({color:0xffe6a3,size:.035,depthTest:false}));
  points.renderOrder=5;
  const dummy=new T.Group();
  const wood=new T.MeshStandardMaterial({color:0x92704c,roughness:.92});
  for(const [w,h,d,x,y,z] of [[.44,.58,.25,0,-.02,-3],[.23,.27,.22,0,.43,-3],
    [1,.15,.13,0,.15,-3],[.13,.77,.13,0,-.68,-3],[.63,.1,.4,0,-1.07,-3]]){
    const part=new T.Mesh(new T.BoxGeometry(w,h,d),wood);
    part.position.set(x,y,z);dummy.add(part);
  }
  const trail=new T.Line(new T.BufferGeometry(),new T.LineBasicMaterial({color:0xffcf78}));
  const ghosts=new T.Group();
  rig.scene.add(helper,points,dummy,trail,ghosts);
  editor={rig,first,orbitCamera,camera:first,orbit,gizmo,objects,labels,pickable,helper,points,dummy,trail,ghosts,last:host.performance.now()};
  for(const slot of slots){
    for(const id of ['slot','transitionFrom','transitionTo'])$(id).append(new Option(slot,slot));
  }
  $('slot').append(new Option('Переход между клипами',transitionSlot));
  $('import').accept='.json,.xml';
  $('import').multiple=true;
  $('import').parentElement.firstChild.textContent='Открыть JSON / Skyrim XML ';
  const axes=doc.createElement('div');axes.className='axis axis-heading';
  for(const label of ['','X','Y','Z'])axes.append(Object.assign(doc.createElement('span'),{textContent:label}));
  $('transform').append(axes);
  for(const [name,label] of [['position','Позиция'],['rotation','Углы °']]){
    const row=doc.createElement('div');row.className='axis';
    row.append(Object.assign(doc.createElement('span'),{textContent:label}));
    for(let i=0;i<3;i++){
      const input=doc.createElement('input');
      input.type='number';input.step=name==='position'?'.01':'1';input.dataset.axis=name+i;
      input.setAttribute('aria-label',label+' '+['X','Y','Z'][i]);
      row.append(input);
      input.onchange=()=>{
        if(!Number.isFinite(input.valueAsNumber)||busy)return;
        pause();remember();
        const object=selection(),world=project.settings.space==='world';
        if(name==='position'){
          const position=world?object.getWorldPosition(new T.Vector3()):object.position.clone();
          position.setComponent(i,input.valueAsNumber);
          object.position.copy(world&&object.parent?object.parent.worldToLocal(position):position);
        }else{
          const quaternion=world?object.getWorldQuaternion(new T.Quaternion()):object.quaternion;
          const angles=new T.Euler().setFromQuaternion(quaternion,'XYZ').toArray();
          angles[i]=T.MathUtils.degToRad(input.valueAsNumber);
          const target=new T.Quaternion().setFromEuler(new T.Euler(...angles));
          object.quaternion.copy(world&&object.parent?object.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(target):target);
        }
        afterEdit();
      };
    }
    $('transform').append(row);
  }
$('curve').onchange=drawCurve;
  $('power').oninput=drawCurve;
  drawCurve();
  new ResizeObserver(()=>{if(!busy){resize();draw();}}).observe(viewport);
  let pointerStart;
  canvas.addEventListener('pointerdown',event=>{pointerStart={x:event.clientX,y:event.clientY,gizmo:gizmo.axis};});
  canvas.addEventListener('pointerup',event=>{
    if(!pointerStart||pointerStart.gizmo||gizmo.dragging||Math.hypot(event.clientX-pointerStart.x,event.clientY-pointerStart.y)>5)return;
    const rect=canvas.getBoundingClientRect();
    const ndc=new T.Vector2((event.clientX-rect.left)/rect.width*2-1,-((event.clientY-rect.top)/rect.height)*2+1);
    const ray=new T.Raycaster();ray.setFromCamera(ndc,editor.camera);
    const swordHit=project.settings.sword&&ray.intersectObject(rig.sword,true).some(hit=>hit.object.visible&&hit.object.material?.visible!==false);
    let found=null,nearest=13;
    if(project.settings.skeleton)for(const name of pickable){
      const xy=objects.get(name).getWorldPosition(new T.Vector3()).project(editor.camera);
      const distance=Math.hypot((xy.x-ndc.x)*rect.width/2,(xy.y-ndc.y)*rect.height/2);
      if(xy.z>=-1&&xy.z<=1&&distance<nearest){nearest=distance;found=name;}
    }
    if(found)select(found);
    else if(swordHit)select('weapon');
  });
  gizmo.addEventListener('dragging-changed',event=>{
    orbit.enabled=!event.value&&project.settings.view!=='first';
    if(event.value){pause();remember();}
    else if(drag){afterEdit();drag=null;}
  });
  gizmo.addEventListener('objectChange',()=>{
    if(!gizmo.dragging)return;
    drag=true;rig.scene.updateMatrixWorld(true);applyIK();rig.scene.updateMatrixWorld(true);syncInspector();draw();
  });
  gizmo.addEventListener('change',()=>{if(!busy)draw();});
  orbit.addEventListener('change',()=>{if(!busy)draw();});
  orbit.addEventListener('end',()=>persist());
  canvas.addEventListener('wheel',event=>{
    if(project.settings.view!=='first')return;
    event.preventDefault();
    first.zoom=clamp(first.zoom*Math.exp(-event.deltaY*.001),.5,2.4);
    first.updateProjectionMatrix();draw();persist();
  },{passive:false});

  for(const name of settingsIds){
    const field=$(name);
    field.onchange=()=>{
      if(busy)return;
      remember();
      project.settings[name]=field.type==='checkbox'?field.checked:name==='speed'?+field.value:field.value;
      if(name==='view')chooseCamera(true);
      if(name==='space')gizmo.setSpace(field.value);
      if(['ik','grip','right','left'].includes(name))afterEdit();
      else{refreshOverlays();syncInspector();draw();}
      persist();
    };
  }
  for(const [button,mode] of [['move','translate'],['rotate','rotate']]){
    $(button).onclick=()=>{
      gizmo.setMode(mode);
      $('move').setAttribute('aria-pressed',mode==='translate');
      $('rotate').setAttribute('aria-pressed',mode==='rotate');
    };
  }
  $('filter').oninput=refreshObjects;
  objectSelect.onchange=()=>select(objectSelect.value);
  clipSelect.onchange=()=>{if(busy)return;pause();active=clipSelect.value;time=0;syncProject();persist();$('play').click();};
  const ctButton=doc.createElement('button');
  ctButton.textContent='CT · справа налево';
  ctButton.onclick=createCTAttackRL01;
  $('newClip').parentElement.append(ctButton);
  $('copyClip').onclick=()=>{remember();forkClip();syncProject();persist();};
  $('newClip').onclick=()=>{
    remember();clip=makeClip('AS_Idle_01_Katana','Новый клип',30,'Attack_R2');
    project.clips.push(clip);active='edit:'+(project.clips.length-1);time=0;syncProject();
    saveKeys([...objects.keys()],false);
  };
  $('clipName').onchange=()=>{
    remember();ensureEditable();clip.name=$('clipName').value.trim()||'Анимация';rebuildClips();persist();
  };
  $('slot').onchange=()=>{const slot=$('slot').value;remember();ensureEditable();clip.slot=slot;$('slot').value=slot;renderTransitionFields();persist();};
  for(const name of ['transitionFrom','transitionTo'])$(name).onchange=()=>{
    remember();clip[name]=$(name).value;persist();
  };
  $('duration').onchange=()=>{
    const duration=Math.round(+$('duration').value);
    const lastKey=Math.max(1,...Object.values(clip.tracks).flat().map(x=>x.frame));
    if(!Number.isFinite(duration)||duration<lastKey||duration>900){
      $('duration').value=clip.duration;message('Длительность должна вмещать все ключи · до 900 кадров');return;
    }
    remember();ensureEditable();clip.duration=duration;syncProject();persist();
  };
  for(const id of ['scrub','frame'])$(id).oninput=()=>{pause();seek(+$(id).value);};
  $('prev').onclick=()=>{pause();seek(Math.round(time)-1);};
  $('next').onclick=()=>{pause();seek(Math.round(time)+1);};
  $('play').onclick=()=>{
    if(playing){pause();return;}
    if(time>=clip.duration)seek(0);
    playing=true;$('play').textContent='Ⅱ';$('play').setAttribute('aria-label','Пауза');
  };
  $('add').onclick=()=>saveKeys([...objects.keys()]);
  $('addTrack').onclick=()=>saveKeys([selected]);
  $('remove').onclick=()=>{
    if(!clip.tracks[selected]?.some(k=>k.frame===Math.round(time)))return;
    remember();clip.tracks[selected]=clip.tracks[selected].filter(k=>k.frame!==Math.round(time));seek(time);persist();
  };
  $('copyKey').onclick=()=>{
    const key=clip.tracks[selected]?.find(k=>k.frame===Math.round(time));
    if(key){keyClipboard=local(key);message('Ключ скопирован');}
  };
  $('pasteKey').onclick=()=>{
    if(!keyClipboard)return;
    remember();ensureEditable();putKey(selected,Math.round(time),keyClipboard);seek(time);persist();
  };
  $('undo').onclick=()=>{
    if(!undo.length||busy)return;
    redo.push(editorSnapshot());restore(undo.pop());persist();
  };
  $('redo').onclick=()=>{
    if(!redo.length||busy)return;
    undo.push(editorSnapshot());restore(redo.pop());persist();
  };
  $('save').onclick=()=>{if(!busy)persist(false);};
  $('project').onclick=()=>download('animation-project.json',{...project,active,camera:cameraState()});
  $('import').onchange=async event=>{
    try{
      const files=[...event.target.files],file=files[0];if(!file)return;
      if(files.every(f=>/\.xml$/i.test(f.name))){
        if(project.clips.length+files.length>80)throw Error('Максимум 80 клипов в проекте');
        let ok=0;const errors=[];
        for(const f of files){try{await importSkyrim(f);ok++;}catch(e){errors.push(f.name+': '+e.message);}}
        message('Импорт XML: '+ok+'/'+files.length+(errors.length?' · '+errors.join('; '):' · готово'));return;
      }
      if(files.length!==1)throw Error('Выберите один JSON или несколько XML');
      const data=JSON.parse(await file.text()),clean=cleanProject(data);
      remember();restore({project:clean,active:data.active||'edit:0',time:0,selected,camera:safeCamera(data.camera)});
      persist();message('Проект открыт');
    }catch(error){message(error.message);}
    finally{event.target.value='';}
  };
  for(const id of ['export','lab'])$(id).onclick=async()=>{
    if(busy)return;
    try{
      const pkg=await bake();
      if(id==='export')download('weapon2d-'+clip.slot+'.json',pkg);
      else{
        const db=await bridgeDatabase();
        await new Promise((resolve,reject)=>{
          const tx=db.transaction('clips','readwrite');
          tx.objectStore('clips').put(pkg,'preview');
          tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
        });
        db.close();host.location.href='index.html?animation-preview=1';
      }
      message('Клип готов · '+clip.slot);
    }catch(error){message('Экспорт · '+error.message);}
  };
  doc.addEventListener('keydown',event=>{
    if((event.ctrlKey||event.metaKey)&&event.code==='KeyZ'&&!event.target.matches?.('input,textarea')){
      event.preventDefault();$(event.shiftKey?'redo':'undo').click();
    }
  });
  let data;
  try{data=JSON.parse(localStorage.getItem(STORAGE));if(data)project=cleanProject(data);}catch{}
  active=data?.active||active;
  refreshObjects();syncProject();
  const saved=safeCamera(data?.camera);
  if(saved){
    orbitCamera.position.fromArray(saved.position);orbitCamera.quaternion.fromArray(saved.quaternion);
    orbit.target.fromArray(saved.target);
    first.zoom=Number.isFinite(saved.zoom)?clamp(saved.zoom,.5,2.4):1;
    first.updateProjectionMatrix();
  }else chooseCamera(true);
  select('weapon');message('Риг готов · 30 кадр/с');host.requestAnimationFrame(playback);
}
function safeCamera(value){
  return validArray(value?.position,3)&&validArray(value?.quaternion,4)&&validArray(value?.target,3)?value:null;
}
function bridgeDatabase(){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(BRIDGE,1);
    req.onupgradeneeded=()=>req.result.createObjectStore('clips');
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
}
try{init(window.editorRig);}
catch(error){message('Ошибка рига · '+error.message);console.error(error);}
