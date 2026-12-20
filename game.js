/**
 * Cooking Quiz Studio — Entrypoint Controller (Input, Audio, Loop & HUD Sync).
 *
 * Connects:
 * - store.js (localStore state adapter)
 * - kitchen.js (shared layout & recipe definitions)
 * - quiz.js (culinary quiz bank)
 * - render2d.js (60Hz optimized 2D canvas renderer)
 */

import { RECIPES, getItemDisplayName, getActionHint } from './kitchen.js';
import { drawQuiz, evaluateQuiz } from './quiz.js';
import { localStore, MAX_ORDERS, DEFAULT_PLAYER_ID } from './store.js';
import { createRenderer2D } from './render2d.js';

const store = localStore;

const canvas = document.getElementById('game-canvas');
const renderer = createRenderer2D(canvas);

// DOM references
const bodyEl = document.body;
const ordersContainer = document.getElementById('orders-container');
const comboBadge = document.getElementById('combo-badge');
const statusPill = document.getElementById('status-pill');
const hudTimer = document.getElementById('hud-timer');
const hudScore = document.getElementById('hud-score');
const rushPill = document.getElementById('rush-pill');
const rushBanner = document.getElementById('rush-banner');
const toastBanner = document.getElementById('toast-banner');
const heldText = document.getElementById('held-text');

const joystickZone = document.getElementById('joystick-zone');
const joystickBase = document.getElementById('joystick-base');
const joystickKnob = document.getElementById('joystick-knob');
const btnUse = document.getElementById('btn-use');
const btnUseSub = document.getElementById('btn-use-sub');
const btnOrder = document.getElementById('btn-order');
const btnOrderCount = document.getElementById('btn-order-count');

const btnSettings = document.getElementById('btn-settings');
const btnExit = document.getElementById('btn-exit');

const titleScreen = document.getElementById('title-screen');
const titleHighScore = document.getElementById('title-highscore');
const btnStart = document.getElementById('btn-start');
const btnHowTo = document.getElementById('btn-how-to');

const quizModal = document.getElementById('quiz-modal');
const quizCategory = document.getElementById('quiz-category');
const quizQuestion = document.getElementById('quiz-question');
const quizChoices = [0, 1, 2, 3].map((i) => document.getElementById(`quiz-choice-${i}`));
const quizFeedback = document.getElementById('quiz-feedback');
const quizResultTitle = document.getElementById('quiz-result-title');
const quizExplanation = document.getElementById('quiz-explanation');
const quizSpawnedNote = document.getElementById('quiz-spawned-note');
const btnQuizContinue = document.getElementById('btn-quiz-continue');

const settingsModal = document.getElementById('settings-modal');
const btnSettingsClose = document.getElementById('btn-settings-close');
const toggleSoundBtn = document.getElementById('toggle-sound');
const touchModeBtns = [
  document.getElementById('touch-mode-auto'),
  document.getElementById('touch-mode-always'),
  document.getElementById('touch-mode-hidden'),
];
const recipeGuideGrid = document.getElementById('recipe-guide-grid');

const exitModal = document.getElementById('exit-modal');
const btnExitCancel = document.getElementById('btn-exit-cancel');
const btnExitConfirm = document.getElementById('btn-exit-confirm');

const gameoverModal = document.getElementById('gameover-modal');
const gameoverStars = document.getElementById('gameover-stars');
const finalScore = document.getElementById('final-score');
const finalHighScore = document.getElementById('final-highscore');
const statServed = document.getElementById('stat-served');
const statCombo = document.getElementById('stat-combo');
const statQuiz = document.getElementById('stat-quiz');
const statWashed = document.getElementById('stat-washed');
const btnRestart = document.getElementById('btn-restart');
const btnToTitle = document.getElementById('btn-to-title');

// Runtime UI state
let autoTouchDetected = false;
let usedQuizIds = [];
let renderedOrderKey = '';
let renderedQuizId = null;
let orderCardNodes = new Map();
let settingsOpen = false;
let exitOpen = false;
let lastFrameTime = performance.now();
let lastHudTick = 0;

// Web Audio procedural SFX (lightweight, zero external audio assets)
let audioCtx = null;

function ensureAudio() {
  if (!store.getState().settings.soundEnabled) return null;
  if (!audioCtx && typeof window !== 'undefined') {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq, duration = 0.08, type = 'triangle', gainVal = 0.08, endFreq = null) {
  const ctx = ensureAudio();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== null) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
  }
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(gainVal, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.01);
}

function playSfx(eventType) {
  if (!store.getState().settings.soundEnabled) return;
  switch (eventType) {
    case 'chop':
      playTone(220, 0.05, 'square', 0.035, 110);
      break;
    case 'mix':
      playTone(300, 0.06, 'sawtooth', 0.025, 420);
      break;
    case 'wash':
      playTone(540, 0.06, 'sine', 0.03, 760);
      break;
    case 'chop_done':
    case 'mix_done':
    case 'cook_done':
    case 'wash_done':
      playTone(523, 0.09, 'triangle', 0.07);
      setTimeout(() => playTone(659, 0.12, 'triangle', 0.07), 75);
      break;
    case 'serve':
      playTone(880, 0.12, 'sine', 0.09);
      setTimeout(() => playTone(1174, 0.18, 'sine', 0.09), 90);
      break;
    case 'burn':
    case 'expire':
      playTone(240, 0.16, 'sawtooth', 0.06, 120);
      setTimeout(() => playTone(180, 0.2, 'sawtooth', 0.06, 95), 140);
      break;
    case 'rush':
      playTone(587, 0.13, 'square', 0.05);
      setTimeout(() => playTone(784, 0.13, 'square', 0.05), 140);
      setTimeout(() => playTone(1046, 0.24, 'square', 0.05), 280);
      break;
    case 'quiz_ok':
      playTone(523, 0.09, 'triangle', 0.08);
      setTimeout(() => playTone(659, 0.09, 'triangle', 0.08), 80);
      setTimeout(() => playTone(784, 0.18, 'triangle', 0.08), 160);
      break;
    case 'quiz_fail':
      playTone(300, 0.14, 'triangle', 0.07, 220);
      break;
    case 'pickup':
      playTone(420, 0.05, 'sine', 0.05, 560);
      break;
    case 'drop':
      playTone(320, 0.05, 'sine', 0.05, 220);
      break;
    case 'trash':
      playTone(170, 0.09, 'sawtooth', 0.04, 80);
      break;
    default:
      break;
  }
}

// Build static 6-recipe guide inside settings modal
function renderRecipeGuide() {
  recipeGuideGrid.innerHTML = '';
  for (const recipe of RECIPES) {
    const card = document.createElement('div');
    card.className = 'recipe-item';

    const head = document.createElement('div');
    head.className = 'recipe-item-head';
    const title = document.createElement('strong');
    title.textContent = recipe.name;
    const score = document.createElement('span');
    score.className = 'recipe-score';
    score.textContent = `${recipe.baseScore}점 · ${recipe.timeLimit}초`;
    head.append(title, score);

    const steps = document.createElement('div');
    steps.className = 'recipe-steps';
    steps.textContent = recipe.steps.join(' → ');

    card.append(head, steps);
    recipeGuideGrid.appendChild(card);
  }
}

// Input mode synchronization (touch / S-Pen auto detection)
function applyInputMode() {
  const modePref = store.getState().settings.touchMode;
  let resolved = 'keyboard';
  if (modePref === 'always') resolved = 'touch';
  else if (modePref === 'hidden') resolved = 'keyboard';
  else resolved = autoTouchDetected ? 'touch' : 'keyboard';
  bodyEl.dataset.inputMode = resolved;
}

window.addEventListener(
  'pointerdown',
  (e) => {
    ensureAudio();
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      if (!autoTouchDetected) {
        autoTouchDetected = true;
        applyInputMode();
      }
    }
  },
  { passive: true },
);

// Helper formatting
function formatTime(seconds) {
  const total = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// Sync order cards efficiently without recreating DOM every frame
function syncOrders(state) {
  const key = state.orders.map((o) => o.uid).join(',');
  if (key !== renderedOrderKey) {
    renderedOrderKey = key;
    ordersContainer.innerHTML = '';
    orderCardNodes.clear();

    if (state.orders.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'order-empty';
      empty.textContent = '주문 대기 중 · 주문 받기를 눌러주세요!';
      ordersContainer.appendChild(empty);
      return;
    }

    for (const order of state.orders) {
      const card = document.createElement('article');
      card.className = `order-card${order.isQuizBonus ? ' order-bonus' : ''}`;

      const head = document.createElement('div');
      head.className = 'order-card-head';
      head.style.background = order.color;

      const title = document.createElement('span');
      title.className = 'order-card-title';
      title.textContent = order.shortName;
      head.appendChild(title);

      if (order.isQuizBonus) {
        const tag = document.createElement('span');
        tag.className = 'order-bonus-tag';
        tag.textContent = `+${order.bonusScore}`;
        head.appendChild(tag);
      }

      const ings = document.createElement('div');
      ings.className = 'order-ingredients';
      for (const ing of order.ingredients) {
        const chip = document.createElement('span');
        chip.className = 'order-ing-chip';
        chip.textContent = `${ing.icon}${ing.label.split(' ').pop()}`;
        ings.appendChild(chip);
      }

      const timerWrap = document.createElement('div');
      timerWrap.className = 'order-timer-wrap';
      const track = document.createElement('div');
      track.className = 'order-timer-track';
      const fill = document.createElement('div');
      fill.className = 'order-timer-fill';
      track.appendChild(fill);
      const sec = document.createElement('span');
      sec.className = 'order-timer-sec';
      timerWrap.append(track, sec);

      card.append(head, ings, timerWrap);
      ordersContainer.appendChild(card);
      orderCardNodes.set(order.uid, { card, fill, sec });
    }
  }

  for (const order of state.orders) {
    const refs = orderCardNodes.get(order.uid);
    if (!refs) continue;
    const ratio = Math.max(0, Math.min(1, order.timeLeft / order.timeLimit));
    refs.fill.style.width = `${Math.round(ratio * 100)}%`;
    refs.fill.classList.toggle('warn', ratio <= 0.5 && ratio > 0.25);
    refs.fill.classList.toggle('danger', ratio <= 0.25);
    refs.card.classList.toggle('order-urgent', ratio <= 0.25);
    refs.sec.textContent = `${Math.ceil(order.timeLeft)}s`;
  }
}

function syncQuizModal(state) {
  const aq = state.activeQuiz;
  if (!aq) {
    quizModal.classList.add('hidden');
    renderedQuizId = null;
    return;
  }

  quizModal.classList.remove('hidden');
  const { quiz, result } = aq;

  if (renderedQuizId !== quiz.id) {
    renderedQuizId = quiz.id;
    quizCategory.textContent = quiz.category;
    quizQuestion.textContent = quiz.question;
    quizChoices.forEach((btn, idx) => {
      btn.textContent = `${idx + 1}. ${quiz.choices[idx]}`;
      btn.disabled = false;
      btn.classList.remove('correct', 'wrong');
    });
  }

  if (result) {
    quizChoices.forEach((btn, idx) => {
      btn.disabled = true;
      if (idx === result.correctIndex) btn.classList.add('correct');
      else if (idx === result.choiceIndex && !result.correct) btn.classList.add('wrong');
    });
    quizFeedback.classList.remove('hidden', 'ok', 'fail');
    quizFeedback.classList.add(result.correct ? 'ok' : 'fail');
    quizResultTitle.textContent = result.correct
      ? `정답이에요! (+${result.bonusScore}점 · +${result.bonusTime}초)`
      : '아쉽네요! 다음엔 맞혀볼까요?';
    quizExplanation.textContent = result.explanation;
    quizSpawnedNote.textContent = aq.spawnedOrderName
      ? `새 주문 추가: ${aq.spawnedOrderName}`
      : '';
  } else {
    quizFeedback.classList.add('hidden');
  }
}

function syncSettingsModal(state) {
  settingsModal.classList.toggle('hidden', !settingsOpen);
  toggleSoundBtn.textContent = state.settings.soundEnabled ? '켜짐' : '꺼짐';
  toggleSoundBtn.classList.toggle('on', state.settings.soundEnabled);
  toggleSoundBtn.setAttribute('aria-pressed', String(state.settings.soundEnabled));
  for (const btn of touchModeBtns) {
    btn.classList.toggle('active', btn.dataset.mode === state.settings.touchMode);
  }
}

function syncGameOver(state) {
  if (state.phase !== 'gameover') {
    gameoverModal.classList.add('hidden');
    return;
  }
  gameoverModal.classList.remove('hidden');
  const starCount = state.score >= 800 ? 3 : state.score >= 420 ? 2 : state.score >= 120 ? 1 : 0;
  gameoverStars.textContent = '★'.repeat(starCount) + '☆'.repeat(3 - starCount);
  finalScore.textContent = `${state.score.toLocaleString()}점`;
  finalHighScore.textContent = `최고 기록 ${state.highScore.toLocaleString()}점`;
  statServed.textContent = `${state.servedCount}건`;
  statCombo.textContent = `${state.maxCombo}회`;
  statQuiz.textContent = `${state.quizStats.correct}/${state.quizStats.asked}`;
  statWashed.textContent = `${state.washedCount}개`;
}

function syncHud(state) {
  bodyEl.dataset.phase = state.phase;
  applyInputMode();

  titleScreen.classList.toggle('hidden', state.phase !== 'title');
  titleHighScore.textContent = state.highScore.toLocaleString();

  hudTimer.textContent = formatTime(state.timeLeft);
  hudScore.textContent = state.score.toLocaleString();
  statusPill.classList.toggle('rush-active', state.isRushTime && state.phase === 'playing');
  rushPill.classList.toggle('hidden', !(state.isRushTime && state.phase === 'playing'));
  rushBanner.classList.toggle('hidden', !(state.rushBannerTimer > 0 && state.phase === 'playing'));

  if (state.combo >= 2 && state.phase === 'playing') {
    comboBadge.classList.remove('hidden');
    comboBadge.textContent = `${state.combo}콤보! (+${Math.min(state.combo - 1, 5) * 20}점)`;
  } else {
    comboBadge.classList.add('hidden');
  }

  if (state.toast) {
    toastBanner.className = `tone-${state.toast.tone}`;
    toastBanner.textContent = state.toast.text;
  } else {
    toastBanner.className = 'hidden';
  }

  const player = state.players[DEFAULT_PLAYER_ID];
  heldText.textContent = getItemDisplayName(player?.heldItem);

  // Contextual sub-label for the right-bottom `사용하기` button
  const targetStation = player?.targetStationKey ? state.stations[player.targetStationKey] : null;
  btnUseSub.textContent = getActionHint(targetStation, player?.heldItem, state.orders);

  btnOrderCount.textContent = `${state.orders.length}/${MAX_ORDERS}`;
  btnOrder.classList.toggle('full', state.orders.length >= MAX_ORDERS);

  syncOrders(state);
  syncQuizModal(state);
  syncSettingsModal(state);
  exitModal.classList.toggle('hidden', !exitOpen);
  syncGameOver(state);
}

// Store subscriptions
store.subscribe(syncHud);
store.onEvent((evt) => {
  renderer.pushEffect(evt);
  playSfx(evt.type);
});

// Quiz trigger helper
function requestOrderQuiz() {
  const state = store.getState();
  if (state.phase !== 'playing' || state.paused || state.activeQuiz) return;
  const quiz = drawQuiz(usedQuizIds);
  usedQuizIds.push(quiz.id);
  if (usedQuizIds.length >= 24) usedQuizIds = [quiz.id];
  resetAllInputs();
  store.dispatch({ type: 'OPEN_ORDER_QUIZ', payload: { quiz } });
}

function submitQuizChoice(index) {
  const aq = store.getState().activeQuiz;
  if (!aq || aq.result) return;
  const evaluation = evaluateQuiz(aq.quiz, index);
  store.dispatch({
    type: 'SUBMIT_QUIZ_ANSWER',
    payload: { choiceIndex: index, evaluation },
  });
}

// Modal & top utility button handlers
btnStart.addEventListener('click', () => {
  ensureAudio();
  settingsOpen = false;
  exitOpen = false;
  usedQuizIds = [];
  store.dispatch({ type: 'START_GAME' });
});

btnHowTo.addEventListener('click', () => {
  ensureAudio();
  settingsOpen = true;
  syncSettingsModal(store.getState());
});

btnSettings.addEventListener('click', () => {
  ensureAudio();
  resetAllInputs();
  settingsOpen = true;
  if (store.getState().phase === 'playing') {
    store.dispatch({ type: 'PAUSE_GAME' });
  } else {
    syncSettingsModal(store.getState());
  }
});

btnSettingsClose.addEventListener('click', () => {
  settingsOpen = false;
  if (store.getState().phase === 'playing' && !exitOpen) {
    store.dispatch({ type: 'RESUME_GAME' });
  } else {
    syncSettingsModal(store.getState());
  }
});

toggleSoundBtn.addEventListener('click', () => {
  const current = store.getState().settings.soundEnabled;
  store.dispatch({ type: 'UPDATE_SETTINGS', payload: { soundEnabled: !current } });
});

for (const btn of touchModeBtns) {
  btn.addEventListener('click', () => {
    store.dispatch({ type: 'UPDATE_SETTINGS', payload: { touchMode: btn.dataset.mode } });
  });
}

btnExit.addEventListener('click', () => {
  ensureAudio();
  resetAllInputs();
  exitOpen = true;
  if (store.getState().phase === 'playing') {
    store.dispatch({ type: 'PAUSE_GAME' });
  } else {
    exitModal.classList.remove('hidden');
  }
});

btnExitCancel.addEventListener('click', () => {
  exitOpen = false;
  if (store.getState().phase === 'playing' && !settingsOpen) {
    store.dispatch({ type: 'RESUME_GAME' });
  } else {
    exitModal.classList.add('hidden');
  }
});

btnExitConfirm.addEventListener('click', () => {
  exitOpen = false;
  settingsOpen = false;
  resetAllInputs();
  store.dispatch({ type: 'RETURN_TO_TITLE' });
});

btnRestart.addEventListener('click', () => {
  ensureAudio();
  usedQuizIds = [];
  store.dispatch({ type: 'START_GAME' });
});

btnToTitle.addEventListener('click', () => {
  store.dispatch({ type: 'RETURN_TO_TITLE' });
});

quizChoices.forEach((btn, idx) => {
  btn.addEventListener('click', () => submitQuizChoice(idx));
});

btnQuizContinue.addEventListener('click', () => {
  store.dispatch({ type: 'CLOSE_QUIZ' });
});

// Touch / S-Pen Floating Left Joystick
const JOYSTICK_RADIUS = 52;
const JOYSTICK_DEADZONE = 9;
let joystickPointerId = null;
let joystickOriginX = 0;
let joystickOriginY = 0;

function releaseJoystick() {
  joystickPointerId = null;
  joystickZone.classList.remove('active');
  joystickKnob.style.transform = 'translate3d(0, 0, 0)';
  store.dispatch({ type: 'SET_PLAYER_INPUT', payload: { moveX: 0, moveY: 0 } });
}

joystickZone.addEventListener('pointerdown', (e) => {
  if (store.getState().phase !== 'playing' || store.getState().paused || store.getState().activeQuiz) return;
  if (e.pointerType === 'pen' && e.buttons === 0) return;
  if (joystickPointerId !== null) return;
  e.preventDefault();
  ensureAudio();

  joystickPointerId = e.pointerId;
  joystickZone.setPointerCapture(e.pointerId);

  const zoneRect = joystickZone.getBoundingClientRect();
  const minX = 68;
  const maxX = zoneRect.width - 68;
  const minY = 68;
  const maxY = zoneRect.height - 68;

  const lx = Math.max(minX, Math.min(maxX, e.clientX - zoneRect.left));
  const ly = Math.max(minY, Math.min(maxY, e.clientY - zoneRect.top));

  joystickOriginX = zoneRect.left + lx;
  joystickOriginY = zoneRect.top + ly;

  joystickBase.style.left = `${lx}px`;
  joystickBase.style.top = `${ly}px`;
  joystickKnob.style.transform = 'translate3d(0, 0, 0)';
  joystickZone.classList.add('active');
});

joystickZone.addEventListener('pointermove', (e) => {
  if (e.pointerId !== joystickPointerId) return;
  e.preventDefault();
  const dx = e.clientX - joystickOriginX;
  const dy = e.clientY - joystickOriginY;
  const dist = Math.hypot(dx, dy);

  if (dist < JOYSTICK_DEADZONE) {
    joystickKnob.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    store.dispatch({ type: 'SET_PLAYER_INPUT', payload: { moveX: 0, moveY: 0 } });
    return;
  }

  const clamped = Math.min(dist, JOYSTICK_RADIUS);
  const nx = dx / dist;
  const ny = dy / dist;
  const kx = nx * clamped;
  const ky = ny * clamped;
  joystickKnob.style.transform = `translate3d(${kx}px, ${ky}px, 0)`;

  const strength = (clamped - JOYSTICK_DEADZONE) / (JOYSTICK_RADIUS - JOYSTICK_DEADZONE);
  store.dispatch({
    type: 'SET_PLAYER_INPUT',
    payload: { moveX: nx * Math.max(0.25, strength), moveY: ny * Math.max(0.25, strength) },
  });
});

joystickZone.addEventListener('pointerup', (e) => {
  if (e.pointerId === joystickPointerId) releaseJoystick();
});
joystickZone.addEventListener('pointercancel', (e) => {
  if (e.pointerId === joystickPointerId) releaseJoystick();
});
joystickZone.addEventListener('lostpointercapture', (e) => {
  if (e.pointerId === joystickPointerId) releaseJoystick();
});

// Right-bottom 2 buttons (`사용하기` supports Tap + Hold; `주문 받기` opens Quiz)
let usePointerId = null;

function releaseUseButton() {
  usePointerId = null;
  btnUse.classList.remove('pressed');
  store.dispatch({ type: 'INTERACT_HOLD', payload: { active: false } });
}

btnUse.addEventListener('pointerdown', (e) => {
  if (store.getState().phase !== 'playing' || store.getState().paused || store.getState().activeQuiz) return;
  if (e.pointerType === 'pen' && e.buttons === 0) return;
  e.preventDefault();
  ensureAudio();
  usePointerId = e.pointerId;
  btnUse.setPointerCapture(e.pointerId);
  btnUse.classList.add('pressed');
  store.dispatch({ type: 'INTERACT_PRESS' });
  store.dispatch({ type: 'INTERACT_HOLD', payload: { active: true } });
});

btnUse.addEventListener('pointerup', (e) => {
  if (e.pointerId === usePointerId) releaseUseButton();
});
btnUse.addEventListener('pointercancel', (e) => {
  if (e.pointerId === usePointerId) releaseUseButton();
});
btnUse.addEventListener('lostpointercapture', (e) => {
  if (e.pointerId === usePointerId) releaseUseButton();
});

btnOrder.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'pen' && e.buttons === 0) return;
  e.preventDefault();
  ensureAudio();
  requestOrderQuiz();
});

// Keyboard support (simultaneous with touch/S-Pen)
const pressedKeys = new Set();

function syncKeyboardVector() {
  if (joystickPointerId !== null) return;
  let mx = 0;
  let my = 0;
  if (pressedKeys.has('KeyA') || pressedKeys.has('ArrowLeft')) mx -= 1;
  if (pressedKeys.has('KeyD') || pressedKeys.has('ArrowRight')) mx += 1;
  if (pressedKeys.has('KeyW') || pressedKeys.has('ArrowUp')) my -= 1;
  if (pressedKeys.has('KeyS') || pressedKeys.has('ArrowDown')) my += 1;
  store.dispatch({ type: 'SET_PLAYER_INPUT', payload: { moveX: mx, moveY: my } });
}

function resetAllInputs() {
  pressedKeys.clear();
  releaseJoystick();
  releaseUseButton();
}

window.addEventListener('keydown', (e) => {
  const state = store.getState();

  if (e.code === 'Escape') {
    if (settingsOpen) {
      btnSettingsClose.click();
    } else if (exitOpen) {
      btnExitCancel.click();
    } else if (state.phase === 'playing' && !state.activeQuiz) {
      btnSettings.click();
    }
    return;
  }

  // Quiz number shortcuts (1~4)
  if (state.activeQuiz) {
    if (!state.activeQuiz.result) {
      if (['Digit1', 'Digit2', 'Digit3', 'Digit4'].includes(e.code)) {
        const idx = Number(e.code.replace('Digit', '')) - 1;
        submitQuizChoice(idx);
      }
    } else if (e.code === 'Enter' || e.code === 'Space') {
      e.preventDefault();
      store.dispatch({ type: 'CLOSE_QUIZ' });
    }
    return;
  }

  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
    e.preventDefault();
  }

  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
    pressedKeys.add(e.code);
    syncKeyboardVector();
    return;
  }

  if (e.code === 'KeyE' || e.code === 'Space') {
    if (!e.repeat && state.phase === 'playing' && !state.paused) {
      ensureAudio();
      store.dispatch({ type: 'INTERACT_PRESS' });
      store.dispatch({ type: 'INTERACT_HOLD', payload: { active: true } });
    }
    return;
  }

  if (e.code === 'KeyQ' && !e.repeat && state.phase === 'playing' && !state.paused) {
    ensureAudio();
    requestOrderQuiz();
  }
});

window.addEventListener('keyup', (e) => {
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
    pressedKeys.delete(e.code);
    syncKeyboardVector();
    return;
  }
  if (e.code === 'KeyE' || e.code === 'Space') {
    if (usePointerId === null) {
      store.dispatch({ type: 'INTERACT_HOLD', payload: { active: false } });
    }
  }
});

window.addEventListener('blur', resetAllInputs);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) resetAllInputs();
});

window.addEventListener('resize', () => renderer.resize());
window.addEventListener('orientationchange', () => {
  setTimeout(() => renderer.resize(), 120);
});

// Initialize UI & start 60Hz game loop
renderRecipeGuide();
syncHud(store.getState());
renderer.resize();

function loop(now) {
  const dt = Math.min((now - lastFrameTime) / 1000, 0.05);
  lastFrameTime = now;

  store.tick(dt);
  const state = store.getState();
  renderer.render(state, dt);

  // Smooth 10Hz order countdown bar refresh
  if (now - lastHudTick >= 100 && state.phase === 'playing' && !state.paused && !state.activeQuiz) {
    lastHudTick = now;
    syncOrders(state);
  }

  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
