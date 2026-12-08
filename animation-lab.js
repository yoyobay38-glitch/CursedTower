const labDefaults={camera:false,shake:false,hitstop:false,trail:false,sparks:false,particles:false,
  stanceSpeed:false,clash:false,kick:false,flash:false,reaction:false,stun:false,interrupt:false,
  motion:300,slowdown:200,hold:250,blend:120,recover:350,anticipation:0,buffer:280,
  guardTransition:135,guardSettle:190,guardKick:65,incomingGap:720,
  unlimited:false,original:false,enabled:true,color:'#ffffff',intensity:35,duration:80,rise:3,fade:1.6,local:false,power:1.45};
const labSettings={...labDefaults};
const labPanel=document.getElementById('animationLab');
const labSettingsKey='cursed-animation-lab';
const labLog=[];
let labSequence=null, editorPreviewStarted=null;
let labActive=false, labSavedCombat=null, labPreview=null, labHitFlash=null, labLastReadout=0;
const labCombatKeys=['camera','shake','hitstop','trail','sparks','stanceSpeed','clash','kick','flash'];

const markerDefaults={entry:0,windup:0,cut:0,contact:16,brake:16,end:30};
const markerNames=Object.keys(markerDefaults);
const labMarkers={};
const markerSelect=document.getElementById('labMarkerClip');
function normalizedMarkers(values){
  const result={};
  let min=0;
  for(const name of markerNames){
    if(name==='contact'||name==='end')min++;
    const cap=['entry','windup','cut'].includes(name)?28:name==='end'?30:29;
    const value=Number.isFinite(values?.[name])?Math.round(values[name]):markerDefaults[name];
    result[name]=Math.min(cap,Math.max(min,value));
    min=result[name];
  }
  return result;
}
function renderLabMarkers(){
  const marks=labMarkers[markerSelect.value]||markerDefaults;
  for(const field of labPanel.querySelectorAll('[data-lab-marker]'))field.value=marks[field.dataset.labMarker];
}

function loadLabSettings(input){
  for(const field of labPanel.querySelectorAll('[data-lab-setting]')){
    const name=field.dataset.labSetting;
    const value=input?.[name]??labDefaults[name];
    labSettings[name]=field.type==='checkbox'?value===true:
      field.type==='color'?(/^#[0-9a-f]{6}$/i.test(value)?value:labDefaults[name]):
      Number.isFinite(value)?Math.min(+field.max,Math.max(+field.min,value)):labDefaults[name];
    if(field.type==='checkbox')field.checked=labSettings[name];
    else field.value=labSettings[name];
  }
  if(input!==labSettings){
    for(const key of ['Attack_Lab_R2','Attack_Lab_L3D'])labMarkers[key]=normalizedMarkers(input?.markers?.[key]);
    renderLabMarkers();
  }
  if(labActive){
    for(const key of labCombatKeys)combatTest[key]=labSettings[key];
    combatTest.inputBuffer=labSettings.buffer;
  }
}

function setLabMode(active){
  if(active===labActive)return;
  labActive=active;
  labPanel.hidden=!active;
  document.getElementById('targetName').textContent=active?'Тренировочный манекен':'Рыцарь-скелет';
  labPreview=null;
  labSequence=null;
  editorPreviewStarted=null;
  resetLabDefense();
  labHitFlash=null;
  frameStepMode=frameStepPending=false;
  document.getElementById('combatFrameMode').checked=false;
  document.getElementById('combatStep').disabled=true;
  if(active){
    labSavedCombat=Object.fromEntries([...labCombatKeys,'timeScale','inputBuffer'].map(key=>[key,combatTest[key]]));
    combatTest.timeScale=+document.getElementById('labSpeed').value;
    combatTest.inputBuffer=labSettings.buffer;
    labPanel.open=true;
    for(const key of labCombatKeys)combatTest[key]=labSettings[key];
    labLog.length=0;
  }else if(labSavedCombat)Object.assign(combatTest,labSavedCombat);
}

function labEvent(label){
  if(!labActive)return;
  labLog.unshift(Math.round(t)+' мс · '+label);
  labLog.length=Math.min(8,labLog.length);
}

const flashProfiles={
  flesh:{duration:80,amount:1},
  armor:{duration:90,amount:1,color:'#daeaff',local:true},
  power:{duration:120,amount:1.45},
  shatter:{duration:150,amount:1.65,color:'#e2efff',local:true}
};
function flashTarget(kind,point){
  const profile=flashProfiles[kind];
  const options=labActive?labSettings:labDefaults;
  if(!options.enabled)return;
  labHitFlash={at:realTime,point,color:labActive?options.color:profile.color||options.color,
    duration:Math.min(250,options.duration*profile.duration/80),
    strength:Math.min(.78,options.intensity/100*(kind==='power'?options.power:profile.amount)),
    local:options.local||profile.local,rise:options.rise,fade:options.fade};
  labEvent('Контакт · '+kind);
}

function labContact(){
  const target=zonePoint(attackZone(attack));
  const contact=bladeContact(target);
  const power=attack.power;
  if(labSettings.interrupt&&Math.random()<.19){
    attack.bounce={at:t,progress:attackProgress(attack)};
    attackInput=null;
    chain=0;
    labEvent('Имитация отскока');
    playCombat('block',{level:.6});
    return;
  }
  flashTarget(power?'power':'flesh',contact);
  if(labSettings.reaction)enemyResponse={at:t,power,x:Math.cos(attack.a)*14,y:Math.sin(attack.a)*14,roll:Math.cos(attack.a)*.08,turn:0};
  if(labSettings.camera)kickAttackCamera(attack,.7);
  if(labSettings.shake)shake=2;
  if(labSettings.stun)stun=t+400;
  if(labSettings.particles&&labSettings.sparks)sparks(contact.x,contact.y,'#e1c49b',12,'bone');
  stopOnContact(power?.070:.012);
  playCombat('bone',{level:power?.68:.49,pan:(contact.x-640)/260});
}

function drawLabDummy(){
  const response=labSettings.reaction?enemyHitPose():{x:0,y:0,roll:0};
  g.save();
  g.translate(640+response.x,610+response.y);
  g.rotate(response.roll);
  g.translate(-640,-610);
  const wood=grad(g,590,0,710,0,[[0,'#3f271b'],[.32,'#96704b'],[.56,'#b38859'],[1,'#4e3022']]);
  poly([[566,606],[714,606],[735,620],[548,620]],wood);
  poly([[627,307],[651,307],[660,610],[618,610]],wood);
  poly([[579,252],[699,252],[720,278],[693,356],[677,398],[600,399],[579,355],[559,278]],wood);
  poly([[617,197],[657,185],[675,202],[672,246],[652,263],[617,249],[606,227]],wood);
  poly([[565,262],[546,252],[488,299],[492,320],[521,317],[575,289]],wood);
  poly([[706,259],[727,252],[786,294],[785,320],[759,319],[699,288]],wood);
  g.strokeStyle='#583b296b';g.lineWidth=2;
  for(let i=0;i<8;i++){
    const x=585+i*14;
    g.beginPath();g.moveTo(x,267);g.quadraticCurveTo(x-9,307,x+6,363);g.stroke();
  }
  for(const y of [273,282,353,362]){
    g.strokeStyle='#3b2a1e';g.beginPath();g.moveTo(580,y);g.lineTo(699,y+6);g.stroke();
  }
  g.restore();
}

const targetLayer=document.createElement('canvas');
targetLayer.width=1280;targetLayer.height=720;
const targetInk=targetLayer.getContext('2d');
function drawCombatTarget(dt){
  const paint=labActive?drawLabDummy:enemy;
  const flash=labHitFlash, age=flash?realTime-flash.at:Infinity;
  if(!flash||age>=flash.duration||flash.strength===0){paint(dt);return;}
  const layer=targetInk, scene=g;
  layer.clearRect(0,0,W,H);
  g=layer;
  try{paint(dt);}finally{g=scene;}
  layer.save();
  layer.globalCompositeOperation='source-atop';
  layer.globalAlpha=flash.strength*Math.min(1,(age+2)/Math.max(1,flash.rise))*
    (1-age/flash.duration)**flash.fade;
  if(flash.local){
    const {x,y}=flash.point;
    const glow=layer.createRadialGradient(x,y,0,x,y,185);
    glow.addColorStop(0,flash.color);
    glow.addColorStop(1,flash.color+'00');
    layer.fillStyle=glow;
  }else layer.fillStyle=flash.color;
  layer.fillRect(0,0,W,H);
  layer.restore();
  g.drawImage(targetLayer,0,0);
}

const labDiagonalKeys={Attack_R2:'Attack_Lab_R2',Attack_L3D:'Attack_Lab_L3D'};
function labSequenceTick(){
  if(!labSequence||guard||guardIntent||attackInput)return;
  if(attack&&attack===labSequence.previous)return;
  if(labSequence.remaining===0){labSequence=null;return;}
  labSequence.previous=attack;
  requestAttack(labSequence.direction);
  labSequence.direction=labSequence.direction===2?5:2;
  if(labSequence.remaining>0)labSequence.remaining--;
}

function labPlaySequence(count){
  labPreview=null;
  frameStepMode=false;
  labSequence={remaining:count,direction:forced===5?5:2,previous:null};
  requestAttack(labSequence.direction);
  labSequence.previous=null;
  labSequence.direction=labSequence.direction===2?5:2;
  if(count>0)labSequence.remaining--;
}

function initLab(){
  try{loadLabSettings(JSON.parse(localStorage.getItem(labSettingsKey)));}catch{loadLabSettings(null);}
  const configuration=()=>JSON.stringify({...labSettings,markers:labMarkers},null,2);
  const persist=()=>{try{localStorage.setItem(labSettingsKey,configuration());}catch{}};
  markerSelect.onchange=renderLabMarkers;
  for(const field of labPanel.querySelectorAll('[data-lab-marker]')){
    field.oninput=()=>{
      const key=markerSelect.value;
      labMarkers[key]=normalizedMarkers({...labMarkers[key],[field.dataset.labMarker]:field.valueAsNumber});
      renderLabMarkers();
      showLabFrame(labMarkers[key][field.dataset.labMarker],key);
      persist();
    };
  }
  for(const input of labPanel.querySelectorAll('[data-lab-setting]')){
    input.addEventListener('input',()=>{
      labSettings[input.dataset.labSetting]=input.type==='checkbox'?input.checked:
        input.type==='color'?input.value:input.valueAsNumber;
      loadLabSettings(labSettings);
      persist();
    });
  }
  document.getElementById('labSave').onclick=()=>{persist();labEvent('Настройки сохранены');};
  document.getElementById('labCopy').onclick=async()=>{
    try{await navigator.clipboard.writeText(configuration());labEvent('Параметры скопированы');}
    catch{labEvent('Буфер обмена недоступен. Используйте экспорт JSON');}
  };
  document.getElementById('labReset').onclick=()=>{loadLabSettings(null);persist();};
  document.getElementById('labFlash').onclick=()=>flashTarget('flesh',{x:640,y:300});
  document.getElementById('labExit').onclick=home;
  document.getElementById('labEditorPlay').onclick=playEditorPreview;
  document.getElementById('labPause').onclick=()=>{
    if(labPreview?.key===editorPreviewKey){
      if(editorPreviewStarted!==null)editorPreviewStarted=null;
      else if(labPreview.index===labPreview.frames.length-1)playEditorPreview();
      else editorPreviewStarted=performance.now()-labPreview.index*1000/(30*combatTest.timeScale);
      return;
    }
    frameStepMode=!frameStepMode;
    if(!frameStepMode)labPreview=null;
  };
  document.getElementById('labNext').onclick=()=>{
    frameStepMode=true;
    if(labPreview)showLabFrame(labPreview.index+1,labPreview.key);
    else frameStepPending=true;
  };
  document.getElementById('labPrev').onclick=()=>showLabFrame((labPreview?.index??weaponPose?.index??0)-1,labPreview?.key);
  document.getElementById('labScrub').oninput=event=>showLabFrame(+event.target.value,labPreview?.key);
  document.getElementById('labSpeed').onchange=event=>{combatTest.timeScale=+event.target.value;};
  document.getElementById('labPlay').onclick=()=>{labSequence=null;labPreview=null;frameStepMode=false;requestAttack();};
  for(const button of labPanel.querySelectorAll('[data-lab-sequence]')){
    button.onclick=()=>labPlaySequence(+button.dataset.labSequence);
  }
  document.getElementById('labGuardToggle').onclick=()=>{
    labPreview=null;frameStepMode=false;
    block(!guard);
  };
  document.getElementById('labGuardView').onchange=event=>{
    if(!guard)block(true);
    labGuard=labGuardKeys[event.target.value];
  };
  document.getElementById('labIncomingPlay').onclick=()=>{
    labPreview=null;frameStepMode=false;
    const pattern=document.getElementById('labIncomingPattern').value;
    const side=document.getElementById('labGuardView').value;
    const other=side==='left'?'right':'left';
    const patterns={single:[side],opposite:[side,other],repeat:[side,side],random:Array.from({length:5},()=>Math.random()<.5?'left':'right')};
    queueLabIncoming(patterns[pattern]);
  };
  document.getElementById('labParry').onclick=()=>{
    frameStepMode=false;labPreview=null;
    queueLabIncoming([document.getElementById('labGuardView').value],true);
  };
  document.getElementById('labStop').onclick=()=>{labSequence=null;attackInput=null;};
  document.getElementById('labRecover').onclick=()=>{
    if(attack&&t-attack.start>=attack.prepare+attack.swing){
      const late=t-attack.start-attack.recover;
      if(late<0){attack.total+=late;attack.recover+=late;}
    }
    labPreview=null;
    frameStepMode=false;
  };
  document.getElementById('labExport').onclick=()=>{
    const url=URL.createObjectURL(new Blob([configuration()],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='animation-lab.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  };
  document.getElementById('labImport').onchange=async event=>{
    try {
      loadLabSettings(JSON.parse(await event.target.files[0].text()));persist();
      labEvent('Настройки загружены');
    }catch{labEvent('Ошибка чтения настроек');}
    event.target.value='';
  };
}

function showLabFrame(index,clipKey){
  const selected=directions[forced]?.key||attack?.key||'Attack_R1';
  const key=clipKey||(!labSettings.original&&weaponPack?.clips[labDiagonalKeys[selected]]?labDiagonalKeys[selected]:selected);
  const frames=weaponPack?.clips[key]?.frames;
  if(!frames)return;
  frameStepMode=true;
  editorPreviewStarted=null;
  const frame=Math.max(0,Math.min(index,frames.length-1));
  labPreview={key,frames,index:frame};
  const scrub=document.getElementById('labScrub');
  scrub.max=frames.length-1;scrub.value=frame;
}

function playEditorPreview(){
  const clip=weaponPack?.clips[editorPreviewKey];
  if(!clip||!labActive)return;
  labSequence=null;
  labPreview={key:editorPreviewKey,frames:clip.frames,index:0};
  editorPreviewStarted=performance.now();
  frameStepMode=true;
}
function updateLabReadout(now){
  if(labActive&&editorPreviewStarted!==null&&labPreview){
    const end=labPreview.frames.length-1;
    labPreview.index=Math.max(0,Math.min(end,Math.floor((now-editorPreviewStarted)/1000*30*combatTest.timeScale)));
    if(labPreview.index===end)editorPreviewStarted=null;
  }
  if(!labActive||now-labLastReadout<100)return;
  labLastReadout=now;
  const frame=labPreview?.index??weaponPose?.index??0;
  const clip=labPreview?.key??weaponKey;
  const scrub=document.getElementById('labScrub');
  const moveFrame=attack?.frameRange&&weaponFrame(attack.frameRange,attackProgress(attack));
  const phase=attack?.frameRange&&combatMotion()==='followThrough'?
    (moveFrame>=attack.frameRange.end?'удержание':moveFrame>=attack.frameRange.brake?'замедление':'инерция'):combatMotion();
  const chosen=weaponPack?.clips[directions[forced]?.key||attack?.key||'Attack_R1'];
  if(chosen)scrub.max=chosen.frames.length-1;
  if(!labPreview)scrub.value=frame;
  const contact=attack&&!attack.hit?Math.max(0,attack.start+attack.prepare+attack.swing*(attack.contactRatio??contactTime)-t):null;
  document.getElementById('labReadout').textContent=
    clip+' · '+phase+' · кадр '+frame+'\n'+
    'Серия '+chain+'/5 · ввод '+(attackInput?'в буфере':'—')+' · контакт '+(contact===null?'—':Math.round(contact)+' мс')+'\n'+
    'Защита '+(guard?(labGuard||'Defense'):'—')+' · вход '+(labIncoming?.side||'—')+' · Flash '+(labHitFlash&&realTime-labHitFlash.at<labHitFlash.duration?'да':'—')+'\n'+
    'Hitstop '+Math.round(Math.max(0,hitstop)*1000)+' мс · '+Math.round(debugFPS)+' FPS\n'+labLog.join('\n');
}

const labGuardKeys={left:'Guard_Lab_Left',right:'Guard_Lab_Right'};
let labGuard=null, labIncoming=null, labGuardImpact=null;
let labGuardQueue=[];

function resetLabDefense(){
  labGuard=labIncoming=labGuardImpact=null;
  labGuardQueue=[];
}

function queueLabIncoming(sides,parry=false){
  if(!labActive||!weaponPack?.clips.Guard_Lab_Left)return;
  labGuardQueue=sides.map((side,i)=>({side,at:t+520+i*labSettings.incomingGap,parry}));
  labIncoming=null;
  if(parry)block(false);
}

function labDefenseTick(){
  if(!labIncoming&&labGuardQueue.length&&t>=labGuardQueue[0].at-430){
    labIncoming=labGuardQueue.shift();
    labEvent('Входящий удар · '+(labIncoming.side==='left'?'лево':'право'));
  }
  if(!labIncoming)return;
  const incoming=labIncoming;
  if(incoming.settled){if(t>=incoming.at+70)labIncoming=null;return;}
  if(incoming.parry&&!guard&&incoming.at-t<=125)block(true);
  if(guard)labGuard=labGuardKeys[incoming.side];
  if(t<incoming.at)return;
  if(!guard)labEvent('Удар прошёл');
  else{
    const parry=t<windowEnd;
    labGuardImpact={at:realTime,side:incoming.side,parry};
    const position=incomingContact(incoming.side);
    if(labSettings.sparks&&labSettings.particles)sparks(position.x,position.y,'#efddb1',11);
    playCombat(parry?'parry':'block',{level:parry?.75:.60,pan:incoming.side==='left'?-.23:.23});
    stopOnContact(parry?.050:.024);
    labEvent((parry?'Парирование':'Отражение')+' · '+incoming.side);
  }
  incoming.settled=true;
}

function incomingContact(side){
  const key=labGuardKeys[side];
  const segment=weaponPack?.clips[key]?.bladePath?.[0];
  return segment?closestBladePoint(screenBlade(segment),{x:side==='left'?485:785,y:325}):{x:640,y:330};
}

function drawLabIncoming(){
  if(!labIncoming)return;
  const p=incomingContact(labIncoming.side);
  const x=640+(p.x-640)/1.14,y=360+(p.y-360)/1.14;
  const u=clamp(1-(labIncoming.at-t)/430,0,1);
  const direction=labIncoming.side==='left'?-1:1;
  g.save();
  g.globalAlpha=labIncoming.settled?Math.max(.15,.83-(t-labIncoming.at)/100):.4+u*.44;
  g.strokeStyle='#e2d5b9';g.lineWidth=7;g.lineCap='round';
  g.beginPath();g.moveTo(x+direction*(1-u)*300,y-(1-u)*155);
  g.lineTo(x+direction*(125+(1-u)*310),y-84-(1-u)*155);g.stroke();
  g.restore();
}

function labGuardPose(clip,key){
  const reaction=labGuardImpact;
  if(!reaction||key!==labGuardKeys[reaction.side])return null;
  const u=clamp((realTime-reaction.at)/labSettings.guardSettle,0,1);
  if(u>=1)return null;
  if(reaction.parry&&clip.recoveryFrames){
    const pose=makeWeaponPose(clip.recoveryFrames,Math.round(u*(clip.recoveryFrames.length-1)),key);
    return pose;
  }
  const bounce=Math.sin(u*Math.PI)**1.5*labSettings.guardKick/100;
  const sign=reaction.side==='left'?-1:1;
  const pose=weaponEntry(key);
  pose.placement={x:sign*25*bounce,y:14*bounce,scale:1};
  return pose;
}
