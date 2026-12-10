'use strict';

const presets = {
  low: {label: 'Низкие', scale: .58, shadows: 0, particles: 24, far:28, lampCull:true},
  medium: {label: 'Средние', scale: .85, shadows: 0, particles: 48, far:36, lampCull:true},
  high: {label: 'Высокие', scale: 1, shadows: 512, particles: 72, far:48, lampCull:true},
  ultra: {label: 'Ультра', scale: 1.35, shadows: 1024, particles: 90, far:60, lampCull:false}
};
const preferences = {quality: 'medium', limit: 0, dynamic: false, diagnostics:false, sensitivity: 3.2,
  master: 1, combat: 1, ambient: .7, interface: .8};
const settingsKey = 'cursed-tower:dungeon-settings';
try {
  const saved = JSON.parse(localStorage.getItem(settingsKey));
  if (saved && Object.hasOwn(presets, saved.quality)) preferences.quality = saved.quality;
  if ([0, 30, 60, 120].includes(saved?.limit)) preferences.limit = saved.limit;
  preferences.dynamic = saved?.dynamic === true;
 preferences.diagnostics=saved?.diagnostics===true;
  for (const key of ['master', 'combat', 'ambient', 'interface']) {
    if (Number.isFinite(saved?.[key])) preferences[key] = Math.min(1, Math.max(0, saved[key]));
  }
  if (Number.isFinite(saved?.sensitivity)) preferences.sensitivity = Math.min(6, Math.max(1, saved.sensitivity));
} catch {}

let renderScale = presets[preferences.quality].scale;
let lastRender = -Infinity;
let diagnosticsAt = 0;
let diagnosticFrames = 0;
let shadowRoom = -1;
let dynamicWait = 0;

function applyGraphics() {
  renderScale = presets[preferences.quality].scale;
  const shadows = presets[preferences.quality].shadows;
  for (const material of environmentSurfaces) {
    const {normal,rough,strength}=material.userData.surface;
    const quality=preferences.quality;
    const detailed=quality!=='low';
    const closeDetail=quality==='high'||quality==='ultra';
    const normalMap=detailed&&(material===wallMat||closeDetail&&(material===wood||material===iron||material===envCloth))?normal:null;
    const roughnessMap=detailed&&(material===floorMat||material===iron||material===wood)?rough:null;
    if(material.normalMap!==normalMap||material.roughnessMap!==roughnessMap){
      material.normalMap=normalMap;
      material.roughnessMap=roughnessMap;
      material.normalScale.setScalar(strength);
      material.needsUpdate=true;
    }
  }
  camera.far=presets[preferences.quality].far;
 renderer.setPixelRatio(Math.min(devicePixelRatio, renderScale));
  renderer.shadowMap.enabled = false;
  shadowRoom = -1;
  for (const r of rooms) {
    if (r.lamp.shadow.map?.width !== shadows && r.lamp.shadow.map) {
      r.lamp.shadow.map.dispose();
      r.lamp.shadow.map = null;
    }
    if (shadows) r.lamp.shadow.mapSize.set(shadows, shadows);
  }
  resize();
}

function settingSelect(id, label, values, current, oninput) {
  const row = document.createElement('label');
  row.textContent = label;
  const select = document.createElement('select');
  select.id = id;
  for (const [value, name] of values) select.add(new Option(name, value));
  select.value = current;
  select.onchange = () => {oninput(select.value); savePreferences();};
  row.appendChild(select);
  return row;
}

function settingSlider(id, label, key, min, max) {
  const row = document.createElement('label');
  row.textContent = label;
  const slider = document.createElement('input');
  Object.assign(slider, {id, type: 'range', min, max, step: '.05', value: preferences[key]});
  slider.oninput = () => {
    preferences[key] = +slider.value;
    if (key === 'sensitivity') lookSpeed = preferences.sensitivity;
    syncAudioMix();
    savePreferences();
  };
  row.appendChild(slider);
  return row;
}

function savePreferences() {
  try {localStorage.setItem(settingsKey, JSON.stringify(preferences));} catch {}
}

function settings() {
  showDialogue('Настройки', '', 'Закрыть');
  const controls = document.createElement('div');
  controls.className = 'settings-controls';
  controls.append(
    settingSelect('quality', 'Графика', Object.entries(presets).map(([id, p]) => [id, p.label]),
      preferences.quality, value => {preferences.quality = value; applyGraphics();}),
    settingSelect('frameLimit', 'Ограничение FPS', [[0, 'Без ограничения'], [30, 30], [60, 60], [120, 120]],
      preferences.limit, value => preferences.limit = +value),
    settingSelect('dynamicScale', 'Динамическое разрешение', [['off', 'Выкл.'], ['on', 'Вкл.']],
      preferences.dynamic ? 'on' : 'off', value => {preferences.dynamic = value === 'on'; applyGraphics();}),
    settingSelect('diagnosticsMode','Диагностика (F3)',[['off','Выкл.'],['on','Вкл.']],preferences.diagnostics?'on':'off',v=>setDiagnostics(v==='on')),
    settingSlider('lookSlider', 'Камера', 'sensitivity', 1, 6),
    settingSlider('masterSlider', 'Общая громкость', 'master', 0, 1),
    settingSlider('ambientSlider', 'Окружение', 'ambient', 0, 1),
    settingSlider('combatSlider', 'Бой', 'combat', 0, 1),
    settingSlider('interfaceSlider', 'Интерфейс', 'interface', 0, 1)
  );
  dialog.insertBefore(controls, dialog.lastChild);
}

const diagnostics = document.createElement('pre');
diagnostics.id = 'dungeonDiagnostics';
diagnostics.hidden = !preferences.diagnostics;
document.body.appendChild(diagnostics);
addEventListener('keydown', event => {
  if (event.code !== 'F3' || event.repeat) return;
  event.preventDefault();
  setDiagnostics(diagnostics.hidden);
});

function setDiagnostics(on){preferences.diagnostics=on;diagnostics.hidden=!on;diagnosticFrames=0;diagnosticsAt=0;const select=document.getElementById('diagnosticsMode');if(select)select.value=on?'on':'off';savePreferences();}
const frameRing=new Float32Array(600),frameSorted=new Float32Array(600);
let frameRingCount=0,frameRingHead=0,cpuFrameMs=0,perfFrameStart=0;
function recordFrame(ms){frameRing[frameRingHead]=ms;frameRingHead=(frameRingHead+1)%600;frameRingCount=Math.min(600,frameRingCount+1);}
function frameStats(span=frameRingCount){const n=Math.min(span,frameRingCount);if(n<2)return null;let sum=0;for(let i=0;i<n;i++){const v=frameRing[(frameRingHead-1-i+1200)%600];frameSorted[i]=v;sum+=v;}const sorted=frameSorted.subarray(0,n).sort();const worst=Math.max(1,Math.ceil(n*.01));let worstSum=0;for(let i=n-worst;i<n;i++)worstSum+=sorted[i];return {frames:n,avgMs:sum/n,avgFps:1000*n/sum,minFps:1000/sorted[n-1],low1Fps:1000*worst/worstSum,p95Ms:sorted[Math.ceil(n*.95)-1],maxMs:sorted[n-1],cpuMs:cpuFrameMs};}
window.cursedTowerPerf={stats:frameStats,reset(){frameRingCount=0;frameRingHead=0;}};
function drawDungeonFrame(now) {
  const rate = preferences.limit;
  const frameTime = now - lastRender;
  if (rate && frameTime + .45 < 1000 / rate) return;
  lastRender = now;
  const preset = presets[preferences.quality];
  // Dungeon lanterns never cast dynamic shadows, regardless of graphics preset.
  for (const r of rooms) r.lamp.castShadow = false;
  renderer.render(scene, camera);
 cpuFrameMs+=(performance.now()-perfFrameStart-cpuFrameMs)*.1;
 if(frameTime>0&&frameTime<1000)recordFrame(frameTime);
  if (!preferences.dynamic && diagnostics.hidden) return;
  diagnosticFrames++;
  const elapsed = now - diagnosticsAt;
  if (elapsed < 1000) return;
  const fps = diagnosticFrames * 1000 / elapsed;
  diagnosticFrames = 0;
  diagnosticsAt = now;
  if (preferences.dynamic && now >= dynamicWait) {
    const target = rate ? Math.min(rate, 60) : 60;
    const minScale = Math.min(.55, preset.scale);
    const next = fps < target * .83 ? Math.max(minScale, renderScale - .08) :
      fps >= target * .97 ? Math.min(preset.scale, renderScale + .04) : renderScale;
    if (next !== renderScale) {
      renderScale = next;
      dynamicWait = now + 2500;
      renderer.setPixelRatio(Math.min(devicePixelRatio, renderScale));
    }
  }
  if (diagnostics.hidden) return;
  let objects = 0, lights = 0;
  scene.traverseVisible(o => {objects++; if (o.isLight) lights++;});
  const {render, memory} = renderer.info;
  const stats=frameStats(300);
 diagnostics.textContent = [
 stats?'Мин '+stats.minFps.toFixed(1)+' FPS · 1% Low '+stats.low1Fps.toFixed(1)+' · CPU '+cpuFrameMs.toFixed(1)+' мс':'Сбор статистики…',
 'Память JS '+(performance.memory?(performance.memory.usedJSHeapSize/1048576).toFixed(0)+' МБ':'н/д'),
    fps.toFixed(1) + ' FPS  ·  ' + frameTime.toFixed(1) + ' мс  ·  ср. ' + (1000 / fps).toFixed(1) + ' мс',
    'Draw calls ' + render.calls + '  ·  треугольники ' + render.triangles,
    'Объекты ' + objects + '  ·  свет ' + lights + '  ·  частицы ' + pLife.filter(x => x > 0).length,
    'Геометрии ' + memory.geometries + '  ·  текстуры ' + memory.textures,
    rooms[room].name + '  ·  видимые комнаты ' + visibleRooms.size + '  ·  противники ' + (+st.started),
    preset.label + '  ·  масштаб ' + renderer.getPixelRatio().toFixed(2)
  ].join('\n');
}
