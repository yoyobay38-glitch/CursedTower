'use strict';

const pointerNdc = new THREE.Vector2();
const aperturePoint = new THREE.Vector3();
const queryHits = [];
const queryObjects = [];
const targetActions = new Map();

function gatePassable(door) {
  return door.open && Math.abs(door.hinge.rotation.y) > 1.40;
}

function dungeonInputBlocked() {
  return !exploring || travel || guardAwakening || ratBattle || descending ||
    dialog.style.display !== 'none' || $('bagPanel').style.display !== 'none' ||
    inspectPanel.style.display !== 'none';
}

function visibleHit(object) {
  // Decorative particles and sprites must never occlude interaction rays.
  if (object.isPoints || object.isSprite || object.isLine) return false;
  while (object) {
    if (!object.visible) return false;
    object = object.parent;
  }
  return true;
}

function queryDungeon(x, y) {
  const rect = renderer.domElement.getBoundingClientRect();
  camera.updateMatrixWorld(true);
  ray.setFromCamera(pointerNdc.set((x-rect.left)/rect.width*2-1, 1-(y-rect.top)/rect.height*2), camera);
  const here = rooms[room];
  let nearestPortal = null;
  for (const id of here.links) {
    const next = rooms[id];
    const {axis, cross, plane, span} = passageBetween(here, next);
    const direction = ray.ray.direction[axis];
    if (Math.abs(direction) < .001) continue;
    const distance = (plane - ray.ray.origin[axis]) / direction;
    if (distance <= 0 || nearestPortal && distance >= nearestPortal.distance) continue;
    ray.ray.at(distance, aperturePoint);
    if (aperturePoint.y < 0 || aperturePoint.y > 2.54 ||
        Math.abs(aperturePoint[cross] - here[cross]) >= span / 2) continue;
    const door = gates.find(d => d.i === room && d.j === id || d.j === room && d.i === id);
    nearestPortal = {distance, action: door && !gatePassable(door) ? () => openGate(door) : () => goRoom(id),
      label: door && !gatePassable(door) ? 'Решётка' : next.name};
  }

  targetActions.clear();
  queryObjects.length = 0;
  queryObjects.push(here.group, markers);
  if (here.guardRig?.model.visible) queryObjects.push(here.guardRig.model);
  for (const target of interactables) {
    if (target.room === room && target.obj.visible) targetActions.set(target.obj, target);
  }
  if (here.chest && !looted && cleared.has(room)) {
    targetActions.set(chestGroup, {action: openChest, label: 'Открыть сундук'});
  }
  for (const door of gates) {
    if (door.i !== room && door.j !== room) continue;
    queryObjects.push(door.gate);
    if (!gatePassable(door)) targetActions.set(door.gate, {action: () => openGate(door), label: 'Решётка'});
  }
  queryHits.length = 0;
  queryHits.push(...ray.intersectObjects(queryObjects, true));
  let marker = null;
  let hit = null;
  for (const candidate of queryHits) {
    if (!visibleHit(candidate.object)) continue;
    if (candidate.object.parent?.parent === markers) {
      marker ??= candidate;
      continue;
    }
    hit = candidate;
    break;
  }
  if (hit && (!nearestPortal || hit.distance <= nearestPortal.distance + .08)) {
    for (let node = hit.object; node; node = node.parent) {
      if (targetActions.has(node)) return targetActions.get(node);
    }
  }
  // Wall-mounted pickups and door hardware can overlap the wall collision surface.
  const directHits = ray.intersectObjects(Array.from(targetActions.keys()), true);
  for (const candidate of directHits) {
    if (!visibleHit(candidate.object)) continue;
    if (hit && candidate.distance > hit.distance + .24) break;
    for (let node = candidate.object; node; node = node.parent) {
      if (targetActions.has(node)) return targetActions.get(node);
    }
  }
  if (marker && (!hit || marker.distance < hit.distance)) {
    const id = marker.object.parent.userData.dest;
    return {action: () => goRoom(id), label: rooms[id].name};
  }
  if (nearestPortal && (!hit || nearestPortal.distance + .08 < hit.distance)) return nearestPortal;
  return null;
}
