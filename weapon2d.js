let weaponPack=null, weaponKey='Idle_01',weaponTime=0,weaponTransition=null,weaponAttack=null,weaponIndex=0;
const weaponOrder=['Attack_R1','Attack_L1','Attack_R2','Attack_L2','Attack_R3D','Attack_L3D'];
function decodeFrames(frames){return Promise.all(frames.map(src=>new Promise((resolve,reject)=>{let im=new Image();im.onload=()=>resolve(im);im.onerror=reject;im.src=src})));}
let weaponLoadId=0;
async function loadWeapon(source){const id=++weaponLoadId,status=document.getElementById('weaponStatus');try{status.textContent='Загрузка…';const data=await source();if(![1,2].includes(data.version)||!data.clips?.Idle_01||!weaponOrder.every(k=>data.clips[k]))throw Error('Неверный пакет');data.transitions=data.transitions||{};for(const v of Object.values(data.clips)){v.frames=await decodeFrames(v.frames);if(v.recoveryFrames)v.recoveryFrames=await decodeFrames(v.recoveryFrames);}for(const k of Object.keys(data.transitions))data.transitions[k]=await decodeFrames(data.transitions[k]);if(id!==weaponLoadId)return;weaponPack=data;resetWeapon();status.textContent=data.clips.Attack_VDown&&data.clips.Attack_VUp?'2D: 8 атак':'2D: 6 атак';}catch(err){if(id===weaponLoadId)status.textContent='Ошибка загрузки — выберите JSON вручную';console.error(err)}}
document.getElementById('weaponFile').onchange=e=>{const file=e.target.files[0];if(file)loadWeapon(async()=>JSON.parse(await file.text()))};
window.addEventListener('DOMContentLoaded',()=>{if(!weaponLoadId)loadWeapon(async()=>{const res=await fetch('weapon2d.json?v=0.19.003',{cache:'no-cache'});if(!res.ok)throw Error('HTTP '+res.status);return res.json()})});

function resetWeapon(){ghosts=[];ghostAt=-Infinity;weaponKey='Idle_01';weaponAttack=null;weaponTime=0;weaponTransition=null;}
let ghosts=[],ghostAt=-Infinity;
let lastWeaponImage=null,fromWeaponImage=null,weaponSwitchAt=0;
function drawVerticalTrail(clip,u){
  if(!clip.bladePath||u<=.50||u>=.78)return;
  const path=clip.bladePath;
  const end=Math.floor(u*(path.length-1));
  g.save();
  g.lineWidth=2;
  g.strokeStyle='#e2e8dd';
  const strength=Math.min((u-.50)/.10,(.78-u)/.09,1);
  for(let i=Math.max(0,end-3);i<end;i++){
    const [x,y,tipX,tipY]=path[i];
    g.globalAlpha=strength*.16*(1-(end-i-1)/3);
    g.beginPath();
    g.moveTo(x*W,y*H);
    g.lineTo(tipX*W,tipY*H);
    g.stroke();
  }
  g.restore();
}

function drawWeapon2D(dt){if(!weaponPack)return false;let key=clash||guard?'Defense':attack?attack.key:'Idle_01';let down=key==='Attack_VDown';let vertical=down||key==='Attack_VUp';let clip=weaponPack.clips[key]||(key==='Attack_VDown'?null:weaponPack.clips.Attack_L3D);if(!clip)return false;if(key!==weaponKey||attack!==weaponAttack){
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
  weaponSwitchAt=t;
}
if(!paused&&hitstop<=0)weaponTime+=dt;let age=attack?t-attack.start:weaponTime*1000;let u=attack&&!guard&&!clash?clamp((age-55)/attack.swing,0,1):key==='Defense'?Math.min(1,weaponTime/clip.duration):(weaponTime%clip.duration)/clip.duration;let start=key.startsWith('Attack')?(clip.startFraction??.18):0;let fraction=start+(1-start)*u;let im=clip.frames[Math.min(clip.frames.length-1,Math.floor(fraction*(clip.frames.length-1)))];if(down&&attack&&clip.recoveryFrames&&age>=attack.recover){
  const progress=clamp((age-attack.recover)/(attack.total-attack.recover),0,1);
  im=clip.recoveryFrames[Math.round(progress*(clip.recoveryFrames.length-1))];
}
let blendMs=attack?55:210;let blend=clamp(weaponTime*1000/blendMs,0,1);if(weaponTransition&&blend<1){im=weaponTransition[Math.min(weaponTransition.length-1,Math.floor(blend*weaponTransition.length))];}else if(fromWeaponImage&&blend<1){g.save();g.globalAlpha=1-blend;g.drawImage(fromWeaponImage,0,0,W,H);g.restore();}if(im){g.save();if(!weaponTransition&&blend<1&&fromWeaponImage)g.globalAlpha=blend;let swing=attack&&!guard&&!clash&&key!=='Attack_VDown'?Math.sin(Math.PI*u):0;let dx=attack&&!(vertical&&weaponPack.clips[key])?Math.cos(attack.a)*(u-.5)*W*.72*swing:0;let dy=attack&&!(vertical&&weaponPack.clips[key])?Math.sin(attack.a)*(u-.5)*H*.85*swing:0;let scale=1+.12*swing;if(!attack||guard||clash||key==='Attack_VDown'){ghosts=[];ghostAt=-Infinity;}else if(u>0&&u<1&&t-ghostAt>=15){ghosts.push({im,dx,dy,scale,at:t});ghostAt=t;}ghosts=ghosts.filter(q=>t-q.at<95);for(const q of ghosts){if(q.at===t)continue;g.save();g.globalAlpha=.22*(1-(t-q.at)/95);g.filter='brightness(1.7) blur(5px)';g.translate(W/2+q.dx,H/2+q.dy);g.scale(q.scale,q.scale);g.drawImage(q.im,-W/2,-H/2,W,H);g.restore();}if(down)drawVerticalTrail(clip,u);g.translate(W/2+dx,H/2+dy);g.scale(scale,scale);g.filter='brightness(1.12)';g.drawImage(im,-W/2,-H/2,W,H);g.restore();lastWeaponImage=im;}return true;}
