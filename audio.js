/**
 * 분노의 키친 — Audio Engine (`audio.js`).
 *
 * - Supports custom BGM audio file via `BGM_ASSET_PATH` (drop-in `./assets/bgm.mp3`)
 *   OR runtime file upload (`setCustomBgmFile(file)`).
 * - Falls back seamlessly to a gentle procedural WebAudio kitchen BGM loop
 *   when no audio file is attached or playback fails (zero 404 console errors).
 * - Automatically ducks volume during quizzes and speeds up during Rush Time.
 * - Pre-creates a single reusable white-noise buffer for zero-GC tactile kitchen SFX.
 */

export const BGM_ASSET_PATH = './assets/audio/bgm-8bit-original.mp3';
export const BGM_ASSET_NAME = 'bgm-8bit-original.mp3';

export const BGM_RATE_BASE = 1.0;
export const BGM_RATE_FEVER_BONUS = 0.08;
export const BGM_RATE_FEVER_MAX_BONUS = 0.11;
export const BGM_RATE_RUSH_BONUS = 0.12;
export const BGM_RATE_MAX = 1.22;

export function computeBgmPlaybackRate({ active = true, phase = 'playing', quizOpen = false, rush = false, fever = false, combo = 0 } = {}) {
  if (!active || phase !== 'playing' || quizOpen) return BGM_RATE_BASE;
  let rate = BGM_RATE_BASE;
  if (rush) rate += BGM_RATE_RUSH_BONUS;
  const c = Math.max(0, Math.floor(Number(combo) || 0));
  const isFever = Boolean(fever || c >= 3);
  if (isFever) {
    rate += c >= 5 ? BGM_RATE_FEVER_MAX_BONUS : BGM_RATE_FEVER_BONUS;
  }
  return Math.min(BGM_RATE_MAX, Number(rate.toFixed(3)));
}

const BGM_CHORD_NOTES = [
  // Warm Cmaj7 → Am7 → Dm7 → G7 playful marimba progression (Hz)
  [261.63, 329.63, 392.00, 493.88],
  [220.00, 261.63, 329.63, 392.00],
  [293.66, 349.23, 440.00, 523.25],
  [196.00, 246.94, 293.66, 349.23],
];
const BGM_MELODY_STEPS = [0, 2, 1, 3, 2, 1, 3, 2];

export function createAudioEngine() {
  let ctx = null;
  let noiseBuffer = null;
  let unlocked = false;

  let customBgmUrl = '';
  let customBgmName = '';
  let audioEl = null;
  let fileBgmFailed = false;
  let playPending = false;
  let playBlockedUntilGesture = false;
  let playGen = 0;

  let procTimer = null;
  let procStep = 0;
  let lastProcInterval = 0;

  let state = {
    active: false,
    phase: 'title',
    paused: false,
    quizOpen: false,
    rush: false,
    fever: false,
    combo: 0,
    soundEnabled: true,
    bgmEnabled: true,
    enabled: true,
    volume: 0.45,
    sfxEnabled: true,
  };

  function shouldBgmPlay() {
    const hidden = typeof document !== 'undefined' && document.hidden;
    return Boolean(unlocked && state.enabled && !state.paused && !hidden && state.volume > 0.005);
  }

  function ensureContext() {
    if (typeof window === 'undefined') return null;
    if (!ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      ctx = new Ctx();
      // Create a single cached 0.5s white-noise buffer (zero per-SFX allocation)
      const len = Math.floor(ctx.sampleRate * 0.5);
      noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playTone(freq, duration = 0.08, type = 'triangle', gainVal = 0.08, endFreq = null, delay = 0) {
    const c = ensureContext();
    if (!c) return;
    const start = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), start + duration);
    }
    gain.gain.setValueAtTime(0.0008, start);
    gain.gain.linearRampToValueAtTime(Math.max(0.001, gainVal), start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0008, start + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  function playNoise(duration = 0.08, filterType = 'bandpass', freq = 1200, endFreq = null, gainVal = 0.05, q = 1.2, delay = 0) {
    const c = ensureContext();
    if (!c || !noiseBuffer) return;
    const start = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = c.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, start);
    if (endFreq !== null) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(80, endFreq), start + duration);
    }
    filter.Q.setValueAtTime(q, start);
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.0008, start);
    gain.gain.linearRampToValueAtTime(Math.max(0.001, gainVal), start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0008, start + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);
    src.start(start);
    src.stop(start + Math.min(duration + 0.02, 0.49));
  }

  function getActiveBgmUrl() {
    if (customBgmUrl) return customBgmUrl;
    if (BGM_ASSET_PATH) return BGM_ASSET_PATH;
    return '';
  }

  function stopProceduralBgm() {
    if (procTimer !== null) {
      clearInterval(procTimer);
      procTimer = null;
      lastProcInterval = 0;
    }
  }

  function stopFileBgm() {
    playGen += 1;
    playPending = false;
    if (audioEl) {
      try { audioEl.pause(); } catch {}
    }
  }

  function ensureAudioEl(url) {
    if (typeof Audio === 'undefined') return null;
    if (!audioEl) {
      audioEl = new Audio();
      audioEl.loop = true;
      audioEl.preload = 'auto';
      audioEl.addEventListener('error', () => {
        playGen += 1;
        playPending = false;
        fileBgmFailed = true;
        stopFileBgm();
        updateBgmPlayback();
      });
    }
    if (audioEl.dataset.src !== url) {
      playGen += 1;
      fileBgmFailed = false;
      playPending = false;
      audioEl.src = url;
      audioEl.dataset.src = url;
    }
    return audioEl;
  }

  function getEffectiveVolume() {
    const baseVol = Math.max(0, Math.min(1, state.volume));
    const phaseScale = state.quizOpen ? 0.32 : (state.phase === 'playing' ? 1.0 : 0.62);
    return baseVol * phaseScale;
  }

  function tickProceduralBgm() {
    if (!shouldBgmPlay() || !ctx || ctx.state !== 'running') return;
    const vol = getEffectiveVolume();
    if (vol <= 0.005) return;

    const bar = Math.floor(procStep / 8) % BGM_CHORD_NOTES.length;
    const beat = procStep % 8;
    const chord = BGM_CHORD_NOTES[bar];
    const melNote = chord[BGM_MELODY_STEPS[beat]];

    // Light marimba-like melody pluck
    const playingNormal = Boolean(state.active && state.phase === 'playing' && !state.quizOpen);
    const rushActive = playingNormal && Boolean(state.rush);
    const feverActive = playingNormal && Boolean(state.fever);
    const pitchScale = rushActive && feverActive ? 1.08 : (rushActive ? 1.06 : (feverActive ? 1.04 : 1.0));
    playTone(melNote * pitchScale, rushActive || feverActive ? 0.12 : 0.15, 'triangle', 0.042 * vol);

    // Warm bass pulse on beats 0 & 4
    if (beat === 0 || beat === 4) {
      playTone(chord[0] * 0.5, 0.22, 'sine', 0.055 * vol);
    }
    // Soft shaker click on off-beats
    if (beat % 2 === 1) {
      playNoise(0.032, 'highpass', 3200, null, 0.012 * vol, 0.9);
    }
    // Light bright sparkle during fever
    if (feverActive && beat % 2 === 1) {
      playTone(melNote * 2, 0.05, 'triangle', 0.012 * vol);
    }
    // Extra urgency tick during rush
    if (rushActive && beat % 2 === 0) {
      playTone(melNote * 2, 0.06, 'sine', 0.014 * vol);
    }
    procStep = (procStep + 1) % 32;
  }

  function updateBgmPlayback() {
    if (!shouldBgmPlay()) {
      stopFileBgm();
      stopProceduralBgm();
      return;
    }

    const url = getActiveBgmUrl();
    const effectiveVol = getEffectiveVolume();
    const rate = computeBgmPlaybackRate(state);
    const procInterval = Math.max(135, Math.round(195 / rate));

    if (url && !fileBgmFailed) {
      stopProceduralBgm();
      const el = ensureAudioEl(url);
      if (el) {
        el.volume = effectiveVol;
        try {
          el.playbackRate = rate;
        } catch {}
        if (el.paused) {
          if (playPending || playBlockedUntilGesture) {
            return;
          }
          playPending = true;
          const gen = ++playGen;
          const p = el.play();
          if (p && typeof p.then === 'function') {
            p.then(() => {
              playPending = false;
              playBlockedUntilGesture = false;
              stopProceduralBgm();
              if (gen !== playGen || !shouldBgmPlay()) {
                try { el.pause(); } catch {}
              }
            }).catch((err) => {
              playPending = false;
              if (gen !== playGen) return;
              if (err && err.name === 'AbortError') return;
              if (err && err.name === 'NotAllowedError') {
                playBlockedUntilGesture = true;
              }
              // Fall back softly without console noise only while BGM should still be playing
              if (shouldBgmPlay() && el.paused && ctx && ctx.state === 'running') {
                if (procTimer === null || lastProcInterval !== procInterval) {
                  stopProceduralBgm();
                  lastProcInterval = procInterval;
                  procTimer = setInterval(tickProceduralBgm, procInterval);
                }
              }
            });
          } else {
            playPending = false;
          }
        }
        return;
      }
    }

    stopFileBgm();
    if (procTimer === null || lastProcInterval !== procInterval) {
      stopProceduralBgm();
      lastProcInterval = procInterval;
      procTimer = setInterval(tickProceduralBgm, procInterval);
    }
  }

  function unlock() {
    const first = !unlocked;
    unlocked = true;
    playBlockedUntilGesture = false;
    if (state.sfxEnabled || state.enabled) {
      ensureContext();
    }
    if (first || (shouldBgmPlay() && (!audioEl || audioEl.paused))) {
      updateBgmPlayback();
    }
  }

  function syncBgm(next = {}) {
    state = { ...state, ...next };
    const masterOn = typeof next.soundEnabled === 'boolean' ? next.soundEnabled : state.soundEnabled;
    const bgmOn = typeof next.bgmEnabled === 'boolean' ? next.bgmEnabled : state.bgmEnabled;
    state.soundEnabled = Boolean(masterOn);
    state.bgmEnabled = Boolean(bgmOn);
    state.sfxEnabled = state.soundEnabled;
    state.enabled = Boolean(state.soundEnabled && state.bgmEnabled);
    updateBgmPlayback();
  }

  function setCustomBgmFile(file) {
    if (!file) return { ok: false, error: '파일이 선택되지 않았습니다.' };
    try {
      if (customBgmUrl && typeof URL !== 'undefined' && URL.revokeObjectURL) {
        URL.revokeObjectURL(customBgmUrl);
      }
      customBgmUrl = URL.createObjectURL(file);
      customBgmName = file.name || '사용자 배경음악';
      fileBgmFailed = false;
      unlocked = true;
      playBlockedUntilGesture = false;
      ensureContext();
      updateBgmPlayback();
      return { ok: true, name: customBgmName };
    } catch {
      return { ok: false, error: '오디오 파일을 불러오지 못했습니다.' };
    }
  }

  function clearCustomBgm() {
    if (customBgmUrl && typeof URL !== 'undefined' && URL.revokeObjectURL) {
      URL.revokeObjectURL(customBgmUrl);
    }
    customBgmUrl = '';
    customBgmName = '';
    fileBgmFailed = false;
    playGen += 1;
    playPending = false;
    if (audioEl) {
      audioEl.dataset.src = '';
      try { audioEl.pause(); } catch {}
    }
    updateBgmPlayback();
  }

  function playComboRiseSfx(combo = 2) {
    const c = Math.max(2, Math.floor(Number(combo) || 2));
    if (c >= 5) {
      playTone(659.25, 0.08, 'triangle', 0.065, null, 0.05);
      playTone(830.61, 0.08, 'triangle', 0.07, null, 0.10);
      playTone(987.77, 0.09, 'triangle', 0.075, null, 0.15);
      playTone(1318.51, 0.22, 'sine', 0.085, null, 0.21);
      playTone(1975.53, 0.16, 'triangle', 0.035, null, 0.22);
    } else if (c >= 3) {
      playTone(587.33, 0.08, 'triangle', 0.062, null, 0.05);
      playTone(739.99, 0.08, 'triangle', 0.068, null, 0.10);
      playTone(880.0, 0.09, 'triangle', 0.072, null, 0.15);
      playTone(1174.66, 0.20, 'sine', 0.082, null, 0.21);
      playTone(1760.0, 0.14, 'triangle', 0.03, null, 0.22);
    } else {
      playTone(523.25, 0.075, 'triangle', 0.058, null, 0.06);
      playTone(659.25, 0.08, 'triangle', 0.064, null, 0.12);
      playTone(783.99, 0.15, 'sine', 0.07, null, 0.18);
    }
  }

  function playSfx(eventType, detail = {}) {
    if (!state.sfxEnabled || !unlocked) return;
    switch (eventType) {
      case 'pickup':
        playTone(430, 0.055, 'sine', 0.055, 620);
        playTone(720, 0.04, 'triangle', 0.025, 860, 0.015);
        break;
      case 'drop':
        playTone(300, 0.055, 'sine', 0.055, 190);
        break;
      case 'plate':
        playTone(1480, 0.06, 'sine', 0.045, 1220);
        playTone(2210, 0.05, 'triangle', 0.025, 1900, 0.012);
        break;
      case 'chop':
        playTone(210, 0.05, 'square', 0.032, 95);
        playNoise(0.045, 'bandpass', 1500, 700, 0.055, 1.5);
        break;
      case 'chop_done':
        playTone(523, 0.08, 'triangle', 0.07);
        playTone(659, 0.11, 'triangle', 0.07, null, 0.07);
        playTone(784, 0.12, 'triangle', 0.05, null, 0.13);
        break;
      case 'mix':
        playTone(290, 0.07, 'sawtooth', 0.024, 460);
        playNoise(0.07, 'bandpass', 900, 1800, 0.03, 2.2);
        break;
      case 'mix_done':
        playTone(587, 0.09, 'triangle', 0.07);
        playTone(880, 0.14, 'sine', 0.07, null, 0.075);
        break;
      case 'cook_start':
        playNoise(0.24, 'highpass', 2400, 4200, 0.045, 0.7);
        playTone(280, 0.06, 'sine', 0.03, 200);
        break;
      case 'cook_done':
        playTone(523, 0.08, 'triangle', 0.075);
        playTone(659, 0.08, 'triangle', 0.075, null, 0.075);
        playTone(1046, 0.16, 'sine', 0.065, null, 0.15);
        break;
      case 'wash':
        playNoise(0.09, 'bandpass', 1800, 3100, 0.048, 0.9);
        playTone(560, 0.06, 'sine', 0.026, 820);
        break;
      case 'wash_done':
        playTone(784, 0.09, 'sine', 0.07);
        playTone(1174, 0.15, 'sine', 0.065, null, 0.07);
        break;
      case 'serve': {
        const combo = Number(detail.combo) || 1;
        const comboBoost = Math.min(combo, 6) * 28;
        // Classic bright service bell ding + warm sparkle
        playTone(1046 + comboBoost, 0.24, 'sine', 0.095);
        playTone(2093 + comboBoost * 1.2, 0.18, 'triangle', 0.04);
        playTone(1318 + comboBoost, 0.2, 'sine', 0.08, null, 0.09);
        if (combo >= 2) {
          playComboRiseSfx(combo);
        }
        break;
      }
      case 'combo':
      case 'fever':
        playComboRiseSfx(Math.max(eventType === 'fever' ? 3 : 2, Number(detail.combo) || 2));
        break;
      case 'wrong_serve':
        playTone(320, 0.09, 'triangle', 0.06, 210);
        if (detail.comboBroken) {
          playTone(220, 0.14, 'sawtooth', 0.055, 145, 0.08);
        }
        break;
      case 'throw':
        playNoise(0.14, 'bandpass', 550, 2200, 0.065, 1.4);
        playTone(280, 0.1, 'triangle', 0.045, 640);
        break;
      case 'catch':
        playTone(420, 0.055, 'triangle', 0.08, 190);
        playTone(1180, 0.035, 'sine', 0.045, 880, 0.008);
        playNoise(0.03, 'bandpass', 1900, 900, 0.04, 1.8);
        break;
      case 'fire_start':
        playNoise(0.28, 'lowpass', 950, 320, 0.07, 0.9);
        playTone(520, 0.1, 'sawtooth', 0.055, 680);
        playTone(680, 0.14, 'sawtooth', 0.06, 880, 0.11);
        break;
      case 'extinguish_spray':
        playNoise(0.18, 'bandpass', 2400, 3800, 0.055, 0.7);
        break;
      case 'fire_extinguished':
        playNoise(0.16, 'highpass', 2200, 1100, 0.045, 0.8);
        playTone(587.33, 0.08, 'triangle', 0.075, null, 0.04);
        playTone(783.99, 0.09, 'triangle', 0.075, null, 0.11);
        playTone(1046.5, 0.18, 'sine', 0.085, null, 0.18);
        break;
      case 'dash':
        playNoise(0.18, 'bandpass', 650, 2600, 0.075, 0.8);
        playTone(340, 0.14, 'triangle', 0.06, 980);
        break;
      case 'dash_cd':
        playTone(180, 0.04, 'triangle', 0.03, 140);
        break;
      case 'bonk':
        // Low impact thud + soft noise puff
        playTone(155, 0.12, 'triangle', 0.11, 52);
        playNoise(0.09, 'lowpass', 720, 180, 0.085, 1.0);
        // Cartoon '띠용~' spring pitch bend
        playTone(230, 0.24, 'sine', 0.085, 620, 0.055);
        playTone(580, 0.2, 'triangle', 0.06, 310, 0.16);
        // Dizzy star twinkle
        playTone(1174, 0.08, 'sine', 0.04, 1568, 0.24);
        playTone(1396, 0.1, 'sine', 0.035, 1760, 0.32);
        break;
      case 'new_order':
        playTone(659, 0.1, 'sine', 0.06);
        playTone(880, 0.14, 'sine', 0.06, null, 0.09);
        break;
      case 'customer_impatient':
        if (detail.level === 2) {
          playTone(392, 0.08, 'sawtooth', 0.045, 340);
          playTone(349, 0.1, 'sawtooth', 0.05, 277, 0.1);
        } else {
          playTone(466, 0.07, 'triangle', 0.04, 392);
        }
        break;
      case 'burn':
        playNoise(0.22, 'lowpass', 1800, 600, 0.06, 1.0);
        playTone(260, 0.14, 'sawtooth', 0.065, 130);
        playTone(195, 0.18, 'sawtooth', 0.065, 100, 0.12);
        break;
      case 'expire':
        playTone(280, 0.14, 'sawtooth', 0.065, 150);
        playTone(200, 0.2, 'sawtooth', 0.07, 92, 0.13);
        playNoise(0.14, 'lowpass', 900, 300, 0.045, 1.2, 0.12);
        break;
      case 'time_bonus':
        playTone(659, 0.08, 'sine', 0.065);
        playTone(880, 0.08, 'sine', 0.065, null, 0.065);
        playTone(1174, 0.12, 'triangle', 0.065, null, 0.13);
        break;
      case 'time_penalty':
        playTone(300, 0.11, 'sawtooth', 0.065, 210);
        playTone(210, 0.18, 'sawtooth', 0.07, 130, 0.1);
        break;
      case 'difficulty_up':
        playTone(392, 0.1, 'square', 0.04);
        playTone(523, 0.1, 'square', 0.04, null, 0.09);
        playTone(698, 0.18, 'sawtooth', 0.045, null, 0.18);
        break;
      case 'rush':
        playTone(587, 0.12, 'square', 0.05);
        playTone(784, 0.12, 'square', 0.05, null, 0.13);
        playTone(1046, 0.24, 'square', 0.055, null, 0.26);
        break;
      case 'quiz_ok':
        playTone(523, 0.09, 'triangle', 0.08);
        playTone(659, 0.09, 'triangle', 0.08, null, 0.075);
        playTone(784, 0.14, 'triangle', 0.08, null, 0.15);
        if (detail.firstTry) {
          playTone(1046, 0.22, 'sine', 0.075, null, 0.22);
        }
        break;
      case 'quiz_fail':
        playTone(280, 0.12, 'triangle', 0.07, 185);
        break;
      case 'trash':
        playTone(170, 0.09, 'sawtooth', 0.04, 78);
        playNoise(0.08, 'lowpass', 1000, 350, 0.04, 1.0);
        break;
      case 'hint':
        playTone(250, 0.06, 'triangle', 0.035, 190);
        break;
      case 'gameover':
        playTone(523, 0.14, 'triangle', 0.075);
        playTone(659, 0.14, 'triangle', 0.075, null, 0.13);
        playTone(784, 0.16, 'triangle', 0.075, null, 0.26);
        playTone(1046, 0.34, 'sine', 0.085, null, 0.40);
        break;
      default:
        break;
    }
  }

  return {
    ensureContext,
    unlock,
    syncBgm,
    playSfx,
    setCustomBgmFile,
    clearCustomBgm,
    getBgmInfo: () => ({
      customName: customBgmName,
      assetName: BGM_ASSET_NAME,
      activeName: customBgmUrl && !fileBgmFailed ? customBgmName : (BGM_ASSET_PATH && !fileBgmFailed ? BGM_ASSET_NAME : '기본 멜로디'),
      hasAsset: Boolean(BGM_ASSET_PATH),
      mode: customBgmUrl && !fileBgmFailed ? 'custom' : (BGM_ASSET_PATH && !fileBgmFailed ? 'asset' : 'procedural'),
      unlocked,
      playing: Boolean((audioEl && !audioEl.paused) || procTimer !== null),
      soundEnabled: state.soundEnabled,
      bgmEnabled: state.bgmEnabled,
      volume: state.volume,
      fever: Boolean(state.fever),
      playbackRate: computeBgmPlaybackRate(state),
    }),
  };
}
