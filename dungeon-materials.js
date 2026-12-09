'use strict';

const dungeonMaps = new Map();

function makeDungeonMap(kind) {
  const [type, channel='color'] = kind.split('-');
  if (!dungeonMaps.has(type)) dungeonMaps.set(type, bakeDungeonSurface(type));
  return dungeonMaps.get(type)[channel];
}

function bakeDungeonSurface(type) {
  const size=256,mask=size-1;
  let seed=[...type].reduce((n,c)=>Math.imul(n,33)+c.charCodeAt(0),482357)>>>0;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const grids=[4,8,16,32,64].map(n=>Float32Array.from({length:n*n},rand));
  const sand=Float32Array.from({length:size*size},rand);
  const tones=Float32Array.from({length:16},rand);
  const edge=Float32Array.from({length:16},(_,i)=>(i%4-.04+(rand()-.5)*.45)/4);
  const fraction=x=>x-Math.floor(x);
  const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);};
  function value(level,u,v) {
    const grid=grids[level],n=4<<level,b=n-1;
    const x=u*n,y=v*n,i=Math.floor(x),j=Math.floor(y);
    const sx=smooth(x-i),sy=smooth(y-j);
    const a=grid[(j&b)*n+(i&b)],c=grid[((j+1)&b)*n+(i&b)];
    const p=a+(grid[(j&b)*n+((i+1)&b)]-a)*sx;
    const q=c+(grid[((j+1)&b)*n+((i+1)&b)]-c)*sx;
    return p+(q-p)*sy;
  }
  const strata=(u,v)=>.46*value(0,u,v)+.27*value(1,u,v)+.17*value(2,u,v)+.10*value(4,u,v);
  const colorData=new Uint8ClampedArray(size*size*4),height=new Float32Array(size*size),rough=new Uint8ClampedArray(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=x/size,v=y/size,i=y*size+x,p=i*4;
    const n=strata(u,v),mid=value(2,u,v),fine=.6*value(4,u,v)+.4*sand[i];
    let tone,grain,coarse,wear=0,moss=0,tint=[1,1,1];
    if(type==='floor'){
      const warped=fraction(v+(mid-.5)*.017),row=Math.floor(warped*4);
      const shift=(row%2)*.123;
      const t=fraction(u+shift+(n-.5)*.043);
      let nearest=1,slab=0;
      for(let j=0;j<4;j++){
        const d=fraction(t-edge[row*4+j]+.5)-.5;
        if(Math.abs(d)<Math.abs(nearest)){nearest=d;slab=j;}
      }
      const fv=fraction(warped*4);
      const joint=smooth(Math.min(Math.abs(nearest)*4,Math.min(fv,1-fv))/.052);
      const bevel=.45+.55*joint;
      wear=smooth((strata(u+.45,v+.19)-.52)*6);
      tone=(125+(tones[4*row+slab]-.5)*41+(n-.5)*53+(fine-.5)*17)*bevel;
      grain=(.62+(n-.5)*.33+(fine-.5)*.13)*bevel;
      coarse=.96-.12*wear;
      tint=[.96,1,1.05];
    }else if(type==='wood'){
      const warp=value(2,u,v)*1.3;
      const lines=Math.sin(2*Math.PI*(u*49+warp))*.56+Math.sin(2*Math.PI*(u*17+2*n))*.44;
      const cracks=smooth((value(3,u,v*.5)-.64)*5);
      tone=122+(n-.5)*55+lines*19-cracks*26+(fine-.5)*9;
      grain=.55+lines*.15-cracks*.12;coarse=.88+cracks*.1;
      tint=[1.11,.94,.76];
    }else if(type==='iron'){
      wear=smooth((strata(u+.3,v+.12)-.48)*5);
      const rust=smooth((n-.51)*5);
      tone=103+(fine-.5)*30+23*wear-18*rust;
      grain=.52+.19*(mid-.5)-.19*rust;coarse=.77+.19*rust;
      tint=[.88+.52*rust,.94-.16*rust,1-.39*rust];
    }else if(type==='cloth'){
      const rib=Math.sin(x*Math.PI/2)*Math.cos(y*Math.PI/2);
      tone=129+(n-.5)*42+rib*13+(fine-.5)*14;
      grain=.52+rib*.15+(mid-.5)*.13;coarse=.98;
      tint=[1,.94,.86];
    }else{
      const mineral=Math.abs(Math.sin(2*Math.PI*(u*2+v+mid*.28)));
      const pits=smooth((.37-fine)*5);
      const rim=Math.min(u,v,1-u,1-v);
      const chip=smooth((rim+(mid-.5)*.021)/.047);
      const seam=smooth((.08-mineral)*5)*smooth((mid-.48)*5);
      moss=smooth((strata(u+.31,v-.14)-.61)*8);
      tone=(142+(n-.5)*61-15*pits-16*seam+(fine-.5)*17)*(.69+.31*chip);
      grain=(.60+(n-.5)*.29-pits*.14-seam*.16)*(.54+.46*chip);
      coarse=.95-.11*moss;
      tint=[1-.09*moss,1+.05*moss,1.02-.14*moss];
    }
    height[i]=grain;
    for(let c=0;c<3;c++) {colorData[p+c]=tone*tint[c];rough[p+c]=coarse*255;}
    colorData[p+3]=rough[p+3]=255;
  }
  const normals=new Uint8ClampedArray(colorData.length);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const p=(y*size+x)*4;
    const dx=(height[y*size+((x-1)&mask)]-height[y*size+((x+1)&mask)])*1.5;
    const dy=(height[((y+1)&mask)*size+x]-height[((y-1)&mask)*size+x])*1.5;
    const l=127/Math.hypot(dx,dy,1);
    normals[p]=128+dx*l;normals[p+1]=128+dy*l;normals[p+2]=128+l;normals[p+3]=255;
  }
  function texture(pixels,anisotropy=1) {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=size;
    canvas.getContext('2d').putImageData(new ImageData(pixels,size,size),0,0);
    const result=new THREE.CanvasTexture(canvas);
    result.wrapS=result.wrapT=THREE.RepeatWrapping;
    result.anisotropy=anisotropy;
    return result;
  }
  return {color:texture(colorData,4),normal:texture(normals),rough:texture(rough)};
}

function dressDungeonMaterial(material,kind,strength) {
  material.map=makeDungeonMap(kind);
  material.userData.surface={normal:makeDungeonMap(kind+'-normal'),rough:makeDungeonMap(kind+'-rough'),strength};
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
