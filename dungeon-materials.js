'use strict';

function makeDungeonMap(kind) {
  const [type, channel='color']=kind.split('-'), size=256;
  let seed=822057+type.length*977;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const grids=[8,16,32,64].map(n=>[Float32Array.from({length:n*n},rand),n]);
  const value=([g,n],x,y)=>{x*=n;y*=n;const i=Math.floor(x),j=Math.floor(y),a=x-i,b=y-j,s=a*a*(3-2*a),t=b*b*(3-2*b);const at=(i,j)=>g[((j%n+n)%n)*n+(i%n+n)%n];return (at(i,j)*(1-s)+at(i+1,j)*s)*(1-t)+(at(i,j+1)*(1-s)+at(i+1,j+1)*s)*t;};
  const fbm=(u,v)=>value(grids[0],u,v)*.46+value(grids[1],u,v)*.27+value(grids[2],u,v)*.17+value(grids[3],u,v)*.1;
  const smooth=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
  const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d'),image=ctx.createImageData(size,size),slabTone=Array.from({length:16},()=>rand()-.5);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=x/size,v=y/size,h=fbm(u,v),warp=fbm(u*.5+.3,v*.5+.7);let tone,height,rough;
    if(type==='stone'){
      const chip=smooth(0,.06,Math.min(u,v,1-u,1-v)+(warp-.5)*.035);
      tone=(122+(h-.5)*34+(value(grids[3],u*1.7,v*1.7)>.8?-5:0))*(.74+.26*chip);
      height=(.35+h*.45)*(.5+.5*chip);rough=.9-smooth(.62,.8,value(grids[1],u*1.3,v*1.3+.4))*.3;
    }else if(type==='floor'){
      const row=Math.floor(v*4),shift=(row%2)*.125,col=Math.floor(((u+shift+(warp-.5)*.01)%1+1)%1*4);
      const fu=((u+shift)*4)%1,fv=(v*4)%1,joint=1-smooth(0,.035,Math.min(fu,1-fu,fv,1-fv)+(warp-.5)*.02),wear=fbm(u*2,v*2);
      tone=(98+slabTone[row*4+col]*34+(h-.5)*30+(wear-.5)*18)*(1-joint*.6);height=(.7+(wear-.5)*.2)*(1-joint*.85);rough=.93-smooth(.55,.7,wear)*.4+joint*.05;
    }else{
      const grain=Math.sin(v*140+warp*10)*.5+Math.sin(v*37+h*6)*.5;
      tone=78+grain*11+(h-.5)*22+(rand()-.5)*5;height=.5+grain*.25;rough=.86;
    }
    const p=(y*size+x)*4,moss=Math.max(0,fbm(u*1.5+.5,v*1.5)-.66)*30;
    if(channel==='bump'||channel==='rough')image.data[p]=image.data[p+1]=image.data[p+2]=Math.min(255,(channel==='bump'?height:rough)*255);
    else if(type==='wood'){image.data[p]=tone*1.18;image.data[p+1]=tone*.96;image.data[p+2]=tone*.76;}
    else{image.data[p]=tone*.99-moss*.4;image.data[p+1]=tone+moss*.35;image.data[p+2]=tone*1.03+2;}
    image.data[p+3]=255;
  }
  ctx.putImageData(image,0,0);
  if(type!=='wood'&&channel==='color'){ctx.lineWidth=.9;ctx.strokeStyle='#1e1f2266';for(let i=0;i<(type==='floor'?10:4);i++){let x=rand()*size,y=rand()*size;ctx.beginPath();ctx.moveTo(x,y);for(let j=0;j<6;j++){x+=3+rand()*7;y+=(rand()-.5)*12;ctx.lineTo(x,y);}ctx.stroke();}}
  const texture=new THREE.CanvasTexture(canvas);texture.anisotropy=4;return texture;
}

function makeFlameTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  const glow = ctx.createRadialGradient(32, 58, 2, 32, 58, 30);
  glow.addColorStop(0, '#fff3bdff');
  glow.addColorStop(.28, '#ffc663cc');
  glow.addColorStop(.6, '#d7612a3d');
  glow.addColorStop(1, '#80331e00');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 64, 96);
  const core = ctx.createLinearGradient(0, 28, 0, 76);
  core.addColorStop(0, '#a3381000');
  core.addColorStop(.55, '#f0802adf');
  core.addColorStop(.88, '#ffe6adff');
  core.addColorStop(1, '#b5643f00');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.moveTo(32, 24);
  ctx.bezierCurveTo(40, 45, 50, 54, 38, 72);
  ctx.bezierCurveTo(29, 82, 16, 68, 23, 55);
  ctx.bezierCurveTo(30, 45, 26, 38, 32, 24);
  ctx.fill();
  return new THREE.CanvasTexture(canvas);
}

const flameImage = makeFlameTexture();

function dungeonLamp(group, room) {
  const corridor = corridorSections.has(room.id);
  const x = corridor ? -.9 : -2.95;
  const z = corridor ? -2.85 : -2.95;
  const y = corridor ? 1.97 : room.height > 3.5 ? 2.45 : 1.91;
  const frame = new THREE.Group();
  frame.position.set(x, y, z);
  group.add(frame);
  block(frame, 0, -.16, 0, .28, .065, .24, iron);
  block(frame, 0, .19, 0, .34, .075, .28, iron);
  for (const ox of [-.11, .11]) for (const oz of [-.09, .09]) {
    block(frame, ox, .015, oz, .026, .32, .026, iron);
  }
  const flame = new THREE.Sprite(new THREE.SpriteMaterial({
    map: flameImage, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
  }));
  flame.position.set(x, y + .035, z);
  flame.scale.set(.72, .87, 1);
  group.add(flame);
  return flame;
}

const dustGeometry = new THREE.BufferGeometry();
const dustPosition = new Float32Array(24 * 3);
for (let i = 0; i < 24; i++) {
  dustPosition[i * 3] = Math.sin(i * 42.39) * 2.5;
  dustPosition[i * 3 + 1] = .45 + (i * .569 % 1) * 1.94;
  dustPosition[i * 3 + 2] = Math.cos(i * 31.7) * 2.5;
}
dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPosition, 3));
const dustMaterial = new THREE.PointsMaterial({color: 0xcbb594, size: .013,
  transparent: true, opacity: .24, depthWrite: false});
function roomDust(group) {
  const dust = new THREE.Points(dustGeometry, dustMaterial);
  group.add(dust);
  return dust;
}
