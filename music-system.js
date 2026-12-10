/* The Cursed Tower — vertical adaptive music system.
 * Place the supplied WAVs in assets/audio/vertical/:
 * ambient.wav, drums.wav, vocals.wav
 * Uses the existing combat AudioContext and master output.
 */
(() => {
  'use strict';
  const CFG = {
    bpm: 78, beatsPerBar: 4, loopBars: 16,
    files: {
      ambient: 'assets/audio/vertical/ambient.wav',
      drums: 'assets/audio/vertical/drums.wav',
      vocals: 'assets/audio/vertical/vocals.wav'
    },
    // Leading silence measured in the supplied files.
    trim: { ambient: 0, drums: 1.80, vocals: 2.31 },
    defaults: { master: .78, ambient: .22, drums: .56, vocals: .34 },
    fades: { ambient: 2.4, combatIn: 1.5, combatOut: 1.8, vocalIn: 3.0 }
  };
  const BAR = 60 / CFG.bpm * CFG.beatsPerBar;
  const KEY = 'ct-vertical-music-v1';
  const S = {
    ctx: null, master: null, buses: {}, buffers: {}, sources: {}, gains: {},
    loading: null, loaded: false, scene: 'stopped', clock: 0,
    prefs: { ...CFG.defaults }
  };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    for (const k of Object.keys(S.prefs)) if (Number.isFinite(saved[k])) S.prefs[k] = Math.max(0, Math.min(1, saved[k]));
  } catch (_) {}

  function ramp(param, value, now, seconds) {
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    param.linearRampToValueAtTime(value, now + Math.max(.01, seconds));
  }
  function crossfadeLoop(buffer, fadeSeconds) {
    const out = S.ctx.createBuffer(buffer.numberOfChannels, buffer.length, buffer.sampleRate);
    const fade = Math.max(1, Math.min(Math.floor(buffer.sampleRate * fadeSeconds), Math.floor(buffer.length / 4)));
    for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
      const src = buffer.getChannelData(ch), dst = out.getChannelData(ch);
      dst.set(src);
      const start = buffer.length - fade;
      for (let i = 0; i < fade; i++) {
        const t = (i + 1) / (fade + 1);
        dst[start + i] = src[start + i] * (1 - t) + src[i] * t;
      }
    }
    return out;
  }
  function buildDrumLoop(buffer) {
    const offset = Math.min(CFG.trim.drums, Math.max(0, buffer.duration - 1));
    const duration = Math.min(BAR * CFG.loopBars, buffer.duration - offset);
    const frames = Math.max(1, Math.floor(duration * buffer.sampleRate));
    const out = S.ctx.createBuffer(buffer.numberOfChannels, frames, buffer.sampleRate);
    const start = Math.floor(offset * buffer.sampleRate);
    const fade = Math.min(Math.floor(buffer.sampleRate * .10), Math.floor(frames / 4));
    for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
      const src = buffer.getChannelData(ch), dst = out.getChannelData(ch);
      for (let i = 0; i < frames; i++) dst[i] = src[start + i] || 0;
      for (let i = 0; i < fade; i++) {
        const t = (i + 1) / (fade + 1), tail = frames - fade + i;
        dst[tail] = dst[tail] * (1 - t) + dst[i] * t;
      }
    }
    return out;
  }
  async function load() {
    if (S.loading) return S.loading;
    S.loading = Promise.all(Object.entries(CFG.files).map(async ([name, url]) => {
      const response = await fetch(url);
      if (!response.ok) throw new Error('Не найден ' + url + ' (HTTP ' + response.status + ')');
      S.buffers[name] = await S.ctx.decodeAudioData(await response.arrayBuffer());
    })).then(() => {
      S.buffers.ambientLoop = crossfadeLoop(S.buffers.ambient, .18);
      S.buffers.drumsLoop = buildDrumLoop(S.buffers.drums);
      S.loaded = true;
      setStatus('Три дорожки загружены · 78 BPM');
      console.info('[Music] Ambient / Drums / Vocals загружены');
      return true;
    }).catch(error => {
      S.loading = null;
      setStatus('Ошибка загрузки WAV — проверь assets/audio/vertical/');
      console.error('[Music]', error);
      return false;
    });
    return S.loading;
  }
  function attach(ctx, output) {
    if (!ctx || !output) return Promise.resolve(false);
    if (S.ctx === ctx && S.loaded) return Promise.resolve(true);
    if (S.ctx === ctx && S.loading) return S.loading;
    if (S.ctx === ctx && S.master) return load();
    S.ctx = ctx;
    S.master = ctx.createGain();
    S.master.gain.value = S.prefs.master;
    S.master.connect(output);
    for (const name of ['ambient', 'drums', 'vocals']) {
      S.buses[name] = ctx.createGain();
      S.buses[name].gain.value = S.prefs[name];
      S.buses[name].connect(S.master);
    }
    return load();
  }
  function nextBar() {
    const now = S.ctx.currentTime;
    if (!S.clock) return now + .12;
    return S.clock + (Math.floor(Math.max(0, now - S.clock) / BAR) + 1) * BAR;
  }
  function stop(name, seconds) {
    const source = S.sources[name], gain = S.gains[name];
    if (!source || !gain) return;
    const now = S.ctx.currentTime;
    ramp(gain.gain, 0, now, seconds);
    try { source.stop(now + seconds + .05); } catch (_) {}
    delete S.sources[name];
    delete S.gains[name];
  }
  function startAmbient() {
    if (!S.loaded || S.sources.ambient) return;
    const when = S.ctx.currentTime + .08;
    const source = S.ctx.createBufferSource(), gain = S.ctx.createGain();
    source.buffer = S.buffers.ambientLoop;
    source.loop = true; source.loopStart = 0; source.loopEnd = source.buffer.duration;
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(1, when + CFG.fades.ambient);
    source.connect(gain).connect(S.buses.ambient);
    source.onended = () => { source.disconnect(); gain.disconnect(); };
    source.start(when);
    S.sources.ambient = source; S.gains.ambient = gain; S.clock = when;
  }
  function startCombat() {
    if (!S.loaded) return;
    const when = nextBar();
    if (!S.sources.drums) {
      const source = S.ctx.createBufferSource(), gain = S.ctx.createGain();
      source.buffer = S.buffers.drumsLoop;
      source.loop = true; source.loopStart = 0; source.loopEnd = source.buffer.duration;
      gain.gain.setValueAtTime(0, when);
      gain.gain.linearRampToValueAtTime(1, when + CFG.fades.combatIn);
      source.connect(gain).connect(S.buses.drums);
      source.onended = () => { source.disconnect(); gain.disconnect(); };
      source.start(when);
      S.sources.drums = source; S.gains.drums = gain;
    }
    // Vocal is a longer 2-minute performance: play once per encounter,
    // synchronized to the same downbeat instead of forcing a short loop.
    if (!S.sources.vocals) {
      const source = S.ctx.createBufferSource(), gain = S.ctx.createGain();
      source.buffer = S.buffers.vocals;
      gain.gain.setValueAtTime(0, when);
      gain.gain.linearRampToValueAtTime(1, when + CFG.fades.vocalIn);
      source.connect(gain).connect(S.buses.vocals);
      source.start(when, Math.min(CFG.trim.vocals, source.buffer.duration - .05));
      source.onended = () => {
        if (S.sources.vocals === source) { delete S.sources.vocals; delete S.gains.vocals; }
        source.disconnect(); gain.disconnect();
      };
      S.sources.vocals = source; S.gains.vocals = gain;
    }
    S.scene = 'combat';
    setStatus('Бой · ударные и заклинания');
  }
  async function enterExplore() {
    if (!S.ctx) return;
    if (S.ctx.state === 'suspended') await S.ctx.resume().catch(() => {});
    if (!S.loaded && !(await load())) return;
    if (!S.sources.ambient) startAmbient();
    stop('drums', CFG.fades.combatOut);
    stop('vocals', CFG.fades.combatOut);
    S.scene = 'explore';
    setStatus('Исследование · только Ambient');
  }
  async function enterCombat() {
    if (!S.ctx) return;
    if (S.ctx.state === 'suspended') await S.ctx.resume().catch(() => {});
    if (!S.loaded && !(await load())) return;
    if (!S.sources.ambient) startAmbient();
    if (S.scene === 'combat' && S.sources.drums) return;
    startCombat();
  }
  function setVolume(name, value) {
    if (!(name in S.prefs)) return;
    const v = Math.max(0, Math.min(1, Number(value)));
    if (!Number.isFinite(v)) return;
    S.prefs[name] = v;
    const node = name === 'master' ? S.master : S.buses[name];
    if (node && S.ctx) node.gain.setTargetAtTime(v, S.ctx.currentTime, .08);
    try { localStorage.setItem(KEY, JSON.stringify(S.prefs)); } catch (_) {}
  }
  function setStatus(message) {
    const el = document.getElementById('verticalMusicStatus');
    if (el) el.textContent = message;
  }
  function buildPanel() {
    if (!document.body || document.getElementById('verticalMusicButton')) return;
    const style = document.createElement('style');
    style.textContent = `
      #verticalMusicButton{position:fixed;right:16px;bottom:18px;z-index:90;width:42px;height:42px;border:1px solid #8e7957;border-radius:50%;background:#17130fe8;color:#e5d4b5;font:22px Georgia;cursor:pointer}
      #verticalMusicPanel{position:fixed;right:16px;bottom:68px;z-index:90;width:min(290px,calc(100vw - 32px));padding:14px;background:#17130ff2;border:1px solid #8e7957;box-shadow:0 8px 30px #0009;color:#e5d4b5;font:13px system-ui;display:none}
      #verticalMusicPanel h3{margin:0 0 10px;font:16px Georgia;letter-spacing:.08em}
      #verticalMusicPanel label{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:9px 0}
      #verticalMusicPanel input{width:135px;accent-color:#b58a57}
      #verticalMusicPanel .musicActions{display:flex;gap:7px;margin-top:12px}
      #verticalMusicPanel button{background:#30251a;color:#ead8b8;border:1px solid #806b4e;padding:7px 10px;cursor:pointer}
      #verticalMusicStatus{margin-top:8px;color:#b8a98f;font-size:11px}
    `;
    document.head.appendChild(style);
    const button = document.createElement('button');
    button.id = 'verticalMusicButton'; button.type = 'button'; button.title = 'Музыка'; button.textContent = '♫';
    const panel = document.createElement('div');
    panel.id = 'verticalMusicPanel';
    panel.innerHTML = `<h3>МУЗЫКА · 78 BPM</h3>
      <label>Общая <input type="range" min="0" max="100" value="${Math.round(S.prefs.master*100)}" data-music-volume="master"></label>
      <label>Ambient <input type="range" min="0" max="100" value="${Math.round(S.prefs.ambient*100)}" data-music-volume="ambient"></label>
      <label>Ударные <input type="range" min="0" max="100" value="${Math.round(S.prefs.drums*100)}" data-music-volume="drums"></label>
      <label>Заклинания <input type="range" min="0" max="100" value="${Math.round(S.prefs.vocals*100)}" data-music-volume="vocals"></label>
      <div class="musicActions"><button type="button" data-music-test="combat">Тест боя</button><button type="button" data-music-test="explore">Исследование</button></div>
      <div id="verticalMusicStatus">Ожидание запуска игры.</div>`;
    button.addEventListener('click', () => { panel.style.display = panel.style.display === 'block' ? 'none' : 'block'; });
    panel.querySelectorAll('[data-music-volume]').forEach(input => input.addEventListener('input', () => setVolume(input.dataset.musicVolume, input.valueAsNumber/100)));
    panel.querySelector('[data-music-test="combat"]').addEventListener('click', () => enterCombat());
    panel.querySelector('[data-music-test="explore"]').addEventListener('click', () => enterExplore());
    document.body.append(button, panel);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', buildPanel, { once: true });
  else buildPanel();
  window.cursedMusic = { attach, enterExplore, enterCombat, setVolume, get status() { return {loaded:S.loaded,scene:S.scene,bpm:CFG.bpm}; } };
})();
