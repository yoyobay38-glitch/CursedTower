let gore=true;
'use strict';
const $=id=>document.getElementById(id), c=$('game');
let g=c.getContext('2d');
const W=1280,H=720;
const compactViewport=matchMedia('(max-width: 600px)');
function resizeCombatSurface(){
  const density=compactViewport.matches&&$('graphicsQuality').value!=='high'?.65:1;
  c.width=W*density;
  c.height=H*density;
  g.setTransform(c.width/W,0,0,c.height/H,0,0);
}
resizeCombatSurface();
compactViewport.addEventListener('change',resizeCombatSurface);
$('graphicsQuality').addEventListener('change',resizeCombatSurface);

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)), rand=(a,b)=>a+Math.random()*(b-a);let save={gold:0,ore:0,xp:0,wins:0,upgrade:0,day:'',smith:false};try{Object.assign(save,JSON.parse(localStorage.getItem('cursed-v01')||'{}'))}catch{}function persist(){try{localStorage.setItem('cursed-v01',JSON.stringify(save))}catch{}}const today=()=>new Date().toLocaleDateString('sv-SE');
let stanceActivity=0;function gainStance(n){p.st=clamp(p.st+n,0,100);stanceActivity=t;}let enemyPlan=[],enemyPose={x:105,y:35,a:-1.9},kickUntil=0,heartAt=0;let immortal=true;let intro=0,blood=[],repeat=0,lastGuard=-9999,windowEnd=0,series=0,forced=-1,clashZoom=0,extended=false;
let chain=0, camX=0,camY=0,camRoll=0,recoilY=0,trail=null;
let enemyResponse=null, cameraKick=null, enemyIdleWeight=1, viewZoom=0;
let idleBreathAt=0;
let impact=0, recoil=0, hitstop=0, camera=0, detached=[], cuts=new Set(), deathAt=0;
let clash=null, clashReady=0, attackIndex=0, realTime=0;
let mode='story',running=false,paused=false,t=0,last=0,p,e,attack=null,guard=false,guardAt=-9999,gesture=null,notice='',noticeUntil=0,shake=0,flash=0,particles=[],next=0,enemyAttack=null,stun=0,playerStun=0,combo=[],history=[],finish=null,pose={x:1000,y:650,a:-1.9},targetPose=null;
function playCombat(bank, options){audioEngine.play(bank, options)}
function swingCue(move){return move.key==="Attack_VDown"?.42:.27;}
function swingAudio(move){
  const vertical=move.key==='Attack_VDown'||move.key==='Attack_VUp';
  const diagonal=!vertical&&!(move.key==='Attack_R1'||move.key==='Attack_L1');
  const pan=vertical?0:(Math.cos(move.a)<0?-.29:.29);
  playCombat(move.power?'power':'sweep',{
    bus:'hero', pan, level:move.power?.72:.48,
    rate:vertical?.89:diagonal?.97:1.04, cutoff:vertical?6100:diagonal?7800:10000
  });
  if(move.power)playCombat('breath',{bus:'hero',level:.34,rate:1.36,room:.07});
}
function say(s,ms=850){notice=s;noticeUntil=t+ms}function sparks(x,y,color,n=18,material='spark'){if(!combatTest.sparks&&!finish&&!deathAt)return;for(let i=0;i<Math.ceil(n*.55);i++){let a=rand(-Math.PI,Math.PI),v=rand(160,850),life=rand(.10,.31);particles.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,life,maxLife:life,material,color:i%3===0?'#fff9e6':'#ffc45b'})}if(combatTest.flash||finish)particles.push({x,y,vx:0,vy:0,life:.055,maxLife:.055,burst:true})}
function panel(title,desc,buttons){$('menu').style.display='grid';$('title').textContent=title;$('desc').textContent=desc;$('wallet').textContent=`Золото: ${save.gold} · Руда: ${save.ore} · Опыт: ${save.xp} · Меч +${save.upgrade} · Победы: ${save.wins}`;$('actions').replaceChildren();for(const [label,fn,disabled] of buttons){let b=document.createElement('button');b.textContent=label;b.disabled=!!disabled;b.onclick=fn;$('actions').append(b)}}
function home(){setLabMode(false);labHitFlash=null;attackInput=null;if(running)playCombat('draw',{bus:'hero',level:.27,rate:.76});audioEngine.setScene(false);running=false;paused=false;guard=false;panel('THE CURSED TOWER','Катакомбы · v0.12. Проклятый рыцарь охраняет проход.',[['Сюжет: катакомбы',()=>start('story')],['Фарм: катакомбы',()=>start('farm')],['Animation Lab',()=>start('lab')],['3D-редактор',()=>{location.href='animation-editor.html?v=0.25.005'}],['Ежедневный сундук',()=>{save.day=today();save.gold+=50;save.ore+=3;persist();home()},save.day===today()],['Кузнец',smith,!save.smith]])}function smith(){panel('Кузнец','«Ржавчина — это тоже покрытие». Улучшение меча увеличивает урон.',[['Улучшить: '+(40+save.upgrade*25)+' зол. / 3 руды',()=>{save.gold-=40+save.upgrade*25;save.ore-=3;save.upgrade++;persist();smith()},save.gold<40+save.upgrade*25||save.ore<3],['Назад',home]])}
function start(m){setLabMode(m==='lab');labSequence=labPreview=labHitFlash=editorPreviewStarted=null;resetLabDefense();attackInput=null;lastAttackInputAt=-Infinity;lastInterrupt="";guardIntent=false;playerReaction=null;enemyResponse=cameraKick=null;enemyIdleWeight=1;viewZoom=0;stanceActivity=0;resetHealthHUD();enemyPlan=[];enemyPose={x:105,y:35,a:-1.9};kickUntil=heartAt=0;idleBreathAt=1200;chain=0;camX=camY=camRoll=recoilY=0;trail=null;resetWeapon();impact=recoil=hitstop=camera=deathAt=0;detached=[];cuts=new Set();mode=m;running=true;paused=false;t=0;last=performance.now();p={hp:100+Math.floor(save.xp/100)*5,max:100+Math.floor(save.xp/100)*5,st:0};e={strong:true,hp:m==='farm'?120:110,max:m==='farm'?120:110,st:0,armor:30,zones:{head:30,left:30,right:30,low:30}};$('enemyStat').classList.toggle('solo',e.strong);attack=null;enemyAttack=null;guard=false;guardAt=-9999;gesture=null;notice='';shake=flash=0;particles=[];next=labActive?Infinity:1800;intro=labActive?0:1400;blood=[];repeat=0;lastGuard=-9999;windowEnd=0;series=0;stun=playerStun=0;history=[];finish=null;clash=null;clashReady=0;attackIndex=0;realTime=0;combo=[];pose={x:1000,y:650,a:-1.9};$('menu').style.display='none';audioEngine.setScene(true);playCombat('draw',{bus:'hero',level:.4});say(labActive?'Animation Lab':'Проклятый рыцарь',1500)}
function end(win){if(immortal){p.hp=p.max;e.hp=e.max;deathAt=0;return;}running=false;audioEngine.setScene(false);guard=false;gesture=null;if(win){playCombat('foot',{bus:'enemy',level:.68,rate:.63,room:.4});playCombat('gear',{bus:'enemy',level:.6,rate:.76,room:.32});}if(win){save.gold+=mode==='farm'?35:45;save.ore+=2;save.xp+=25;save.wins++;if(mode==='story')save.smith=true;persist()}panel(win?'Победа':'Проклятие возвращает тебя',win?'Награда: '+(mode==='farm'?35:45)+' золота, 2 руды, 25 опыта.'+(mode==='story'?' Кузнец доступен в лагере.':''):'Снаряжение и ресурсы сохранены.',[['Повторить бой',()=>start(mode)],['В лагерь',home]])}
function canRaiseGuard(){
  if(t<playerStun||hitstop>0)return false;
  const imminent=enemyAttack&&!enemyAttack.feint&&enemyAttack.at-t<=combatTest.guardWindow;
  return imminent||!attack||combatMotion()!=='active';
}

function raiseGuard(){
  guardAt=t;
  labEvent('Блок');
  repeat=t-lastGuard<400?repeat+1:1;
  lastGuard=t;
  windowEnd=t+(repeat===1?267:repeat===2?187:0);
  extended=false;
  cancelAttack("защита");gesture=null;guard=true;
  playCombat('cloth',{bus:'hero',level:.22,pan:-.12});
}

function block(on){
  if(!on){guardIntent=guard=false;return;}
  if(intro>0||clash||finish||deathAt||!running||paused)return;
  guardIntent=true;
  if(!guard&&canRaiseGuard())raiseGuard();
}
const directions=[{key:'Attack_R1',a:Math.PI},{key:'Attack_L1',a:0},{key:'Attack_R2',a:2.3},{key:'Attack_L2',a:.84},{key:'Attack_R3D',a:-2.3},{key:'Attack_L3D',a:-.84},{key:'Attack_VDown',a:Math.PI/2}];
const contactTime=.61, contactPose=.65;
const combatTest={speed:.7,camera:true,shake:false,hitstop:true,trail:true,sparks:true,
  flash:false,stanceSpeed:false,clash:false,kick:false,
  inputBuffer:280,comboWindow:100,guardWindow:267,recoverySpeed:1,transitionSpeed:1,timeScale:1};

function attackTiming(power,key){
  const stance= combatTest.stanceSpeed?1+p.st*.004:1;
  const rate=combatTest.speed*stance;
  const prepare=(power?132:120)/(rate*combatTest.transitionSpeed);
  const swing=(power?rand(460,520):key==='Attack_VDown'?rand(340,365):rand(325,365))/rate;
  const recover=prepare+swing+(power?65:35)/rate;
  return {prepare,swing,recover,total:recover+(power?285:245)/(rate*combatTest.recoverySpeed),rebound:145/rate};
}

// A cubic Hermite curve joins the two phases at the same velocity.
function swingPose(progress,impactTime=contactTime){
  const before=progress<impactTime;
  const start=before?0:impactTime,end=before?impactTime:1;
  const from=before?0:contactPose,to=before?contactPose:1;
  const width=end-start;
  const u=(progress-start)/width;
  const ease=u*u*(3-2*u);
  const tangent=before?u*u*(u-1):u*(1-u)**2;
  return from+(to-from)*ease+tangent*width*1.52;
}
let guardIntent=false, playerReaction=null, attackInput=null;
let lastAttackInputAt=-Infinity, lastInterrupt="";

function attackProgress(strike){
  if(strike.bounce){
    const u=clamp((t-strike.bounce.at)/strike.rebound,0,1);
    return strike.bounce.progress*(1-u*u*(3-2*u));
  }
  return swingPose(clamp((t-strike.start-strike.prepare)/strike.swing,0,1),strike.contactRatio);
}

function combatMotion(){
  if(clash)return 'block';
  if(t<playerStun)return 'stunned';
  if(guard&&playerReaction?.kind==='parry'&&t-playerReaction.at<160)return 'parry';
  if(guard)return 'block';
  if(attack){
    const age=t-attack.start;
    if(attack.bounce)return 'rebound';
    if(age<attack.prepare)return 'preparation';
    if(attackProgress(attack)<.72)return 'active';
    return age<attack.recover?'followThrough':'recovery';
  }
  return playerReaction&&t-playerReaction.at<230?'hurt':'idle';
}

function cancelAttack(reason){
  if(attack&&reason)lastInterrupt=reason;
  attack=null;
  attackInput=null;
  chain=0;
}

// Each row starts with the continuations that follow the exit side of the current cut.
const attackFollowups={
  Attack_R1:['Attack_L1','Attack_L3D','Attack_L2'],
  Attack_L1:['Attack_R1','Attack_R3D','Attack_R2'],
  Attack_R2:['Attack_L3D','Attack_L1','Attack_VDown'],
  Attack_L2:['Attack_R3D','Attack_R1','Attack_VDown'],
  Attack_R3D:['Attack_L2','Attack_L1','Attack_VDown'],
  Attack_L3D:['Attack_R2','Attack_R1','Attack_VDown'],
  Attack_VDown:['Attack_R3D','Attack_L3D','Attack_R2']
};

function attackDirection(requested,previous){
  if(directions[requested])return directions[requested];
  if(!previous)return directions[Math.floor(Math.random()*directions.length)];
  const preferred=attackFollowups[previous.key];
  let best=null,score=-Infinity;
  for(const direction of directions){
    if(direction.key===previous.key)continue;
    const rank=preferred.indexOf(direction.key);
    const repeated=history.slice(-3).filter(a=>a===direction.a).length;
    const fit=(rank<0?0:3-rank)-repeated*1.65;
    if(fit>score){best=direction;score=fit;}
  }
  return best;
}

function comboDeadline(move){
  return Math.min(move.total,move.recover+combatTest.comboWindow);
}

function requestAttack(direction=forced){
  if(intro>0||clash||finish||!running||paused||guard||guardIntent||deathAt||t<playerStun)return;
  lastAttackInputAt=t;
  labEvent('Атака');
  // A single slot persists through the current committed motion. After it opens,
  // the command can wait only for the configured buffer interval.
  let opensAt=t;
  if(attack){
    const age=t-attack.start;
    const committed=attack.power||attack.bounce||age>=comboDeadline(attack);
    opensAt=attack.bounce?attack.bounce.at+attack.rebound:
      attack.start+(committed?attack.total:attack.prepare+attack.swing);
    if(committed&&opensAt-t>combatTest.inputBuffer)return;
  }
  attackInput={direction,at:t,expires:Math.max(t,opensAt)+combatTest.inputBuffer};
  consumeAttack();
}

function consumeAttack(){
  if(!attackInput)return;
  if(t>attackInput.expires){attackInput=null;return;}
  if(hitstop>0||guard||guardIntent||t<playerStun)return;
  const previous=attack;
  if(previous){
    const age=t-previous.start;
    if(previous.bounce)return;
    if(age<previous.prepare+previous.swing)return;
    if(age<previous.total&&(previous.power||age>=comboDeadline(previous)))return;
    if(age>=previous.total)chain=0;
  }
  const input=attackInput;
  attackInput=null;
  const direction=attackDirection(input.direction,chain?previous:null);
  chain++;
  if(labActive&&labSettings.unlimited&&chain>5)chain=1;
  const power=chain===5&&!(labActive&&labSettings.unlimited);
  const candidate=labActive&&!labSettings.original?labDiagonalKeys[direction.key]:null;
  const visualKey=weaponPack?.clips[candidate]?candidate:direction.key;
  const timing=attackTiming(power,direction.key);
  if(visualKey!==direction.key){
    const scale=power?1.18:1;
    const motion=labSettings.motion*scale, slowdown=labSettings.slowdown*scale;
    timing.prepare=weaponPose?.anchor.startsWith('Guard_Lab')?labSettings.guardTransition:
      chain>1?labSettings.blend:labSettings.anticipation;
    timing.swing=motion+slowdown;
    timing.contactRatio=motion/timing.swing;
    const marks=labMarkers[visualKey]||markerDefaults;
    timing.frameRange={first:marks.cut,contact:marks.contact,brake:marks.brake,end:marks.end};
    timing.windupFrame=Math.min(marks.cut,Math.max(marks.entry,marks.windup));
    timing.recover=timing.prepare+timing.swing+labSettings.hold;
    timing.total=timing.recover+labSettings.recover;
  }
  attack={start:t,inputAt:input.at,a:direction.a,key:direction.key,visualKey,from:{...pose},x:640,y:350,
    hit:false,power,chained:chain>1,aim:visualKey===direction.key?weaponAim(visualKey,zonePoint(attackZone(direction))):neutralPlacement,...timing};
  history.push(direction.a);
  if(history.length>8)history.shift();
  playCombat('cloth',{bus:'hero',level:power?.24:.15});
}

function stopOnContact(duration){
  if(combatTest.hitstop)hitstop=Math.max(hitstop,duration);
}

function attackZone(move){
  return move.key==='Attack_VDown'?'head':move.key==='Attack_VUp'?'low':Math.cos(move.a)<0?'right':'left';
}
const contactStops={flesh:.012,armor:.045,power:.070,shatter:.090,parry:.050};

function hit(){if(labActive){labContact();return;}let a=attack.a;let repeats=history.filter(v=>Math.abs(Math.atan2(Math.sin(v-a),Math.cos(v-a)))<.65).length;let blocked=t>=stun&&(!enemyAttack||enemyAttack.feint)&&Math.random()<(repeats>=3?.78:.19);if(blocked){e.st=Math.max(0,e.st-2);kickAttackCamera(attack,.65);stopOnContact(.026);shake=Math.max(shake,2);chain=0;const contact=bladeContact({x:650,y:330});sparks(contact.x,contact.y,'#f8db9c',18);say('Отскок меча');playCombat('block',{level:.68,pan:.08,rate:1.13});attack.bounce={at:t,progress:attackProgress(attack)};attackInput=null;lastInterrupt="отскок";if(repeats>=3)next=Math.min(next,t+220);return}let damage=(9+save.upgrade*3+Math.floor(save.xp/100))*(attack.power?2:1)*(1+p.st*.006);const zone=attackZone(attack);let old=e.zones[zone];e.zones[zone]=Math.max(0,old-(attack.power?20:10));const armorBroken=old>0&&!e.zones[zone];if(old>0){damage*=.65;if(armorBroken)say('Броня разрушена!')}else damage*=1.6;const loc=bladeContact(zonePoint(zone));flashTarget(armorBroken?'shatter':attack.power?'power':old?'armor':'flesh',loc);e.hp=immortal?e.max:Math.max(0,e.hp-Math.round(damage));gainStance(attack.power?15:8);e.st=Math.max(0,e.st-(attack.power?10:5));impact=.24;
  const lateral=attack.key==='Attack_VDown'?0:Math.cos(a);
  const vertical=Math.sin(a), weight=(attack.power?1.55:1)*(armorBroken?1.24:old?.82:1);
  enemyResponse={at:t,power:attack.power,x:lateral*24*weight,y:vertical*26*weight,
    roll:lateral*.13*weight,turn:lateral*Math.abs(vertical)*18*weight};
  recoil=recoilY=0;kickAttackCamera(attack,old?1:.72);stopOnContact(contactStops[armorBroken?"shatter":attack.power?"power":old?"armor":"flesh"]);if(attack.power)say("МОЩНЫЙ УДАР!");sparks(loc.x,loc.y,'#d7c5a1',armorBroken?25:old?15:8,armorBroken?'metal':old?'spark':'bone');playCombat(armorBroken?'shatter':old?'armor':'bone',{level:armorBroken?.89:attack.power?.78:.62,pan:(loc.x-640)/260,rate:attack.power?.85:1});if(armorBroken)playCombat('gear',{bus:'enemy',level:.43,pan:(loc.x-640)/260,room:.28});if(attack.power&&enemyAttack&&!enemyAttack.special&&t<enemyAttack.at-160){enemyAttack=null;enemyPlan=[];next=t+1300;say('Атака прервана')}if(e.hp<=0){if(p.st>=100){e.hp=1;beginFinish();}else end(true);return}if(p.st>=100&&e.hp<=35)beginFinish();}
function enemyHit(){let a=enemyAttack;enemyAttack=null;if(a.special)e.st=0;next=t+(enemyPlan.length?210:rand(1300,1800));if(guard&&t<windowEnd&&t>=playerStun){if(!extended){windowEnd=t+300;extended=true;}repeat=0;series=0;enemyPlan=[];if(combatTest.kick&&!finish&&!deathAt&&!a.special&&Math.random()<.25)kickUntil=t+450;gainStance(20);e.st=Math.max(0,e.st-15);stun=t+(a.special?1450:980);next=stun+430;
  playerReaction={kind:'parry',at:t,side:a.side};
  camera=.018;shake=Math.max(shake,2);impact=.24;recoil=10;stopOnContact(contactStops.parry);sparks(640,330,'#ffe2a1',23);playCombat('parry',{level:.82,pan:a.side*.19,room:.14});playCombat('gear',{bus:'enemy',level:.24,pan:a.side*.2,rate:.84});say('ПАРИРОВАНИЕ');if(p.st>=100&&e.hp<=35)beginFinish();}else if(guard&&!a.special&&t>=playerStun){shake=Math.max(shake,2);stopOnContact(.024);sparks(650,330,'#fff',22);if(combatTest.clash&&t>=clashReady&&!finish){beginClash();return}gainStance(-5);camera=-.018;playCombat('block',{level:.61,pan:a.side*.18,rate:.92});say('Блок');}else{const broken=a.special&&guard;
  if(broken){guard=guardIntent=false;playerStun=t+1000;gainStance(-30);}
  else gainStance(-20);
  if(a.special){guardIntent=false;cancelAttack(broken?"пробитие защиты":"мощный удар противника");}
  playerReaction={kind:broken?'stunned':'hurt',at:t,side:a.side,special:a.special};
  bloodHit(a.side);p.hp-=immortal?0:(a.special?24:15);flash=a.special?.22:.12;camera=a.special?-.028:-.012;playCombat(broken?'shatter':a.special?'heavy':'hurt',{level:a.special?.75:.61,pan:a.side*.2});playCombat('breath',{bus:'hero',level:.3,rate:1.15,room:.06});say(broken?'Защита пробита!':a.special?'Мощный удар прервал атаку':'Получен урон');if(p.hp<=0)end(false)}}
function update(dt){realTime+=dt*1000;intro=Math.max(0,intro-dt*1000);for(let b of blood){b.y+=dt*b.v;b.life-=dt;}blood=blood.filter(b=>b.life>0);if(hitstop>0){
  if(deathAt){hitstop-=dt;return}
  const frozen=Math.min(dt,hitstop);
  hitstop-=frozen;dt-=frozen;
  if(dt<=0)return;
}if(deathAt){if(realTime>=deathAt)end(true);return}if(clash){shake*=Math.pow(.015,dt);for(let q of particles){q.x+=q.vx*dt;q.y+=q.vy*dt;q.life-=dt}particles=particles.filter(q=>q.life>0);clash.power-=dt*19;clash.left-=dt; if(clash.power<=0||clash.left<=0)resolveClash(false);return}if(finish){if(realTime>finish.deadline){finish=null;cuts.clear();detached=[];gesture=null;stun=t+500;next=t+800;say('Добивание сорвано')}else{t+=dt*120;return}}t+=dt*1000;if(p.hp/p.max<.30&&t>=heartAt){heartAt=t+500+1000*p.hp/p.max;playCombat('breath',{bus:'hero',level:.3,rate:1.08,room:.04});}else if(p.hp/p.max>=.30&&t>=idleBreathAt&&!attack&&!enemyAttack&&!guard){
  idleBreathAt=t+7100;
  playCombat('breath',{bus:'hero',level:.16,rate:.92,room:.04});
}shake*=Math.pow(.015,dt);flash=Math.max(0,flash-dt);if(t-stanceActivity>2000)p.st=Math.max(0,p.st-dt*5);if(t>=stun)e.st=Math.min(100,e.st+dt*5);if(hitstop<=0&&!intro&&!enemyAttack&&t>=next&&t>=stun&&!finish){if(!enemyPlan.length){let count=Math.random()<.45?1:Math.floor(rand(2,6));let heavy=e.st>=100;let dir=Math.floor(rand(0,8));enemyPlan=Array.from({length:count},(_,i)=>({dir:(dir+i*3)%8,special:heavy&&i===count-1,warning:i===0||(heavy&&i===count-1)}));}let step=enemyPlan.shift();let angle=step.dir*Math.PI/4;enemyAttack={...step,start:t,at:t+(step.special?660:step.warning?540:rand(350,430)),side:Math.cos(angle)<0?-1:1,from:{...enemyPose},angle,feint:false};playCombat('gear',{bus:'enemy',level:step.special?.4:.23,pan:enemyAttack.side*.28});if(step.warning)playCombat('foot',{bus:'enemy',level:.29,pan:enemyAttack.side*.3,room:.29});say(step.special?'Особая атака — парируй!':'',step.special?660:540)}if(guardIntent&&!guard&&enemyAttack&&canRaiseGuard())raiseGuard();if(enemyAttack&&!enemyAttack.swingSoundPlayed&&t>=enemyAttack.start+(enemyAttack.at-enemyAttack.start)*(enemyAttack.special?.51:.59)){
  enemyAttack.swingSoundPlayed=true;
  playCombat(enemyAttack.special?'power':'sweep',{bus:'enemy',level:enemyAttack.special?.63:.36,pan:enemyAttack.side*.42,rate:enemyAttack.special?.82:.94,cutoff:6500,room:.29});
}if(enemyAttack&&t>=enemyAttack.at){if(enemyAttack.feint){enemyAttack.feint=false;enemyAttack.swingSoundPlayed=false;enemyAttack.start=t;enemyAttack.at=t+420;say('Ложный замах!')}else enemyHit()}if(!running||clash||finish)return;if(attack){
  const elapsed=t-attack.start;
  if(!attack.swingSoundPlayed&&elapsed>=attack.prepare+attack.swing*swingCue(attack)){attack.swingSoundPlayed=true;swingAudio(attack);}
  if(!attack.hit&&elapsed>=attack.prepare+attack.swing*(attack.contactRatio??contactTime)){attack.hit=true;attack.contactedAt=t;hit();}
  if(!running||finish||clash)return;
  if(guardIntent&&!guard&&canRaiseGuard())raiseGuard();
  if(attack?.bounce&&t-attack.bounce.at>=attack.rebound){
    attack=null;
    chain=0;
  }
}else if(guardIntent&&!guard&&canRaiseGuard())raiseGuard();
consumeAttack();
if(labActive){labDefenseTick();labSequenceTick();}
if(attack&&!attack.bounce&&t-attack.start>=attack.total)cancelAttack();

for(let q of particles){q.x+=q.vx*dt;q.y+=q.vy*dt;q.vy+=600*dt;q.life-=dt}
particles=particles.filter(q=>q.life>0);
}

// Offline procedural painted-style scenery, cached once.
const bg=document.createElement('canvas');bg.width=W;bg.height=H;const b=bg.getContext('2d');let seed=92;function r(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296}function grad(ctx,x,y,x2,y2,stops){let q=ctx.createLinearGradient(x,y,x2,y2);stops.forEach(([n,v])=>q.addColorStop(n,v));return q}b.fillStyle=grad(b,0,0,0,H,[[0,'#233c36'],[.5,'#8b9780'],[1,'#282e22']]);b.fillRect(0,0,W,H);for(let layer=0;layer<4;layer++){for(let i=0;i<34;i++){let x=r()*W,y=340+layer*55+r()*80,w=5+layer*10+r()*18;b.strokeStyle=['#68796c','#4d6051','#35483a','#202c23'][layer];b.lineWidth=w;b.beginPath();b.moveTo(x,y);b.quadraticCurveTo(x+(r()-.5)*60,130,x+(r()-.5)*120,-40);b.stroke();for(let j=0;j<5;j++){b.lineWidth=w*.32;b.beginPath();b.moveTo(x,70+j*38);b.lineTo(x+(r()-.5)*200,j*25-30);b.stroke()}}}b.fillStyle=grad(b,0,390,0,H,[[0,'#62634b'],[1,'#82715a']]);b.beginPath();b.moveTo(615,380);b.bezierCurveTo(760,470,800,550,1100,720);b.lineTo(120,720);b.quadraticCurveTo(570,480,615,380);b.fill();for(let i=0;i<22000;i++){let x=r()*W,y=r()*H;let alpha=r()*.13;b.fillStyle=`rgba(${r()<.5?'0,0,0':'210,215,175'},${alpha})`;b.fillRect(x,y,1+r()*5,1+r()*3)}for(let i=0;i<1800;i++){let x=r()*W,y=420+r()*300;if(Math.abs(x-640)<(y-380)*1.15)continue;b.strokeStyle=['#43513a','#78805a','#273c2b'][Math.floor(r()*3)];b.lineWidth=1+r()*2;b.beginPath();b.moveTo(x,y);b.lineTo(x+(r()-.5)*20,y-r()*30);b.stroke()}let vign=b.createRadialGradient(640,330,180,640,330,750);vign.addColorStop(0,'#0000');vign.addColorStop(1,'#050b08b5');b.fillStyle=vign;b.fillRect(0,0,W,H);
function poly(points,fill,stroke='#29241e',width=2){g.beginPath();points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();g.fillStyle=fill;g.fill();if(stroke){g.strokeStyle=stroke;g.lineWidth=width;g.stroke()}}function ellipse(x,y,rx,ry,fill){g.fillStyle=fill;g.beginPath();g.ellipse(x,y,rx,ry,0,0,Math.PI*2);g.fill()}
function sword(x,y,a,len=410){g.save();g.translate(x,y);g.rotate(a);let steel=grad(g,0,-15,0,15,[[0,'#d1c9ad'],[.35,'#77796c'],[.5,'#e1d8b8'],[.58,'#6a6659'],[1,'#3b3e38']]);poly([[0,-15],[len-35,-12],[len,0],[len-35,12],[0,15]],steel,'#302e26',2);for(let i=0;i<22;i++){let xx=12+(i*79%(len-50)),yy=(i*17%22)-11;ellipse(xx,yy,4+i%5,2,'#82513b88')}poly([[-8,-42],[5,-42],[12,42],[-6,42]],'#7c6947');poly([[-155,-11],[-8,-11],[-8,11],[-155,11]],'#493629');for(let i=0;i<7;i++){g.strokeStyle='#a18a62';g.beginPath();g.moveTo(-90+i*11,-10);g.lineTo(-80+i*11,10);g.stroke()}ellipse(-98,0,12,16,'#76684c');g.restore()}
function zonePoint(z){return {x:640+(z==='left'?-85:z==='right'?85:0)+recoil,y:z==='head'?205:z==='low'?430:320};}
function bloodHit(side){for(let i=0;i<24;i++)blood.push({x:clamp(rand(0,W)+side*150,0,W),y:rand(0,H*.8),r:rand(2,15),v:rand(5,35),life:rand(1,4)});}
function enemyHitPose(){
  if(!enemyResponse||finish||deathAt)return {x:0,y:0,roll:0,turn:0};
  const {at,x,y,roll,turn,power}=enemyResponse;
  const u=clamp((t-at)/(power?620:450),0,1);
  const settle=(1-u)**3*(1+3*u);
  return {x:x*settle,y:y*settle,roll:roll*settle,turn:turn*settle};
}

function enemyIdlePose(dt){
  const recovering=enemyResponse&&t-enemyResponse.at<(enemyResponse.power?620:450);
  const target=enemyAttack||enemyPlan.length||recovering||clash?0:1;
  enemyIdleWeight+=(target-enemyIdleWeight)*(1-Math.exp(-dt*7));
  const breath=Math.sin(t*.0021)*.65+Math.sin(t*.0037+.4)*.35;
  const weight=Math.sin(t*.00105)*.75+Math.sin(t*.00183+1)*.25;
  return {x:4*weight*enemyIdleWeight,y:2.8*breath*enemyIdleWeight,
    roll:.016*weight*enemyIdleWeight,armAngle:(.051*breath+.012*weight)*enemyIdleWeight};
}

function enemy(dt){let a=enemyAttack,u=a?clamp((t-a.start)/(a.at-a.start),0,1):0,sw=a?Math.max(0,(u-.68)/.32):0;const body=enemyHitPose();
const idle=finish||deathAt?{x:0,y:0,roll:0,armAngle:0}:enemyIdlePose(dt);
body.x+=idle.x;body.y+=idle.y;body.roll+=idle.roll;
g.save();g.translate(640+recoil,350+recoilY+(finish||deathAt?Math.sin(t/350)*3:0));g.scale(1+sw*.16+(clash?.power!=null?.12:0),1+sw*.16+(clash?.power!=null?.12:0));g.rotate(recoil*.003+(t<stun?Math.sin(t/80)*.06:0));if(deathAt){let k=clamp(1-(deathAt-realTime)/850,0,1);g.rotate(k*1.3);g.translate(0,k*120);g.globalAlpha=1-k*.7;}const detailed=surfaceReady(knightAtlas);if(detailed)knightShadow();else ellipse(0,255,110,15,'#0008');let bone='#b9ac8b',metal=grad(g,-90,0,90,0,[[0,'#30363a'],[.4,'#9b9380'],[.55,'#575b59'],[1,'#282d30']]);function limb(x,y,X,Y,w,index=8){if(detailed){knightBone(index,x,y,X,Y,w);return;}g.lineCap='round';g.strokeStyle='#302a23';g.lineWidth=w+5;g.beginPath();g.moveTo(x,y);g.lineTo(X,Y);g.stroke();g.strokeStyle=bone;g.lineWidth=w;g.stroke();ellipse(X,Y,w*.65,w*.65,bone)}for(let side of [-1,1]){
  const hipX=side*37+body.x,hipY=65+body.y;
  const kneeX=side*52+body.x*.42+side*Math.max(0,body.y)*.25;
  const kneeY=155+body.y*.40;
  limb(hipX,hipY,kneeX,kneeY,26,11);limb(kneeX,kneeY,side*62,239,23,12);
  if(detailed)knightPart(13,side*64-30,221,60,37);
  else ellipse(side*64,245,30,12,metal);
}
g.translate(body.x,65+body.y);g.rotate(body.roll);g.translate(0,-65);
if(detailed){
  knightPart(3,-68,-100,136,157);
  knightPart(7,-55,31,110,64);
  if(e.zones.low)knightArmor(6,-72,22,144,82,e.zones.low);
  for(const [side,zone] of [[-1,'left'],[1,'right']]){
    if(!e.zones[zone]||cuts.has(zone))continue;
    g.save();
    g.beginPath();g.rect(side<0?-90:0,-111,90,153);g.clip();
    knightArmor(2,-83,-99,166,151,e.zones[zone]);
    g.restore();
  }
}else{
  limb(0,-95,0,85,24);for(let i=0;i<5;i++){g.strokeStyle=bone;g.lineWidth=9;g.beginPath();g.ellipse(0,-68+i*22,58-i*3,19,0,0,Math.PI*2);g.stroke()}if(e.zones.low)poly([[-64,25],[64,25],[77,89],[0,105],[-77,89]],metal);
}for(let side of [-1,1]){let z=side<0?'left':'right';if(cuts.has(z))continue;let x=side*78+body.turn,y=-75+side*body.turn*.38;let hx=side*112+body.turn,hy=45;if(side===1){if(a){let k=u<.45?u/.45:(u-.45)/.55;k=k*k*(3-2*k);let dx=Math.cos(a.angle),dy=Math.sin(a.angle);let prep={x:60-dx*100,y:-30-dy*115,a:a.angle+Math.PI},end={x:60+dx*115,y:-30+dy*115,a:a.angle};let f=u<.45?a.from:prep,h=u<.45?prep:end;enemyPose={x:f.x+(h.x-f.x)*k,y:f.y+(h.y-f.y)*k,a:f.a+Math.atan2(Math.sin(h.a-f.a),Math.cos(h.a-f.a))*k};}else if(!enemyPlan.length&&hitstop<=0){const ease=finish||deathAt?.12:1-Math.exp(-dt*8);
enemyPose.x+=(105+idle.x*.6-enemyPose.x)*ease;
enemyPose.y+=(35+idle.y*.65-enemyPose.y)*ease;
const delta=-1.9+idle.armAngle-enemyPose.a;
enemyPose.a+=Math.atan2(Math.sin(delta),Math.cos(delta))*ease;}hx=clash?90:enemyPose.x+body.turn;hy=clash?45:enemyPose.y;}limb(x,y,side*105,-12,26,8);limb(side*105,-12,hx,hy,21,9);
if(detailed){
  if(e.zones[z]){
    knightArmor(side<0?4:5,x-36,y-27,72,61,e.zones[z]);
    knightBone(15,side*105,-12,hx,hy,26);
  }
  knightPart(10,hx-12,hy-13,24,28);
  if(side===1)knightWeapon(hx,hy,clash?-2.4:enemyPose.a);
}else{
if(e.zones[z]){g.save();g.translate(body.turn,side*body.turn*.38);poly([[side*25,-88],[side*85,-100],[side*111,-65],[side*83,-38],[side*25,-48]],metal);poly([[side*8,-80],[side*62,-65],[side*58,20],[side*8,35]],metal);g.restore()}if(side===1)sword(hx,hy,clash?-2.4:enemyPose.a,260)
}
}
if(!cuts.has('head')){
  if(detailed){
    knightPart(1,-34,-180,68,77);
    if(e.zones.head)knightArmor(0,-42,-193,84,94,e.zones.head);
  }else{
ellipse(0,-142,38,43,bone);ellipse(-14,-144,10,12,'#191a19');ellipse(14,-144,10,12,'#191a19');poly([[-5,-132],[5,-132],[0,-120]],'#302b24');for(let i=-2;i<=2;i++)ellipse(i*8,-113,4,8,bone);if(e.zones.head)poly([[-43,-140],[-38,-178],[0,-190],[38,-178],[43,-140],[29,-151],[-29,-151]],metal);
  }
if(t<stun){for(let i=0;i<4;i++){let ang=t*.005+i*Math.PI/2;g.save();g.translate(Math.cos(ang)*60,-198+Math.sin(ang)*13);g.fillStyle='#ffda65';g.beginPath();for(let j=0;j<10;j++){let v=j*Math.PI/5-Math.PI/2,r=j%2?4:10;g.lineTo(Math.cos(v)*r,Math.sin(v)*r);}g.closePath();g.fill();g.restore();}}if(a&&a.warning&&a.at-t<=425){let k=clamp((a.at-t)/425,0,1);g.save();g.globalCompositeOperation='lighter';for(let x of [-14,14]){g.save();g.translate(x,-144);g.scale(4,1);let f=g.createRadialGradient(0,0,0,0,0,24);f.addColorStop(0,'#fff');f.addColorStop(.18,a.special?'#ff3322':'#64baff');f.addColorStop(1,'#0000');g.globalAlpha=Math.sqrt(k);g.fillStyle=f;g.fillRect(-24,-24,48,48);g.restore()}g.restore()}}g.restore();}
function drawKick(){
 let u=clamp(1-(kickUntil-t)/450,0,1), smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x)};
 let lift=u<.22?smooth(u/.22):u<.65?1:1-smooth((u-.65)/.35), ext=u<.22?0:u<.43?smooth((u-.22)/.21):u<.58?1:1-smooth((u-.58)/.30);
 g.save();g.translate(790-150*lift-22*ext,850-230*lift-175*ext);g.rotate(-.43*(1-ext)+.06);g.scale(.85+.15*ext,.85+.15*ext);
 function shape(points,fill){g.beginPath();g.moveTo(...points[0]);for(let p of points.slice(1))g.bezierCurveTo(...p);g.closePath();g.fillStyle=fill;g.fill();}
 let cloth=g.createLinearGradient(-115,0,110,0);cloth.addColorStop(0,'#171613');cloth.addColorStop(.42,'#665b48');cloth.addColorStop(.72,'#3b342b');cloth.addColorStop(1,'#141311');
 shape([[-53,8],[-75,70,-100,155,-130,330],[-45,370,80,370,140,330],[105,180,69,75,47,8],[20,-8,-25,-8,-53,8]],cloth);
 for(let j=0;j<5;j++){g.strokeStyle='rgba(15,12,10,.35)';g.lineWidth=4;g.beginPath();g.moveTo(-55-j*4,45+j*25);g.quadraticCurveTo(0,65+j*25,53+j*5,42+j*25);g.stroke();}
 let leather=g.createLinearGradient(-60,0,60,0);leather.addColorStop(0,'#151313');leather.addColorStop(.35,'#65594b');leather.addColorStop(.65,'#42382f');leather.addColorStop(1,'#151312');
 shape([[-50,55],[-60,20,-42,-35,-42,-70],[-48,-100,-42,-145,-12,-153],[20,-163,48,-143,48,-115],[52,-77,35,-42,49,10],[60,36,53,54,44,61],[15,75,-25,75,-50,55]],leather);
 g.strokeStyle='#171412';g.lineWidth=8;g.beginPath();g.moveTo(-43,-91);g.bezierCurveTo(-61,-151,37,-178,48,-115);g.stroke();
 g.strokeStyle='#95836b';g.lineWidth=2;g.beginPath();g.moveTo(-33,-95);g.bezierCurveTo(-43,-137,29,-151,37,-112);g.stroke();
 for(let j=0;j<5;j++){let y=-79+j*15;ellipse(-20,y,4,4,'#aaa08b');ellipse(20,y,4,4,'#aaa08b');g.strokeStyle='#201c17';g.lineWidth=4;g.beginPath();g.moveTo(-20,y);g.lineTo(20,y+8);g.moveTo(20,y);g.lineTo(-20,y+8);g.stroke();}
 g.strokeStyle='#796958';g.lineWidth=3;g.beginPath();g.moveTo(-43,30);g.quadraticCurveTo(0,47,46,30);g.stroke();g.restore();
}
function kickAttackCamera(strike,strength){
  const force=(strike.power?1.55:1)*strength;
  cameraKick={x:-Math.cos(strike.a)*3.8*force,y:-Math.sin(strike.a)*3.1*force,
    roll:-Math.cos(strike.a)*.003*force,zoom:-.006*force};
}

function attackCameraPose(){
  if(!attack||guard||clash||finish)return {x:0,y:0,roll:0};
  const u=clamp((t-attack.start)/(attack.prepare+attack.swing+170),0,1);
  // Lean into the windup, then transfer weight with the weapon.
  const windup=u<.33?Math.sin(Math.PI*u/.33):0;
  const follow=u>.21?Math.sin(Math.PI*(u-.21)/.79)**2:0;
  const lean=(follow-windup*.52)*(attack.power?1.24:1);
  return {x:Math.cos(attack.a)*8*lean,y:Math.sin(attack.a)*6*lean,roll:Math.cos(attack.a)*.008*lean};
}

function draw(dt){if(!paused&&hitstop<=0){
  recoilY*=Math.exp(-dt*8);
  const target=attackCameraPose(), ease=1-Math.exp(-dt*10);
  viewZoom+=(camera+(cameraKick?.zoom||0)-viewZoom)*ease;
  camX+=(target.x+(cameraKick?.x||0)-camX)*ease;
  camY+=(target.y+(cameraKick?.y||0)-camY)*ease;
  camRoll+=(target.roll+(cameraKick?.roll||0)-camRoll)*ease;
  if(cameraKick){
    const decay=Math.exp(-dt*21);
    cameraKick.x*=decay;cameraKick.y*=decay;cameraKick.roll*=decay;cameraKick.zoom*=decay;
    if(Math.hypot(cameraKick.x,cameraKick.y)<.05)cameraKick=null;
  }
impact*=Math.exp(-dt*12);recoil*=Math.exp(-dt*9);camera*=Math.exp(-dt*7);for(let d of detached){d.x+=d.vx*dt;d.y+=d.vy*dt;d.vy+=850*dt;d.a+=d.spin*dt;if(d.y>610){d.y=610;d.vy=0;d.vx*=.8;d.spin*=.8}}}g.save();clashZoom+=((clash?.power!=null?.25+(50-clash.power)*.002:0)-clashZoom)*(1-Math.exp(-dt*7));const moveCamera=combatTest.camera||finish||deathAt;let z=1.14+(moveCamera?viewZoom:0)+clashZoom;let critical=p&&running?clamp((.30-p.hp/p.max)/.30,0,1):0;let jx=combatTest.shake?shake*Math.sin(realTime*.11):0,jy=combatTest.shake?shake*Math.cos(realTime*.15):0;
g.translate(640+(moveCamera?camX:0)+jx,360+(moveCamera?camY:0)+jy);g.rotate(moveCamera?camRoll:0);g.scale(z,z);g.translate(-640,-360);if(!drawCryptPlate()){g.drawImage(bg,0,0);torchScene();}if(e){if(enemyAttack?.special&&enemyAttack.at-t<=425){g.fillStyle="#0002";g.fillRect(0,0,W,H);}if(impact>.03&&(combatTest.flash||finish||deathAt))g.filter=`brightness(${1+impact*.55})`;drawCombatTarget(paused||hitstop>0?0:dt);if(labActive)drawLabIncoming();g.filter='none';}for(let d of detached){g.save();g.translate(d.x,d.y);g.rotate(d.a);if(d.part==='head'){ellipse(0,0,37,43,'#535950');ellipse(0,10,26,26,'#92755a')}else{g.lineCap='round';g.strokeStyle='#63533e';g.lineWidth=35;g.beginPath();g.moveTo(0,-55);g.lineTo(15,0);g.lineTo(-5,48);g.stroke();ellipse(-5,48,16,19,'#897052');if(d.part==='right')sword(-5,48,-1.9,245)}g.restore()}g.restore();g.save();g.translate(jx,jy);if(kickUntil>t&&!finish&&!deathAt&&!clash&&running)drawKick();if(!drawWeapon2D(dt)){let desired={x:1000+Math.sin(t/500)*8,y:650,a:-1.9};if(intro>0)desired={x:1000,y:650+intro*.4,a:-1.9};else if(deathAt)desired={x:1000,y:650+Math.max(0,850-(deathAt-realTime))*.65,a:-1.9};else if(clash)desired={x:850+Math.sin(realTime/35)*5,y:490+(50-clash.power)*1.5,a:-2.75};else if(guard)desired={x:800,y:510,a:-2.95};else if(attack){let u=attack.bounce?attackProgress(attack):clamp((t-attack.start)/(attack.prepare+attack.swing),0,1),a=attack.a;let smooth=k=>k*k*(3-2*k),mix=(a,b,k)=>a+(b-a)*k;let start={x:850-Math.cos(a)*520,y:570-Math.sin(a)*360,a:a+Math.PI},end={x:850+Math.cos(a)*520,y:570+Math.sin(a)*360,a:a-.3};let lerp=(f,h,k)=>({x:mix(f.x,h.x,k),y:mix(f.y,h.y,k),a:f.a+Math.atan2(Math.sin(h.a-f.a),Math.cos(h.a-f.a))*k});if(attack.key==='Attack_VDown'||attack.key==='Attack_VUp'){let down=attack.key==='Attack_VDown';let top={x:690,y:125,a:-1.55},bottom={x:690,y:790,a:1.55},contact={x:690,y:460,a:down?-1.57: -1.57};let first=down?top:bottom,last=down?bottom:top;if(u<.25)desired=lerp(attack.from,first,smooth(u/.25));else if(u<.60)desired=lerp(first,contact,smooth((u-.25)/.35));else desired=lerp(contact,last,smooth((u-.60)/.40));}else if(u<.28)desired=lerp(attack.from,start,smooth(u/.28));else if(u<.63)desired=lerp(start,end,smooth((u-.28)/.35));else desired=attack.bounce?lerp(end,start,smooth((u-.63)/.37)):end;}else if(gesture&&gesture.moved){desired={x:clamp(gesture.lastX,180,1100),y:clamp(gesture.lastY+170,300,740),a:-1.8}}let blend=hitstop>0?0:1-Math.exp(-dt*(attack?24:9));pose.x+=(desired.x-pose.x)*blend;pose.y+=(desired.y-pose.y)*blend;pose.a+=Math.atan2(Math.sin(desired.a-pose.a),Math.cos(desired.a-pose.a))*blend;let {x,y,a}=pose;g.lineCap='round';g.strokeStyle='#302b24';g.lineWidth=64;g.beginPath();g.moveTo(clamp(x+160,730,1250),790);g.quadraticCurveTo(x+85,y+105,x-Math.cos(a)*45,y-Math.sin(a)*45);g.stroke();g.strokeStyle=grad(g,x-90,y,x+100,y,[[0,"#352a22"],[.35,"#947453"],[.6,"#b39670"],[1,"#49372a"]]);g.lineWidth=49;g.stroke();sword(x,y,a,430);let hx=x-Math.cos(a)*110,hy=y-Math.sin(a)*110;g.strokeStyle="#51473a";g.lineWidth=52;g.beginPath();g.moveTo(420,790);g.lineTo(hx,hy);g.stroke();gripHand(hx,hy,a);gripHand(x-Math.cos(a)*42,y-Math.sin(a)*42,a);for(let i=0;i<4;i++){g.strokeStyle='#594631';g.lineWidth=3;g.beginPath();g.moveTo(x-20+i*10,y-15);g.lineTo(x-17+i*10,y+13);g.stroke()}}for(const [i,q] of particles.entries()){if(i%visualQuality.particleStride)continue;g.save();if(drawContactParticle(q)){g.restore();continue;}g.globalCompositeOperation="lighter";g.globalAlpha=clamp(q.life/q.maxLife,0,1);if(q.burst){let r=g.createRadialGradient(q.x,q.y,0,q.x,q.y,29);r.addColorStop(0,"#fff");r.addColorStop(.2,"#ffdf91");r.addColorStop(1,"#ffb30000");g.fillStyle=r;g.fillRect(q.x-48,q.y-48,96,96)}else{g.strokeStyle=q.color;g.lineWidth=2;g.shadowColor=q.color;g.shadowBlur=6;g.beginPath();g.moveTo(q.x,q.y);g.lineTo(q.x-q.vx*.035,q.y-q.vy*.035);g.stroke()}g.restore()}g.globalAlpha=1;for(let b of blood){g.globalAlpha=Math.min(.65,b.life*.2);let q=g.createRadialGradient(b.x-b.r*.2,b.y-b.r*.3,1,b.x,b.y,b.r*1.6);q.addColorStop(0,"#a12b29");q.addColorStop(.65,"#641010");q.addColorStop(1,"#45000000");ellipse(b.x,b.y,b.r,b.r*1.6,q);}g.globalAlpha=1;if(flash&&combatTest.flash){g.fillStyle=`rgba(150,15,10,${flash*.6})`;g.fillRect(0,0,W,H)}g.restore();if(critical>0){let pulse=Math.pow((1+Math.cos(t*.009))/2,5);let v=g.createRadialGradient(640,360,120,640,360,710);v.addColorStop(0,'#0000');v.addColorStop(.55,`rgba(65,0,0,${critical*.18})`);v.addColorStop(1,`rgba(35,0,0,${critical*(.55+.4*pulse)})`);g.fillStyle=v;g.fillRect(0,0,W,H);}drawChallenge()}
function point(ev){let r=c.getBoundingClientRect();return{x:(ev.clientX-r.left)*W/r.width,y:(ev.clientY-r.top)*H/r.height}}c.oncontextmenu=ev=>ev.preventDefault();c.onpointerdown=ev=>{if(!running||paused)return;if(ev.button===2){block(true);return}if(ev.button!==0||!finish)return;let q=point(ev);gesture={...q,id:ev.pointerId,lastX:q.x,lastY:q.y,moved:false,points:[q]};c.setPointerCapture(ev.pointerId)};c.onpointermove=ev=>{if(!gesture||gesture.id!==ev.pointerId)return;let q=point(ev);gesture.points.push(q);gesture.lastX=q.x;gesture.lastY=q.y;gesture.moved=Math.hypot(q.x-gesture.x,q.y-gesture.y)>25};window.addEventListener('pointerup',ev=>{if(ev.button===2){block(false);return}if(gesture&&gesture.id===ev.pointerId){let q=point(ev),s=gesture;gesture=null;if(finish)checkCut(s,q)}});window.addEventListener('pointercancel',()=>{gesture=null;block(false)});$('block').onpointerdown=ev=>{ev.preventDefault();$('block').setPointerCapture(ev.pointerId);block(true)};$('block').onpointerup=()=>block(false);$('block').onlostpointercapture=()=>block(false);$('pause').onclick=()=>{if(!running)return;paused=true;attackInput=null;audioEngine.setScene(false);guardIntent=guard=false;gesture=null;panel('Пауза','Бой остановлен.',[['Продолжить',()=>{paused=false;audioEngine.setScene(true);$('menu').style.display='none'}],['В лагерь',home]])};window.addEventListener('blur',()=>{if(running&&!paused)$('pause').click()});window.addEventListener('keydown',ev=>{if(ev.target.matches?.('input,select,summary,#combatDebug button'))return;if(ev.code==='Space'){ev.preventDefault();if(!ev.repeat)block(true)}if(ev.code==='KeyF'&&!ev.repeat)attackButton();if(ev.code==='Escape'&&running&&!paused)$('pause').click()});window.addEventListener('keyup',ev=>{if(ev.code==='Space')block(false)});function beginFinish(){if(immortal||p.st<100)return;attackInput=null;guardIntent=false;playerReaction=null;p.st=0;kickUntil=0;enemyPlan=[];chain=0;camera=0;cameraKick=null;recoil=0;attack=null;enemyAttack=null;guard=false;gesture=null;finish={i:0,deadline:realTime+6500,lines:[[490,285,585,325],[790,285,695,325],[585,210,695,210]]};$('msg').textContent='ДОБИВАНИЕ';playCombat('draw',{bus:'hero',level:.47,rate:.81})}
function checkCut(s,q){let [x,y,X,Y]=finish.lines[finish.i], dx=X-x,dy=Y-y,L=Math.hypot(dx,dy);let pts=[...s.points,q];let near=pts.every(v=>Math.abs((v.x-x)*dy-(v.y-y)*dx)/L<85);if(Math.hypot(s.x-x,s.y-y)<95&&Math.hypot(q.x-X,q.y-Y)<95&&near){let part=['left','right','head'][finish.i];cuts.add(part);detached.push({part,x:part==='left'?530:part==='right'?750:640,y:part==='head'?210:320,vx:part==='left'?-170:part==='right'?170:60,vy:-130,a:0,spin:part==='left'?-3:3});pose={x:s.x,y:s.y+180,a:Math.atan2(Y-y,X-x)};impact=1;camera=.025;if(gore){for(let i=0;i<14;i++){blood.push({x:X+rand(-30,30),y:Y+rand(-15,15),r:rand(2,8),v:rand(12,65),life:rand(1,3)})}}else sparks(X,Y,'#d7dce0',18);playCombat('bone',{level:.86,pan:(X-640)/300});playCombat('gear',{bus:'enemy',level:.46,pan:(X-640)/300});finish.i++;if(finish.i===finish.lines.length){finish=null;e.hp=0;hitstop=.28;deathAt=realTime+1130;enemyAttack=null;guard=false}else finish.deadline=realTime+4500}else playCombat('cloth',{bus:'hero',level:.22})}
function beginClash(){attackInput=null;guardIntent=false;enemyPlan=[];enemyAttack=null;chain=0;attack=null;guard=false;gesture=null;clash={power:40,left:4};$('msg').textContent='СХВАТКА КЛИНКОВ — ЖМИ АТАКУ!';playCombat('parry',{level:.69,rate:.86})}
function resolveClash(win){clash=null;clashReady=t+6500;next=t+1000;guard=false;if(win){gainStance(25);e.st=Math.max(0,e.st-20);stun=t+1600;next=stun+300;say('Ты пересилил врага!',1400);sparks(640,350,'#ffe3a1',35)}else{gainStance(-20);bloodHit(1);p.hp-=immortal?0:18;playerStun=t+800;flash=.4;camera=-.055;say('Враг пересилил тебя!');if(p.hp<=0)end(false)}$('msg').textContent=notice}
function attackButton(){if(!running||paused||finish||deathAt)return;if(clash){clash.power=Math.min(100,clash.power+11);sparks(650,350,'#ffdb91',5);playCombat('block',{level:.24,rate:1.29});if(clash.power>=100)resolveClash(true);return}requestAttack()}
const attackControl=$('attack');
attackControl.onpointerdown=ev=>{
  if(ev.isPrimary&&ev.button===0)attackButton();
};
// Keyboard activation, accessibility actions and scripted clicks have no click count.
attackControl.onclick=ev=>{if(ev.detail===0)attackButton();};
function drawChallenge(){if(!running||paused)return;if(finish){g.fillStyle='#080b1055';g.fillRect(0,0,W,H);let [x,y,X,Y]=finish.lines[finish.i];let a=Math.atan2(Y-y,X-x);g.lineCap='round';g.strokeStyle='#b9b0a080';g.lineWidth=2;g.setLineDash([14,9]);g.beginPath();g.moveTo(x,y);g.lineTo(X,Y);g.stroke();g.setLineDash([]);g.beginPath();g.moveTo(X-25*Math.cos(a-.5),Y-25*Math.sin(a-.5));g.lineTo(X,Y);g.lineTo(X-25*Math.cos(a+.5),Y-25*Math.sin(a+.5));g.stroke();ellipse(x,y,7,7,'#b9b0a0');if(gesture){g.save();let pts=gesture.points;for(let i=1;i<pts.length;i++){let a=pts[i-1],b=pts[i],w=3+9*Math.sin(Math.PI*i/pts.length);g.strokeStyle=gore?'#39080c':'#d7dce0';g.lineWidth=w;g.beginPath();g.moveTo(a.x,a.y);g.lineTo(b.x,b.y);g.stroke();if(gore){g.strokeStyle='#a52b32';g.lineWidth=w*.35;g.stroke();}}g.restore()}g.fillStyle='#fff';g.font='24px Georgia';g.textAlign='center';g.fillText('Проведи по линии  '+(finish.i+1)+'/3',640,120);g.fillRect(440,135,400*clamp((finish.deadline-realTime)/4500,0,1),5);g.textAlign='start'}if(clash){g.fillStyle='#171810dd';g.fillRect(410,105,460,80);g.fillStyle='#a74737';g.fillRect(430,150,420,15);g.fillStyle='#e3bc69';g.fillRect(430,150,420*clash.power/100,15);g.fillStyle='#fff';g.font='22px Georgia';g.textAlign='center';g.fillText('ДАВИ!  '+Math.ceil(clash.left)+' с',640,135);g.textAlign='start'}}
const healthHUD={};
function resetHealthHUD(){for(const key of ['hp','ep']){healthHUD[key]={last:100,trail:100,delay:0};$(key).style.width='100%';$(key+'Trail').style.width='100%';}}
function updateHealthBar(key,entity,dt){const value=clamp(entity.hp/entity.max*100,0,100);const h=healthHUD[key]??(healthHUD[key]={last:value,trail:value,delay:0});if(value<h.last){h.trail=Math.max(h.trail,h.last);h.delay=.35;}else if(value>h.last){h.trail=value;h.delay=0;}else if(h.delay>0){h.delay=Math.max(0,h.delay-dt);}else{h.trail=Math.max(value,h.trail-dt*65);}h.last=value;$(key).style.width=value+'%';$(key+'Trail').style.width=h.trail+'%';}
const debugPanel=$('combatDebug');
const debugOutput=$('combatDebugOutput');
let frameStepMode=false, frameStepPending=false, debugFPS=60, debugLast=-Infinity;
function showCombatDebug(now){
  if(!debugPanel.open||now-debugLast<100&&!frameStepMode)return;
  debugLast=now;
  const motion=finish?'добивание':deathAt||!running?'вне боя':combatMotion();
  const elapsed=attack?t-attack.start:0;
  let phase=motion;
  if(attack){
    if(weaponRoute&&attack.chained)phase='связка';
    else if(motion==='active'&&elapsed<attack.prepare+attack.swing*swingCue(attack))phase='ускорение';
    else if(t===attack.contactedAt)phase='контакт';
    else if(attack.visualKey!==attack.key&&elapsed>=attack.prepare+attack.swing&&elapsed<attack.recover)phase='удержание';
  }
  const timeToHit=attack&&!attack.hit?Math.max(0,attack.prepare+attack.swing*(attack.contactRatio??contactTime)-elapsed):null;
  const queued=attackInput?(directions[attackInput.direction]?.key||
    (attack&&!attack.power&&!attack.bounce?attackDirection(-1,attack).key:'автоматическое направление')):'—';
  const lines=[
    `Клип ${weaponKey} · фаза ${phase}`,
    `Ввод ${Number.isFinite(lastAttackInputAt)?Math.round(t-lastAttackInputAt)+' мс':'—'} · до контакта ${timeToHit===null?'—':Math.round(timeToHit)+' мс'}`,
    `Кадр ${weaponPose?.index??'—'} · скорость ${Math.round(combatTest.speed*100)}% · серия ${chain}/5`,
    `Буфер ${queued} · переход ${weaponRoute?weaponRoute.previous.anchor+' → '+weaponKey:'—'}`,
    `Хитстоп ${Math.round(Math.max(0,hitstop)*1000)} мс · ${Math.round(debugFPS)} FPS`,
    `Прерывание ${lastInterrupt||'—'}`
  ];
  debugOutput.textContent=lines.join('\n');
}
function frame(now){
  const wallDt=Math.min(.05,(now-last)/1000||.016);
  last=now;
  debugFPS+=((1/Math.max(.001,wallDt))-debugFPS)*.1;
  const dt=frameStepMode?(frameStepPending?1/60:0):wallDt*combatTest.timeScale;
  frameStepPending=false;
  const advancing=running&&!paused&&dt>0;
  const frozen=advancing&&!deathAt?clamp(hitstop,0,dt):0;
  if(advancing)update(dt);
  attackControl.disabled=!!finish||!!deathAt;
  const attackLabel=clash?'ДАВИ!':chain?`АТАКА ${chain}/5`:'АТАКА';
  if(attackControl.textContent!==attackLabel)attackControl.textContent=attackLabel;
  if(p&&e&&running){
    updateHealthBar('hp',p,paused?0:dt);updateHealthBar('ep',e,paused?0:dt);
    const playerHP=Math.max(0,p.hp)+'/'+p.max,enemyHP=e.hp+'/'+e.max;
    const playerText=$('ph'),enemyText=$('eh'),message=$('msg');
    if(playerText.textContent!==playerHP)playerText.textContent=playerHP;
    if(enemyText.textContent!==enemyHP)enemyText.textContent=enemyHP;
    const status=finish?'Добивание: '+['→','↓','←'][finish.i]:t<noticeUntil?notice:'';
    if(message.textContent!==status)message.textContent=status;
    $('ps').style.width=p.st+'%';
    $('es').style.width=e.st+'%';
  }
  draw(finish?dt*.12:dt-frozen);
  showCombatDebug(now);
  updateLabReadout(now);
  requestAnimationFrame(frame);
}
home();
requestAnimationFrame(frame);



$("immortal").onclick=()=>{immortal=!immortal;$("immortal").textContent="Бессмертие: "+(immortal?"ВКЛ":"ВЫКЛ");if(immortal&&p&&e&&running){p.hp=p.max;e.hp=e.max;finish=null;deathAt=0;cuts.clear();detached=[];gesture=null;}};

function crypt(){b.fillStyle=grad(b,0,0,0,H,[[0,'#121315'],[.6,'#39332c'],[1,'#171819']]);b.fillRect(0,0,W,H);for(let y=0;y<440;y+=46)for(let x=-70;x<W;x+=120){let xx=x+(y%92?60:0);b.fillStyle=`rgb(${35+r()*28|0},${32+r()*25|0},${29+r()*22|0})`;b.fillRect(xx+2,y+2,116,42);}for(let x of [180,640,1100]){b.strokeStyle='#171719';b.lineWidth=95;b.beginPath();b.moveTo(x-180,450);b.lineTo(x-180,205);b.quadraticCurveTo(x, -70,x+180,205);b.lineTo(x+180,450);b.stroke();b.strokeStyle='#565049';b.lineWidth=24;b.stroke();}b.fillStyle='#242320';b.fillRect(0,445,W,275);b.strokeStyle='#111';b.lineWidth=3;for(let x=-1000;x<2300;x+=140){b.beginPath();b.moveTo(640+(x-640)*.1,445);b.lineTo(x,720);b.stroke()}for(let y of [465,490,525,575,645,710]){b.beginPath();b.moveTo(0,y);b.lineTo(W,y);b.stroke()}}crypt();function torchScene(){for(let x of [220,1060]){let y=250,k=1+.1*Math.sin(realTime/75+x);let f=g.createRadialGradient(x,y,4,x,y,260*k);f.addColorStop(0,'#ffb65c55');f.addColorStop(1,'#ff9b0000');g.fillStyle=f;g.fillRect(x-300,y-300,600,600);g.fillStyle='#4a3424';g.fillRect(x-5,y,10,65);ellipse(x,y-8,10*k,24*k,'#e88024');ellipse(x,y-3,5,14,'#fff1a0')}let x=(realTime*.11)%1500-100;ellipse(x,610,15,7,'#39332d');ellipse(x+12,606,6,6,'#51463b');g.strokeStyle='#504339';g.lineWidth=2;g.beginPath();g.moveTo(x-12,610);g.quadraticCurveTo(x-25,598,x-39,609);g.stroke();}document.getElementById('direction').onchange=ev=>forced=Number(ev.target.value);document.getElementById('repair').onclick=()=>{if(e)e.zones={head:30,left:30,right:30,low:30}};

$('attackSpeed').addEventListener('change',ev=>{
  combatTest.speed=Number(ev.target.value)/100;
});
document.querySelectorAll('[data-combat-test]').forEach(input=>{
  input.checked=combatTest[input.dataset.combatTest];
  input.addEventListener('change',()=>{
    const option=input.dataset.combatTest;
    combatTest[option]=input.checked;
    if(option==='hitstop'&&!input.checked&&!deathAt&&!finish)hitstop=0;
  });
});

function gripHand(x,y,a){g.save();g.translate(x,y);g.rotate(a);let skin=grad(g,0,-24,0,24,[[0,'#49362b'],[.25,'#b49a78'],[.55,'#8e6e51'],[1,'#3b2a22']]);ellipse(-4,4,29,23,skin);for(let i=0;i<4;i++){let xx=-20+i*12;ellipse(xx,-7,7,18,skin);g.strokeStyle='#49372b';g.lineWidth=1.5;g.beginPath();g.moveTo(xx-4,-3);g.lineTo(xx+4,-3);g.stroke()}ellipse(18,10,9,15,skin);g.restore()}
// Fine stone grain and worn mortar, baked once.
(function(){let im=b.getImageData(0,0,W,H),d=im.data;for(let i=0;i<d.length;i+=4){let n=(r()-.5)*24;for(let j=0;j<3;j++)d[i+j]=Math.max(0,Math.min(255,d[i+j]+n));}b.putImageData(im,0,0);let v=b.createRadialGradient(640,350,120,640,350,780);v.addColorStop(0,'#0000');v.addColorStop(1,'#000b');b.fillStyle=v;b.fillRect(0,0,W,H)})();

document.querySelectorAll('[data-combat-number]').forEach(input=>{
  input.addEventListener('change',()=>{
    const option=input.dataset.combatNumber;
    const value=Number(input.value);
    if(input.value&&Number.isFinite(value)){
      combatTest[option]=input.type==='number'?clamp(value,Number(input.min),Number(input.max)):value;
    }
    input.value=combatTest[option];
  });
});
const frameMode=$('combatFrameMode');
const stepButton=$('combatStep');
frameMode.addEventListener('change',()=>{
  frameStepMode=frameMode.checked;
  frameStepPending=false;
  stepButton.disabled=!frameStepMode;
});
stepButton.addEventListener('click',()=>{frameStepPending=true;});

initLab();
