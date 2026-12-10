'use strict';

const T = THREE;
const byId = id => document.getElementById(id);
const viewport = byId('viewport');
const loader = new T.GLTFLoader();
const scene = new T.Scene();
scene.background = new T.Color(0x292b2f);
const camera = new T.PerspectiveCamera(36, 1, .015, 35);
const renderer = new T.WebGLRenderer({antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
renderer.outputEncoding = T.sRGBEncoding;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = .88;
viewport.prepend(renderer.domElement);

scene.add(new T.HemisphereLight(0xdce6ff,0x9e8369,.82));
for (const [color, strength, position] of [
  [0xffe7c7, 1.13, [2.9, 3.7, 3.25]],
  [0xbfcfff, .50, [-3.2, 1.8, 1.5]],
  [0xf6dfc7, .72, [-.6, 2.4, -3]],
]) {
  const light = new T.DirectionalLight(color,strength);
  light.position.fromArray(position);
  scene.add(light);
}
const floor = new T.Mesh(new T.CircleGeometry(7,64),
  new T.MeshBasicMaterial({color:new T.Color(0x26272a).convertSRGBToLinear(),toneMapped:false}));
floor.rotation.x=-Math.PI/2;
floor.position.y=-.015;
scene.add(floor);
const grid = new T.GridHelper(12,24,0x635953,0x3e3d3d);
grid.material.transparent=true;
grid.material.opacity=.17;
grid.position.y=-.013;
scene.add(grid);

const views = {
  front: [0,.055,3.85,'full'], side: [Math.PI/2,.075,3.85,'full'],
  back: [Math.PI,.075,3.85,'full'], angle: [Math.PI/4,.095,3.85,'full'],
  head: [.20,.045,.84,'head'], grip: [-.47,.095,.80,'grip'],
};
let [yaw,pitch,distance,focus] = views.angle;
let original, variant, native, old;
let animatedModels=[];
let menu = [], active, activeButton, playing = false, time = 0;
const markers = {}, defaults = {};
let drag, needsDraw = true;
const scratch = new T.Vector3(), orbit = new T.Vector3(), follow = new T.Vector3();
const categoryNames = {
  attack:'Обычные атаки', heavy:'Сильные атаки', combo:'Комбинации', shield:'Удары щитом',
  block:'Блокирование', parry:'Парирование', other:'Остальные движения',
};
const phaseNames = ['Исходная стойка','Подготовка','Замах','Начало атаки','Возможный контакт','Завершение удара','Восстановление','Возврат в стойку'];
const phaseColors = ['#90a2a9','#85a7bb','#7e9bbd','#e1ad68','#de775e','#d1a27a','#aaa5c3','#92ab91'];
const markerKey = 'cursed-tower:guardian-phase-1';

function format(value) {
  return value.toLocaleString('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2});
}

function showTime() {
  byId('time').value = time;
  byId('readout').textContent = format(time)+' / '+format(active?.duration || 0)+' с';
}

function setPlaying(value) {
  playing = Boolean(value && active);
  byId('play').textContent = playing ? 'Пауза' : 'Пуск';
}

function pose() {
  if (!original) return;
  if (active) {
    for (const actor of animatedModels) {
      actor.action.enabled=true;
      actor.action.paused=false;
      actor.mixer.setTime(time);
      for (const bone of actor.bones.values()) bone.quaternion.normalize();
      actor.scene.quaternion.normalize();
      actor.scene.updateMatrixWorld(true);
    }
  }
  if (byId('model').value==='old') old.pose(Boolean(active),byId('bones').checked);
}

function seek(value) {
  time = T.MathUtils.clamp(value,0,active?.duration || 0);
  pose();
  showTime();
  needsDraw=true;
}

function markButtons() {
  const panel = byId('phasePanel'), list = byId('phases'), timeline = byId('timelineMarkers');
  list.replaceChildren();timeline.replaceChildren();
  const values = markers[active?.name] || defaults[active?.name];
  panel.hidden = !values;
  if (!values) return;
  values.forEach((offset, index) => {
    const primary = index < phaseNames.length;
    const label = primary ? phaseNames[index] : 'Возможный контакт №' + (index - phaseNames.length + 2);
    const color = primary ? phaseColors[index] : phaseColors[4];
    const go = () => {setPlaying(false);seek(offset);};
    const button = document.createElement('button');
    button.style.setProperty('--marker',color);
    button.title = label + ' · ' + format(offset) + ' с';
    button.setAttribute('aria-label',button.title);
    button.style.left = (100 * offset / active.duration)+'%';
    button.onclick = go;
    timeline.append(button);
    const row = document.createElement('label'), jump = document.createElement('button');
    row.className='phase';
    jump.style.setProperty('--marker',color);
    jump.textContent = label; jump.onclick = go;
    const edit = document.createElement('input');
    edit.type='number'; edit.step='.001'; edit.min='0'; edit.max=active.duration;
    edit.value = offset.toFixed(3);
    edit.setAttribute('aria-label',label+' (с)');
    edit.onchange = () => {
      const times = [...values];
      const v = Number(edit.value);
      const before = primary ? times[index-1] ?? 0 : 0;
      const after = primary && index < phaseNames.length-1 ? times[index+1] : active.duration;
      times[index] = edit.value!=='' && Number.isFinite(v)
        ? T.MathUtils.clamp(v,before,after)
        : offset;
      markers[active.name] = times;
      try {localStorage.setItem(markerKey,JSON.stringify(markers));} catch {}
      markButtons();
    };
    row.append(jump,edit);list.append(row);
  });
}

function choose(clip, button) {
  active=clip;
  if (activeButton) activeButton.removeAttribute('aria-current');
  activeButton=button;
  button.setAttribute('aria-current','true');
  byId('current').textContent=clip.name;
  byId('time').max=clip.duration;
  for (const actor of animatedModels) {
    actor.mixer.stopAllAction();
    actor.action=actor.mixer.clipAction(clip.animation);
    actor.action.clampWhenFinished=true;
    actor.action.setLoop(T.LoopOnce,0).reset().play();
  }
  markButtons();
  seek(0);
  setPlaying(true);
}

function restart() {
  if (!active) return;
  const action = active.animation;
  for (const actor of animatedModels) actor.mixer.clipAction(action).reset().play();
  seek(0);
  setPlaying(true);
}

function transportSeek(value) {
  setPlaying(false);
  seek(value);
}

byId('previous').onclick=()=>transportSeek(time-1/(active?.fps||30));
byId('next').onclick=()=>transportSeek(time+1/(active?.fps||30));
byId('time').oninput=event=>transportSeek(Number(event.target.value));
byId('play').onclick=()=>active && time>=active.duration ? restart() : setPlaying(!playing);
byId('restart').onclick=restart;
byId('resetPhases').onclick=()=>{
  delete markers[active.name];
  try {localStorage.setItem(markerKey,JSON.stringify(markers));} catch {}
  markButtons();
};
byId('exportPhases').onclick=()=>{
  const fields=['stance','anticipation','windup','attackStart','potentialContact',
    'followThrough','recovery','returnToStance'];
  const data=Object.fromEntries(Object.entries({...defaults,...markers}).map(([name,values])=>[
    name,{...Object.fromEntries(fields.map((key,i)=>[key,values[i]])),extraContacts:values.slice(fields.length)},
  ]));
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}));
  const link=document.createElement('a');
  link.href=url;link.download='guardian-phases.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
};

for (const button of viewport.querySelectorAll('[data-view]')) {
  button.onclick=()=>{[yaw,pitch,distance,focus]=views[button.dataset.view];needsDraw=true;};
}
viewport.onpointerdown=event=>{
  if (event.target.closest('button') || event.button !== 0) return;
  drag=event;
  viewport.setPointerCapture(event.pointerId);
};
viewport.onpointermove=event=>{
  if (drag?.pointerId !== event.pointerId) return;
  yaw-=(event.clientX-drag.clientX)*.009;
  pitch=T.MathUtils.clamp(pitch+(event.clientY-drag.clientY)*.008,-1.22,1.22);
  drag=event;
  needsDraw=true;
};
viewport.onlostpointercapture=()=>{drag=null;};
viewport.addEventListener('wheel',event=>{
  event.preventDefault();
  distance=T.MathUtils.clamp(distance*Math.exp(event.deltaY*.0011),.25,10);
  needsDraw=true;
},{passive:false});

const clayOld = new T.MeshStandardMaterial({color:0x8f8e8b,roughness:.89});
function options() {
  if (!original) return;
  const checked = id=>byId(id).checked;
  for (const actor of animatedModels) {
    actor.clothing.value.set(+!checked('armor'),+!checked('helmet'),+!checked('armor'));
    for (const {node,original,clay} of actor.meshes) node.material=checked('clay')?clay:original;
    actor.sword.visible=checked('sword');
    actor.shield.visible=checked('shield');
    for (const [node,material] of actor.equipmentMaterials) node.material=checked('clay')?clayOld:material;
  }
  for (const {id,obj} of old.armor) {
    obj.visible=/Armor_Head/.test(id)?checked('helmet'):checked('armor');
  }
  old.sword.visible=checked('sword');old.shield.visible=checked('shield');
  for (const [node,material] of old.meshMaterials) node.material=checked('clay')?clayOld:material;
  pose();
  needsDraw=true;
}
for (const id of ['armor','helmet','sword','shield','clay','bones','model']) byId(id).onchange=options;

function renderActor(actor,x,width,height) {
  for (const another of [...animatedModels,old]) {
    another.scene.visible=another===actor;
    another.skeleton.visible=another===actor&&byId('bones').checked;
  }
  camera.aspect=width/height;
  camera.updateProjectionMatrix();
  scratch.set(0,.99,0);
  if (focus==='head') {
    const head=actor.head || actor.bones.get('Head');
    head.getWorldPosition(scratch);
    scratch.y+=.10;
  } else if (focus==='grip') {
    const hand=actor.hand || actor.bones.get('RightHand');
    hand.getWorldPosition(scratch);
    if (actor!==old) scratch.lerp(actor.sword.getWorldPosition(orbit),.65);
  } else if (active) {
    const hip = actor===old ? actor.scene.getObjectByName('Hips') : actor.bones.get('Hips');
    hip.getWorldPosition(follow);
    scratch.x=follow.x*.78;
    scratch.z=follow.z*.84;
    const bladeTop=actor.sword.visible ? actor.sword.localToWorld(orbit.set(0,0,.85)).y : 0;
    const shieldTop=actor.shield.visible ? actor.shield.localToWorld(orbit.set(0,.28,.08)).y : 0;
    scratch.y+=.40*Math.max(0,bladeTop-2,shieldTop-2);
  }
  const zoom=distance/Math.min(1, camera.aspect/.87);
  orbit.setFromSphericalCoords(zoom,Math.PI/2-pitch,yaw);
  camera.position.copy(scratch).add(orbit);
  camera.lookAt(scratch);
  renderer.setViewport(x,0,width,height);
  renderer.setScissor(x,0,width,height);
  renderer.render(scene,camera);
}

let last=performance.now(), viewWidth=0, viewHeight=0;
function draw(now) {
  requestAnimationFrame(draw);
  const delta=Math.min(.1,(now-last)/1000);
  last=now;
  if (!original || !old) return;
  if (playing && active) {
    let next=time+delta*Number(byId('speed').value);
    if (next>=active.duration) {
      if (byId('loop').checked) {
        next%=active.duration;
        for (const actor of animatedModels) actor.mixer.clipAction(active.animation).reset().play();
      } else {next=active.duration;setPlaying(false);}
    }
    seek(next);
  }
  const width=viewport.clientWidth, height=viewport.clientHeight;
  if (width!==viewWidth || height!==viewHeight) {
    renderer.setSize(width,height,false);
    viewWidth=width;viewHeight=height;
    needsDraw=true;
  }
  if (!needsDraw || !width || !height) return;
  needsDraw=false;
  const mode=byId('model').value;
  const comparing=mode==='compare'||mode==='compareParts';
  byId('labels').hidden=!comparing;
  renderer.setScissorTest(comparing);
  if (comparing) {
    const parts=mode==='compareParts';
    byId('labels').children[0].textContent=parts?'Build 001':'Оригинал';
    byId('labels').children[1].textContent=parts?'Череп и кисти Unity':'The Cursed Tower';
    const half=Math.floor(width/2);
    renderActor(parts?variant:original,0,half,height);
    renderActor(parts?native:variant,half,width-half,height);
  } else {
    const actor={old,original,variant,native}[mode];
    renderActor(actor,0,width,height);
  }
}

async function jsonAt(path) {
  const response=await fetch(path);
  if (response.status===404 && path==='.guardian-local/clips.json') {
    throw new Error('Запустите START-GUARDIAN-LAB.bat из распакованной папки, чтобы подготовить модель и анимации.');
  }
  if (!response.ok) throw new Error('Файл не найден: '+path);
  return response.json();
}

function setupLibrary() {
  const list=byId('clips');
  list.replaceChildren();
  byId('clipCount').textContent=String(menu.length);
  for (const [key,label] of Object.entries(categoryNames)) {
    const group=document.createElement('details'), summary=document.createElement('summary');
    summary.textContent=label;group.append(summary);
    group.open=true;
    for (const clip of menu.filter(entry=>entry.category===key)) {
      const button=document.createElement('button'), name=document.createElement('span'), len=document.createElement('small');
      name.textContent=clip.name;len.textContent=format(clip.duration)+' с';
      button.append(name,len);button.dataset.clip=clip.name;
      button.onclick=()=>choose(clip,button);
      group.append(button);
    }
    list.append(group);
  }
}

async function initGuardianLab() {
  const stem='.guardian-local/';
  const manifest = await jsonAt(stem+'clips.json');
  const meta=Array.isArray(manifest)?manifest:manifest.clips;
  const rig=makeGuardRig();
  const [og, changed, animations, mask, appearance, phases, unityParts] = await Promise.all([
    loader.loadAsync(stem+'original.glb'),loader.loadAsync(stem+'tower-guardian.glb'),
    loader.loadAsync(stem+'motions.glb'),new T.TextureLoader().loadAsync(stem+'surfaces.png'),
    mountGuardAsset(rig,renderer),jsonAt('guardian-phases.json?v=1'),
    manifest.nativeParts?loader.loadAsync(stem+'tower-guardian-native.glb'):null,
  ]);
  mask.flipY=false;
  mask.minFilter=T.LinearFilter;
  mask.generateMipmaps=false;
  mask.needsUpdate=true;
  const importedByName=new Map(animations.animations.map(clip=>[clip.name,clip]));
  menu=meta.map(info=>{
    const animation=importedByName.get(info.name);
    if (!animation?.tracks.length) throw new Error('Клип не загружен: '+info.name);
    return {...info,animation};
  });
  for (const [name,info] of Object.entries(phases)) {
    const clip=menu.find(item=>item.name===name);
    if (clip) defaults[name]=[...info.phases,...(info.extraContacts||[])].map(t=>Math.min(t,clip.duration));
  }
  try {
    const saved=JSON.parse(localStorage.getItem(markerKey));
    if (saved) for (const [name,values] of Object.entries(saved)) {
      const clip=menu.find(item=>item.name===name);
      if (defaults[name] && Array.isArray(values) && values.length===defaults[name].length && values.every(
        (value,i)=>Number.isFinite(value)&&value>=(i<phaseNames.length?(values[i-1]??0):0)&&
          value<=clip.duration)) markers[name]=values;
    }
  } catch {}
  original=indexGuardModel(og,mask);
  variant=indexGuardModel(changed,mask);
  animatedModels=[original,variant];
  if (unityParts) {
    native=indexGuardModel(unityParts,mask);
    animatedModels.push(native);
    for (const id of ['native','compareParts']) byId('model').querySelector('option[value='+id+']').hidden=false;
    byId('model').value='native';
  }
  old=mountOldLabRig(rig,appearance,original);
  for (const actor of animatedModels) mountLabEquipment(actor,rig.weapon);
  for (const actor of [...animatedModels,old]) scene.add(actor.scene,actor.skeleton);
  setupLibrary();options();showTime();
  byId('status').hidden=true;
  requestAnimationFrame(draw);
  return true;
}
window.guardianLabReady=initGuardianLab().catch(error=>{
  byId('status').textContent='Стенд не готов. '+error.message+' Проверьте инструкцию локального запуска.';
  console.warn(error);
  return false;
});
