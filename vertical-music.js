/* Cursed Tower — vertical music layers (build 143)
 * Files are kept in repository root: Ambient.wav, Drums.wav, Vocal1.wav.
 * AudioContext is supplied by the game's existing audio unlock flow.
 */
(() => {
  const URLS = {
    ambient: 'Ambient.wav',
    drums: 'Drums.wav',
    vocals: 'Vocal1.wav'
  };
  const BPM = 78;
  const BAR = 60 / BPM * 4;
  const FADE = 0.65;
  let ctx = null, buffers = {}, gains = {}, sources = {};
  let loading = null, exploring = false, combat = false;
  const volumes = { ambient: 0.24, drums: 0.58, vocals: 0.34 };
  const enabled = { ambient: true, drums: true, vocals: true };

  async function attach(context) {
    if (ctx && ctx !== context) return;
    ctx = context;
    if (loading) return loading;
    loading = Promise.all(Object.entries(URLS).map(async ([name, url]) => {
      const response = await fetch(url);
      if (!response.ok) throw new Error('Не удалось загрузить ' + url + ': ' + response.status);
      const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
      buffers[name] = buffer;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(ctx.destination);
      gains[name] = gain;
    })).then(() => {
      console.info('[VerticalMusic] Загружены Ambient, Drums, Vocals');
      if (exploring) startLayer('ambient', ctx.currentTime + 0.03);
    }).catch(error => {
      loading = null;
      console.error('[VerticalMusic]', error);
      throw error;
    });
    return loading;
  }

  function startLayer(name, when) {
    if (!buffers[name] || sources[name]) return;
    const source = ctx.createBufferSource();
    source.buffer = buffers[name];
    source.loop = true;
    source.connect(gains[name]);
    source.start(when);
    sources[name] = source;
  }
  function fade(name, value, when = ctx.currentTime, duration = FADE) {
    if (!gains[name]) return;
    const param = gains[name].gain;
    param.cancelScheduledValues(when);
    param.setValueAtTime(param.value, when);
    param.linearRampToValueAtTime(value, when + duration);
  }
  function nextBar() {
    const now = ctx.currentTime + 0.06;
    return Math.ceil(now / BAR) * BAR;
  }
  function startExplore() {
    exploring = true;
    if (!ctx || !loading) return;
    loading.then(() => {
      const when = ctx.currentTime + 0.03;
      startLayer('ambient', when);
      startLayer('vocals', when);
      fade('ambient', enabled.ambient ? volumes.ambient : 0, when);
      fade('vocals', enabled.vocals ? volumes.vocals : 0, when);
    }).catch(() => {});
  }
  function enterCombat() {
    combat = true;
    if (!ctx || !loading) return;
    loading.then(() => {
      const when = nextBar();
      startLayer('drums', when);
      fade('drums', enabled.drums ? volumes.drums : 0, when);
    }).catch(() => {});
  }
  function exitCombat() {
    combat = false;
    if (!ctx || !loading) return;
    loading.then(() => {
      const when = nextBar();
      fade('drums', 0, when);
      fade('vocals', 0, when);
      const old = sources.drums;
      const oldVocals = sources.vocals;
      if (oldVocals) {
        sources.vocals = null;
        try { oldVocals.stop(when + FADE + 0.08); } catch (_) {}
      }
      if (old) {
        sources.drums = null;
        try { old.stop(when + FADE + 0.08); } catch (_) {}
      }
    }).catch(() => {});
  }
  function setVolume(name, value) {
    if (!(name in volumes)) return;
    volumes[name] = Math.max(0, Math.min(1, Number(value)));
    if (!ctx || !gains[name]) return;
    const active = name === 'ambient' ? exploring : combat;
    fade(name, enabled[name] && active ? volumes[name] : 0);
  }
  function setEnabled(name, value) {
    if (!(name in enabled)) return;
    enabled[name] = !!value;
    setVolume(name, volumes[name]);
  }
  window.TowerVerticalMusic = { attach, startExplore, enterCombat, exitCombat, setVolume, setEnabled,
    get status() { return { loaded: !!(buffers.ambient && buffers.drums && buffers.vocals), exploring, combat, bpm: BPM }; } };
})();
