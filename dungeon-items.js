'use strict';

const items = [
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

function updatePotion() {
  $('bagCount').textContent = potions;
  const slots = [];
  for (const item of items) {
    const count = item.amount();
    if (!count || bagCategory !== 'all' && item.category !== bagCategory) continue;
    const slot = document.createElement('button');
    slot.id = 'item-' + item.id;
    slot.className = 'inventory-slot';
    slot.textContent = [item.icon, item.title, item.stack ? '×' + count : '', item.equipped?.() ? '✓' : '']
      .filter(Boolean).join(' ');
    slot.title = item.description + ' · ПКМ — осмотр';
    slot.onclick = item.use || (() => inspectItem(item));
    slot.oncontextmenu = event => {
      event.preventDefault();
      inspectItem(item);
    };
    slots.push(slot);
  }
  if (!slots.length) {
    const empty = document.createElement('p');
    empty.className = 'inventory-empty';
    empty.textContent = 'Здесь пока пусто';
    slots.push(empty);
  }
  $('bagSlots').replaceChildren(...slots);
}
