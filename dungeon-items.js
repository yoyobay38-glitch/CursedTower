'use strict';

const craftedInventory={};let nextBattleDamageMultiplier=1,activeBattleDamageMultiplier=1;
const items = [
 {id:'cheese',title:'Сыр',description:'Кусок сыра, найденный в караульной.',category:'mat',model:'cheese',amount:()=>cheeseCount,stack:true},
 {id:'poison',title:'Яд',description:'Флакон неизвестного яда.',category:'mat',model:'poison',amount:()=>poisonCount,stack:true},
 {id:'poisoned-cheese',title:'Отравленный сыр',description:'Сыр, пропитанный ядом. Опасно есть.',category:'use',model:'poisoned-cheese',amount:()=>poisonedCheeseCount,stack:true},
 {id:'half-left',title:'Левая половина эмблемы',description:'Часть эмблемы лифта',category:'quest',model:'emblem',amount:()=>Number(cellEmblemFound&&!emblemFound&&!emblemInserted)},
 {id:'half-right',title:'Правая половина эмблемы',description:'Часть эмблемы лифта',category:'quest',model:'emblem',amount:()=>Number(guardEmblemFound&&!emblemFound&&!emblemInserted)},
  {id: 'potion', title: 'Зелье лечения', description: '+45 здоровья', category: 'use',
    icon: '🧪', model: 'potion', amount: () => potions, stack: true, use: () => drink()},
  {id: 'corridor-key', title: 'Ключ коридора', description: 'Ключ от решётки приёмной',
    category: 'quest', model: 'key', amount: () => Number(corridorKey)},
  {id: 'lift-emblem', title: 'Эмблема лифта', description: 'Бронзовая эмблема механизма лифта',
    category: 'quest', model: 'emblem', amount: () => Number(emblemFound && !emblemInserted)},
  {id: 'ring', title: 'Старинное кольцо', description: '+10 к максимальной выносливости',
    category: 'gear', model: 'ring', amount: () => Number(ringFound), equipped: () => ringEquipped,
    use: () => {
      ringEquipped = !ringEquipped;
      st.stam = Math.min(st.stam, ringEquipped ? 110 : 100);
      updatePotion();
    }},
  {id: 'wood', title: 'Древесина', description: 'Материал из разбитых бочек и ящиков',
    category: 'mat', model: 'wood', amount: () => resources, stack: true}
];


let inventorySelected=null, inventoryParts=null, inventoryMessage='', inventoryTest=false;
let inventoryTrapMode=false,inventoryTrapCallback=null,inventoryTrapSelected=null;
function openInventoryForTrap(callback){inventoryTrapMode=true;inventoryTrapCallback=callback;inventoryTrapSelected=null;inventoryParts=null;inventoryTest=false;inventoryMessage='Выбери предмет, который положить в мышеловку';const p=$('bagPanel');p.style.display='block';releaseGuard();lastMouseX=null;edgeVelocity=0;updatePotion();}
function consumeInventoryForTrap(id){if(id==='cheese')cheeseCount--;else if(id==='poison')poisonCount--;else if(id==='poisoned-cheese')poisonedCheeseCount--;else if(id==='potion')potions--;else if(id==='wood')resources--;else if(id==='corridor-key')corridorKey=false;else if(id==='ring'){ringFound=false;ringEquipped=false;}else if(id==='half-left')cellEmblemFound=false;else if(id==='half-right')guardEmblemFound=false;else if(craftedInventory[id])craftedInventory[id]--;}

const inventoryRecipes=[
 {parts:['cheese','poison'],result:'poisoned-cheese',apply:()=>{cheeseCount--;poisonCount--;poisonedCheeseCount++;}},
 {parts:['half-left','half-right'],result:'lift-emblem',apply:()=>{emblemFound=true;}},
 {parts:['potion','poison'],result:'battle-tonic',apply:()=>{potions--;poisonCount--;addCraftedItem('battle-tonic');}},
 {parts:['corridor-key','potion'],result:'spilled-potion',apply:()=>{potions--;corridorKey=false;craftedInventory['spilled-potion']=(craftedInventory['spilled-potion']||0)+1;}}
];
const craftedDefs={
 'battle-tonic':{title:'Боевой настой',description:'Смесь зелья и яда. При использовании увеличивает урон в следующей битве на 50%.',model:'potion',category:'use'},
 'spilled-potion':{title:'Пустой флакон',description:'Зелье пролилось при попытке смешать его с ключом. Эффекта нет.',model:'potion',category:'mat'},
 'mystery-mix':{title:'Странная смесь',description:'Неизвестный результат смешивания двух предметов.',model:'poison',category:'use'}
};
function addCraftedItem(id){const def=craftedDefs[id]||craftedDefs['mystery-mix'];if(!items.some(x=>x.id===id))items.push({id,title:def.title,description:def.description,model:def.model,category:def.category,amount:()=>craftedInventory[id]||0,stack:true});craftedInventory[id]=(craftedInventory[id]||0)+1;}
function useInventoryItem(item){
 if(item.id==='poison'||item.id==='poisoned-cheese'){
  if(item.id==='poison')poisonCount--;else if(item.id==='poisoned-cheese')poisonedCheeseCount--;else craftedInventory[item.id]--;
  updatePotion();say('ТЫ ОТРАВЛЕН',2);damagePlayer(999);return;
 }
 if(item.id==='cheese'){if(st.hp>=100){inventoryMessage='Здоровье уже полное';updatePotion();return;}cheeseCount--;st.hp=Math.min(100,st.hp+18);say('Сыр восстановил немного здоровья',1.8);}
 else if(item.id==='potion'){if(st.hp>=100){inventoryMessage='Здоровье уже полное';updatePotion();return;}potions--;st.hp=100;say('Здоровье полностью восстановлено',1.8);}
 else if(item.id==='ring'){ringEquipped=!ringEquipped;st.stam=Math.min(st.stam,ringEquipped?110:100);}
 else if(item.id==='lift-emblem'||item.id.startsWith('half-')||item.id==='corridor-key'){inventoryMessage='Этот предмет используется в определённом месте';updatePotion();return;}
 else if(item.id==='wood'){inventoryMessage='Древесина пока не имеет способа применения';updatePotion();return;}
 else if(item.id==='battle-tonic'){craftedInventory[item.id]--;nextBattleDamageMultiplier=1.5;inventoryMessage='Следующая битва: урон увеличен на 50%';}else if(item.id==='spilled-potion'){craftedInventory[item.id]--;inventoryMessage='Пустой флакон. Никакого эффекта.';}
 else {inventoryMessage='Использовать этот предмет сейчас нельзя';updatePotion();return;}
 updatePlayerHud(0);updatePotion();
}

function inventoryGrant(id){
 switch(id){case 'cheese':cheeseCount++;break;case 'poison':poisonCount++;break;case 'poisoned-cheese':poisonedCheeseCount++;break;case 'potion':potions++;break;case 'wood':resources++;break;case 'corridor-key':corridorKey=true;break;case 'ring':ringFound=true;break;case 'half-left':case 'half-right':if(emblemInserted){inventoryMessage='Эмблема уже установлена в лифт';updatePotion();return;}if(emblemFound){emblemFound=false;cellEmblemFound=false;guardEmblemFound=false;}if(id==='half-left')cellEmblemFound=true;else guardEmblemFound=true;break;case 'lift-emblem':inventoryMessage='Целую эмблему необходимо собрать вручную';updatePotion();return;}
 inventoryMessage='Предмет добавлен';updatePotion();
}
function inventoryIcon(item){
 const paths={potion:'<path d="M38 18H62V38L77 65Q85 90 50 90Q15 90 23 65L38 38Z" fill="#a32d36" stroke="#e5bda4" stroke-width="3"/><rect x="35" y="9" width="30" height="15" rx="3" fill="#aa8251"/>',key:'<circle cx="30" cy="30" r="17" fill="none" stroke="#d8b36c" stroke-width="10"/><path d="M43 43L80 80M65 65L77 53M75 75L87 63" stroke="#d8b36c" stroke-width="9"/>',ring:'<ellipse cx="50" cy="54" rx="29" ry="32" fill="none" stroke="#cba45e" stroke-width="12"/><path d="M35 24L50 12L65 24L50 39Z" fill="#638575" stroke="#e2c37b" stroke-width="3"/>',wood:'<rect x="20" y="30" width="65" height="40" rx="9" fill="#88623c" stroke="#b99360" stroke-width="3"/><ellipse cx="22" cy="50" rx="13" ry="20" fill="#c2a176" stroke="#694829" stroke-width="4"/><path d="M39 39H76M39 51H76M39 62H76" stroke="#533a24" stroke-width="3"/>',emblem:'<circle cx="50" cy="50" r="40" fill="#99713a" stroke="#e0b66d" stroke-width="3"/><circle cx="50" cy="50" r="28" fill="none" stroke="#51391e" stroke-width="6"/><path d="M50 24L72 50L50 76L28 50Z" fill="#624523" stroke="#d7b16b" stroke-width="2"/>'};
 let p=paths[item.model]||paths.wood;
 if(item.model==='cheese'||item.model==='poisoned-cheese')p='<path d="M10 43L67 15L91 44V78L10 86Z" fill="#bd862d" stroke="#e6c273" stroke-width="3"/><path d="M10 43L67 15L91 44L10 57Z" fill="#f2ce64"/><g fill="#926324"><ellipse cx="37" cy="64" rx="8" ry="5"/><ellipse cx="73" cy="59" rx="6" ry="8"/><ellipse cx="56" cy="36" rx="8" ry="4"/></g>'+(item.model==='poisoned-cheese'?'<g fill="#73974b"><circle cx="35" cy="44" r="6"/><circle cx="63" cy="52" r="8"/><circle cx="80" cy="72" r="5"/></g>':'');
 if(item.model==='poison')p='<path d="M38 20H62V38L77 65Q85 90 50 90Q15 90 23 65L38 38Z" fill="#527d39" stroke="#b5cf9a" stroke-width="3"/><rect x="35" y="9" width="30" height="15" rx="3" fill="#aa8251"/><path d="M40 58L60 78M60 58L40 78" stroke="#e3d9b9" stroke-width="5"/>';
 if(item.id==='half-left')p='<path d="M62 10 A40 40 0 0 0 62 90 L62 10Z" fill="#99713a" stroke="#e0b66d" stroke-width="3"/><path d="M62 23 A27 27 0 0 0 62 77" fill="none" stroke="#51391e" stroke-width="6"/><path d="M62 25L40 50L62 75Z" fill="#624523" stroke="#d7b16b" stroke-width="2"/>';
 if(item.id==='half-right')p='<path d="M38 10 A40 40 0 0 1 38 90 L38 10Z" fill="#99713a" stroke="#e0b66d" stroke-width="3"/><path d="M38 23 A27 27 0 0 1 38 77" fill="none" stroke="#51391e" stroke-width="6"/><path d="M38 25L60 50L38 75Z" fill="#624523" stroke="#d7b16b" stroke-width="2"/>';
 return '<svg viewBox="0 0 100 100" aria-hidden="true">'+p+'</svg>';
}
function updatePotion(){
 const owned=items.filter(i=>i.amount()>0);
 $('bagCount').textContent=owned.length;
 const panel=$('bagPanel'),grid=$('bagSlots');
 if(!document.getElementById('inventoryDetails'))return;
 if(!owned.some(i=>i.id===inventorySelected)){inventorySelected=owned[0]?.id||null;inventoryParts=null;}
 const current=owned.find(i=>i.id===inventorySelected);
 const visible=owned;
 grid.replaceChildren();
 for(let n=0;n<Math.max(21,visible.length);n++){
 const item=visible[n],b=document.createElement('button');b.className='inventory-slot';
 if(item){b.title=item.title;b.setAttribute('aria-label',item.title);b.innerHTML=inventoryIcon(item)+(item.stack?'<span>×'+item.amount()+'</span>':'')+(item.equipped?.()?'<small>✓</small>':'');if(item.id.startsWith('half-')){const label=document.createElement('small');label.textContent=item.id==='half-left'?'½ Л':'½ П';b.appendChild(label);}b.classList.toggle('selected',item.id===inventorySelected||!!inventoryParts?.includes(item.id));b.onclick=()=>{inventoryMessage='';if(inventoryParts){if(item.id!==inventorySelected){inventoryParts=inventoryParts.includes(item.id)?inventoryParts.filter(x=>x!==item.id):[...inventoryParts,item.id];}}else inventorySelected=item.id;updatePotion();};}else b.disabled=true;
 grid.appendChild(b);
 }
 $('inventoryCapacity').textContent=owned.length+' / 21';
 const d=$('inventoryDetails');d.replaceChildren();
 const button=(label,fn,disabled=false)=>{const b=document.createElement('button');b.textContent=label;b.disabled=disabled;b.onclick=fn;d.appendChild(b);};
 const line=(tag,value)=>{const el=document.createElement(tag);el.textContent=value;d.appendChild(el);};
 if(inventoryTrapMode){line('h2','Мышеловка · приманка');line('p','Выбери предмет из рюкзака.');for(const item of owned){const validBait=['cheese','poisoned-cheese'].includes(item.id);button(item.title+' ×'+item.amount()+(validBait?'':' · не подходит'),()=>{if(!validBait){inventoryMessage='В мышеловку можно положить сыр или отравленный сыр';updatePotion();return;}inventoryTrapSelected=item.id;inventoryMessage='Выбрано: '+item.title;updatePotion();},!validBait);}if(inventoryTrapSelected){const selected=items.find(i=>i.id===inventoryTrapSelected);button('Положить в мышеловку',()=>{const cb=inventoryTrapCallback;const ok=cb?.(inventoryTrapSelected);if(ok){inventoryTrapMode=false;inventoryTrapCallback=null;inventoryTrapSelected=null;$('bagPanel').style.display='none';}updatePotion();},!selected||selected.amount()<1); }button('Отмена',()=>{inventoryTrapMode=false;inventoryTrapCallback=null;inventoryTrapSelected=null;$('bagPanel').style.display='none';updatePotion();});}
 else if(inventoryTest){line('h2','Выдача предметов');for(const i of items.filter(i=>i.id!=='lift-emblem'))button('+ '+i.title,()=>inventoryGrant(i.id));button('Назад',()=>{inventoryTest=false;updatePotion();});}
 else if(current&&inventoryParts){line('h2','Объединение');const tray=document.createElement('div');tray.className='inventory-combine';for(const id of [current.id,...inventoryParts]){const i=items.find(x=>x.id===id),b=document.createElement('button');b.innerHTML=inventoryIcon(i);b.title=i.title;b.disabled=id===current.id;b.onclick=()=>{inventoryParts=inventoryParts.filter(x=>x!==id);updatePotion();};tray.appendChild(b);}d.appendChild(tray);line('p','Выберите дополнительные предметы в рюкзаке.');button('Соединить',()=>{const ids=[current.id,...inventoryParts].sort().join('|');const recipe=inventoryRecipes.find(r=>r.parts.slice().sort().join('|')===ids&&r.parts.every(id=>items.find(i=>i.id===id).amount()>0));if(recipe){recipe.apply();inventorySelected=recipe.result;inventoryParts=null;inventoryMessage='Получено: '+items.find(i=>i.id===recipe.result).title;dungeonSound('pickup');}else{const selectedItems=[current.id,...inventoryParts];const ids=selectedItems.slice().sort().join('|');if(selectedItems.length===2&&selectedItems.every(id=>items.find(i=>i.id===id)?.amount()>0)){selectedItems.forEach(id=>{const it=items.find(i=>i.id===id);if(id==='cheese')cheeseCount--;else if(id==='poison')poisonCount--;else if(id==='potion')potions--;else if(id==='wood')resources--;else if(id==='ring')ringFound=ringEquipped=false;else if(id==='corridor-key')corridorKey=false;else if(id==='poisoned-cheese')poisonedCheeseCount--;else if(craftedInventory[id])craftedInventory[id]--;});addCraftedItem('mystery-mix');inventorySelected='mystery-mix';inventoryParts=null;inventoryMessage='Получилась странная смесь';}else inventoryMessage='Эти предметы нельзя объединить';}updatePotion();},!inventoryParts.length);button('Отменить',()=>{inventoryParts=null;inventoryMessage='';updatePotion();});}
 else if(current){const art=document.createElement('div');art.className='inventory-art';art.innerHTML=inventoryIcon(current);d.appendChild(art);line('h2',current.title);line('p',current.description);line('p','Количество: '+current.amount());button(current.id==='ring'&&current.equipped?.()?'Снять':'Использовать',()=>useInventoryItem(current),false);button('Объединить',()=>{inventoryParts=[];inventoryMessage='';updatePotion();});button('Выбросить',()=>{if(current.id==='potion')potions--;else if(current.id==='wood')resources--;else if(current.id==='cheese')cheeseCount--;else if(current.id==='poison')poisonCount--;else if(current.id==='ring'){ringFound=ringEquipped=false;st.stam=Math.min(st.stam,100);}updatePotion();},current.category==='quest');}
 else line('p','Рюкзак пуст');
 if(current&&!inventoryParts&&!inventoryTest&&!inventoryTrapMode){const actions=document.createElement('div');actions.className='inventory-actions';for(const b of [...d.querySelectorAll(':scope > button')])actions.appendChild(b);d.appendChild(actions);}if(inventoryMessage)line('p',inventoryMessage);
}
