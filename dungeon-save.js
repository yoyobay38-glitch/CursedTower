'use strict';

const DUNGEON_SAVE_KEY = 'the-cursed-tower-save-v1';

function readDungeonSave(){
  try{
    const raw=localStorage.getItem(DUNGEON_SAVE_KEY);
    if(!raw)return null;
    const data=JSON.parse(raw);
    return data&&data.version===1?data:null;
  }catch(error){
    console.warn('Не удалось прочитать сохранение',error);
    return null;
  }
}

function saveGameAtHearth(roomData){
  if(!roomData||!exploring||travel||ratBattle||guardAwakening||room!==roomData.id){
    say('Сейчас нельзя сохранить игру',1.8);
    return false;
  }
  roomData.hearthLit=true;
  if(roomData.hearthFire)roomData.hearthFire.visible=true;
  if(roomData.hearthLight)roomData.hearthLight.intensity=2.0;
  if(roomData.hearthTarget)roomData.hearthTarget.label='Сохраниться у камина';
  const data={
    version:1,
    savedAt:Date.now(),
    room,heading,
    hp:st.hp,stam:st.stam,
    potions,looted,
    visited:[...visited],
    cleared:[...cleared],
    flags:{
      corridorKey,secretHits,ringFound,ringEquipped,resources,cheeseCount,poisonCount,poisonedCheeseCount,cheeseLooted,poisonLooted,ratPoisonedDead,ratBaitPlaced,ratBaitTimer,ratBaitRoom,
      prisonerMet,cellEmblemFound,guardEmblemFound,emblemFound,
      emblemInserted,emblemSolved,emblemAngle,collapseOpen
    },
    gates:gates.map(g=>({i:g.i,j:g.j,open:!!g.open})),
    hearths:rooms.map(r=>({id:r.id,lit:!!r.hearthLit}))
  };
  try{
    localStorage.setItem(DUNGEON_SAVE_KEY,JSON.stringify(data));
    const button=document.getElementById('continueSave');
    if(button)button.style.display='block';
    say('Игра сохранена',2);
    return true;
  }catch(error){
    console.error('Не удалось сохранить игру',error);
    say('Ошибка сохранения',2);
    return false;
  }
}

function restoreDungeonSave(respawn=false){
  const data=readDungeonSave();
  if(!data)return false;
  try{
    room=Number.isInteger(data.room)&&rooms[data.room]?data.room:0;
    heading=Number.isFinite(data.heading)?data.heading:0;
    travel=null;exploring=false;ratBattle=null;guardAwakening=null;descending=0;
    st.started=false;st.trk=null;st.buffer=0;st.freeze=0;st.lunge=0;st.kick.x=st.kick.y=st.kick.vx=st.kick.vy=0;
    guarding=guardHeld=false;finisher=null;gesture=null;enemy.dead=0;enemy.hp=100;enemy.flash=0;enemy.fl=0;enemyClock=0;guardStagger=0;finalSlow=0;finishUsed=false;
    if(typeof restoreParts==='function')restoreParts();
    st.hp=respawn?100:Math.max(1,Math.min(100,Number(data.hp)||100));
    st.stam=respawn?100:Math.max(0,Math.min(110,Number(data.stam)||100));
    potions=Math.max(0,Number(data.potions)||0);
    looted=!!data.looted;
    visited.clear();for(const id of data.visited||[])if(Number.isInteger(id)&&rooms[id])visited.add(id);
    cleared.clear();for(const id of data.cleared||[])if(Number.isInteger(id)&&rooms[id])cleared.add(id);
    const f=data.flags||{};
    corridorKey=!!f.corridorKey;secretHits=Number(f.secretHits)||0;
    ringFound=!!f.ringFound;ringEquipped=!!f.ringEquipped;resources=Number(f.resources)||0;
    cheeseCount=Math.max(0,Number(f.cheeseCount)||0);poisonCount=Math.max(0,Number(f.poisonCount)||0);poisonedCheeseCount=Math.max(0,Number(f.poisonedCheeseCount)||0);cheeseLooted=!!f.cheeseLooted;poisonLooted=!!f.poisonLooted;ratPoisonedDead=!!f.ratPoisonedDead;ratBaitPlaced=!!f.ratBaitPlaced;ratBaitTimer=Number(f.ratBaitTimer)||0;ratBaitRoom=Number.isInteger(f.ratBaitRoom)?f.ratBaitRoom:-1;const ratSavedRoom=rooms.find(r=>r.rat);if(ratSavedRoom&&ratSavedRoom.ratBait)ratSavedRoom.ratBait.visible=ratBaitPlaced&&!ratPoisonedDead;if(ratPoisonedDead){const rr=rooms.find(r=>r.rat);if(rr){cleared.add(rr.id);rr.ratModel.visible=true;rr.ratModel.position.set(2.83,.13,1.65);rr.ratModel.rotation.set(.15,Math.PI,-1.35,'YXZ');}}if(rooms[15].poisonPickup)rooms[15].poisonPickup.visible=!poisonLooted;
    prisonerMet=!!f.prisonerMet;cellEmblemFound=!!f.cellEmblemFound;
    guardEmblemFound=!!f.guardEmblemFound;emblemFound=!!f.emblemFound;
    emblemInserted=!!f.emblemInserted;emblemSolved=!!f.emblemSolved;
    if(Number.isFinite(f.emblemAngle))emblemAngle=f.emblemAngle;
    collapseOpen=!!f.collapseOpen;
    for(const state of data.gates||[]){
      const gate=gates.find(g=>(g.i===state.i&&g.j===state.j)||(g.i===state.j&&g.j===state.i));
      if(gate){gate.open=!!state.open;gate.lock.visible=!gate.open;gate.hinge.rotation.y=gate.open?gate.swing*Math.PI*.50:0;}
    }
    for(const state of data.hearths||[]){
      const r=rooms[state.id];if(!r)continue;
      r.hearthLit=!!state.lit;
      if(r.hearthFire)r.hearthFire.visible=r.hearthLit;
      if(r.hearthLight)r.hearthLight.intensity=r.hearthLit?2.0:0;
      if(r.hearthTarget&&r.hearthLit)r.hearthTarget.label='Сохраниться у камина';
    }
    if(typeof chestGroup!=='undefined')chestGroup.visible=!looted;
    if(typeof enemy!=='undefined')enemy.root.visible=false;
    if(typeof view!=='undefined')view.visible=false;
    if(typeof finishUI!=='undefined')finishUI.style.display='none';
    document.body.classList.remove('in-combat','rat-cinematic','guard-cinematic','rat-block-prompt');
    $('start').style.display='none';
    enterDungeon();
    updatePotion();
    if(respawn)say('Вы вернулись к последнему костру',2.4);
    else say('Сохранение загружено',1.8);
    return true;
  }catch(error){
    console.error('Не удалось загрузить сохранение',error);
    say('Ошибка загрузки сохранения',2);
    return false;
  }
}

function igniteHearth(roomData){
  const alreadyLit=!!roomData.hearthLit;
  roomData.hearthLit=true;
  if(roomData.hearthFire)roomData.hearthFire.visible=true;
  if(roomData.hearthLight)roomData.hearthLight.intensity=2.0;
  if(roomData.hearthTarget)roomData.hearthTarget.label='Сохраниться у камина';
  if(!alreadyLit)dungeonSound('fire',roomData.hearthLight||roomData.hearth);
  saveGameAtHearth(roomData);
}

document.addEventListener('DOMContentLoaded',()=>{
  const button=document.getElementById('continueSave');
  if(button){
    button.style.display=readDungeonSave()?'block':'none';
    button.addEventListener('click',()=>restoreDungeonSave(false));
  }
});
