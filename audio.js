'use strict';

const audioEngine = (() => {
  const files = {
    sweep: ['swing-1', 'slice-1', 'slice-2'],
    power: ['power-1', 'power-2', 'power-3'],
    block: ['block-1', 'block-2', 'block-3'],
    parry: ['parry-1', 'parry-2', 'parry-3'],
    hurt: ['hurt-1', 'hurt-2', 'hurt-3'],
    heavy: ['heavy-1', 'heavy-2', 'heavy-3'],
    armor: ['armor-1', 'armor-2', 'armor-3', 'armor-4'],
    bone: ['bone-1', 'bone-2', 'bone-3', 'bone-4'],
    shatter: ['break-1', 'break-2', 'break-3', 'break-4'],
    foot: ['foot-1', 'foot-2', 'foot-3', 'foot-4'],
    gear: ['gear-1', 'gear-2', 'gear-3', 'gear-4'],
    cloth: ['cloth-1', 'cloth-2', 'cloth-3', 'cloth-4'],
    draw: ['draw-1', 'draw-2', 'draw-3'],
    breath: ['breath-1', 'breath-2'],
    fire: ['fire-1'], cave: ['cave-1'], drip: ['drip-1']
  };
  const sliders = document.querySelectorAll('[data-audio-bus]');
  const volumes = {master: .78, combat: .8, hero: .65, enemy: .65, ambience: .55};
  const key = 'cursed-audio';
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    for (const bus in volumes) {
      if (Number.isFinite(saved?.[bus])) volumes[bus] = Math.min(1, Math.max(0, saved[bus]));
    }
  } catch {}
  const buffers = new Map(), previous = new Map(), voices = new Set(), loops = new Map();
  const buses = {}, sends = new Map();
  let context, master, echo, scene, ready, pendingDraw = false;
  let seed = 92463;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  for (const slider of sliders) {
    const bus = slider.dataset.audioBus;
    slider.value = volumes[bus] * 100;
    slider.addEventListener('input', () => {
      volumes[bus] = slider.valueAsNumber / 100;
      if (context) (bus === 'master' ? master : buses[bus]).gain.setTargetAtTime(volumes[bus], context.currentTime, .02);
      for (const [send, info] of sends) {
        if (info.bus === bus) send.gain.setTargetAtTime(info.room * volumes[bus], context.currentTime, .02);
      }
      try { localStorage.setItem(key, JSON.stringify(volumes)); } catch {}
    });
  }

  const recordings = new Map([...new Set(Object.values(files).flat())].map(name => [
    name, fetch(`assets/audio/${name}.mp3?v=0.23.001`).then(response => response.ok ? response.arrayBuffer() : null).catch(() => null)
  ]));

  async function decode(decoder) {
    await Promise.all([...recordings].map(async ([name, promise]) => {
      const bytes = await promise;
      if (!bytes) return;
      try { buffers.set(name, await decoder.decodeAudioData(bytes)); } catch {}
    }));
  }
  const OfflineContext = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const predecoded = OfflineContext ? decode(new OfflineContext(1, 1, 24000)) : null;

  function unlock() {
    if (!context) {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return;
      try { context = new Context(); } catch { return; }
      master = context.createGain();
      master.gain.value = volumes.master;
      master.connect(context.destination);
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -9;
      limiter.ratio.value = 12;
      limiter.attack.value = .003;
      limiter.connect(master);
      for (const bus of Object.keys(volumes).filter(name => name !== 'master')) {
        buses[bus] = context.createGain();
        buses[bus].gain.value = volumes[bus];
        buses[bus].connect(limiter);
      }

      // Short and dark reflections from stone. Only the reverb impulse is generated.
      echo = context.createConvolver();
      const impulse = context.createBuffer(2, Math.floor(context.sampleRate * .77), context.sampleRate);
      for (let channel = 0; channel < 2; channel++) {
        const data = impulse.getChannelData(channel);
        let low = 0;
        for (let i = 0; i < data.length; i++) {
          low = low * .7 + (random() * 2 - 1) * .3;
          if (i > context.sampleRate * (.022 + channel * .004)) data[i] = low * (1 - i / data.length) ** 3;
        }
      }
      echo.buffer = impulse;
      echo.connect(limiter);
      ready = (predecoded || decode(context)).then(() => {
        if (scene) startAmbience();
        if (scene && pendingDraw) play('draw', {bus: 'hero', level: .4});
        pendingDraw = false;
        return buffers.size;
      });
    }
    if (context.state !== 'running') context.resume().catch(() => {});
  }

  function play(bank, {bus = 'combat', level = .65, pan = 0, rate = 1, cutoff = 11000, room = .16, loop = false} = {}) {
    if (!context || !buses[bus] || !files[bank]) return;
    if (bank === 'draw' && scene && !buffers.has(files.draw[0])) pendingDraw = true;
    const available = files[bank].filter(name => buffers.has(name));
    if (!available.length) return;
    const alternatives = available.filter(name => name !== previous.get(bank));
    const pool = alternatives.length ? alternatives : available;
    const name = pool[Math.floor(random() * pool.length)];
    previous.set(bank, name);
    if (!loop && voices.size >= 14) {
      const quietest = [...voices].reduce((a, b) => a.level <= b.level ? a : b);
      if (quietest.level > level) return;
      quietest.stop();
    }

    const source = context.createBufferSource(), gain = context.createGain();
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    source.buffer = buffers.get(name);
    source.loop = loop;
    source.playbackRate.value = rate * (loop ? 1 : .966 + random() * .068);
    const signal = source.connect(filter).connect(gain);
    const stereo = context.createStereoPanner ? context.createStereoPanner() : null;
    if (stereo) {
      stereo.pan.value = Math.max(-1, Math.min(1, pan));
      signal.connect(stereo).connect(buses[bus]);
    } else signal.connect(buses[bus]);

    const send = room > 0 ? context.createGain() : null;
    if (send) {
      sends.set(send, {bus, room});
      send.gain.value = room * volumes[bus];
      signal.connect(send).connect(echo);
    }
    const now = context.currentTime;
    gain.gain.value = loop ? 0 : level * (.94 + random() * .12);
    if (loop) gain.gain.linearRampToValueAtTime(level, now + .45);
    const voice = {level, stop(fade = .025) {
      voices.delete(voice);
      gain.gain.cancelScheduledValues(context.currentTime);
      gain.gain.setTargetAtTime(0, context.currentTime, fade / 4);
      source.stop(context.currentTime + fade);
    }};
    if (!loop) voices.add(voice);
    source.onended = () => {
      voices.delete(voice);
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
      stereo?.disconnect();
      sends.delete(send);
      send?.disconnect();
    };
    source.start();
    return voice;
  }

  function startAmbience() {
    for (const [bank, level, pan, cutoff, room] of [
      ['fire', .23, -.48, 5100, .13], ['cave', .24, 0, 550, .1], ['drip', .24, .45, 4900, .38]
    ]) {
      if (loops.has(bank)) continue;
      const voice = play(bank, {bus: 'ambience', level, pan, cutoff, room, loop: true});
      if (voice) loops.set(bank, voice);
    }
  }
  function setScene(active) {
    if (scene === active) return;
    scene = active;
    if (active) startAmbience();
    else {
      pendingDraw = false;
      for (const voice of loops.values()) voice.stop(.35);
      loops.clear();
    }
  }

  window.addEventListener('pointerdown', unlock, {capture: true, passive: true});
  window.addEventListener('keydown', unlock, {capture: true});
  return {
    play, setScene,
    get ready() { return ready; },
    get output() { return master; }
  };
})();
