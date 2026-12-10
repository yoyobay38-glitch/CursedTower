'use strict';

const el=id=>document.getElementById(id);
const T=THREE;
const viewport=el('viewport');
const preview=new T.Scene();
preview.background=new T.Color(0x23262a);
const viewRenderer=new T.WebGLRenderer({antialias:true});
viewRenderer.setPixelRatio(Math.min(window.devicePixelRatio,1.5));
viewRenderer.outputEncoding=T.sRGBEncoding;
viewRenderer.toneMapping=T.ACESFilmicToneMapping;
viewRenderer.toneMappingExposure=1.02;
viewport.prepend(viewRenderer.domElement);
const camera=new T.PerspectiveCamera(38,1,.025,30);
const target=new T.Vector3(0,1.01,0);
const viewOffset=new T.Vector3();
const armPoint=new T.Vector3(),armLook=new T.Vector3();
let azimuth=.14,elevation=.05,distance=3.42,focusGrip=false,currentModel=null;
let model,armor=[],applyPose=null,paused=true,clipTime=0,referenceURL,restSword;
let frameStart=0,dirty=true;
const lights={
  sky:new T.HemisphereLight(0xc8d8f3,0x584f48,.6),
  key:new T.DirectionalLight(0xffd7ac,2.25),
  fill:new T.DirectionalLight(0xa9c6ed,.83),
  rim:new T.DirectionalLight(0xf8ddc2,1.7)
};
lights.key.position.set(-2,3.7,2.7);
lights.fill.position.set(2.3,2.1,1);
lights.rim.position.set(.6,3,-2.7);
preview.add(...Object.values(lights));
const floor=new T.Mesh(new T.CircleGeometry(5,32),
  new T.MeshBasicMaterial({color:new T.Color(0x23262a).convertSRGBToLinear(),toneMapped:false}));
floor.rotation.x=-Math.PI/2;
floor.position.y=-.025;
preview.add(floor);

const panels={
 torch:[0xffd0a0,1.83,0x9bbbe5,.53,0xeec795,1.12,.42],
 neutral:[0xf6f1eb,1.97,0xcad7eb,.84,0xe1d9cf,1.37,.53],
 rim:[0xf6bb82,.88,0xc4d0e5,.51,0xd3e1ff,3.55,.32]
};
function setLighting(){
  dirty=true;
  const [key,a,fill,b,rim,c,sky]=panels[el('lighting').value];
  lights.key.color.setHex(key);lights.key.intensity=a;
  lights.fill.color.setHex(fill);lights.fill.intensity=b;
  lights.rim.color.setHex(rim);lights.rim.intensity=c;lights.sky.intensity=sky;
}
el('lighting').onchange=setLighting;

const durations={idle:1,seated:1,wake:12,strike:3.1,fall:4};
function setTime(time){
  dirty=true;
  clipTime=T.MathUtils.clamp(time,0,durations[el('clip').value]);
  el('clock').value=clipTime;
  el('time').value=clipTime.toFixed(2).replace('.',',')+' с';
  applyPose?.(el('clip').value,clipTime);
}
function setPlayback(playing){
  paused=!playing;
  el('play').textContent=paused?'Пуск':'Пауза';
}
el('clock').oninput=()=>{setPlayback(false);setTime(+el('clock').value);};
el('clip').onchange=()=>{el('clock').max=durations[el('clip').value];setTime(0);};
el('play').onclick=()=>{if(paused&&clipTime>=+el('clock').max)setTime(0);setPlayback(paused);};
el('back').onclick=()=>{setPlayback(false);setTime(clipTime-1/60);};
el('next').onclick=()=>{setPlayback(false);setTime(clipTime+1/60);};

const views={front:[.11,.045,3.70,false],side:[Math.PI*.53,.10,3.70,false],
 back:[Math.PI,.11,3.70,false],grip:[.22,.22,.57,true]};
for(const button of document.querySelectorAll('[data-view]')){
  button.onclick=()=>{[azimuth,elevation,distance,focusGrip]=views[button.dataset.view];dirty=true;};
}

let drag;
viewport.addEventListener('pointerdown',event=>{
  if(event.target.closest('button')||event.button!==0)return;
  viewport.setPointerCapture(event.pointerId);
  drag={id:event.pointerId,x:event.clientX,y:event.clientY};
});
viewport.addEventListener('pointermove',event=>{
  if(event.pointerId!==drag?.id)return;
  azimuth-=(event.clientX-drag.x)*.009;
  elevation=T.MathUtils.clamp(elevation+(event.clientY-drag.y)*.008,-1.25,1.25);
  drag.x=event.clientX;drag.y=event.clientY;dirty=true;
});
for(const event of ['pointerup','pointercancel','lostpointercapture'])viewport.addEventListener(event,()=>{drag=null;});
viewport.addEventListener('wheel',event=>{
  event.preventDefault();
  distance=T.MathUtils.clamp(distance*Math.exp(event.deltaY*.0012),.25,8);dirty=true;
},{passive:false});
el('referenceFile').onchange=()=>{
  if(referenceURL)URL.revokeObjectURL(referenceURL);
  const file=el('referenceFile').files[0];
  el('referencePanel').hidden=!file;
  if(file)el('reference').src=referenceURL=URL.createObjectURL(file);
};
new ResizeObserver(()=>{
  const {clientWidth:w,clientHeight:h}=viewport;
  if(w&&h){viewRenderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();dirty=true;}
}).observe(viewport);

const groupNames={Cuirass:'Кираса',Gorget:'Горжет',Fauld:'Подол кирасы',Tasset:'Набедренная пластина',
  Cuisses:'Защита бедра',Pauldron:'Наплечник',Vambrace:'Наруч',Poleyn:'Наколенник',
  Greave:'Понож',Sabaton:'Сабатон',Helmet:'Шлем',CheekR:'Правая нащёчная пластина',CheekL:'Левая нащёчная пластина'};
function platesControls(){
  for(const plate of armor){
    const terms=plate.id.split('_'),name=terms.pop();
    const side=terms.at(-1);
    const option=document.createElement('label');
    const input=document.createElement('input');input.type='checkbox';input.checked=true;
    input.onchange=()=>{plate.obj.visible=input.checked;dirty=true;};
    option.append(input,(groupNames[name]||name)+(side==='R'?' · правая сторона':side==='L'?' · левая сторона':''));
    el('plates').append(option);
  }
}

function loadGameAnimation(){
  return new Promise((resolve,reject)=>{
    const frame=document.createElement('iframe');
    frame.hidden=true;frame.setAttribute('aria-hidden','true');frame.title='Источник игровых поз';
    frame.onload=()=>{
      const bridge=frame.contentWindow.guardViewerBridge;
      if(bridge)resolve(bridge);else reject(new Error('Не удалось загрузить игровые позы стражника.'));
    };
    frame.onerror=()=>reject(new Error('Тестовый экземпляр игры недоступен.'));
    frame.src='cursedtower.html?guard-viewer=173';
    document.body.append(frame);
  });
}

function copyGamePose(bridge,clip,time){
  const pose=bridge.sample(clip,time);
  model.root.position.fromArray(pose.position);
  model.root.quaternion.fromArray(pose.rotation);
  for(const [id,position,rotation] of pose.joints){
    model.parts[id].position.fromArray(position);
    model.parts[id].quaternion.fromArray(rotation);
  }
  for(const eye of model.eyes)eye.visible=pose.eyes||pose.warning;
  model.weapon.visible=!pose.floorSword;
  restSword.visible=Boolean(pose.floorSword);
  if(pose.floorSword){
    restSword.position.fromArray(pose.floorSword[0]);
    restSword.quaternion.fromArray(pose.floorSword[1]);
  }
}

function render(now){
  requestAnimationFrame(render);
  const delta=Math.min(.05,(now-frameStart)/1000);
  frameStart=now;
  if(!paused){
    const next=clipTime+delta*(+el('speed').value);
    setTime(next);
    if(next>=+el('clock').max)setPlayback(false);
  }
  if(!dirty&&paused)return;
  dirty=false;
  const socket=model?.right.hand;
  if(focusGrip&&socket){
    socket.getWorldPosition(armPoint);
    armLook.set(0,0,.015);
    socket.localToWorld(armLook);
    target.copy(armPoint).lerp(armLook,.6);
  }else if(model){
    const base=model.root.position;
    target.set(base.x,.52+.50*model.hips.position.y,base.z);
  }
  viewOffset.setFromSphericalCoords(distance,Math.PI/2-elevation,azimuth);
  camera.position.copy(target).add(viewOffset);
  camera.lookAt(target);
  viewRenderer.render(preview,camera);
}

async function init(){
  model=makeGuardRig();
  preview.add(model.root);
  const [appearance,bridge]=await Promise.all([mountGuardAsset(model,viewRenderer),loadGameAnimation()]);
  armor=appearance.armor;
  restSword=model.weapon.clone(true);
  restSword.name='SeatedSword';model.root.add(restSword);
  durations.wake=bridge.wakeDuration;
  applyPose=(clip,time)=>copyGamePose(bridge,clip,time);
  currentModel=model.root;
  platesControls();
  setTime(0);setLighting();
  el('status').textContent='';
  requestAnimationFrame(render);
}
window.guardViewerReady=init().catch(error=>{
  el('status').textContent='Не удалось загрузить модель.';
  throw error;
});
