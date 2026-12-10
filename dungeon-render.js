'use strict';

const sharedBox = new THREE.BoxGeometry(1, 1, 1);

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
    // Three.js r128 culls instancing against its geometry bounds. Keep
    // real batch bounds on the batch geometry while keeping slab UVs shared.
    const batchGeometry=sharedBox.clone();
    const box=new THREE.Box3().setFromBufferAttribute(sharedBox.attributes.position);
    const bounds=box.clone();
    const itemBounds=new THREE.Box3();
    for(const {matrix} of boxes)bounds.union(itemBounds.copy(box).applyMatrix4(matrix));
    batchGeometry.boundingSphere=bounds.getBoundingSphere(new THREE.Sphere());
    instances.geometry=batchGeometry;
    instances.castShadow = template.castShadow;
    instances.receiveShadow = template.receiveShadow;
    const white=new THREE.Color(0xffffff);
    boxes.forEach(({child, matrix}, index) => {
      instances.setMatrixAt(index, matrix);
      instances.setColorAt(index,child.userData.tint??white);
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
  }
  for (const door of gates) door.gate.visible = visibleRooms.has(door.i) || visibleRooms.has(door.j);
}

const LAMP_CULL_MARGIN=.6;
function lampReachesVisibleRoom(lamp){
 if(!(lamp.distance>0))return true;
 const reach=lamp.distance+LAMP_CULL_MARGIN;
 for(const id of visibleRooms){const v=rooms[id];const dx=Math.max(Math.abs(lamp.position.x-v.x)-v.width/2,0);const dz=Math.max(Math.abs(lamp.position.z-v.z)-v.depth/2,0);if(dx*dx+dz*dz<reach*reach)return true;}
 return false;
}
function cullRoomLamps(){
 const cull=presets[preferences.quality].lampCull;
 for(const r of rooms){if(cull&&r.lamp.visible&&!lampReachesVisibleRoom(r.lamp))r.lamp.visible=false;if(r.hearthLight)r.hearthLight.visible=!cull||!!r.hearthLit;}
}
