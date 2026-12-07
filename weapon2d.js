let weaponPack=null, weaponKey='Idle_01',weaponTime=0,weaponTransition=null,weaponAttack=null,weaponIndex=0;
const weaponOrder=['Attack_R1','Attack_L1','Attack_R2','Attack_L2','Attack_R3D','Attack_L3D'];
function decodeFrames(frames){return Promise.all(frames.map(src=>new Promise((resolve,reject)=>{let im=new Image();im.onload=()=>resolve(im);im.onerror=reject;im.src=src})));}
let weaponLoadId=0;
async function loadWeapon(source){const id=++weaponLoadId,status=document.getElementById('weaponStatus');try{status.textContent='Загрузка…';const data=await source();if(![1,2].includes(data.version)||!data.clips?.Idle_01||!weaponOrder.every(k=>data.clips[k]))throw Error('Неверный пакет');data.transitions=data.transitions||{};for(const v of Object.values(data.clips)){v.frames=await decodeFrames(v.frames);if(v.recoveryFrames)v.recoveryFrames=await decodeFrames(v.recoveryFrames);}for(const k of Object.keys(data.transitions))data.transitions[k]=await decodeFrames(data.transitions[k]);if(id!==weaponLoadId)return;weaponPack=data;resetWeapon();status.textContent=data.clips.Attack_VDown&&data.clips.Attack_VUp?'2D: 8 атак':'2D: 6 атак';}catch(err){if(id===weaponLoadId)status.textContent='Ошибка загрузки — выберите JSON вручную';console.error(err)}}
document.getElementById('weaponFile').onchange=e=>{const file=e.target.files[0];if(file)loadWeapon(async()=>JSON.parse(await file.text()))};
window.addEventListener('DOMContentLoaded',()=>{if(!weaponLoadId)loadWeapon(async()=>{const res=await fetch('weapon2d.json?v=0.19.003',{cache:'no-cache'});if(!res.ok)throw Error('HTTP '+res.status);return res.json()})});

function resetWeapon(){
  weaponKey='Idle_01';weaponAttack=null;weaponTime=0;weaponTransition=null;
  lastWeaponImage=fromWeaponImage=null;
}
let lastWeaponImage=null,fromWeaponImage=null;

function weaponPlacement(key,u){
  const swing=attack&&!guard&&!clash&&key!=='Attack_VDown'?Math.sin(Math.PI*u):0;
  const vertical=key==='Attack_VDown'||key==='Attack_VUp';
  const drift=attack&&!(vertical&&weaponPack.clips[key])?(u-.5)*swing:0;
  return {x:drift?Math.cos(attack.a)*W*.72*drift:0,
    y:drift?Math.sin(attack.a)*H*.85*drift:0,scale:1+.12*swing};
}

function drawBladeTrail(clip,key,u,start){
  const path=clip.bladePath;
  const begin=key==='Attack_VDown'?.49:.31, end=key==='Attack_VDown'?.80:.91;
  if(!path||u<=begin||u>=end)return;
  const fade=Math.min((u-begin)*16,(end-u)*16,1);
  const index=Math.floor((start+(1-start)*u)*(path.length-1));
  const size=path.length-1, span=(1-start)*size;
  if(span<=0)return;
  const frameMs=attack.swing/span;
  const oldest=Math.max(Math.ceil((start+(1-start)*begin)*size),index-Math.ceil(54/frameMs));
  const pointAt=i=>{
    const segment=path[i];
    if(!segment)return null;
    const {x,y,scale}=weaponPlacement(key,(i-start*size)/span);
    return segment.map((v,j)=>j%2?(v-.5)*H*scale+H/2+y:(v-.5)*W*scale+W/2+x);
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
    g.globalAlpha=fade*Math.min(speed/11,.24)*Math.max(0,1-age/54)**2;
    g.beginPath();
    g.moveTo(a[0],a[1]);g.lineTo(a[2],a[3]);g.lineTo(b[2],b[3]);g.lineTo(b[0],b[1]);
    g.closePath();g.fill();
  }
  g.restore();
}

function drawWeapon2D(dt){if(!weaponPack)return false;let key=clash||guard?'Defense':attack?attack.key:'Idle_01';let down=key==='Attack_VDown';let clip=weaponPack.clips[key]||(key==='Attack_VDown'?null:weaponPack.clips.Attack_L3D);if(!clip)return false;if(key!==weaponKey||attack!==weaponAttack){
  const previous=weaponAttack;
  const fromDown=weaponKey==='Attack_VDown';
  const fromRecovery=fromDown&&weaponPack.clips.Attack_VDown?.recoveryFrames?.includes(lastWeaponImage);
  const returned=key==='Idle_01'&&fromRecovery&&previous&&t-previous.start>=previous.total;
  const interrupted=fromDown&&(fromRecovery||
    ((key==='Defense'||key==='Idle_01')&&previous&&t-previous.start<55+previous.swing));
  fromWeaponImage=returned?null:lastWeaponImage;
  weaponTransition=returned||interrupted?null:weaponPack.transitions[weaponKey+'>'+key]||null;
  weaponKey=key;
  weaponAttack=attack;
  weaponTime=0;
}
if(!paused&&hitstop<=0)weaponTime+=dt;let age=attack?t-attack.start:weaponTime*1000;let u=attack&&!guard&&!clash?clamp((age-55)/attack.swing,0,1):key==='Defense'?Math.min(1,weaponTime/clip.duration):(weaponTime%clip.duration)/clip.duration;let start=key.startsWith('Attack')?(clip.startFraction??.18):0;let fraction=start+(1-start)*u;let im=clip.frames[Math.min(clip.frames.length-1,Math.floor(fraction*(clip.frames.length-1)))];if(down&&attack&&clip.recoveryFrames&&age>=attack.recover){
  const progress=clamp((age-attack.recover)/(attack.total-attack.recover),0,1);
  im=clip.recoveryFrames[Math.round(progress*(clip.recoveryFrames.length-1))];
}
let blendMs=attack?55:210;let blend=clamp(weaponTime*1000/blendMs,0,1);if(weaponTransition&&blend<1){im=weaponTransition[Math.min(weaponTransition.length-1,Math.floor(blend*weaponTransition.length))];}else if(fromWeaponImage&&blend<1){g.save();g.globalAlpha=1-blend;g.drawImage(fromWeaponImage,0,0,W,H);g.restore();}if(im){g.save();if(!weaponTransition&&blend<1&&fromWeaponImage)g.globalAlpha=blend;if(attack&&!guard&&!clash&&blend===1)drawBladeTrail(clip,key,u,start);
const {x,y,scale}=weaponPlacement(key,u);
g.translate(W/2+x,H/2+y);g.scale(scale,scale);g.filter='brightness(1.12)';g.drawImage(im,-W/2,-H/2,W,H);g.restore();lastWeaponImage=im;}return true;}
