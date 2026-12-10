'use strict';

// Stand-only viewport. It uses the two actual in-game rigs and calls their
// authored pose functions. The playable page keeps its own scene and camera.
function startGuardianComparisonView(){
 const stage=rooms[15].guardRig;
 const studio=new T.Scene();
 studio.background=new T.Color(0x161b23);
 studio.add(new T.HemisphereLight(0xffe6c6,0x6a7286,1.42));
 for(const [color,strength,x,y,z] of [[0xffebd5,1.45,-2,3,4],[0xbdcfff,.83,2,2,-2]]){
  const light=new T.DirectionalLight(color,strength);
  light.position.set(x,y,z);
  studio.add(light);
 }
 const floor=new T.Mesh(new T.PlaneGeometry(12,12),M(0x242a34,0,1));
 floor.rotation.x=-Math.PI/2;
 floor.position.y=-.018;
 studio.add(floor,enemy.root,stage.model);
 stage.emblem.visible=false;
 const inspection=new T.PerspectiveCamera(39,1,.02,30);
 document.body.replaceChildren(renderer.domElement);
 document.body.style.cssText='margin:0;overflow:hidden';
 renderer.domElement.style.cssText='display:block;width:100%;height:100%;touch-action:none;cursor:grab';
 document.title=guardianView==='original'?'Прежний стражник':'Новый череп и кисти';
 let pointer=null;
 const canvas=renderer.domElement;
 const send=(type,data={})=>parent.postMessage({guardianReview:true,type,...data},'*');
 canvas.addEventListener('pointerdown',event=>{
  pointer=[event.clientX,event.clientY];canvas.setPointerCapture(event.pointerId);
 });
 canvas.addEventListener('pointermove',event=>{
  if(!pointer)return;
  send('orbit',{x:event.clientX-pointer[0],y:event.clientY-pointer[1]});
  pointer=[event.clientX,event.clientY];
 });
 canvas.addEventListener('lostpointercapture',()=>{pointer=null;});
 canvas.addEventListener('wheel',event=>{
  event.preventDefault();send('zoom',{delta:Math.sign(event.deltaY)});
 },{passive:false});
 const state={motion:'stance',focus:'body',time:0,yaw:.13,pitch:.10,zoom:1};
 addEventListener('message',event=>{
  if(event.source!==parent||!event.data?.guardianReview||event.data.type!=='render')return;
  Object.assign(state,event.data.state);draw();
 });
 const points={head, right:right.elbow, left:left.elbow};
 const target=new T.Vector3(),offset=new T.Vector3();
 function draw(){
  const {motion,focus,time,yaw,pitch,zoom}=state;
  const waking=motion==='wake';
  enemy.root.visible=!waking;stage.model.visible=waking;
  if(waking){
   let seconds=time;
   const phases=guardPhases.map(([,duration])=>{
    const u=cl(seconds/duration,0,1);seconds-=duration;return u;
   });
   poseGuard(stage,guardEase(phases[1]),guardEase(phases[2]),guardEase(phases[3]),phases[4],guardEase(phases[5]));
   stage.model.position.set(0,0,0);
  }else{
   enemyClock=motion==='attack'?time:0;
   if(motion==='parry'){
    guardStagger=Math.max(0,guardStaggerDuration-time);guardStaggerFrom=-CFG.enemyDist;
    tickGuardStagger(0);
   }else drawKnight(0,0,0,false);
   torso.rotation.set(knightLean,knightTurn,0);
   enemy.root.position.set(0,0,0);
  }
  studio.updateMatrixWorld(true);
  let distance=3.30;
  if(focus==='body')target.set(0,waking?1.00:1.04,0);
  else{
   const node=waking?stage.clones.get(points[focus]):points[focus];
   if(focus==='head'){node.localToWorld(target.set(0,.022,.025));distance=.82;}
   else{node.localToWorld(target.set(0,-.309,.01));distance=.58;}
  }
  const aspect=innerWidth/innerHeight;
  inspection.aspect=aspect;
  inspection.updateProjectionMatrix();
  distance*=zoom*Math.max(1,.75/aspect);
  offset.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch));
  inspection.position.copy(target).addScaledVector(offset,distance);
  inspection.lookAt(target);
  renderer.render(studio,inspection);
  document.body.dataset.pose=`${motion}:${focus}:${time}`;
 }
 addEventListener('resize',draw);
 draw();send('ready',{duration:guardPhases.reduce((sum,[,duration])=>sum+duration,0),parry:guardStaggerDuration});
}
