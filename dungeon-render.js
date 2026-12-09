'use strict';

const sharedBox = new THREE.BoxGeometry(1, 1, 1);

function buildVault(group, room) {
  const alongX = corridorSections.has(room.id);
  const radius = 4;
  const spring = alongX ? 2.08 : 2.58;
  for (let i = 0; i < 12; i++) {
    const angle = (i + .5) * Math.PI / 12;
    const cross = Math.cos(angle) * radius;
    const y = spring + Math.sin(angle) * (room.height - spring);
    const slab = block(group, alongX ? 0 : cross, y, alongX ? cross : 0,
      alongX ? 8 : 1.12, .16, alongX ? 1.12 : 8, i % 3 ? wallMat : edgeMat);
    slab.rotation[alongX ? 'x' : 'z'] = Math.atan2(
      Math.cos(angle) * (room.height - spring), -Math.sin(angle) * radius) * (alongX ? -1 : 1);
  }
  for (const end of [-3.88, 3.88]) {
    for (let i = 0; i < 12; i++) {
      const angle = (i + .5) * Math.PI / 12;
      const cross = Math.cos(angle) * 3.94;
      const rib = block(group, alongX ? end : cross,
        spring + Math.sin(angle) * (room.height - spring) - .07, alongX ? cross : end,
        alongX ? .24 : 1.07, .24, alongX ? 1.07 : .24, edgeMat);
      rib.rotation[alongX ? 'x' : 'z'] = Math.atan2(
        Math.cos(angle) * (room.height - spring), -Math.sin(angle) * radius) * (alongX ? -1 : 1);
    }
  }
}

function batchRoomBoxes(room, dynamicRoots) {
  const root = room.group;
  const groups = new Map();
  function visit(parent, transform) {
    for (const child of parent.children) {
      if (dynamicRoots.has(child)) continue;
      child.updateMatrix();
      const matrix = transform.clone().multiply(child.matrix);
      if (child.geometry === sharedBox) {
        const key = child.material.id + '/' + child.castShadow;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push({child, matrix});
      }
      visit(child, matrix);
    }
  }
  visit(root, new THREE.Matrix4());
  for (const boxes of groups.values()) {
    if (boxes.length < 2) continue;
    const template = boxes[0].child;
    const instances = new THREE.InstancedMesh(sharedBox, template.material, boxes.length);
    // r128 tests the base box for frustum culling. Room visibility is managed separately.
    instances.frustumCulled = false;
    instances.castShadow = template.castShadow;
    instances.receiveShadow = template.receiveShadow;
    boxes.forEach(({child, matrix}, index) => {
      instances.setMatrixAt(index, matrix);
      child.parent.remove(child);
    });
    instances.instanceMatrix.needsUpdate = true;
    root.add(instances);
  }
}

const roomVisibility = new Map();
function visibleFrom(id) {
  if (roomVisibility.has(id)) return roomVisibility.get(id);
  const ids = new Set([id, ...rooms[id].links]);
  if ([1, 2, 3, 4, 5, 6].includes(id) || cellIds.has(id)) {
    for (const corridor of corridorSections) {ids.add(corridor); for(const neighbor of rooms[corridor].links) ids.add(neighbor);}
    ids.add(1);
    ids.add(6);
  }
  roomVisibility.set(id, ids);
  return ids;
}

let visibleRooms = new Set();
let visibilityKey = '';
function syncRoomVisibility() {
  const key = room + '/' + (travel?.j ?? '');
  if (key === visibilityKey) return;
  visibilityKey = key;
  visibleRooms = new Set(visibleFrom(room));
  if (travel) for (const id of visibleFrom(travel.j)) visibleRooms.add(id);
  for (const r of rooms) {
    r.group.visible = visibleRooms.has(r.id);
    // Keep lights independent of room mesh visibility.
    if(r.lamp.parent===r.group){r.group.updateWorldMatrix(true,false);dungeon.attach(r.lamp);}
    if (r.aftermath) r.aftermath.visible = r.group.visible;
    if (r.guardRig) r.guardRig.model.visible=r.group.visible&&!cleared.has(r.id)&&!(st.started&&room===r.id);
    if (r.guardRim) r.guardRim.visible = r.group.visible;
    // Distant corridor sections retain their silhouette without each adding a shader light.
    r.lamp.visible = !cellIds.has(r.id) || (r.npc && cleared.has(11));
  }
  for (const door of gates) door.gate.visible = visibleRooms.has(door.i) || visibleRooms.has(door.j);
}
