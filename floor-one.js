/* Fixed first-floor layout. Coordinates and room footprints are in metres. */
'use strict';
const rooms = [
  {name: 'Приёмная', x: 1.25, z: .5, links: [1], id: 0, depth: 7, height: 3.2, width: 8.5},
  {name: 'Тамбур', x: 1.25, z: -5.1, links: [0, 2], id: 1, depth: 4.2, height: 2.85, width: 8.5},
  {name: 'Коридор темниц', x: -5.25, z: -5.1, links: [1, 3, 7, 11], id: 2, depth: 4.2, height: 2.85, width: 4.5},
  {name: 'Коридор темниц', x: -9.75, z: -5.1, links: [2, 4, 8, 12], id: 3, depth: 4.2, height: 2.85, width: 4.5},
  {name: 'Коридор темниц', x: -14.25, z: -5.1, links: [3, 5, 9, 13], id: 4, depth: 4.2, height: 2.85, width: 4.5},
  {name: 'Коридор темниц', x: -18.75, z: -5.1, links: [4, 6, 10, 14], id: 5, depth: 4.2, height: 2.85, width: 4.5},
  {name: 'Пост охраны', x: -23.25, z: -5.1, links: [5, 15], id: 6, depth: 4.2, height: 2.85, width: 4.5},
  {name: 'Камера 1', x: -5.25, z: -10.25, links: [2], id: 7, depth: 6.1, height: 2.85, width: 4.0, npc: true},
  {name: 'Камера 2', x: -9.75, z: -10.25, links: [3], id: 8, depth: 6.1, height: 2.85, width: 4.0, locked: true},
  {name: 'Камера 3', x: -14.25, z: -10.25, links: [4], id: 9, depth: 6.1, height: 2.85, width: 4.0, locked: true},
  {name: 'Камера 4', x: -18.75, z: -10.25, links: [5], id: 10, depth: 6.1, height: 2.85, width: 4.0, locked: true},
  {name: 'Камера 5', x: -5.25, z: .05, links: [2], id: 11, depth: 6.1, height: 2.85, width: 4.0, chest: true, rat: true},
  {name: 'Камера 6', x: -9.75, z: .05, links: [3], id: 12, depth: 6.1, height: 2.85, width: 4.0, locked: true},
  {name: 'Камера 7', x: -14.25, z: .05, links: [4], id: 13, depth: 6.1, height: 2.85, width: 4.0, locked: true},
  {name: 'Камера 8', x: -18.75, z: .05, links: [5], id: 14, depth: 6.1, height: 2.85, width: 4.0, locked: true},
  {name: 'Мёртвый стражник', x: -23.25, z: -10.2, links: [6, 16], id: 15, depth: 6, height: 4, width: 4.5, foe: true},
  {name: 'Лифт', x: -23.25, z: -14.45, links: [15], id: 16, depth: 2.5, height: 3, width: 2.5}
];
const corridorSections = new Set([2, 3, 4, 5]);
const cellIds = new Set([7, 8, 9, 10, 11, 12, 13, 14]);

function passageBetween(a, b) {
  const axis = a.x === b.x ? 'z' : 'x';
  const cross = axis === 'z' ? 'x' : 'z';
  const extent = axis === 'z' ? a.depth : a.width;
  const span = cellIds.has(a.id) || cellIds.has(b.id) ? .83 :
    Math.min(1.7, Math.min(a[cross === 'x' ? 'width' : 'depth'], b[cross === 'x' ? 'width' : 'depth']) * .42);
  return {axis, cross, plane: a[axis] + Math.sign(b[axis] - a[axis]) * extent / 2, span};
}

const enemyTypes = Object.freeze({
  rat: {name: 'Темничная крыса', hp: 35, damage: [6, 10], windup: .66, leap: .28, recovery: .92, xp: 15},
  skeleton: {name: 'Мёртвый стражник', hp: 100}
});
