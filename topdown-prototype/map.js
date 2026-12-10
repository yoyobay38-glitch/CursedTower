'use strict';
// Faithful top-down projection of the current first-floor room graph in floor-one.js.
// 3D X maps to SVG X; 3D Z maps to SVG Y (inverted for a conventional top-down view).
const rooms=[
{name:'Приёмная',x:1.25,z:.5,width:8.5,depth:7,links:[1],id:0,desc:'Начальная приёмная. Здесь начинается маршрут первого этажа.'},
{name:'Тамбур',x:1.25,z:-5.1,width:8.5,depth:4.2,links:[0,2],id:1},
{name:'Коридор темниц',x:-5.25,z:-5.1,width:4.5,depth:4.2,links:[1,3,7,11],id:2},
{name:'Коридор темниц',x:-9.75,z:-5.1,width:4.5,depth:4.2,links:[2,4,8,12],id:3},
{name:'Коридор темниц',x:-14.25,z:-5.1,width:4.5,depth:4.2,links:[3,5,9,13],id:4},
{name:'Коридор темниц',x:-18.75,z:-5.1,width:4.5,depth:4.2,links:[4,6,10,14],id:5},
{name:'Пост охраны',x:-23.25,z:-5.1,width:4.5,depth:4.2,links:[5,15],id:6},
{name:'Камера 1',x:-5.25,z:-10.25,width:4,depth:6.1,links:[2],id:7,npc:true},
{name:'Камера 2',x:-9.75,z:-10.25,width:4,depth:6.1,links:[3],id:8,locked:true},
{name:'Камера 3',x:-14.25,z:-10.25,width:4,depth:6.1,links:[4],id:9,locked:true},
{name:'Камера 4',x:-18.75,z:-10.25,width:4,depth:6.1,links:[5],id:10,locked:true},
{name:'Камера 5',x:-5.25,z:.05,width:4,depth:6.1,links:[2],id:11,chest:true,rat:true},
{name:'Камера 6',x:-9.75,z:.05,width:4,depth:6.1,links:[3],id:12,locked:true},
{name:'Камера 7',x:-14.25,z:.05,width:4,depth:6.1,links:[4],id:13,locked:true},
{name:'Камера 8',x:-18.75,z:.05,width:4,depth:6.1,links:[5],id:14,locked:true},
{name:'Мёртвый стражник',x:-23.25,z:-10.2,width:4.5,depth:6,id:15,links:[6,16],foe:true},
{name:'Лифт',x:-23.25,z:-14.45,width:2.5,depth:2.5,id:16,links:[15],lift:true}
];
const svg=document.getElementById('map'),NS='http://www.w3.org/2000/svg';
const bounds={minX:-26.2,maxX:6.2,minZ:-16.1,maxZ:4.8};
const scale=25,ox=115,oy=38;
function X(v){return ox+(v-bounds.minX)*scale}function Y(v){return oy+(bounds.maxZ-v)*scale}
function el(tag,attrs,parent=svg,text=''){const n=document.createElementNS(NS,tag);Object.entries(attrs||{}).forEach(([k,v])=>n.setAttribute(k,v));if(text)n.textContent=text;parent.appendChild(n);return n}
function center(r){return{x:X(r.x),y:Y(r.z)}}
function draw(){
 // Connectors are drawn first, underneath room shapes.
 const done=new Set();
 rooms.forEach(r=>r.links.forEach(id=>{const key=[r.id,id].sort((a,b)=>a-b).join('-');if(done.has(key))return;done.add(key);const q=rooms[id],a=center(r),b=center(q);el('line',{x1:a.x,y1:a.y,x2:b.x,y2:b.y,class:'link-outline'});el('line',{x1:a.x,y1:a.y,x2:b.x,y2:b.y,class:'link'});}));
 rooms.forEach(r=>{
  const x=X(r.x-r.width/2),y=Y(r.z+r.depth/2),w=r.width*scale,h=r.depth*scale;
  const g=el('g',{'data-id':r.id});
  const rect=el('rect',{x,y,width:w,height:h,rx:4,class:'room'+(r.locked?' locked-room':'')},g);
  el('text',{x:x+w/2,y:y+h/2-3,class:'room-name'},g,r.name);
  el('text',{x:x+w/2,y:y+h/2+12,class:'room-name room-small'},g,r.width+' × '+r.depth+' м');
  if(r.locked)el('text',{x:x+w/2,y:y+17,class:'marker'},g,'🔒');
  if(r.rat)el('text',{x:x+w*.30,y:y+h*.68,class:'marker'},g,'🐀');
  if(r.chest)el('text',{x:x+w*.70,y:y+h*.68,class:'marker'},g,'▣');
  if(r.npc)el('text',{x:x+w/2,y:y+h*.72,class:'marker'},g,'♟');
  if(r.foe)el('text',{x:x+w/2,y:y+h*.72,class:'marker'},g,'☠');
  if(r.lift)el('text',{x:x+w/2,y:y+h*.72,class:'marker'},g,'⇩');
  g.addEventListener('click',()=>selectRoom(r.id));
 });
 // start / exit labels
 const start=rooms[0],end=rooms[16],a=center(start),b=center(end);
 el('text',{x:a.x,y:Y(start.z+start.depth/2)+-12,fill:'#e5c987','font-size':11,'text-anchor':'middle','letter-spacing':2},svg,'СТАРТ');
 el('text',{x:b.x,y:Y(end.z-end.depth/2)+19,fill:'#9cc5a5','font-size':11,'text-anchor':'middle','letter-spacing':2},svg,'ВЫХОД');
 placePlayer(playerRoom);
}
let selected=0,playerRoom=0;
function selectRoom(id){selected=id;const r=rooms[id];document.getElementById('room-name').textContent=r.name;document.getElementById('room-desc').textContent=r.desc|| (r.locked?'Камера заперта. В исходной карте предусмотрен отдельный замок.':r.foe?'Помещение с мёртвым стражником.':r.rat?'Камера с крысой и сундуком.':r.lift?'Лифт — выход с этажа.':r.npc?'Камера с персонажем.':'Участок коридора первого этажа.');document.getElementById('room-width').textContent=r.width+' м';document.getElementById('room-depth').textContent=r.depth+' м';document.getElementById('coords').textContent='Комната '+(id+1)+' / 17';svg.querySelectorAll('.room').forEach(n=>n.classList.remove('selected'));const group=svg.querySelector('[data-id="'+id+'"]');if(group)group.querySelector('rect').classList.add('selected');}
function placePlayer(id){const r=rooms[id],p=center(r);let dot=svg.querySelector('#player-token');if(!dot){dot=el('g',{id:'player-token'});el('circle',{r:10,class:'player-dot'},dot);el('text',{y:-16,class:'player-label'},dot,'ИГРОК')}dot.setAttribute('transform',`translate(${p.x},${p.y})`);}
document.getElementById('move').addEventListener('click',()=>{if(selected!==playerRoom&&!rooms[playerRoom].links.includes(selected)){document.getElementById('room-desc').textContent='Сюда нельзя перейти напрямую: сначала пройдите через соединённое помещение.';return;}playerRoom=selected;placePlayer(playerRoom);});
draw();selectRoom(0);