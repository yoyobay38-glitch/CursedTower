const visualRevision='0.22.001';
const qualityLevels={
  low:{lighting:false,air:0,particleStride:2},
  medium:{lighting:true,air:12,particleStride:1},
  high:{lighting:true,air:26,particleStride:1}
};
let visualQuality=qualityLevels.medium;
const visualChoice=document.getElementById('graphicsQuality');
try{
  const saved=localStorage.getItem('cursed-graphics');
  if(Object.hasOwn(qualityLevels,saved))visualChoice.value=saved;
}catch{}
function applyGraphicsQuality(){
  visualQuality=qualityLevels[visualChoice.value];
  try{localStorage.setItem('cursed-graphics',visualChoice.value);}catch{}
}
visualChoice.addEventListener('change',applyGraphicsQuality);
applyGraphicsQuality();

function sceneImage(name){
  const image=new Image();
  image.src='assets/visual/'+name+'.webp?v='+visualRevision;
  return image;
}
const cryptPlate=sceneImage('crypt');
const knightAtlas=sceneImage('knight');
const surfaceReady=image=>image.complete&&image.naturalWidth>0;
const torchLights=[];
function torchLight(x,y,radius){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d');
  const glow=ctx.createRadialGradient(128,128,0,128,128,128);
  glow.addColorStop(0,'#ffb16d80');
  glow.addColorStop(.24,'#da842f47');
  glow.addColorStop(1,'#ce651800');
  ctx.fillStyle=glow;
  ctx.fillRect(0,0,256,256);
  return {x,y,radius,image:canvas};
}
torchLights.push(torchLight(358,310,210),torchLight(922,310,210));

function drawCryptPlate(){
  if(!surfaceReady(cryptPlate))return false;
  const driftX=combatTest.camera?camX*.16:0,driftY=combatTest.camera?camY*.10:0;
  g.drawImage(cryptPlate,-7+driftX,-5+driftY,W+14,H+10);
  if(!visualQuality.lighting)return true;
  g.save();
  g.globalCompositeOperation='screen';
  for(let i=0;i<torchLights.length;i++){
    const {x,y,radius,image}=torchLights[i];
    const wave=Math.sin(realTime*.008+i*2.7)*.18+Math.sin(realTime*.021+i)*.12;
    g.globalAlpha=.37+wave;
    g.drawImage(image,x-radius+driftX,y-radius+driftY,radius*2,radius*2);
  }
  g.restore();
  for(let i=0;i<visualQuality.air;i++){
    const x=(i*313.3+realTime*(.002+i%3*.0017))%W;
    const y=(i*143.73-realTime*.005%H+H)%H;
    const near=1+(i%5)*.24;
    g.fillStyle='rgba(202,177,142,'+(.055+.025*Math.sin(realTime*.002+i))+')';
    g.fillRect(x,y,near,near);
  }
  for(const light of torchLights){
    g.save();
    const flow=(realTime*.032)%110;
    for(let i=0;i<3;i++){
      const drift=(flow+i*37)%110;
      const radius=14+drift*.36;
      g.globalAlpha=(1-drift/110)*.12;
      g.drawImage(smokeLight,light.x-radius+Math.sin(drift*.06)*9,light.y-drift-radius,radius*2,radius*2);
    }
    g.restore();
  }
  return true;
}
const smokeLight=document.createElement('canvas');
smokeLight.width=smokeLight.height=64;
{
  const ctx=smokeLight.getContext('2d');
  const mist=ctx.createRadialGradient(32,32,1,32,32,31);
  mist.addColorStop(0,'#858385a0');
  mist.addColorStop(1,'#85838500');
  ctx.fillStyle=mist;
  ctx.fillRect(0,0,64,64);
}

function knightPart(index,x,y,w,h){
  const size=256;
  g.drawImage(knightAtlas,index%4*size,Math.floor(index/4)*size,size,size,x,y,w,h);
}

function knightBone(index,x,y,X,Y,width){
  const length=Math.hypot(X-x,Y-y);
  g.save();
  g.translate(x,y);
  g.rotate(Math.atan2(Y-y,X-x)-Math.PI/2);
  knightPart(index,-width*.7,-width*.24,width*1.4,length+width*.48);
  g.restore();
}

function knightArmor(index,x,y,w,h,condition){
  knightPart(index,x,y,w,h);
  if(condition>20)return;
  g.save();
  g.strokeStyle=condition>10?'#d7c8a287':'#e0c3a8b2';
  g.lineWidth=condition>10?1:1.55;
  g.beginPath();
  g.moveTo(x+w*.28,y+h*.32);g.lineTo(x+w*.62,y+h*.57);
  g.moveTo(x+w*.44,y+h*.32);g.lineTo(x+w*.59,y+h*.46);
  if(condition<=10){
    g.moveTo(x+w*.29,y+h*.64);g.lineTo(x+w*.7,y+h*.74);
    g.moveTo(x+w*.43,y+h*.65);g.lineTo(x+w*.61,y+h*.42);
  }
  g.stroke();
  g.restore();
}

function knightWeapon(x,y,angle){
  g.save();
  g.translate(x,y);
  g.rotate(angle+Math.PI/2);
  knightPart(14,-31,-263,62,325);
  g.restore();
}

function knightShadow(){
  g.save();
  g.translate(0,253);
  g.scale(1,.17);
  const shadow=g.createRadialGradient(0,0,7,0,0,123);
  shadow.addColorStop(0,'#090a09bd');
  shadow.addColorStop(.62,'#090a0985');
  shadow.addColorStop(1,'#090a0900');
  g.fillStyle=shadow;
  g.fillRect(-123,-123,246,246);
  g.restore();
}

function drawContactParticle(q){
  if(q.burst)return false;
  const alpha=clamp(q.life/q.maxLife,0,1);
  g.globalAlpha=alpha;
  if(q.material==='metal'){
    g.save();
    g.translate(q.x,q.y);
    g.rotate(Math.atan2(q.vy,q.vx)*2+q.life*15);
    g.fillStyle=q.color==='#fff9e6'?'#d2c8b7':'#665b51';
    g.fillRect(-3,-1,6,2.5);
    g.restore();
  }else if(q.material==='bone'){
    g.fillStyle='#c1b19a';
    g.fillRect(q.x,q.y,2.3,1.9);
  }else{
    g.strokeStyle=q.color;
    g.lineWidth=1.35;
    g.beginPath();
    g.moveTo(q.x,q.y);
    g.lineTo(q.x-q.vx*.015,q.y-q.vy*.015);
    g.stroke();
  }
  return true;
}
