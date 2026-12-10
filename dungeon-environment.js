'use strict';

const envStone = new THREE.Color();
const envelope = {pos: [], uv: [], rgb: [], indices: []};
const vaultMortar = new THREE.MeshStandardMaterial({color:0x393e40,roughness:1,side:THREE.DoubleSide});
let vaultStone, archStone, envCloth, envBone, envLeather, envParchment, envInk;

function prepareEnvironmentMaterials(){
  vaultStone=wallMat.clone();
  vaultStone.userData.surface=wallMat.userData.surface;
  vaultStone.color.setHex(0xa6a49a);
  vaultStone.side=THREE.DoubleSide;
  vaultStone.vertexColors=true;
  archStone=vaultStone.clone();
  archStone.userData.surface=wallMat.userData.surface;
  archStone.color.setHex(0xb2a58b);
  envCloth=M(0x65564b,0,1);
  envBone=M(0x8e816b,0,1);
  envLeather=M(0x36291e,0,.94);
  envParchment=M(0xc5ac78,0,1);
  envInk=M(0x3e3022,0,1);
  dressDungeonMaterial(envCloth,'cloth',.22);
  return [vaultStone,archStone,envCloth];
}

function environmentRandom(n){
  const k=Math.imul(n+3277,2654435761);
  return ((k^(k>>>13))>>>0)/4294967296;
}

function ageMasonry(mesh,seed){
  const value=environmentRandom(seed),oxide=environmentRandom(seed+373);
  mesh.userData.tint=new THREE.Color().setRGB(.76+.25*value+.035*oxide,.77+.28*value,.78+.25*value-.06*oxide);
  return mesh;
}

function buildDungeonFloor(group,roomData){
  const geo=new THREE.PlaneGeometry(8,8);
  const channel=geo.attributes.uv;
  const u=environmentRandom(roomData.id+69),v=environmentRandom(roomData.id+917);
  for(let i=0;i<channel.count;i++){
    channel.setXY(i,u+channel.getX(i)*roomData.width/4.7,v+channel.getY(i)*roomData.depth/4.7);
  }
  const floor=part(geo,floorMat,0,-.001,0,group);
  floor.rotation.x=-Math.PI/2;
}

function newMasonryBuffer(){
  envelope.pos.length=envelope.uv.length=envelope.rgb.length=envelope.indices.length=0;
}

function buildMasonryMesh(parent,material){
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(envelope.pos,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(envelope.uv,2));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(envelope.rgb,3));
  geo.setIndex(envelope.indices);
  geo.computeVertexNormals();
  const mesh=new THREE.Mesh(geo,material);
  parent.add(mesh);
  return mesh;
}

function vaultStrip(alongX,start,end,a,b,across,spring,rise,color,slices){
  const i=envelope.pos.length/3;
  for(let column=0;column<=slices;column++){
    const u=column/slices,rad=a+(b-a)*u;
    const cross=Math.cos(rad)*across,y=spring+Math.sin(rad)*rise;
    for(const z of [start,end]){
      if(alongX)envelope.pos.push(z,y,cross);
      else envelope.pos.push(cross,y,z);
      envelope.uv.push(u,z===start?0:1);
      envelope.rgb.push(color.r,color.g,color.b);
    }
    if(column){
      const k=i+2*column;
      envelope.indices.push(k-2,k-1,k,k,k-1,k+1);
    }
  }
}

function vaultRibSides(alongX,z,a,b,spring,rise,color){
  const first=envelope.pos.length/3,segments=3;
  for(let i=0;i<=segments;i++){
    const u=i/segments,angle=a+(b-a)*u,c=Math.cos(angle),v=Math.sin(angle);
    for(const verge of [z-.18,z+.18]){
      const inner=3.91*c,outer=4.03*c;
      const base=spring-.13+v*(rise-.014),top=spring+.025+v*(rise+.016);
      if(alongX)envelope.pos.push(verge,base,inner,verge,top,outer);
      else envelope.pos.push(inner,base,verge,outer,top,verge);
      envelope.uv.push(u,0,u,1);
      envelope.rgb.push(color.r,color.g,color.b,color.r,color.g,color.b);
    }
    if(i){
      const k=first+i*4;
      envelope.indices.push(k-4,k-3,k,k,k-3,k+1,k-2,k+2,k-1,k-1,k+2,k+3);
    }
  }
}

function buildDungeonVault(group,roomData){
  if(roomData.id===16){
    block(group,0,roomData.height+.10,0,8,.20,8,wood);
    for(const z of [-3.1,-.8,1.4,3.8])block(group,0,2.77,z,8,.19,.28,iron);
    return;
  }
  const alongX=corridorSections.has(roomData.id)||roomData.id===6;
  const spring=roomData.foe?2.65:roomData.id===0?2.28:2.29;
  const rise=roomData.height-spring-.047;
  const belt=roomData.foe?[-3.13,.30,3.22]:alongX?[-3.72,1.42]:[-3.62,3.62];
  // Continuous mortar closes the small joints behind the dressed voussoirs.
  newMasonryBuffer();
  envStone.setRGB(1,1,1);
  vaultStrip(alongX,-4.01,4.01,0,Math.PI,4.02,spring+.035,rise,envStone,36);
  buildMasonryMesh(group,vaultMortar);
  newMasonryBuffer();
  const rows=roomData.foe||roomData.id===0?8:6;
  for(let row=0;row<rows;row++){
    const start=-4+8*row/rows,end=-4+8*(row+1)/rows;
    const count=11;
    for(let i=0;i<count+(row%2);i++){
      const a=Math.max(0,(i-(row%2)*.5)*Math.PI/count),b=Math.min(Math.PI,(i+1-(row%2)*.5)*Math.PI/count);
      const n=environmentRandom(397*roomData.id+row*23+i*7);
      const grit=.72+n*.25;
      envStone.setRGB(grit,grit*.98,grit*(1.015-n*.045));
      vaultStrip(alongX,start+.016,end-.016,a+.006,b-.006,3.98,spring+.017*n,rise-.023*n,envStone,2);
    }
  }
  for(const z of belt)for(let i=0;i<13;i++){
    const a=i*Math.PI/13+.006,b=(i+1)*Math.PI/13-.006;
    const tone=.62+environmentRandom(i*33+roomData.id)*.28;
    envStone.setRGB(tone,tone*.96,tone*.86);
    vaultStrip(alongX,z-.18,z+.18,a,b,3.91,spring-.13,rise-.014,envStone,3);
    vaultRibSides(alongX,z,a,b,spring,rise,envStone);
  }
  buildMasonryMesh(group,vaultStone);
}

function dressPassage(wall,span,opening,roomData,neighbor){
  const cellDoor=cellIds.has(roomData.id)||cellIds.has(neighbor?.id);
  const half=span*.5+.035;
  const width=cellDoor?.26:.32;
  const rise=Math.min(.46,Math.max(.18,roomData.height-opening-.09));
  // The decoration begins beside and above the original aperture.
  for(const sign of [-1,1]){
    for(let k=0;k<4;k++){
      const h=(opening-.11)/4;
      const stone=block(wall,sign*(half+width*.57),.11+(k+.5)*h,.223,
        width*(.93+environmentRandom(k*17+roomData.id)*.14),h-.022,.33,wallMat);
      ageMasonry(stone,193+roomData.id*37+k*17+sign);
    }
    block(wall,sign*(half+width*.56),.10,.23,width*1.35,.20,.40,edgeMat);
    block(wall,sign*(half+width*.55),opening+.035,.24,width*1.25,.13,.43,edgeMat);
  }
  newMasonryBuffer();
  const samples=cellDoor?7:9;
  for(let i=0;i<samples;i++){
    const a=Math.PI*i/samples+.008,b=Math.PI*(i+1)/samples-.008;
    const value=.70+environmentRandom(i*7+roomData.id*43)*.27;
    envStone.setRGB(value,value*.98,value*.91);
    const offset=envelope.pos.length/3;
    for(let j=0;j<=2;j++){
      const u=j/2,t=a+(b-a)*u;
      const x=Math.cos(t),y=Math.sin(t);
      envelope.pos.push(x*half,opening+.04+y*rise,.41,x*(half+width),opening+.04+y*(rise+width*.66),.41,
        x*half,opening+.04+y*rise,.042);
      envelope.uv.push(u,0,u,1,u,1);
      for(let k=0;k<3;k++)envelope.rgb.push(envStone.r,envStone.g,envStone.b);
      if(j){
        const p=offset+j*3;
        envelope.indices.push(p-3,p-2,p,p,p-2,p+1,p-3,p,p-1,p-1,p,p+2);
      }
    }
  }
  buildMasonryMesh(wall,archStone);
}

function dressButtress(group,x,z,height){
  block(group,x,height*.51,z,.44,height*.90,.44,wallMat);
  for(const y of [.13,.30,height*.91,height*.98]){
    block(group,x,y,z,.61,.16,.60,edgeMat);
  }
  for(let y=.62;y<height*.84;y+=.53){
    ageMasonry(block(group,x,y,z,.48,.54,.48,wallMat),Math.round(22*x+31*z+y*103));
  }
}

function dungeonFurnitureRoot(roomData,x,y,z){
  const root=new THREE.Group();
  root.position.set(x,y,z);
  root.scale.set(8/roomData.width,1,8/roomData.depth);
  roomData.group.add(root);
  return root;
}

const dutyEntry='Заключённые снова жалуются на шум из нижних этажей. Начальник отправил троих проверить источник. Прошло шесть часов. Никто не вернулся.';

function dressReception(roomData){
  // All furniture coordinates and dimensions below are in metres.
  const root=(x,y,z)=>dungeonFurnitureRoot(roomData,x*8/roomData.width,y,z*8/roomData.depth);
  const desk=root(2.10,.97,.35);
  block(desk,0,-.07,0,.85,.14,3.60,wood);
  for(const x of [-.32,.32])for(const z of [-1.62,1.62])block(desk,x,-.52,z,.10,.90,.10,wood);
  for(let i=0;i<4;i++){
    const sheet=block(desk,-.32+Math.sin(i*1.49)*.16,.007+i*.009,(i%3)*.10-.09,.16,.010,.20,envParchment);
    sheet.rotation.y=i*.72-.29;
  }
  const journal=new THREE.Group();
  journal.position.set(.13,.035,.01);journal.rotation.y=-.14;desk.add(journal);
  block(journal,0,-.006,0,.30,.043,.202,envLeather);
  for(const [x,a] of [[-.075,-.035],[.075,.035]]){
    const sheet=new THREE.Group();sheet.position.x=x;sheet.rotation.z=a;journal.add(sheet);
    block(sheet,0,.022,0,.144,.024,.193,envParchment);
    for(let k=0;k<6;k++)block(sheet,.008,.036,-.064+k*.022,.095-(k%3)*.013,.002,.003,envInk);
  }
  block(journal,0,.038,.039,.013,.004,.119,envInk);
  interactables.push({obj:journal,room:roomData.id,label:'Читать журнал дежурного',
    action:()=>showDialogue('Журнал дежурного',dutyEntry,'Закрыть')});
  block(desk,.39,.029,.17,.10,.060,.090,envInk);

  const chair=root(3.18,0,.35);
  block(chair,0,.48,0,.60,.09,.55,wood);
  for(const x of [-.23,.23])for(const z of [-.20,.20])block(chair,x,.22,z,.07,.44,.07,wood);
  for(const z of [-.22,.22])block(chair,.25,.77,z,.07,.57,.07,wood);
  block(chair,.25,1.01,0,.08,.12,.55,wood);
  const rack=root(-3.96,0,-2.35);
  for(const z of [-.74,.74])block(rack,0,.95,z,.12,1.90,.12,wood);
  for(const y of [.28,1.35])block(rack,0,y,0,.28,.12,1.60,wood);
  for(let k=0;k<4;k++){
    const z=-.57+k*.38;
    block(rack,.12,.92,z,.035,1.55,.035,wood);
    block(rack,.12,1.81,z,.055,.30,.09,iron);
  }
  for(const z of [-1.55,1.95]){
    const shelf=root(4.06,1.65,z);
    for(const y of [0,.55]){
      block(shelf,0,y,0,.30,.09,1.60,wood);
      for(let k=0;k<7;k++)block(shelf,0,y+.16,-.65+k*.21,.23,.23+(k%3)*.035,.13,envLeather);
      for(let k=0;k<3;k++)block(shelf,-.04,y+.08+k*.018,.60,.22,.015,.20,envParchment);
    }
  }
  for(const x of [1.55,2.42]){
    const barrel=root(x,0,-2.94);
    part(new THREE.CylinderGeometry(.375,.34,.95,16),wood,0,.475,0,barrel);
    for(const y of [.16,.78])part(new THREE.CylinderGeometry(.38,.38,.065,16),iron,0,y,0,barrel);
    interactables.push({obj:barrel,room:roomData.id,label:'Разбить бочку',action:()=>breakProp(barrel)});
  }
  const food=root(1.99,1.40,-3.27);
  for(const y of [0,.55]){
    block(food,0,y,0,1.80,.10,.40,wood);
    for(let k=0;k<5;k++){const loaf=part(new THREE.SphereGeometry(.13,9,7),envParchment,-.65+k*.32,y+.15,0,food);loaf.scale.set(1.25,.65,.85);}
  }
  for(const [x,z,w,h] of [[3.48,-3.15,1.40,2.10],[-3.18,3.15,1.60,1.90]]){
    const cabinet=root(x,0,z);
    block(cabinet,0,h/2,0,w,h,.60,wood);
    block(cabinet,0,h+.04,0,w+.08,.08,.64,wood);
    for(const side of [-1,1]){
      block(cabinet,side*w*.25,h*.50,z<0?.31:-.31,w*.46,h*.85,.05,wood);
      part(new THREE.SphereGeometry(.035,8,6),iron,side*.08,h*.50,z<0?.36:-.36,cabinet);
    }
  }
  // A solid stone hearth with a deep soot-dark firebox; all dimensions are metres.
  const hearth=root(-3.58,0,0);
  hearth.rotation.y=Math.PI/2;
  const soot=M(0x171513,0,1),stone=M(0x77746b,0,1),stoneLight=M(0x918777,0,1);
  block(hearth,0,.10,0,2.50,.20,.92,stone);
  block(hearth,0,.95,-.30,1.72,1.70,.18,soot);
  for(const x of [-.99,.99]){
    block(hearth,x,.91,.05,.38,1.70,.82,stone);
    for(let k=0;k<4;k++)block(hearth,x,.30+k*.34,.40,.42,.25,.12,stoneLight);
  }
  // Individually placed voussoirs form a visible arch around the opening.
  for(let k=0;k<11;k++){
    const angle=Math.PI*(k+.5)/11;
    const blockStone=block(hearth,.79*Math.cos(angle),1.18+.68*Math.sin(angle),.05,.25,.30,.82,k%3?stone:stoneLight);
    blockStone.rotation.z=angle-Math.PI/2;
  }
  block(hearth,0,1.91,.02,2.55,.20,1.02,stoneLight);
  block(hearth,0,2.06,-.12,2.20,.12,.76,stone);
  for(let k=0;k<3;k++)block(hearth,0,2.22+k*.22,-.20,1.85-k*.14,.22,.62,stone);

  const ash=block(hearth,0,.22,.31,1.08,.055,.34,soot);
  ash.castShadow=false;
  for(let k=0;k<4;k++){
    const log=part(new THREE.CylinderGeometry(.065,.078,.64,9),wood,-.24+k*.16,.31+(k%2)*.08,.31,hearth);
    log.rotation.set(Math.PI/2,.12,k*.62);
  }
  const fire=new THREE.Group();hearth.add(fire);fire.position.set(0,.27,.39);fire.visible=false;
  const outerFire=new THREE.MeshBasicMaterial({color:0xe66b24,transparent:true,opacity:.94,depthWrite:false,side:THREE.DoubleSide});
  const midFire=new THREE.MeshBasicMaterial({color:0xffa33b,transparent:true,opacity:.97,depthWrite:false,side:THREE.DoubleSide});
  const innerFire=new THREE.MeshBasicMaterial({color:0xffe19a,transparent:true,opacity:.95,depthWrite:false,side:THREE.DoubleSide});
  const tongues=[];
  for(let k=0;k<5;k++){
    const flame=new THREE.Mesh(new THREE.ConeGeometry(.12+(k%2)*.035,.52+(k%3)*.10,7),k%2?midFire:outerFire);
    flame.position.set((k-2)*.16,.27+(k%2)*.06,(k%2)*.035);
    flame.rotation.z=(k-2)*-.10;fire.add(flame);tongues.push(flame);
  }
  const core=new THREE.Mesh(new THREE.ConeGeometry(.105,.43,7),innerFire);
  core.position.set(0,.24,.055);fire.add(core);
  const light=new THREE.PointLight(0xff8a36,0,6.2,2);
  light.position.set(0,.76,.78);hearth.add(light);
  roomData.hearth=hearth;roomData.hearthFire=fire;roomData.hearthLight=light;roomData.hearthTongues=tongues;
  const target={obj:hearth,room:roomData.id,label:'Разжечь камин',action:()=>igniteHearth(roomData)};
  roomData.hearthTarget=target;interactables.push(target);
}

function cellCloth(root,x,y,z,w,length,angle){
  const pos=[],uv=[],index=[];
  for(let i=0;i<5;i++){
    const u=i/4;
    for(const side of [0,1]){
      const v=side===1?1-.12*(i%2):0;
      pos.push(w*(u-.5), Math.sin(i*1.6)*.035+v*.025,length*(v-.5));
      uv.push(u,v);
    }
    if(i>0){const j=i*2;index.push(j-2,j-1,j,j,j-1,j+1);}
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(index);geo.computeVertexNormals();
  const rag=part(geo,envCloth,x,y,z,root);
  rag.rotation.y=angle;
  return rag;
}

function dressLockedCell(roomData){
  const direction=roomData.id<11?-1:1;
  const root=dungeonFurnitureRoot(roomData,0,0,direction*2.15);
  root.rotation.y=direction<0?0:Math.PI;
  const i=[8,9,10,12,13,14].indexOf(roomData.id);
  if(i===0){
    // Torn bedding draped across the remaining intact corner.
    cellCloth(root,.42,.040,.43,.72,.56,.48);
    for(let k=0;k<6;k++){
      const board=block(root,-.37+(k%4)*.14,.046,.16+(k%3)*.10,.046,.09,.31-k*.034,wood);
      board.rotation.set(.10,.53*k,.21);
    }
  }else if(i===1){
    const lines=[
      [[-.51,.74],[-.40,1.05],[-.09,1.17],[.15,1.01],[.05,.80],[-.22,.72],[-.51,.74]],
      [[-.40,1.05],[.05,.80],[-.09,1.17],[-.22,.72],[.15,1.01],[-.40,1.05]]
    ];
    const glyphs=[];
    for(const points of lines)for(let k=1;k<points.length;k++){
      glyphs.push(...points[k-1],-.62,...points[k],-.62);
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(glyphs,3));
    root.add(new THREE.LineSegments(geo,new THREE.LineBasicMaterial({color:0xa7a291,transparent:true,opacity:.85})));
    for(let k=0;k<7;k++){
      const cut=block(root,-.66+k*.137,1.42+Math.sin(k*2)*.07,-.63,.019,.14,.012,envInk);
      cut.rotation.z=.14+k*.023;
    }
  }else if(i===2){
    // Hollow bucket and a loose iron strap under scraped masonry.
    for(let k=0;k<12;k++){
      const a=k*Math.PI/6;
      if(k>7&&k<11)continue;
      const stave=block(root,-.24+Math.sin(a)*.16,.124,.25+Math.cos(a)*.16,.081,.235-jitter(k)*.073,.04,wood);
      stave.rotation.y=a;
    }
    const strap=block(root,-.65,.050,.30,.16,.017,.26,iron);
    strap.rotation.y=.73;
    for(let k=0;k<4;k++){
      const scar=block(root,-.17+k*.145,.44+k*.056,-.755,.025,.52,.014,envInk);
      scar.rotation.z=-.48;
    }
  }else if(i===3){
    const shackle=new THREE.TorusGeometry(.093,.016,5,10,Math.PI*1.70);
    for(let k=0;k<8;k++){
      const link=part(shackle,iron,.24+Math.cos(k*.9)*.077,.026+.007*(k%2),.49-k*.081,root);
      link.rotation.set(Math.PI/2,k%2*.71,k*.89);
    }
    block(root,.53,.42,-.75,.12,.17,.075,iron);
    for(let k=0;k<4;k++)block(root,.53,.33-k*.072,-.714,.039,.08,.037,iron);
  }else if(i===4){
    const bone=new THREE.CylinderGeometry(.026,.034,.29,5);
    for(let k=0;k<7;k++){
      const fragment=part(bone,envBone,-.25+Math.sin(k*3)*.28,.041,.44+Math.cos(k*2)*.26,root);
      fragment.rotation.set(Math.PI/2,k*.29,k*.74);
    }
    const cranium=part(new THREE.IcosahedronGeometry(.11,1),envBone,-.18,.088,.44,root);
    cranium.scale.set(.83,1,.91);
    block(root,-.19,.079,.52,.166,.031,.034,envInk);
  }else{
    block(root,-.39,.175,-.065,.53,.33,.32,wood);
    block(root,-.39,.37,-.065,.47,.050,.33,edgeMat);
    block(root,-.49,.405,.00,.16,.041,.14,envLeather).rotation.y=-.23;
    block(root,-.22,.402,-.07,.08,.043,.09,envParchment);
    cellCloth(root,.42,.035,.16,.55,.72,-.27);
  }
  root.userData.cellTheme=i;
}

function jitter(i){return environmentRandom(i*17+159);}

function dressCorridor(roomData){
  const g=roomData.group;
  if(corridorSections.has(roomData.id)){
    for(const x of [-3.76,3.76])for(const z of [-3.56,3.56])dressButtress(g,x,z,2.38);
    if(roomData.id===2||roomData.id===4){
      const grating=new THREE.Group();
      grating.position.set(1.63,.011,-2.61);g.add(grating);
      for(const z of [-.24,.24])block(grating,0,0,z,2.05,.027,.063,iron);
      for(let i=0;i<13;i++)block(grating,-.94+i*.145,0,0,.048,.048,.45,iron);
    }
    if(roomData.id>2){
      const pile=dungeonFurnitureRoot(roomData,2.07,0,3.32);
      for(let i=0;i<roomData.id-1;i++){
        const slat=block(pile,-.20+i*.08,.03+i*.01,-.16+Math.sin(i*9)*.17,.052,.044,.32,wood);
        slat.rotation.y=i*1.44;
      }
    }
  }else if(roomData.id===6){
    for(const z of [-3.48,3.55])dressButtress(g,-3.56,z,2.37);
    const saddle=dungeonFurnitureRoot(roomData,-2.54,0,1.54);
    block(saddle,0,.52,0,.47,.10,.45,wood);
    for(const x of [-.16,.16])block(saddle,x,.245,0,.087,.49,.35,wood);
    cellCloth(saddle,0,.58,-.06,.38,.42,.09);
  }
}

const cellTint=new THREE.Color(0x97a8b8);
const lanternTones=[0xe8a96a,0xe9aa6b,0xf0af6b,0xe5ae79,0xd18d59,0xae835c,0xcc9867];
function dressDungeonLighting(roomData){
  if(roomData.foe||roomData.rat||roomData.npc)return;
  const lamp=roomData.lamp;
  if(roomData.locked){
    lamp.color.copy(cellTint);
    lamp.distance=4.8;
    lamp.position.set(-1.06,1.22,roomData.id<11?-2.65:2.55);
    roomData.lightStrength=roomData.id===9?1.60:1.35;
    return;
  }
  lamp.color.setHex(lanternTones[roomData.id]??0xe5a46d);
  lamp.distance=roomData.id===0?8.2:7.3;
  const levels=[2.5,2.16,1.8,1.49,1.30,1.08,1.46];
  roomData.lightStrength=levels[roomData.id]??1.89;
}
