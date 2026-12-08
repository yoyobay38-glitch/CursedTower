let weaponPack=null, weaponKey='Idle_01', weaponAttack=null;
const weaponOrder=['Attack_R1','Attack_L1','Attack_R2','Attack_L2','Attack_R3D','Attack_L3D'];
function decodeFrames(frames){return Promise.all(frames.map(src=>new Promise((resolve,reject)=>{let im=new Image();im.onload=()=>resolve(im);im.onerror=reject;im.src=src})));}
let weaponLoadId=0;
async function loadWeapon(source){const id=++weaponLoadId,status=document.getElementById('weaponStatus');try{status.textContent='Загрузка…';const data=await source();if(![1,2].includes(data.version)||!data.clips?.Idle_01||!weaponOrder.every(k=>data.clips[k]))throw Error('Неверный пакет');data.transitions=data.transitions||{};for(const v of Object.values(data.clips)){v.frames=await decodeFrames(v.frames);if(v.recoveryFrames)v.recoveryFrames=await decodeFrames(v.recoveryFrames);}for(const k of Object.keys(data.transitions))data.transitions[k]=await decodeFrames(data.transitions[k]);for(const anchors of Object.values(data.interruptions||{}))for(const anchor of anchors){
  for(const key of Object.keys(anchor.into))anchor.into[key]=await decodeFrames(anchor.into[key]);
}if(id!==weaponLoadId)return;weaponPack=data;resetWeapon();status.textContent=data.clips.Attack_VDown&&data.clips.Attack_VUp?'2D: 8 атак':'2D: 6 атак';}catch(err){if(id===weaponLoadId)status.textContent='Ошибка загрузки — выберите JSON вручную';console.error(err)}}
const editorPreviewKey='Editor_Custom';
async function installEditorPreview(data){
  const entries=Object.entries(data?.clips||{});
  const transitions=Object.entries(data?.transitions||{});
  if(data?.version!==2||data.partial!==true||entries.length+transitions.length!==1||!weaponPack)
    throw Error('Неверный формат отдельного клипа');
  const [slot,clip]=entries[0]||[transitions[0][0],{frames:transitions[0][1]}];
  const validSlot=/^(?:Attack_[A-Za-z0-9_]+|Idle_01|Defense|Parry_01)(?:>(?:Attack_[A-Za-z0-9_]+|Idle_01|Defense|Parry_01))?$/;
  if(!validSlot.test(slot)||!Array.isArray(clip.frames)||clip.frames.length<2||clip.frames.length>361||
    !clip.frames.every(src=>typeof src==='string'&&/^data:image\/(?:webp|png|jpeg);base64,/.test(src))){
    throw Error('Клип содержит недопустимые кадры');
  }
  weaponPack.clips[editorPreviewKey]={...clip,frames:await decodeFrames(clip.frames)};
  document.getElementById('weaponStatus').textContent='Клип редактора · '+slot;
  const button=document.getElementById('labEditorPlay');
  button.hidden=false;
  start('lab');
  playEditorPreview();
}
document.getElementById('weaponFile').onchange=async event=>{
  const file=event.target.files[0];if(!file)return;
  try{
    const data=JSON.parse(await file.text());
    if(data.partial===true)await installEditorPreview(data);
    else await loadWeapon(async()=>data);
  }catch(error){document.getElementById('weaponStatus').textContent=error.message;}
  finally{event.target.value='';}
};
async function readEditorPreview(){
  if(!new URLSearchParams(location.search).has('animation-preview'))return;
  try{
    const data=await new Promise((resolve,reject)=>{
      const req=indexedDB.open('cursed-tower-editor-clip',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('clips');
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{
        const db=req.result;
        const read=db.transaction('clips','readonly').objectStore('clips').get('preview');
        read.onsuccess=()=>{resolve(read.result);db.close();};
        read.onerror=()=>{reject(read.error);db.close();};
      };
    });
    if(data)await installEditorPreview(data);
  }catch(error){document.getElementById('weaponStatus').textContent=error.message;}
}
window.addEventListener('DOMContentLoaded',()=>{if(!weaponLoadId)loadWeapon(async()=>{const res=await fetch('weapon2d.json?v=0.24.004',{cache:'no-cache'});if(!res.ok)throw Error('HTTP '+res.status);const data=await res.json();
  await Promise.all(['animation-lab-diagonals.json?v=0.25.002','animation-lab-guards.json?v=0.25.004'].map(async name=>{
    try{
      const response=await fetch(name);
      if(!response.ok)return;
      const extra=await response.json();
      Object.assign(data.clips,extra.clips);
      Object.assign(data.transitions,extra.transitions);
    }catch{}
  }));
  return data}).then(readEditorPreview)});

const neutralPlacement={x:0,y:0,scale:1};
let weaponPose=null, weaponRoute=null, lastWeaponImage=null;

function resetWeapon(){
  weaponKey='Idle_01';weaponAttack=null;
  weaponPose=weaponRoute=lastWeaponImage=null;
}

function closestBladePoint(path,target){
  const [x,y,tipX,tipY]=path;
  const dx=tipX-x,dy=tipY-y;
  const u=clamp(((target.x-x)*dx+(target.y-y)*dy)/Math.max(1,dx*dx+dy*dy),0,1);
  return {x:x+dx*u,y:y+dy*u};
}

function screenBlade(segment,{x=0,y=0}={}){
  return segment.map((v,i)=>i%2?v*H+y:v*W+x);
}

function weaponAim(key,target){
  const clip=weaponPack?.clips[key];
  const segment=clip?.bladePath?.[clip?.contactFrame];
  if(!segment||key==='Attack_VDown')return neutralPlacement;
  const point=closestBladePoint(screenBlade(segment),target);
  const x=target.x-point.x,y=target.y-point.y;
  const limit=Math.min(1,114/Math.max(1,Math.hypot(x,y)));
  return {x:x*limit,y:y*limit,scale:1};
}

function weaponPlacement(key,u){
  const aim=attack?.aim||neutralPlacement;
  const progress=u<contactPose?u/contactPose:(1-u)/(1-contactPose);
  const lean=progress*progress*(3-2*progress);
  return {x:aim.x*lean,y:aim.y*lean,scale:1};
}

function bladeContact(target){
  const clip=weaponPack?.clips[attack?.visualKey??attack?.key];
  if(!clip?.bladePath)return target;
  const progress=attackProgress(attack);
  const frame=Math.floor(weaponFrame(attack.frameRange||weaponRange(clip),progress));
  const segment=clip.bladePath[frame];
  return segment?closestBladePoint(screenBlade(segment,weaponPlacement(attack.key,progress)),target):target;
}

function weaponRange(clip){
  const last=clip.frames.length-1;
  const entry=(clip.startFraction||0)*last;
  return {first:clip.entryFrame??Math.floor(entry),end:clip.endFrame??last,
    contact:clip.contactFrame??entry+(last-entry)*contactPose};
}

// Keep the original contact frame while easing into the new end of the clip.
function weaponFrame(range,u){
  const {first,contact,end}=range;
  if(u<=contactPose)return first+(contact-first)*u/contactPose;
  const fraction=(u-contactPose)/(1-contactPose);
  return contact+(end-contact)*(1-(1-fraction)**((contact-first)/Math.max(1,end-contact)*(1-contactPose)/contactPose));
}

function weaponFrameProgress(range,index){
  const {first,contact,end}=range;
  if(index<=contact)return contactPose*(index-first)/(contact-first);
  const exponent=(contact-first)/Math.max(1,end-contact)*(1-contactPose)/contactPose;
  return contactPose+(1-contactPose)*(1-(1-clamp((index-contact)/(end-contact),0,1))**(1/exponent));
}

function drawBladeTrail(clip,key,u,range){
  const path=clip.bladePath;
  const begin=key==='Attack_VDown'?.43:.28, end=key==='Attack_VDown'?.80:.88;
  if(!path||u<=begin||u>=end)return;
  const fade=Math.min((u-begin)*16,(end-u)*16,1);
  const index=Math.floor(weaponFrame(range,u));
  const elapsed=clamp((t-attack.start-attack.prepare)/attack.swing,0,1);
  const a=clamp(elapsed-.008,0,1),b=clamp(elapsed+.008,0,1);
  const rate=(weaponFrame(range,swingPose(b,attack.contactRatio))-weaponFrame(range,swingPose(a,attack.contactRatio)))/(b-a);
  if(rate<3)return;
  const frameMs=attack.swing/rate;
  const oldest=Math.max(Math.ceil(weaponFrame(range,begin)),index-Math.ceil(54/frameMs));
  const pointAt=i=>{
    const segment=path[i];
    if(!segment)return null;
    return screenBlade(segment,weaponPlacement(key,weaponFrameProgress(range,i)));
  };
  g.save();
  g.fillStyle='#dedfd5';
  for(let i=oldest;i<index;i++){
    const a=pointAt(i),b=pointAt(i+1);
    if(!a||!b)continue;
    const travel=(Math.hypot(a[0]-b[0],a[1]-b[1])+Math.hypot(a[2]-b[2],a[3]-b[3]))*.5;
    const speed=travel/frameMs;
    if(speed<.65||travel>W*.40)continue;
    const age=(index-i-1)*frameMs;
    g.globalAlpha=fade*Math.min(speed/11,.14)*Math.max(0,1-age/54)**2;
    g.beginPath();
    g.moveTo(a[0],a[1]);g.lineTo(a[2],a[3]);g.lineTo(b[2],b[3]);g.lineTo(b[0],b[1]);
    g.closePath();g.fill();
  }
  g.restore();
}

// A pose records the strip and the endpoint it can reach without changing sprites.
function makeWeaponPose(frames,index,anchor,end=index){
  return {frames,index,anchor,end,placement:neutralPlacement};
}

function weaponEntry(key){
  const clip=weaponPack.clips[key];
  return makeWeaponPose(clip.frames,weaponRange(clip).first,
    key.startsWith('Attack')?key+':start':key);
}

function weaponBridge(key,previous){
  const entry=weaponEntry(key);
  const route=[];
  function append(frames,from,end,anchor){
    if(frames&&from!==end)route.push({frames,from,end,anchor});
  }
  const anchors=weaponPack.interruptions?.[previous.attackKey];
  if(anchors&&(key==='Defense'||key==='Idle_01')){
    const candidate=anchors.reduce((best,p)=>Math.abs(p.index-previous.index)<Math.abs(best.index-previous.index)?p:best);
    if(Math.abs(candidate.index-previous.index)<Math.abs(previous.end-previous.index)){
      const frames=candidate.into[key];
      append(previous.frames,previous.index,candidate.index,previous.anchor);
      append(frames,0,frames.length-1,entry.anchor);
      return route;
    }
  }
  append(previous.frames,previous.index,previous.end,previous.anchor);
  let source=previous.anchor;
  if(source===entry.anchor)return route;
  if(source.endsWith(':start')){
    const direct=weaponPack.transitions[source+'>'+key];
    if(direct){
      append(direct,0,direct.length-1,entry.anchor);
      return route;
    }
    const name=source.slice(0,-6);
    const frames=weaponPack.transitions['Idle_01>'+name];
    append(frames,frames?.length-1,0,'Idle_01');
    source='Idle_01';
  }else if(source.endsWith(':end')){
    source=source.slice(0,-4);
  }
  const frames=weaponPack.transitions[source+'>'+key];
  append(frames,0,frames?.length-1,entry.anchor);
  return route;
}

function sampleWeaponRoute(route){
  const elapsed=t-route.at;
  if(elapsed>=route.length)return null;
  if(elapsed<=0)return route.previous;
  if(!route.steps.length)return route.previous;
  const u=elapsed/route.length;
  const progress=route.enteringAttack?u:Math.sin(u*Math.PI/2);
  const section=progress*route.steps.length;
  const step=route.steps[Math.floor(section)];
  const delta=(step.end-step.from)*(section%1);
  const index=step.from+(route.enteringAttack?Math.sign(delta)*Math.ceil(Math.abs(delta)):Math.round(delta));
  const settle=1-u*u*(3-2*u), offset=route.previous.placement;
  const pose=makeWeaponPose(step.frames,index,step.anchor,step.end);
  pose.placement={x:offset.x*settle,y:offset.y*settle,scale:1+(offset.scale-1)*settle};
  return pose;
}

function drawWeapon2D(dt){
  if(labActive&&labPreview){
    g.drawImage(labPreview.frames[labPreview.index],0,0,W,H);
    return true;
  }
  if(!weaponPack)return false;
  const motion=combatMotion();
  const defending=motion==='block'||motion==='parry';
  const current=attack&&!defending&&motion!=='stunned'?attack:null;
  const requested=defending?(labActive&&weaponPack.clips[labGuard]?labGuard:'Defense'):current?(current.visualKey??current.key):'Idle_01';
  const key=weaponPack.clips[requested]?requested:
    requested==='Attack_VDown'?null:'Attack_L3D';
  if(!key)return false;
  const clip=weaponPack.clips[key];
  if(key!==weaponKey||current!==weaponAttack){
    const previous=weaponPose||weaponEntry(weaponKey);
    const steps=weaponBridge(key,previous);
    if(current?.frameRange?.first){
      if(current.windupFrame)steps.push({frames:clip.frames,from:0,end:current.windupFrame,anchor:key+':start'});
      if(current.windupFrame!==current.frameRange.first){
        steps.push({frames:clip.frames,from:current.windupFrame,end:current.frameRange.first,anchor:key+':start'});
      }
    }
    // A completed recovery or an idle-to-idle change already has the destination pose.
    const entry=weaponEntry(key);
    const continuous=(previous.anchor===entry.anchor&&previous.index===previous.end)||
      previous.frames[previous.index]===entry.frames[entry.index];
    weaponRoute=continuous||current?.prepare===0?null:{previous,steps,at:current?.start??t,enteringAttack:!!current,
      length:current?(labActive&&previous.anchor.startsWith('Guard_Lab')?Math.max(current.prepare,labSettings.guardTransition):current.prepare):
        (labActive&&key.startsWith('Guard_Lab')?labSettings.guardTransition:steps.length?Math.min(165,86+steps.length*24):65)/combatTest.transitionSpeed};
    weaponKey=key;
    weaponAttack=current;
  }
  let pose=weaponRoute&&sampleWeaponRoute(weaponRoute);
  const inTransition=!!pose;
  const progress=current?attackProgress(current):0;
  const authoredRange=weaponRange(clip);
  const range=current?.frameRange||authoredRange;
  if(!pose){
    weaponRoute=null;
    const age=current?t-current.start:0;
    if(current&&motion==='recovery'&&clip.recoveryFrames){
      const frames=clip.recoveryFrames;
      const u=clamp((age-current.recover)/(current.total-current.recover),0,1);
      const needsSplice=range.end!==authoredRange.end;
      const splice=needsSplice?.27:0;
      const canChain=!current.power&&age<comboDeadline(current);
      if(u<splice){
        const index=Math.round(range.end+(authoredRange.end-range.end)*u/splice);
        pose=makeWeaponPose(clip.frames,index,key+':end',authoredRange.end);
      }else{
        const index=Math.round((u-splice)/(1-splice)*(frames.length-1));
        pose=canChain?makeWeaponPose(frames,index,key+':end',0):
          makeWeaponPose(frames,index,'Idle_01',frames.length-1);
      }
    }else if(current){
      const index=Math.floor(weaponFrame(range,progress));
      const toStart=!!current.bounce||progress<.45;
      pose=makeWeaponPose(clip.frames,index,key+(toStart?':start':':end'),toStart?authoredRange.first:authoredRange.end);
      pose.placement=weaponPlacement(key,progress);
      pose.attackKey=key;
    }else pose=(labActive&&key.startsWith('Guard_Lab')?labGuardPose(clip,key):null)||weaponEntry(key);
  }
  const image=pose.frames[pose.index];
  if(!image)return false;
  g.save();
  if(combatTest.trail&&current&&!inTransition&&!current.bounce&&(motion==='active'||motion==='followThrough')){
    drawBladeTrail(clip,key,progress,range);
  }
  const age=t-(playerReaction?.at??-Infinity);
  const react=age>=0&&age<230?Math.sin(Math.PI*Math.min(age/230,1))*Math.exp(-age/160):0;
  const side=playerReaction?.side||0;
  const parry=playerReaction?.kind==='parry';
  const offset=pose.placement;
  g.translate(W/2+offset.x+side*react*(parry?14:7),H/2+offset.y+react*(parry?-8:7));
  g.rotate(side*react*.019);
  g.scale(offset.scale,offset.scale);
  g.drawImage(image,-W/2,-H/2,W,H);
  g.restore();
  weaponPose=pose;
  lastWeaponImage=image;
  return true;
}
