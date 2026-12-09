'use strict';

function makeDungeonMap(kind) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const bitmap = ctx.createImageData(size, size);
  let seed = 822057;
  const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const wood = kind === 'wood';
  const floor = kind === 'floor';

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const stain = Math.sin(x * .042 + Math.sin(y * .049) * 2) * Math.sin(y * .056 + x * .014);
      const grain = wood ? Math.sin(x * .74 + Math.cos(y * .028) * 2) * 14 :
        Math.sin(x * .16 + Math.cos(y * .08) * 2) * Math.sin(y * .18) * 8;
      const mortar = floor && (y % 32 < 2 || (x + (Math.floor(y / 32) % 2) * 22) % 43 < 2);
      const tone = (mortar ? 68 : 154) + stain * 24 + grain + (rand() - .5) * 48;
      const p = (y * size + x) * 4;
      bitmap.data[p] = tone + (wood ? 23 : 5);
      bitmap.data[p + 1] = tone + (wood ? 4 : Math.max(0, -stain * 11));
      bitmap.data[p + 2] = tone - (wood ? 13 : 9);
      bitmap.data[p + 3] = 255;
    }
  }
  ctx.putImageData(bitmap, 0, 0);
  if (!wood) {
    for (let i = 0; i < (floor ? 20 : 6); i++) {
      let x = rand() * size;
      let y = rand() * size;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let j = 0; j < 5; j++) {
        x += 2 + rand() * 5;
        y += (rand() - .55) * 11;
        ctx.lineTo(x, y);
      }
      ctx.strokeStyle = '#36332c61';
      ctx.lineWidth = floor ? .8 : 1.25;
      ctx.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  return texture;
}

function makeFlameTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  const glow = ctx.createRadialGradient(32, 58, 2, 32, 58, 30);
  glow.addColorStop(0, '#fff3bdff');
  glow.addColorStop(.28, '#ffc663cc');
  glow.addColorStop(.6, '#d7612a3d');
  glow.addColorStop(1, '#80331e00');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 64, 96);
  const core = ctx.createLinearGradient(0, 28, 0, 76);
  core.addColorStop(0, '#a3381000');
  core.addColorStop(.55, '#f0802adf');
  core.addColorStop(.88, '#ffe6adff');
  core.addColorStop(1, '#b5643f00');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.moveTo(32, 24);
  ctx.bezierCurveTo(40, 45, 50, 54, 38, 72);
  ctx.bezierCurveTo(29, 82, 16, 68, 23, 55);
  ctx.bezierCurveTo(30, 45, 26, 38, 32, 24);
  ctx.fill();
  return new THREE.CanvasTexture(canvas);
}

const flameImage = makeFlameTexture();

function dungeonLamp(group, room) {
  const corridor = corridorSections.has(room.id);
  const x = corridor ? -.9 : -2.95;
  const z = corridor ? -2.85 : -2.95;
  const y = corridor ? 1.97 : room.height > 3.5 ? 2.45 : 1.91;
  const frame = new THREE.Group();
  frame.position.set(x, y, z);
  group.add(frame);
  block(frame, 0, -.16, 0, .28, .065, .24, iron);
  block(frame, 0, .19, 0, .34, .075, .28, iron);
  for (const ox of [-.11, .11]) for (const oz of [-.09, .09]) {
    block(frame, ox, .015, oz, .026, .32, .026, iron);
  }
  const flame = new THREE.Sprite(new THREE.SpriteMaterial({
    map: flameImage, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
  }));
  flame.position.set(x, y + .035, z);
  flame.scale.set(.72, .87, 1);
  group.add(flame);
  return flame;
}

const dustGeometry = new THREE.BufferGeometry();
const dustPosition = new Float32Array(24 * 3);
for (let i = 0; i < 24; i++) {
  dustPosition[i * 3] = Math.sin(i * 42.39) * 2.5;
  dustPosition[i * 3 + 1] = .45 + (i * .569 % 1) * 1.94;
  dustPosition[i * 3 + 2] = Math.cos(i * 31.7) * 2.5;
}
dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPosition, 3));
const dustMaterial = new THREE.PointsMaterial({color: 0xcbb594, size: .013,
  transparent: true, opacity: .24, depthWrite: false});
function roomDust(group) {
  const dust = new THREE.Points(dustGeometry, dustMaterial);
  group.add(dust);
  return dust;
}
