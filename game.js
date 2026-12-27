/**
 * Cooking Quiz Studio — Entrypoint Controller (Input, Audio, Loop, Studio & HUD Sync).
 *
 * Connects:
 * - store.js (localStore state adapter)
 * - kitchen.js (shared layout & recipe definitions)
 * - quiz.js (universal quiz library & URL sharing)
 * - studio.js (Question Studio editor modal)
 * - render2d.js (60Hz optimized 2D canvas renderer)
 */

import {
  RECIPES,
  getItemDisplayName,
  getActionHint,
  canThrowItem,
  getIngredientGuideParts,
  getRecipeSummaryLine,
  PUREE_EXPLAIN_TEXT,
} from './kitchen.js';
import {
  isSafeImageSrc,
  extractQuizTokenFromLocation,
  initQuizUnits,
  getQuizSetForUnits,
  formatActiveUnitsBadge,
  loadActiveUnitIds,
  pruneMissingUnitIds,
} from './quiz.js';
import {
  localStore,
  setActiveStore,
  MAX_ORDERS,
  DEFAULT_PLAYER_ID,
  DIFFICULTY_PRESETS,
  FLOOR_PICKUP_RADIUS,
  TIME_QUIZ_MAX_USES,
  TIME_QUIZ_BONUS_SEC,
  TIME_QUIZ_PENALTY_SEC,
  getQuizTriggerLabel,
  getComboMultiplier,
  isFeverCombo,
  computeMvpAwards,
  buildClassroomMvpEntries,
} from './store.js';
import { createRenderer2D } from './render2d.js';
import { createRenderer3D } from './render3d.js';
import { createQuizStudio } from './studio.js';
import { createAdminController } from './admin.js';
import { rankingService, createRankingModalController, resolveRankingUnit } from './ranking.js';
import { createAudioEngine } from './audio.js';
import {
  createClassroomController,
  extractRoomCodeFromLocation,
} from './classroom.js';

const audio = createAudioEngine();

let store = localStore;
let storeUnsub = null;
let storeEventUnsub = null;

const canvas2d = document.getElementById('game-canvas');
const canvas3d = document.getElementById('game-canvas-3d');
const fxLayer = document.getElementById('fx-layer');

let activeRenderer = null;
let activeRenderMode = '2d';
let active3DQuality = null;
let webglFallbackReason = null;

// Rolling FPS counter (updates DOM only while Settings is open)
let fpsFrames = 0;
let fpsLastTime = performance.now();
let currentFps = 60;

// DOM references
const bodyEl = document.body;
const feverEdgeGlow = document.getElementById('fever-edge-glow');
const ordersContainer = document.getElementById('orders-container');
const comboBadge = document.getElementById('combo-badge');
const speedBuffBadge = document.getElementById('speed-buff-badge');
const statusPill = document.getElementById('status-pill');
const hudTimer = document.getElementById('hud-timer');
const hudScore = document.getElementById('hud-score');
const rushPill = document.getElementById('rush-pill');
const difficultyPill = document.getElementById('difficulty-pill');
const btnTimeQuiz = document.getElementById('btn-time-quiz');
const timeQuizUsesBadge = document.getElementById('time-quiz-uses-badge');
const timeFloatFx = document.getElementById('time-float-fx');
const rushBanner = document.getElementById('rush-banner');
const toastBanner = document.getElementById('toast-banner');
const heldText = document.getElementById('held-text');

const joystickZone = document.getElementById('joystick-zone');
const joystickBase = document.getElementById('joystick-base');
const joystickKnob = document.getElementById('joystick-knob');
const btnUse = document.getElementById('btn-use');
const btnUseSub = document.getElementById('btn-use-sub');
const btnThrow = document.getElementById('btn-throw');
const btnThrowSub = document.getElementById('btn-throw-sub');
const btnDash = document.getElementById('btn-dash');
const btnDashSub = document.getElementById('btn-dash-sub');
const btnOrder = document.getElementById('btn-order');
const btnOrderSub = document.getElementById('btn-order-sub');
const btnOrderCount = document.getElementById('btn-order-count');

const btnRecipeHud = document.getElementById('btn-recipe-hud');
const btnSettings = document.getElementById('btn-settings');
const btnExit = document.getElementById('btn-exit');
const mixerGuideBanner = document.getElementById('mixer-guide-banner');

const titleScreen = document.getElementById('title-screen');
const titleHighScore = document.getElementById('title-highscore');
const titleActiveSetName = document.getElementById('title-active-set-name');
const btnStart = document.getElementById('btn-start');
const btnOpenClassroom = document.getElementById('btn-open-classroom');
const btnAdminTitle = document.getElementById('btn-admin-title');
const btnOpenRanking = document.getElementById('btn-open-ranking');
const btnRecipeTitle = document.getElementById('btn-recipe-title');
const btnHowTo = document.getElementById('btn-how-to');

const recipeBookModal = document.getElementById('recipeBookModal');
const recipeBookGrid = document.getElementById('recipe-book-grid');
const recipeBookPauseChip = document.getElementById('recipe-book-pause-chip');
const btnRecipeBookClose = document.getElementById('btn-recipe-book-close');

// #questionOverlay references
const questionOverlay = document.getElementById('questionOverlay');
const quizModeBadge = document.getElementById('quiz-mode-badge');
const quizSetBadge = document.getElementById('quiz-set-badge');
const quizCategory = document.getElementById('quiz-category');
const quizRewardBadge = document.getElementById('quiz-reward-badge');
const quizImageWrap = document.getElementById('quiz-image-wrap');
const quizImage = document.getElementById('quiz-image');
const quizQuestion = document.getElementById('quiz-question');
const quizRetryNote = document.getElementById('quiz-retry-note');
const quizChoices = [0, 1, 2, 3].map((i) => document.getElementById(`quiz-choice-${i}`));
const quizChoiceTexts = quizChoices.map((btn) => btn.querySelector('.choice-text'));
const quizFeedback = document.getElementById('quiz-feedback');
const quizResultTitle = document.getElementById('quiz-result-title');
const quizExplanation = document.getElementById('quiz-explanation');
const quizSpawnedNote = document.getElementById('quiz-spawned-note');
const btnQuizContinue = document.getElementById('btn-quiz-continue');

// Settings modal references
const settingsModal = document.getElementById('settings-modal');
const btnSettingsClose = document.getElementById('btn-settings-close');
const btnAdminSettings = document.getElementById('btn-admin-settings');
const tabSettingsMain = document.getElementById('tab-settings-main');
const tabSettingsRecipes = document.getElementById('tab-settings-recipes');
const settingsPanelMain = document.getElementById('settings-panel-main');
const settingsPanelRecipes = document.getElementById('settings-panel-recipes');
const perfModeEl = document.getElementById('perf-mode');
const perfFpsEl = document.getElementById('perf-fps');
const renderModeBtns = [
  document.getElementById('render-mode-3d'),
  document.getElementById('render-mode-2d'),
];
const renderQualityBtns = [
  document.getElementById('render-quality-auto'),
  document.getElementById('render-quality-low'),
  document.getElementById('render-quality-high'),
];
const settingsActiveSetDesc = document.getElementById('settings-active-set-desc');
const btnSettingsAdmin = document.getElementById('btn-settings-admin');
const settingsQuizTriggerBadge = document.getElementById('settings-quiz-trigger-badge');
const settingsQuizTriggerDesc = document.getElementById('settings-quiz-trigger-desc');
const difficultyPresetDesc = document.getElementById('difficulty-preset-desc');
const presetBtns = [
  document.getElementById('preset-easy'),
  document.getElementById('preset-normal'),
  document.getElementById('preset-hard'),
];
const rangeChopTaps = document.getElementById('range-chop-taps');
const valChopTaps = document.getElementById('val-chop-taps');
const rangeCookTime = document.getElementById('range-cook-time');
const valCookTime = document.getElementById('val-cook-time');
const rangeBurnGrace = document.getElementById('range-burn-grace');
const valBurnGrace = document.getElementById('val-burn-grace');
const toggleSoundBtn = document.getElementById('toggle-sound');
const toggleBgmBtn = document.getElementById('toggle-bgm');
const rangeBgmVol = document.getElementById('range-bgm-vol');
const valBgmVol = document.getElementById('val-bgm-vol');
const btnBgmUpload = document.getElementById('btn-bgm-upload');
const bgmFileInput = document.getElementById('bgm-file-input');
const bgmFileName = document.getElementById('bgm-file-name');
const toggleLabelsBtn = document.getElementById('toggle-labels');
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
const gameoverMvpSection = document.getElementById('gameover-mvp-section');
const gameoverMvpTitle = document.getElementById('gameover-mvp-title');
const gameoverMvpSub = document.getElementById('gameover-mvp-sub');
const gameoverMvpGrid = document.getElementById('gameover-mvp-grid');
const btnRestart = document.getElementById('btn-restart');
const btnToTitle = document.getElementById('btn-to-title');
const gameoverRankTeam = document.getElementById('gameover-rank-team');
const gameoverRankMembers = document.getElementById('gameover-rank-members');
const gameoverRankUnit = document.getElementById('gameover-rank-unit');
const btnGameoverRankSubmit = document.getElementById('btn-gameover-rank-submit');
const btnGameoverViewRanking = document.getElementById('btn-gameover-view-ranking');
const gameoverRankStatus = document.getElementById('gameover-rank-status');

// Runtime UI state
let autoTouchDetected = Boolean(
  (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0)
  || (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches),
);
let renderedOrderKey = '';
let renderedQuizKey = null;
let orderCardNodes = new Map();
let settingsOpen = false;
let settingsTab = 'main';
let recipeBookOpen = false;
let exitOpen = false;
let lastFrameTime = performance.now();
let lastHudTick = 0;
let lastTimeDeltaSeq = 0;
let wasQuizOpen = false;
let lastSyncedPhase = 'title';

function updateActiveSetLabels() {
  const st = store.getState();
  if (st?.classroomMode && st.roomQuizTitle) {
    const label = `${st.roomQuizTitle} (${Number(st.roomQuizCount) || 0}문항)`;
    if (titleActiveSetName) titleActiveSetName.textContent = label;
    if (settingsActiveSetDesc) settingsActiveSetDesc.textContent = `출제 단원: ${label}`;
    return;
  }
  const unitIds = st?.activeUnitIds || loadActiveUnitIds();
  const merged = getQuizSetForUnits(unitIds);
  const badge = formatActiveUnitsBadge(unitIds);
  const label = `${badge} (${merged.questions.length}문항)`;
  if (titleActiveSetName) titleActiveSetName.textContent = label;
  if (settingsActiveSetDesc) settingsActiveSetDesc.textContent = `출제 단원: ${label}`;
}

// Floating top notice toast (renders above modals/overlays in every phase)
let externalNoticeTimer = null;
function showNotice(text, tone = 'info') {
  if (store.getState().phase === 'title' && titleActiveSetName) {
    updateActiveSetLabels();
  }
  const existing = document.getElementById('share-import-toast');
  if (existing) existing.remove();
  const bg = tone === 'danger'
    ? '#B6302A'
    : tone === 'warn'
      ? '#C47D18'
      : tone === 'info'
        ? '#2A6F9E'
        : '#287547';
  const banner = document.createElement('div');
  banner.id = 'share-import-toast';
  banner.className = `tone-${tone}`;
  banner.setAttribute('role', 'status');
  banner.setAttribute('aria-live', 'polite');
  banner.textContent = text;
  banner.style.cssText = 'position:fixed;top:18px;left:50%;transform:translateX(-50%);z-index:80;padding:10px 18px;border-radius:999px;font-size:13px;font-weight:800;color:#fff;box-shadow:0 8px 24px rgba(0,0,0,.22);pointer-events:none;background:' + bg + ';';
  document.body.appendChild(banner);
  if (externalNoticeTimer) clearTimeout(externalNoticeTimer);
  externalNoticeTimer = setTimeout(() => banner.remove(), 3600);
}

let admin = null;
let rankingModal = null;

function isRankingOpen() {
  return Boolean(rankingModal?.isOpen?.());
}

// Question Studio instance (launched from Admin Panel)
const studio = createQuizStudio({
  onLibraryChange() {
    const curIds = store.getState()?.activeUnitIds || loadActiveUnitIds();
    const pruned = pruneMissingUnitIds(curIds);
    if (
      store.getMeta?.().adapter !== 'cloudStore'
      && (pruned.length !== curIds.length || pruned.some((id, idx) => id !== curIds[idx]))
    ) {
      store.dispatch({ type: 'SET_ACTIVE_UNITS', payload: { unitIds: pruned } });
    }
    updateActiveSetLabels();
    admin?.refresh();
  },
  onClose() {
    if (store.getState().phase === 'playing' && !settingsOpen && !recipeBookOpen && !exitOpen && !classroom.isModalOpen() && !admin?.isOpen() && !isRankingOpen()) {
      store.dispatch({ type: 'RESUME_GAME' });
    }
  },
  showNotice,
});

// Teacher Admin PIN Gate & Unit Selector Panel controller
admin = createAdminController({
  getCurrentUnitIds() {
    return store.getState()?.activeUnitIds || loadActiveUnitIds();
  },
  getCurrentQuizTrigger() {
    return localStore.getState().settings.quizTrigger;
  },
  onChangeQuizTrigger(quizTrigger) {
    localStore.dispatch({ type: 'UPDATE_SETTINGS', payload: { quizTrigger, adminAuthorized: true } });
    syncSettingsModal(store.getState());
  },
  onConfirmUnits(unitIds) {
    store.dispatch({ type: 'SET_ACTIVE_UNITS', payload: { unitIds } });
    updateActiveSetLabels();
    classroom?.refreshSquadAccess?.();
  },
  onSquadSettingChange() {
    classroom?.refreshSquadAccess?.();
  },
  onOpenStudio() {
    resetAllInputs();
    studio.open();
  },
  onOpenRanking() {
    resetAllInputs();
    rankingModal?.open('all');
  },
  onClose() {
    if (store.getState().phase === 'playing' && !settingsOpen && !recipeBookOpen && !exitOpen && !classroom.isModalOpen() && !studio.isOpen() && !isRankingOpen()) {
      store.dispatch({ type: 'RESUME_GAME' });
    }
  },
  showNotice,
});

// Classroom cooperative mode controller (Firebase RTDB or local demo preview)
const classroom = createClassroomController({
  onAttachStore(cloudStore) {
    attachStore(cloudStore);
  },
  onReturnSolo() {
    exitOpen = false;
    exitModal?.classList.add('hidden');
    attachStore(localStore);
  },
  getCurrentSettings() {
    return store.getState().settings;
  },
  showNotice,
  rankingService,
  onOpenRanking() {
    rankingModal?.open('all');
  },
});

// Team Ranking Hall of Fame modal (delete / clear-all only while Admin PIN unlocked)
rankingModal = createRankingModalController({
  service: rankingService,
  isAdminUnlocked: () => admin.isUnlocked(),
  onRequestAdminUnlock: () => admin.openPinGate(() => rankingModal.refresh()),
  onLockAdmin: () => admin.lock(),
  onClose() {
    if (store.getState().phase === 'playing' && !settingsOpen && !recipeBookOpen && !exitOpen && !classroom.isModalOpen() && !studio.isOpen() && !admin.isOpen()) {
      store.dispatch({ type: 'RESUME_GAME' });
    }
  },
  showNotice,
});

// Audio Engine bridge (unlocks bgm-8bit-original.mp3 & SFX strictly after first gesture)
function ensureAudio() {
  audio.unlock();
}

function syncAudioState(state) {
  const s = state?.settings || {};
  audio.syncBgm({
    active: state?.phase === 'playing',
    phase: state?.phase || 'title',
    paused: Boolean(state?.paused),
    quizOpen: Boolean(state?.activeQuiz),
    rush: Boolean(state?.phase === 'playing' && state?.isRushTime),
    fever: Boolean(state?.phase === 'playing' && isFeverCombo(state?.combo)),
    combo: state?.phase === 'playing' ? (Number(state?.combo) || 0) : 0,
    soundEnabled: s.soundEnabled !== false,
    bgmEnabled: s.bgmEnabled !== false,
    volume: typeof s.bgmVolume === 'number' ? s.bgmVolume : 0.45,
  });
}

// Build 6-recipe guide cards inside settings modal & standalone recipe book modal
function renderRecipeCardsInto(container) {
  if (!container) return;
  container.innerHTML = '';
  for (const recipe of RECIPES) {
    const card = document.createElement('article');
    card.className = 'recipe-book-item';
    card.style.setProperty('--recipe-accent', recipe.color);

    const head = document.createElement('div');
    head.className = 'recipe-item-head';
    const title = document.createElement('strong');
    title.textContent = recipe.name;
    const score = document.createElement('span');
    score.className = 'recipe-score';
    score.textContent = `${recipe.baseScore}점 · 기본 ${recipe.timeLimit}초`;
    head.append(title, score);

    const summary = document.createElement('div');
    summary.className = 'recipe-summary-line';
    summary.textContent = getRecipeSummaryLine(recipe);

    const stepsList = document.createElement('div');
    stepsList.className = 'recipe-steps-list';
    recipe.steps.forEach((stepText, idx) => {
      const row = document.createElement('div');
      row.className = 'recipe-step-row';
      const num = document.createElement('span');
      num.className = 'recipe-step-num';
      num.textContent = String(idx + 1);
      const txt = document.createElement('span');
      txt.textContent = stepText;
      row.append(num, txt);
      stepsList.appendChild(row);
    });

    card.append(head, summary, stepsList);
    container.appendChild(card);
  }
}

function renderRecipeGuide() {
  renderRecipeCardsInto(recipeGuideGrid);
  renderRecipeCardsInto(recipeBookGrid);
  if (mixerGuideBanner && !mixerGuideBanner.textContent.trim()) {
    mixerGuideBanner.textContent = PUREE_EXPLAIN_TEXT;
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

window.addEventListener('touchstart', () => ensureAudio(), { passive: true, once: true });
window.addEventListener('keydown', () => ensureAudio(), { passive: true, once: true });

// Suppress long-press browser context menu on tablet game surfaces
for (const surf of [canvas2d, canvas3d, document.getElementById('touch-controls')]) {
  surf?.addEventListener('contextmenu', (e) => e.preventDefault());
}

function formatTime(seconds) {
  const total = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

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
        tag.textContent = '보너스';
        head.appendChild(tag);
      }

      let speech = null;
      let custRow = null;
      if (order.customer) {
        custRow = document.createElement('div');
        custRow.className = 'order-customer-row';
        const custName = document.createElement('span');
        custName.className = 'order-cust-name';
        custName.textContent = `${order.customer.avatar} ${order.customer.name}`;
        speech = document.createElement('span');
        speech.className = 'order-speech';
        speech.textContent = order.customer.calmLine || '';
        custRow.append(custName, speech);
      }

      const ings = document.createElement('div');
      ings.className = 'order-ingredients';
      const compactBun = order.ingredients.length >= 3;
      for (const ing of order.ingredients) {
        const guide = getIngredientGuideParts(ing, { compact: compactBun && ing.id === 'bun' });
        const chip = document.createElement('span');
        chip.className = 'order-ing-chip';
        const nameSpan = document.createElement('span');
        nameSpan.textContent = `${guide.icon} ${guide.name}`;
        const toolSpan = document.createElement('span');
        toolSpan.className = 'order-ing-tool';
        toolSpan.textContent = `(${guide.method})`;
        chip.append(nameSpan, toolSpan);
        ings.appendChild(chip);
      }
      const plateChip = document.createElement('span');
      plateChip.className = 'order-ing-plate';
      plateChip.textContent = '→ 🍽️ 접시';
      ings.appendChild(plateChip);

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

      if (custRow) card.append(head, custRow, ings, timerWrap);
      else card.append(head, ings, timerWrap);
      ordersContainer.appendChild(card);
      orderCardNodes.set(order.uid, { card, fill, sec, speech });
    }
  }

  for (const order of state.orders) {
    const refs = orderCardNodes.get(order.uid);
    if (!refs) continue;
    const ratio = Math.max(0, Math.min(1, order.timeLeft / order.timeLimit));
    const warnRatio = Number.isFinite(order.warnRatio) ? order.warnRatio : 0.55;
    const angryRatio = Number.isFinite(order.angryRatio) ? order.angryRatio : 0.25;
    const stage = typeof order.impatienceStage === 'number'
      ? order.impatienceStage
      : (ratio <= angryRatio ? 2 : ratio <= warnRatio ? 1 : 0);
    refs.fill.style.width = `${Math.round(ratio * 100)}%`;
    refs.fill.classList.toggle('warn', ratio <= warnRatio && ratio > angryRatio);
    refs.fill.classList.toggle('danger', ratio <= angryRatio);
    refs.card.classList.toggle('order-urgent', ratio <= angryRatio);
    refs.card.classList.toggle('order-warn-wiggle', stage === 1);
    refs.card.classList.toggle('order-angry-shake', stage === 2);
    if (refs.speech && order.customer) {
      refs.speech.textContent = stage === 2
        ? order.customer.angryLine
        : stage === 1
          ? order.customer.warnLine
          : order.customer.calmLine;
    }
    refs.sec.textContent = `${Math.ceil(order.timeLeft)}s`;
  }
}

function syncQuizOverlay(state) {
  const aq = state.activeQuiz;
  if (!aq) {
    wasQuizOpen = false;
    questionOverlay.classList.add('hidden');
    renderedQuizKey = null;
    return;
  }

  if (!wasQuizOpen) {
    wasQuizOpen = true;
    resetAllInputs();
  }
  questionOverlay.classList.remove('hidden');
  const { quiz, mode, wrongIndices, solved, firstTryCorrect, feedbackMessage } = aq;
  const isCoop = store.getMeta?.().adapter === 'cloudStore';
  const quizKey = `${mode}:${quiz.id}:${quiz.question}`;

  if (renderedQuizKey !== quizKey) {
    renderedQuizKey = quizKey;
    quizModeBadge.textContent = mode === 'time'
      ? '⏱️ 시간 연장 퀴즈'
      : mode === 'serve'
        ? '서빙 제출 퀴즈'
        : '새 주문 퀴즈';
    quizSetBadge.textContent = quiz.setTitle || '기본 샘플';
    quizCategory.textContent = quiz.category || '일반';
    quizQuestion.textContent = quiz.question;

    if (quiz.image && isSafeImageSrc(quiz.image)) {
      quizImage.src = quiz.image;
      quizImageWrap.classList.remove('hidden');
    } else {
      quizImage.removeAttribute('src');
      quizImageWrap.classList.add('hidden');
    }

    quizChoiceTexts.forEach((span, idx) => {
      span.textContent = quiz.choices[idx] || `보기 ${idx + 1}`;
    });
  }

  // Update reward hint chip dynamically based on mode & retry attempts
  if (aq.attempts === 0 && !solved) {
    if (mode === 'time') {
      quizRewardBadge.textContent = `1회 기회 · 정답 +${TIME_QUIZ_BONUS_SEC}초 · 오답 -${TIME_QUIZ_PENALTY_SEC}초`;
    } else {
      quizRewardBadge.textContent = !isCoop && state.timeLeft <= 60
        ? '첫 시도 +50점 · 스피드 업 · +5초'
        : '첫 시도 +50점 · 스피드 업';
    }
    quizRewardBadge.classList.remove('hidden');
  } else if (!solved) {
    quizRewardBadge.textContent = '재도전 중 (정답 맞추기)';
    quizRewardBadge.classList.remove('hidden');
  } else {
    quizRewardBadge.classList.add('hidden');
  }

  // Choice states
  quizChoices.forEach((btn, idx) => {
    const isWrong = wrongIndices.includes(idx);
    const isCorrect = solved && idx === quiz.answerIndex;
    btn.classList.toggle('wrong', isWrong);
    btn.classList.toggle('correct', isCorrect);
    btn.disabled = solved || isWrong;
  });

  if (!solved && aq.attempts > 0) {
    quizRetryNote.classList.remove('hidden');
    quizRetryNote.textContent = `${feedbackMessage || '아쉬워요! 다시 선택해 보세요.'} (틀린 횟수: ${aq.attempts}회)`;
  } else {
    quizRetryNote.classList.add('hidden');
  }

  if (solved) {
    const isTimeFail = mode === 'time' && Boolean(aq.failed);
    quizFeedback.classList.remove('hidden', 'ok', 'fail');
    quizFeedback.classList.add(isTimeFail ? 'fail' : 'ok');
    if (isTimeFail) {
      quizResultTitle.textContent = `오답! 남은 시간 -${TIME_QUIZ_PENALTY_SEC}초`;
    } else if (mode === 'time') {
      quizResultTitle.textContent = `정답! 시간 +${TIME_QUIZ_BONUS_SEC}초 연장 · 스피드 업 7초!`;
    } else {
      quizResultTitle.textContent = firstTryCorrect
        ? '첫 시도 정답! +50점 · 스피드 업 7초!'
        : '정답이에요!';
    }
    quizExplanation.textContent = quiz.explanation || (isTimeFail
      ? '아쉬워요! 해설을 확인하고 주방으로 돌아가세요.'
      : '잘 맞혔어요! 다음 요리를 이어가 보세요.');
    const extraTimeNote = aq.earnedTimeBonus > 0 && mode !== 'time'
      ? ` · 시간 +${aq.earnedTimeBonus}초!`
      : '';
    const baseNote = aq.servedSummary
      || (aq.spawnedOrderName ? `새 주문 추가: ${aq.spawnedOrderName}` : '');
    if (isTimeFail) {
      quizSpawnedNote.textContent = aq.feedbackMessage || `오답 패널티 -${TIME_QUIZ_PENALTY_SEC}초 적용`;
    } else if (mode === 'time') {
      quizSpawnedNote.textContent = isCoop
        ? `모둠 남은 시간 & 주문 시간 +${TIME_QUIZ_BONUS_SEC}초 연장`
        : `라운드 남은 시간 +${TIME_QUIZ_BONUS_SEC}초 연장`;
    } else {
      quizSpawnedNote.textContent = `${baseNote}${extraTimeNote}`;
    }
  } else {
    quizFeedback.classList.add('hidden');
  }
}

function setSettingsTab(tab) {
  settingsTab = tab;
  const isMain = tab === 'main';
  tabSettingsMain.classList.toggle('active', isMain);
  tabSettingsMain.setAttribute('aria-selected', String(isMain));
  tabSettingsRecipes.classList.toggle('active', !isMain);
  tabSettingsRecipes.setAttribute('aria-selected', String(!isMain));
  settingsPanelMain.classList.toggle('hidden', !isMain);
  settingsPanelRecipes.classList.toggle('hidden', isMain);
}

function getRenderModeLabel() {
  if (activeRenderMode === '3d') {
    const info = activeRenderer?.getInfo?.();
    return info?.label || (active3DQuality === 'low' ? '3D (저사양)' : '3D (고화질)');
  }
  return webglFallbackReason ? '2D (WebGL 폴백)' : '2D (Canvas)';
}

function updatePerfReadout() {
  if (perfModeEl) perfModeEl.textContent = getRenderModeLabel();
  if (perfFpsEl) perfFpsEl.textContent = `${currentFps} FPS`;
}

function activateFallback2D(reason) {
  webglFallbackReason = reason || 'webgl-unavailable';
  if (activeRenderer) {
    try { activeRenderer.destroy(); } catch { /* ignore */ }
    activeRenderer = null;
  }
  canvas3d.classList.add('hidden');
  fxLayer.classList.add('hidden');
  fxLayer.innerHTML = '';
  canvas2d.classList.remove('hidden');
  activeRenderer = createRenderer2D(canvas2d);
  activeRenderer.resize();
  activeRenderMode = '2d';
  active3DQuality = null;
  updatePerfReadout();
  showNotice('WebGL을 사용할 수 없어 2D 모드로 자동 전환했어요.', 'warn');
}

function initRenderer(desiredMode, qualityPref) {
  if (activeRenderer) {
    try { activeRenderer.destroy(); } catch { /* ignore */ }
    activeRenderer = null;
  }
  fxLayer.innerHTML = '';

  if (desiredMode === '3d') {
    try {
      canvas2d.classList.add('hidden');
      canvas3d.classList.remove('hidden');
      fxLayer.classList.remove('hidden');
      activeRenderer = createRenderer3D(canvas3d, {
        qualityPref,
        fxLayer,
        onContextLost: (reason) => activateFallback2D(reason),
      });
      activeRenderer.resize();
      const info = activeRenderer.getInfo();
      activeRenderMode = '3d';
      active3DQuality = info.quality;
      webglFallbackReason = null;
      updatePerfReadout();
      return;
    } catch {
      activateFallback2D('webgl-init-failed');
      return;
    }
  }

  webglFallbackReason = null;
  canvas3d.classList.add('hidden');
  fxLayer.classList.add('hidden');
  canvas2d.classList.remove('hidden');
  activeRenderer = createRenderer2D(canvas2d);
  activeRenderer.resize();
  activeRenderMode = '2d';
  active3DQuality = null;
  updatePerfReadout();
}

function syncSettingsModal(state) {
  settingsModal.classList.toggle('hidden', !settingsOpen);
  if (!settingsOpen) {
    if (state.phase === 'title') updateActiveSetLabels();
    return;
  }
  const s = state.settings;

  for (const btn of renderModeBtns) {
    btn.classList.toggle('active', btn.dataset.render === activeRenderMode);
  }
  for (const btn of renderQualityBtns) {
    btn.classList.toggle('active', btn.dataset.quality === s.renderQuality);
    btn.disabled = s.renderMode !== '3d' || activeRenderMode !== '3d';
  }
  updatePerfReadout();

  const isCoop = store.getMeta?.().adapter === 'cloudStore';
  const triggerLabel = getQuizTriggerLabel(s.quizTrigger);
  if (settingsQuizTriggerBadge) {
    settingsQuizTriggerBadge.textContent = triggerLabel;
  }
  if (settingsQuizTriggerDesc) {
    settingsQuizTriggerDesc.textContent = `현재: ${triggerLabel}${isCoop ? ' · 학급방 설정 적용 중' : ' (관리자 인증 후 변경 가능)'}`;
  }
  for (const btn of presetBtns) {
    btn.classList.toggle('active', btn.dataset.preset === s.difficultyPreset);
    btn.disabled = isCoop;
  }

  const presetLabel = DIFFICULTY_PRESETS[s.difficultyPreset]?.label || '사용자 지정';
  difficultyPresetDesc.textContent = `현재: ${presetLabel} (${s.chopTaps}회 / ${s.cookTime}초 / ${s.burnGrace}초)${isCoop ? ' · 학급방 설정 적용 중' : ''}`;

  rangeChopTaps.value = String(s.chopTaps);
  rangeChopTaps.disabled = isCoop;
  valChopTaps.textContent = `${s.chopTaps}회`;
  rangeCookTime.value = String(s.cookTime);
  rangeCookTime.disabled = isCoop;
  valCookTime.textContent = `${Number(s.cookTime).toFixed(1)}초`;
  rangeBurnGrace.value = String(s.burnGrace);
  rangeBurnGrace.disabled = isCoop;
  valBurnGrace.textContent = `${Number(s.burnGrace).toFixed(1)}초`;

  toggleSoundBtn.textContent = s.soundEnabled ? '켜짐' : '꺼짐';
  toggleSoundBtn.classList.toggle('on', s.soundEnabled);
  toggleSoundBtn.setAttribute('aria-pressed', String(s.soundEnabled));

  const bgmOn = s.bgmEnabled !== false;
  if (toggleBgmBtn) {
    toggleBgmBtn.textContent = bgmOn ? '켜짐' : '꺼짐';
    toggleBgmBtn.classList.toggle('on', bgmOn);
    toggleBgmBtn.setAttribute('aria-pressed', String(bgmOn));
  }
  const volPct = Math.round((typeof s.bgmVolume === 'number' ? s.bgmVolume : 0.45) * 100);
  if (rangeBgmVol) rangeBgmVol.value = String(volPct);
  if (valBgmVol) valBgmVol.textContent = `${volPct}%`;
  if (bgmFileName) {
    const info = audio.getBgmInfo();
    bgmFileName.textContent = info?.activeName || '기본 내장 음악';
  }
  const labelsOn = s.showLabels !== false;
  if (toggleLabelsBtn) {
    toggleLabelsBtn.textContent = labelsOn ? '켜짐' : '꺼짐';
    toggleLabelsBtn.classList.toggle('on', labelsOn);
    toggleLabelsBtn.setAttribute('aria-pressed', String(labelsOn));
  }

  for (const btn of touchModeBtns) {
    btn.classList.toggle('active', btn.dataset.mode === s.touchMode);
  }

  updateActiveSetLabels();
}

// ---------------- Team ranking registration on #gameover-modal ----------------
let soloRoundSeq = 0;
let lastPreparedGameOverKey = null;
const submittedGameOverKeys = new Set();
let gameoverRankBusy = false;
let gameoverSubmitSeq = 0;

function getGameOverRoundKey(state) {
  const meta = store.getMeta?.() || {};
  if (meta.adapter === 'cloudStore') {
    const snap = store.getRoomSnapshot?.() || {};
    return `coop:${meta.roomCode || ''}:${snap.meta?.startAt || 0}:${meta.groupId || ''}`;
  }
  return `solo:${soloRoundSeq}`;
}

function getCoopGroupInfo() {
  const meta = store.getMeta?.() || {};
  if (meta.adapter !== 'cloudStore') return null;
  const snap = store.getRoomSnapshot?.() || {};
  const grp = snap.groups?.[meta.groupId] || null;
  const members = Object.values(snap.members || {}).filter((m) => m && m.role === 'student' && m.groupId === meta.groupId);
  let names = members.map((m) => m.name).filter(Boolean);
  if (names.length === 0 && grp?.players) {
    names = Object.values(grp.players).map((p) => p?.name).filter(Boolean);
  }
  let quizCorrect = 0;
  let quizTotal = 0;
  for (const m of members) {
    const st = m.stats || {};
    quizCorrect += Number(st.quizCorrect) || 0;
    quizTotal += (Number(st.quizAsked) || 0) + (Number(st.quizWrong) || 0);
  }
  return {
    groupName: String(grp?.name || meta.groupId || '').slice(0, 20),
    memberNames: names.join(', ').slice(0, 40),
    quizCorrect,
    quizTotal,
    hasMemberStats: members.length > 0,
    quizTitle: snap.quizSet?.title || '',
  };
}

function setGameoverRankStatus(text, tone = 'muted') {
  if (!gameoverRankStatus) return;
  gameoverRankStatus.textContent = text;
  gameoverRankStatus.className = `rank-inline-status tone-${tone}`;
}

function setGameoverRankLocked(locked) {
  if (btnGameoverRankSubmit) {
    btnGameoverRankSubmit.disabled = locked;
    btnGameoverRankSubmit.textContent = locked ? '등록 완료' : '🏆 팀 랭킹 등록';
  }
  if (gameoverRankTeam) gameoverRankTeam.disabled = locked;
  if (gameoverRankMembers) gameoverRankMembers.disabled = locked;
}

function prepareGameOverRanking(state) {
  const key = getGameOverRoundKey(state);
  if (key === lastPreparedGameOverKey) return;
  lastPreparedGameOverKey = key;
  gameoverRankBusy = false;
  const coop = getCoopGroupInfo();
  if (gameoverRankTeam) gameoverRankTeam.value = coop ? coop.groupName : '';
  if (gameoverRankMembers) gameoverRankMembers.value = coop ? coop.memberNames : '';
  const { unitLabel } = resolveRankingUnit(state.activeUnitIds, coop?.quizTitle || state.roomQuizTitle || '');
  if (gameoverRankUnit) gameoverRankUnit.textContent = `출제 단원: ${unitLabel} · ${coop ? '모둠 협동' : '1인 플레이'}`;
  const done = submittedGameOverKeys.has(key);
  setGameoverRankLocked(done);
  setGameoverRankStatus(done ? '이 판의 기록은 이미 등록되었습니다.' : '팀명을 입력하고 명예의 전당에 기록을 남겨 보세요!', done ? 'ok' : 'muted');
}

async function submitGameOverRanking() {
  const state = store.getState();
  if (state.phase !== 'gameover' || gameoverRankBusy) return;
  const key = getGameOverRoundKey(state);
  if (submittedGameOverKeys.has(key)) {
    setGameoverRankLocked(true);
    return;
  }
  const teamName = (gameoverRankTeam?.value || '').trim().slice(0, 20);
  if (!teamName) {
    setGameoverRankStatus('팀명을 입력해 주세요. (최대 20자)', 'warn');
    gameoverRankTeam?.focus();
    return;
  }
  const coop = getCoopGroupInfo();
  const { unitKey, unitLabel } = resolveRankingUnit(state.activeUnitIds, coop?.quizTitle || state.roomQuizTitle || '');
  const quizCorrect = coop?.hasMemberStats ? coop.quizCorrect : (Number(state.quizStats?.correct) || 0);
  const rawQuizTotal = coop?.hasMemberStats
    ? coop.quizTotal
    : (Number(state.quizStats?.asked) || 0) + (Number(state.quizStats?.wrongAttempts) || 0);
  const quizTotal = Math.max(quizCorrect, rawQuizTotal);
  const entry = {
    teamName,
    members: (gameoverRankMembers?.value || '').trim().slice(0, 40),
    score: Number(state.score) || 0,
    dishes: Number(state.servedCount) || 0,
    quizCorrect,
    quizTotal,
    unitKey,
    unitLabel,
    mode: coop ? 'coop' : 'solo',
    createdAt: Date.now(),
  };
  const seq = ++gameoverSubmitSeq;
  gameoverRankBusy = true;
  if (btnGameoverRankSubmit) {
    btnGameoverRankSubmit.disabled = true;
    btnGameoverRankSubmit.textContent = '등록 중...';
  }
  setGameoverRankStatus('랭킹을 저장하는 중...', 'info');
  const res = await rankingService.saveEntry(entry);
  if (seq === gameoverSubmitSeq) gameoverRankBusy = false;
  const latestState = store.getState();
  if (seq !== gameoverSubmitSeq || latestState.phase !== 'gameover' || getGameOverRoundKey(latestState) !== key) return;
  if (res.ok) {
    submittedGameOverKeys.add(key);
    setGameoverRankLocked(true);
    const where = res.storage === 'firebase' ? 'Firebase에 저장됨' : (res.fallback ? '오프라인 폴백: 이 기기에 저장됨' : '이 기기에 저장됨');
    setGameoverRankStatus(`'${teamName}' 팀 랭킹 등록 완료! (${where})`, 'ok');
    showNotice(`🏆 '${teamName}' 팀 랭킹 등록 완료!`, 'success');
  } else {
    setGameoverRankLocked(false);
    setGameoverRankStatus(res.error || '랭킹 등록에 실패했습니다.', 'danger');
  }
}

let lastMvpRenderKey = '';

function renderGameOverMvp(state) {
  if (!gameoverMvpSection || !gameoverMvpGrid) return;
  const meta = store.getMeta?.() || {};
  const isCoop = meta.adapter === 'cloudStore';
  let awards = [];
  if (isCoop) {
    const snap = store.getRoomSnapshot?.() || {};
    const entries = buildClassroomMvpEntries(snap, {
      groupId: meta.groupId,
      localUid: snap.localUid || state.localPlayerId,
      localFallbackStats: state.localPlayerStats,
    });
    awards = computeMvpAwards(entries, { mode: 'coop' });
    if (gameoverMvpTitle) gameoverMvpTitle.textContent = '🏅 우리 모둠 재미 칭호 (MVP)';
    if (gameoverMvpSub) gameoverMvpSub.textContent = '1회 이상 기록된 항목 자동 수여';
  } else {
    const player = state.players[state.localPlayerId || DEFAULT_PLAYER_ID] || Object.values(state.players)[0];
    const rawStats = player?.stats || {};
    const soloStats = {
      chopped: Number(rawStats.chopped) || 0,
      washed: Math.max(Number(rawStats.washed) || 0, Number(state.washedCount) || 0),
      served: Math.max(Number(rawStats.served) || 0, Number(state.servedCount) || 0),
      dashed: Number(rawStats.dashed) || 0,
      quizCorrect: Math.max(Number(rawStats.quizCorrect) || 0, Number(state.quizStats?.correct) || 0),
      bonked: 0,
    };
    awards = computeMvpAwards([
      { id: player?.id || DEFAULT_PLAYER_ID, name: player?.name || '나', color: player?.color || '#D95B38', stats: soloStats },
    ], { mode: 'solo', maxAwards: 2 });
    if (gameoverMvpTitle) gameoverMvpTitle.textContent = '🏅 나의 대표 칭호';
    if (gameoverMvpSub) gameoverMvpSub.textContent = '이번 영업 기록으로 획득한 대표 칭호';
  }

  const key = `${isCoop ? 'coop' : 'solo'}:${awards.map((a) => `${a.key}:${a.winnerLabel}:${a.detail}`).join('|')}`;
  if (key === lastMvpRenderKey) return;
  lastMvpRenderKey = key;

  gameoverMvpGrid.innerHTML = '';
  gameoverMvpSection.classList.toggle('hidden', awards.length === 0);
  for (const award of awards) {
    const card = document.createElement('article');
    card.className = 'mvp-card';
    card.dataset.award = award.key;

    const title = document.createElement('div');
    title.className = 'mvp-title';
    title.textContent = award.fullTitle;
    card.appendChild(title);

    if (isCoop) {
      const winRow = document.createElement('div');
      winRow.className = 'mvp-winner-row';
      const winner = document.createElement('span');
      winner.className = 'mvp-winner';
      winner.textContent = award.winnerLabel;
      winRow.appendChild(winner);
      card.appendChild(winRow);
    }

    const metric = document.createElement('div');
    metric.className = 'mvp-metric';
    metric.textContent = award.detail;
    card.appendChild(metric);

    gameoverMvpGrid.appendChild(card);
  }
}

function syncGameOver(state) {
  if (state.phase !== 'gameover') {
    gameoverModal.classList.add('hidden');
    lastPreparedGameOverKey = null;
    lastMvpRenderKey = '';
    if (gameoverMvpSection) gameoverMvpSection.classList.add('hidden');
    if (gameoverMvpGrid) gameoverMvpGrid.innerHTML = '';
    return;
  }
  gameoverModal.classList.remove('hidden');
  prepareGameOverRanking(state);
  renderGameOverMvp(state);
  const starCount = state.score >= 800 ? 3 : state.score >= 420 ? 2 : state.score >= 120 ? 1 : 0;
  gameoverStars.textContent = '★'.repeat(starCount) + '☆'.repeat(3 - starCount);
  finalScore.textContent = `${state.score.toLocaleString()}점`;
  finalHighScore.textContent = `최고 기록 ${state.highScore.toLocaleString()}점`;
  statServed.textContent = `${state.servedCount}건`;
  statCombo.textContent = `${state.maxCombo}회`;
  statQuiz.textContent = `${state.quizStats.correct}문항 (${state.quizStats.firstTryCorrect}회 첫시도)`;
  statWashed.textContent = `${state.washedCount}개`;
  if (btnRestart) {
    const meta = store.getMeta?.() || {};
    const isSquadHost = meta.adapter === 'cloudStore' && meta.roomType === 'squad' && meta.isHost;
    btnRestart.textContent = isSquadHost ? '🍳 다시 하기' : '다시 도전';
  }
}

let timeFloatTimer = null;
function formatCooldown(seconds) {
  const total = Math.max(0, Math.ceil(Number(seconds) || 0));
  const m = Math.floor(total / 60);
  const ss = String(total % 60).padStart(2, '0');
  return `${m}:${ss}`;
}

function triggerTimeFloat(delta) {
  if (!timeFloatFx || !delta) return;
  const n = Math.round(Number(delta));
  if (!n) return;
  if (timeFloatTimer) {
    clearTimeout(timeFloatTimer);
    timeFloatTimer = null;
  }
  const isBonus = n > 0;
  timeFloatFx.textContent = isBonus ? `+${n}초!` : `${n}초`;
  timeFloatFx.classList.remove('hidden', 'is-bonus', 'is-penalty');
  void timeFloatFx.offsetWidth;
  timeFloatFx.classList.add(isBonus ? 'is-bonus' : 'is-penalty');
  timeFloatTimer = setTimeout(() => {
    timeFloatTimer = null;
    timeFloatFx.classList.add('hidden');
    timeFloatFx.classList.remove('is-bonus', 'is-penalty');
  }, 1200);
}

function syncHud(state) {
  if (state.phase !== lastSyncedPhase) {
    if (lastSyncedPhase === 'playing' && state.phase !== 'playing') {
      resetAllInputs();
      recipeBookOpen = false;
    }
    lastSyncedPhase = state.phase;
  }
  bodyEl.dataset.phase = state.phase;
  applyInputMode();

  titleScreen.classList.toggle('hidden', state.phase !== 'title');
  titleHighScore.textContent = state.highScore.toLocaleString();

  hudTimer.textContent = formatTime(state.timeLeft);
  if (state.timeDeltaFx && state.timeDeltaFx.seq && state.timeDeltaFx.seq !== lastTimeDeltaSeq) {
    lastTimeDeltaSeq = state.timeDeltaFx.seq;
    const isBonus = state.timeDeltaFx.delta > 0;
    hudTimer.classList.remove('timer-bonus-flash', 'timer-penalty-flash');
    void hudTimer.offsetWidth;
    hudTimer.classList.add(isBonus ? 'timer-bonus-flash' : 'timer-penalty-flash');
    triggerTimeFloat(state.timeDeltaFx.delta);
  }
  hudScore.textContent = state.score.toLocaleString();
  statusPill.classList.toggle('rush-active', state.isRushTime && state.phase === 'playing');
  rushPill.classList.toggle('hidden', !(state.isRushTime && state.phase === 'playing'));
  rushBanner.classList.toggle('hidden', !(state.rushBannerTimer > 0 && state.phase === 'playing'));

  if (difficultyPill) {
    const lv = Math.max(1, Math.min(4, Number(state.difficultyLevel) || 1));
    difficultyPill.textContent = state.difficultyLabel || 'Lv.1 영업 시작';
    difficultyPill.className = `diff-lv-${lv}`;
  }
  const maxUses = Number(state.timeQuizMaxUses) || TIME_QUIZ_MAX_USES;
  const used = Math.max(0, Math.min(maxUses, Number(state.timeQuizUsed) || 0));
  const remUses = Math.max(0, maxUses - used);
  if (timeQuizUsesBadge) {
    timeQuizUsesBadge.textContent = `${remUses}/${maxUses}`;
    timeQuizUsesBadge.classList.toggle('exhausted', remUses <= 0);
  }
  if (btnTimeQuiz) {
    const tqCd = Number(state.timeQuizCooldown) || 0;
    if (remUses <= 0) {
      btnTimeQuiz.textContent = '⏱️ 횟수 소진';
      btnTimeQuiz.classList.add('on-cooldown', 'exhausted');
      btnTimeQuiz.classList.remove('time-quiz-urgent');
      btnTimeQuiz.setAttribute('aria-disabled', 'true');
    } else if (tqCd > 0) {
      btnTimeQuiz.textContent = `⏱️ ${formatCooldown(tqCd)}`;
      btnTimeQuiz.classList.add('on-cooldown');
      btnTimeQuiz.classList.remove('exhausted', 'time-quiz-urgent');
      btnTimeQuiz.setAttribute('aria-disabled', 'true');
    } else {
      btnTimeQuiz.textContent = `⏱️ 퀴즈 +${TIME_QUIZ_BONUS_SEC}초`;
      btnTimeQuiz.classList.remove('on-cooldown', 'exhausted');
      btnTimeQuiz.classList.toggle('time-quiz-urgent', state.phase === 'playing' && state.timeLeft <= 60);
      btnTimeQuiz.setAttribute('aria-disabled', 'false');
    }
  }

  const combo = Number(state.combo) || 0;
  const isFever = state.phase === 'playing' && isFeverCombo(combo);
  const comboMult = getComboMultiplier(combo);
  if (combo >= 2 && state.phase === 'playing') {
    comboBadge.classList.remove('hidden');
    comboBadge.classList.toggle('fever-active', isFever);
    comboBadge.textContent = isFever
      ? `🔥 ${combo}콤보 FEVER! ×${comboMult.toFixed(1)}`
      : `${combo}콤보! ×${comboMult.toFixed(1)}`;
  } else {
    comboBadge.classList.add('hidden');
    comboBadge.classList.remove('fever-active');
  }
  if (feverEdgeGlow) {
    feverEdgeGlow.classList.toggle('hidden', !isFever);
  }
  bodyEl.classList.toggle('fever-active', isFever);

  const player = state.players[state.localPlayerId || DEFAULT_PLAYER_ID] || Object.values(state.players)[0];
  if (player && player.speedBuffTimer > 0 && state.phase === 'playing') {
    speedBuffBadge.classList.remove('hidden');
    speedBuffBadge.textContent = `⚡ 스피드 업 ${player.speedBuffTimer.toFixed(1)}s`;
  } else {
    speedBuffBadge.classList.add('hidden');
  }

  const stunLeft = Number(player?.stunTimer) || 0;
  const held = player?.heldItem || null;
  if (btnThrow && btnThrowSub) {
    const throwable = stunLeft <= 0 && canThrowItem(held);
    btnThrow.classList.toggle('ready', throwable);
    btnThrow.classList.toggle('inactive', !throwable);
    btnThrowSub.textContent = stunLeft > 0
      ? `💫 ${stunLeft.toFixed(1)}s`
      : throwable
        ? '패스·던지기'
        : held
          ? '던지기 불가'
          : '재료 필요';
  }

  if (btnDash && btnDashSub) {
    const dashCd = Number(player?.dashCooldown) || 0;
    if (stunLeft > 0) {
      btnDash.classList.add('on-cooldown');
      btnDashSub.textContent = `💫 ${stunLeft.toFixed(1)}s`;
    } else if (dashCd > 0) {
      btnDash.classList.add('on-cooldown');
      btnDashSub.textContent = `${dashCd.toFixed(1)}s`;
    } else {
      btnDash.classList.remove('on-cooldown');
      btnDashSub.textContent = '준비!';
    }
  }

  if (state.toast) {
    toastBanner.className = `tone-${state.toast.tone}`;
    toastBanner.textContent = state.toast.text;
  } else {
    toastBanner.className = 'hidden';
  }

  heldText.textContent = getItemDisplayName(held);

  const targetStation = player?.targetStationKey ? state.stations[player.targetStationKey] : null;
  let floorPickupHint = '';
  if (stunLeft <= 0 && !targetStation && !held && Array.isArray(state.floorItems) && state.floorItems.length > 0 && player) {
    let bestFloor = null;
    let bestDist = Infinity;
    for (const fi of state.floorItems) {
      if (!fi?.item) continue;
      const d = Math.hypot(fi.x - player.x, fi.y - player.y);
      if (d <= FLOOR_PICKUP_RADIUS && d < bestDist) {
        bestDist = d;
        bestFloor = fi;
      }
    }
    if (bestFloor) floorPickupHint = `${getItemDisplayName(bestFloor.item)} 줍기`;
  }
  btnUseSub.textContent = stunLeft > 0
    ? `💫 기절 ${stunLeft.toFixed(1)}s`
    : (floorPickupHint || getActionHint(targetStation, held, state.orders, state.settings.quizTrigger));

  btnOrderCount.textContent = `${state.orders.length}/${MAX_ORDERS}`;
  btnOrder.classList.toggle('full', state.orders.length >= MAX_ORDERS);
  btnOrderSub.textContent = state.settings.quizTrigger === 'serve' ? '새 주문' : '퀴즈 +50';

  if (mixerGuideBanner) {
    const showMixerGuide = state.phase === 'playing' && targetStation?.type === 'mixer' && !state.toast;
    mixerGuideBanner.classList.toggle('hidden', !showMixerGuide);
  }

  syncAudioState(state);
  syncOrders(state);
  syncQuizOverlay(state);
  syncSettingsModal(state);
  syncRecipeBookModal(state);
  exitModal.classList.toggle('hidden', !exitOpen);
  syncGameOver(state);
}

// Dynamic store adapter swap (localStore for Solo, cloudStore for Classroom cooperative mode)
function attachStore(nextStore) {
  if (storeUnsub) {
    storeUnsub();
    storeUnsub = null;
  }
  if (storeEventUnsub) {
    storeEventUnsub();
    storeEventUnsub = null;
  }
  if (typeof resetAllInputs === 'function' && typeof pressedKeys !== 'undefined') {
    resetAllInputs();
  }
  store = nextStore || localStore;
  setActiveStore(store);
  renderedOrderKey = '';
  renderedQuizKey = null;
  lastTimeDeltaSeq = store.getState()?.timeDeltaFx?.seq || 0;
  storeUnsub = store.subscribe(syncHud);
  storeEventUnsub = store.onEvent((evt) => {
    if (activeRenderer) activeRenderer.pushEffect(evt);
    audio.playSfx(evt.type, evt);
  });
  syncHud(store.getState());
}

// Recipe book modal (pauses solo timer while open; cooperative rounds stay live)
function syncRecipeBookModal(state) {
  if (!recipeBookModal) return;
  recipeBookModal.classList.toggle('hidden', !recipeBookOpen);
  if (recipeBookPauseChip) {
    const showPaused = recipeBookOpen
      && state?.phase === 'playing'
      && store.getMeta?.().adapter !== 'cloudStore';
    recipeBookPauseChip.classList.toggle('hidden', !showPaused);
  }
}

function openRecipeBook() {
  ensureAudio();
  resetAllInputs();
  const state = store.getState();
  if (state.activeQuiz) return;
  recipeBookOpen = true;
  if (state.phase === 'playing' && store.getMeta?.().adapter !== 'cloudStore') {
    store.dispatch({ type: 'PAUSE_GAME' });
  }
  syncRecipeBookModal(store.getState());
}

function closeRecipeBook() {
  if (!recipeBookOpen) return;
  recipeBookOpen = false;
  syncRecipeBookModal(store.getState());
  if (store.getState().phase === 'playing' && !isAnyModalOpen()) {
    store.dispatch({ type: 'RESUME_GAME' });
  }
}

// Quiz actions
function isAnyModalOpen() {
  return Boolean(settingsOpen || recipeBookOpen || exitOpen || studio.isOpen() || classroom.isModalOpen() || admin.isOpen() || isRankingOpen());
}

function requestOrderQuiz() {
  const state = store.getState();
  if (state.phase !== 'playing' || state.paused || state.activeQuiz || isAnyModalOpen()) return;
  store.dispatch({ type: 'OPEN_ORDER_QUIZ' });
}

function requestTimeQuiz() {
  const state = store.getState();
  if (state.phase !== 'playing' || state.paused || state.activeQuiz || isAnyModalOpen()) return;
  store.dispatch({ type: 'OPEN_TIME_QUIZ' });
}

function requestDash() {
  const state = store.getState();
  if (state.phase !== 'playing' || state.paused || state.activeQuiz || isAnyModalOpen()) return;
  store.dispatch({ type: 'DASH' });
}

function requestThrow() {
  const state = store.getState();
  if (state.phase !== 'playing' || state.paused || state.activeQuiz || isAnyModalOpen()) return;
  store.dispatch({ type: 'THROW_ITEM' });
}

function submitQuizChoice(index) {
  const aq = store.getState().activeQuiz;
  if (!aq || aq.solved) return;
  store.dispatch({
    type: 'SUBMIT_QUIZ_ANSWER',
    payload: { choiceIndex: index },
  });
}

// Modal & top utility button handlers
function openAdminFromUi() {
  ensureAudio();
  if (store.getMeta?.().adapter === 'cloudStore') {
    showNotice('학급방 진행 중에는 선생님이 설정한 단원이 자동 적용됩니다.', 'info');
    return;
  }
  resetAllInputs();
  studio.close();
  rankingModal?.close?.();
  if (recipeBookOpen) {
    recipeBookOpen = false;
    syncRecipeBookModal(store.getState());
  }
  if (settingsOpen) {
    settingsOpen = false;
    syncSettingsModal(store.getState());
  }
  if (store.getState().phase === 'playing') {
    store.dispatch({ type: 'PAUSE_GAME' });
  }
  admin.openPinGate();
}

let soloStartBusy = false;
btnStart.addEventListener('click', async () => {
  if (soloStartBusy) return;
  soloStartBusy = true;
  btnStart.disabled = true;
  try {
    ensureAudio();
    settingsOpen = false;
    recipeBookOpen = false;
    exitOpen = false;
    studio.close();
    admin.close({ notifyClose: false });
    rankingModal?.close?.();
    classroom.close();
    if (classroom.getActiveCloudStore?.()) {
      await classroom.leaveActiveRoom();
    } else if (store !== localStore) {
      attachStore(localStore);
    }
    soloRoundSeq += 1;
    store.dispatch({ type: 'START_GAME' });
  } finally {
    soloStartBusy = false;
    btnStart.disabled = false;
  }
});

if (btnOpenClassroom) {
  btnOpenClassroom.addEventListener('click', () => {
    ensureAudio();
    resetAllInputs();
    recipeBookOpen = false;
    syncRecipeBookModal(store.getState());
    studio.close();
    admin.close({ notifyClose: false });
    rankingModal?.close?.();
    classroom.open('teacher');
  });
}

if (btnAdminTitle) {
  btnAdminTitle.addEventListener('click', openAdminFromUi);
}
if (btnAdminSettings) {
  btnAdminSettings.addEventListener('click', openAdminFromUi);
}
if (btnSettingsAdmin) {
  btnSettingsAdmin.addEventListener('click', openAdminFromUi);
}

btnRecipeHud?.addEventListener('click', openRecipeBook);
btnRecipeTitle?.addEventListener('click', openRecipeBook);
btnRecipeBookClose?.addEventListener('click', closeRecipeBook);

btnHowTo.addEventListener('click', () => {
  ensureAudio();
  settingsOpen = true;
  setSettingsTab('main');
  syncSettingsModal(store.getState());
});

btnSettings.addEventListener('click', () => {
  ensureAudio();
  resetAllInputs();
  settingsOpen = true;
  setSettingsTab('main');
  if (store.getState().phase === 'playing') {
    store.dispatch({ type: 'PAUSE_GAME' });
  } else {
    syncSettingsModal(store.getState());
  }
});

btnSettingsClose.addEventListener('click', () => {
  settingsOpen = false;
  if (store.getState().phase === 'playing' && !isAnyModalOpen()) {
    store.dispatch({ type: 'RESUME_GAME' });
  } else {
    syncSettingsModal(store.getState());
  }
});

tabSettingsMain.addEventListener('click', () => setSettingsTab('main'));
tabSettingsRecipes.addEventListener('click', () => setSettingsTab('recipes'));

for (const btn of renderModeBtns) {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.render;
    store.dispatch({ type: 'UPDATE_SETTINGS', payload: { renderMode: mode } });
    initRenderer(mode, store.getState().settings.renderQuality);
    syncSettingsModal(store.getState());
  });
}

for (const btn of renderQualityBtns) {
  btn.addEventListener('click', () => {
    const quality = btn.dataset.quality;
    store.dispatch({ type: 'UPDATE_SETTINGS', payload: { renderQuality: quality } });
    if (store.getState().settings.renderMode === '3d') {
      initRenderer('3d', quality);
    }
    syncSettingsModal(store.getState());
  });
}

for (const btn of presetBtns) {
  btn.addEventListener('click', () => {
    store.dispatch({ type: 'UPDATE_SETTINGS', payload: { difficultyPreset: btn.dataset.preset } });
  });
}

rangeChopTaps.addEventListener('input', () => {
  store.dispatch({ type: 'UPDATE_SETTINGS', payload: { chopTaps: Number(rangeChopTaps.value) } });
});
rangeCookTime.addEventListener('input', () => {
  store.dispatch({ type: 'UPDATE_SETTINGS', payload: { cookTime: Number(rangeCookTime.value) } });
});
rangeBurnGrace.addEventListener('input', () => {
  store.dispatch({ type: 'UPDATE_SETTINGS', payload: { burnGrace: Number(rangeBurnGrace.value) } });
});

toggleSoundBtn.addEventListener('click', () => {
  ensureAudio();
  const current = store.getState().settings.soundEnabled;
  store.dispatch({ type: 'UPDATE_SETTINGS', payload: { soundEnabled: !current } });
});

toggleBgmBtn?.addEventListener('click', () => {
  ensureAudio();
  const current = store.getState().settings.bgmEnabled !== false;
  store.dispatch({ type: 'UPDATE_SETTINGS', payload: { bgmEnabled: !current } });
});

rangeBgmVol?.addEventListener('input', () => {
  ensureAudio();
  store.dispatch({ type: 'UPDATE_SETTINGS', payload: { bgmVolume: Number(rangeBgmVol.value) / 100 } });
});

btnBgmUpload?.addEventListener('click', () => {
  ensureAudio();
  bgmFileInput?.click();
});

bgmFileInput?.addEventListener('change', () => {
  const file = bgmFileInput.files?.[0];
  if (!file) return;
  const res = audio.setCustomBgmFile(file);
  if (res.ok) {
    if (bgmFileName) bgmFileName.textContent = res.name;
    store.dispatch({ type: 'UPDATE_SETTINGS', payload: { bgmEnabled: true } });
    showNotice(`배경음악 변경: ${res.name}`, 'success');
  } else {
    showNotice(res.error || '음악을 불러오지 못했습니다.', 'danger');
  }
  bgmFileInput.value = '';
});

toggleLabelsBtn?.addEventListener('click', () => {
  const current = store.getState().settings.showLabels !== false;
  store.dispatch({ type: 'UPDATE_SETTINGS', payload: { showLabels: !current } });
});

btnTimeQuiz?.addEventListener('click', () => {
  ensureAudio();
  requestTimeQuiz();
});

for (const btn of touchModeBtns) {
  btn.addEventListener('click', () => {
    store.dispatch({ type: 'UPDATE_SETTINGS', payload: { touchMode: btn.dataset.mode } });
  });
}

btnExit.addEventListener('click', () => {
  ensureAudio();
  resetAllInputs();
  const exitDesc = exitModal?.querySelector('.confirm-desc');
  if (exitDesc) {
    const meta = store.getMeta?.() || {};
    const isSquadHost = meta.adapter === 'cloudStore' && meta.roomType === 'squad' && meta.isHost;
    exitDesc.textContent = isSquadHost
      ? '방장이 나가면 소규모 모둠방이 종료되고 친구들도 처음 화면으로 돌아갑니다.'
      : '진행 중인 주문과 현재 점수는 저장되지 않습니다.';
  }
  exitOpen = true;
  if (store.getState().phase === 'playing') {
    store.dispatch({ type: 'PAUSE_GAME' });
  } else {
    exitModal.classList.remove('hidden');
  }
});

btnExitCancel.addEventListener('click', () => {
  exitOpen = false;
  if (store.getState().phase === 'playing' && !isAnyModalOpen()) {
    store.dispatch({ type: 'RESUME_GAME' });
  } else {
    exitModal.classList.add('hidden');
  }
});

btnExitConfirm.addEventListener('click', () => {
  exitOpen = false;
  settingsOpen = false;
  recipeBookOpen = false;
  syncRecipeBookModal(store.getState());
  studio.close();
  admin.close({ notifyClose: false });
  rankingModal?.close?.();
  resetAllInputs();
  const meta = store.getMeta?.() || {};
  if (meta.adapter === 'cloudStore') {
    if (meta.roomType === 'squad' && meta.isHost) {
      showNotice('방장이 나가 소규모 모둠방이 종료되었습니다.', 'info');
    }
    classroom.leaveActiveRoom().catch(() => {});
  } else {
    store.dispatch({ type: 'RETURN_TO_TITLE' });
  }
});

btnRestart.addEventListener('click', async () => {
  ensureAudio();
  recipeBookOpen = false;
  syncRecipeBookModal(store.getState());
  rankingModal?.close?.();
  const meta = store.getMeta?.() || {};
  if (meta.adapter === 'cloudStore') {
    if (meta.roomType === 'squad' && meta.isHost) {
      btnRestart.disabled = true;
      try {
        const res = await store.startRoomGame();
        if (!res?.ok) {
          showNotice(res?.error || '새 라운드를 시작하지 못했습니다.', 'danger');
        }
      } catch (err) {
        showNotice(err?.message || '새 라운드를 시작하지 못했습니다.', 'danger');
      } finally {
        btnRestart.disabled = false;
      }
      return;
    }
    showNotice(
      meta.roomType === 'squad'
        ? '방장이 다시 하기를 누르면 자동으로 새 라운드가 시작됩니다!'
        : '선생님이 다음 라운드를 시작하면 자동으로 다시 시작됩니다!',
      'info',
    );
    return;
  }
  soloRoundSeq += 1;
  store.dispatch({ type: 'START_GAME' });
});

if (btnOpenRanking) {
  btnOpenRanking.addEventListener('click', () => {
    ensureAudio();
    resetAllInputs();
    rankingModal.open('all');
  });
}
if (btnGameoverViewRanking) {
  btnGameoverViewRanking.addEventListener('click', () => rankingModal.open('all'));
}
if (btnGameoverRankSubmit) {
  btnGameoverRankSubmit.addEventListener('click', () => { submitGameOverRanking(); });
}
for (const inputEl of [gameoverRankTeam, gameoverRankMembers]) {
  if (!inputEl) continue;
  inputEl.addEventListener('keydown', (e) => {
    if (e.code === 'Enter') {
      e.preventDefault();
      submitGameOverRanking();
    }
  });
}

btnToTitle.addEventListener('click', () => {
  recipeBookOpen = false;
  syncRecipeBookModal(store.getState());
  rankingModal?.close?.();
  const meta = store.getMeta?.() || {};
  if (meta.adapter === 'cloudStore') {
    if (meta.roomType === 'squad' && meta.isHost) {
      showNotice('방장이 나가 소규모 모둠방이 종료되었습니다.', 'info');
    }
    classroom.leaveActiveRoom().catch(() => {});
  } else {
    store.dispatch({ type: 'RETURN_TO_TITLE' });
  }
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
  const pid = joystickPointerId;
  joystickPointerId = null;
  if (pid !== null) {
    try { joystickZone.releasePointerCapture(pid); } catch { /* ignore */ }
  }
  joystickZone.classList.remove('active');
  joystickKnob.style.transform = 'translate3d(0, 0, 0)';
  store.dispatch({ type: 'SET_PLAYER_INPUT', payload: { moveX: 0, moveY: 0 } });
}

joystickZone.addEventListener('pointerdown', (e) => {
  if (store.getState().phase !== 'playing' || store.getState().paused || store.getState().activeQuiz || isAnyModalOpen()) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (e.pointerType === 'pen' && e.button < 0 && e.buttons === 0) return;
  if (joystickPointerId !== null) return;
  e.preventDefault();
  ensureAudio();

  joystickPointerId = e.pointerId;
  try { joystickZone.setPointerCapture(e.pointerId); } catch { /* ignore */ }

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

// Right-bottom 4-button 2x2 thumb cluster (Throw / Dash / Order / Use)
let usePointerId = null;

function flashPressed(btn) {
  if (!btn) return;
  btn.classList.add('pressed');
  setTimeout(() => btn.classList.remove('pressed'), 110);
}

function releaseUseButton() {
  const pid = usePointerId;
  usePointerId = null;
  if (pid !== null) {
    try { btnUse.releasePointerCapture(pid); } catch { /* ignore */ }
  }
  btnUse.classList.remove('pressed');
  store.dispatch({ type: 'INTERACT_HOLD', payload: { active: false } });
}

btnUse.addEventListener('pointerdown', (e) => {
  if (store.getState().phase !== 'playing' || store.getState().paused || store.getState().activeQuiz || isAnyModalOpen()) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (e.pointerType === 'pen' && e.button < 0 && e.buttons === 0) return;
  if (usePointerId !== null) return;
  e.preventDefault();
  ensureAudio();
  usePointerId = e.pointerId;
  try { btnUse.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  btnUse.classList.add('pressed');
  store.dispatch({ type: 'INTERACT_PRESS' });
  const after = store.getState();
  if (after.phase === 'playing' && !after.paused && !after.activeQuiz) {
    store.dispatch({ type: 'INTERACT_HOLD', payload: { active: true } });
  } else {
    releaseUseButton();
  }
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

btnThrow?.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (e.pointerType === 'pen' && e.button < 0 && e.buttons === 0) return;
  e.preventDefault();
  ensureAudio();
  flashPressed(btnThrow);
  requestThrow();
});

btnDash?.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (e.pointerType === 'pen' && e.button < 0 && e.buttons === 0) return;
  e.preventDefault();
  ensureAudio();
  flashPressed(btnDash);
  requestDash();
});

btnOrder.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (e.pointerType === 'pen' && e.button < 0 && e.buttons === 0) return;
  e.preventDefault();
  ensureAudio();
  flashPressed(btnOrder);
  requestOrderQuiz();
});

window.addEventListener('pointerup', (e) => {
  if (e.pointerId === joystickPointerId) releaseJoystick();
  if (e.pointerId === usePointerId) releaseUseButton();
}, { passive: true });
window.addEventListener('pointercancel', (e) => {
  if (e.pointerId === joystickPointerId) releaseJoystick();
  if (e.pointerId === usePointerId) releaseUseButton();
}, { passive: true });

// Keyboard support (simultaneous with touch/S-Pen, guarded during Studio/form typing)
const pressedKeys = new Set();

function isTypingTarget(el) {
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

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

  if (admin.isOpen()) {
    if (!isTypingTarget(e.target) || e.code === 'Escape') {
      admin.handleKeydown(e);
    }
    return;
  }

  if (isRankingOpen()) {
    if (e.code === 'Escape') {
      e.preventDefault();
      rankingModal.close();
    }
    return;
  }

  if (e.code === 'Escape') {
    if (classroom.closeTopmost()) {
      return;
    }
    if (studio.isOpen()) {
      studio.close();
      if (state.phase === 'playing' && !isAnyModalOpen()) {
        store.dispatch({ type: 'RESUME_GAME' });
      }
    } else if (recipeBookOpen) {
      closeRecipeBook();
    } else if (settingsOpen) {
      btnSettingsClose.click();
    } else if (exitOpen) {
      btnExitCancel.click();
    } else if (state.phase === 'playing' && !state.activeQuiz) {
      btnSettings.click();
    }
    return;
  }

  // Never intercept typing or gameplay keys while any modal is open
  if (isAnyModalOpen() || isTypingTarget(e.target)) {
    return;
  }

  if (e.code === 'KeyB' && !e.repeat && (state.phase === 'playing' || state.phase === 'title') && !state.activeQuiz) {
    openRecipeBook();
    return;
  }

  // Quiz number shortcuts (1~4)
  if (state.activeQuiz) {
    if (!state.activeQuiz.solved) {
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
      const after = store.getState();
      if (after.phase === 'playing' && !after.paused && !after.activeQuiz) {
        store.dispatch({ type: 'INTERACT_HOLD', payload: { active: true } });
      }
    }
    return;
  }

  if (e.code === 'KeyQ' && !e.repeat && state.phase === 'playing' && !state.paused) {
    ensureAudio();
    requestThrow();
    return;
  }

  if (e.code === 'KeyR' && !e.repeat && state.phase === 'playing' && !state.paused) {
    ensureAudio();
    requestOrderQuiz();
    return;
  }

  if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyK') && !e.repeat && state.phase === 'playing' && !state.paused) {
    e.preventDefault();
    ensureAudio();
    requestDash();
    return;
  }

  if (e.code === 'KeyT' && !e.repeat && state.phase === 'playing' && !state.paused) {
    ensureAudio();
    requestTimeQuiz();
  }
});

window.addEventListener('keyup', (e) => {
  if (studio.isOpen() || classroom.isModalOpen() || admin.isOpen() || isRankingOpen() || isTypingTarget(e.target)) {
    return;
  }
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
  syncAudioState(store.getState());
});

window.addEventListener('resize', () => {
  if (activeRenderer) activeRenderer.resize();
});
window.visualViewport?.addEventListener('resize', () => {
  if (activeRenderer) activeRenderer.resize();
});
window.addEventListener('orientationchange', () => {
  setTimeout(() => {
    if (activeRenderer) activeRenderer.resize();
  }, 120);
});

// Auto-import shared quiz set if #quiz=... or ?quiz=... is present in URL
async function checkSharedQuizUrl() {
  const token = extractQuizTokenFromLocation(window.location);
  if (!token) return;
  const res = await studio.importSharedToken(token);
  if (res.ok && res.set?.id) {
    if (store.getMeta?.().adapter !== 'cloudStore') {
      store.dispatch({ type: 'SET_ACTIVE_UNITS', payload: { unitIds: [res.set.id] } });
      updateActiveSetLabels();
    }
    if (window.history?.replaceState) {
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('quiz');
      if (cleanUrl.hash && /(?:^|[#&])quiz=/.test(cleanUrl.hash)) {
        cleanUrl.hash = '';
      }
      window.history.replaceState(null, '', cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
    }
  }
}

// Auto-open student join modal when scanning a classroom QR code (?room=XXXXXX or #room=XXXXXX)
function checkRoomJoinUrl() {
  const code = extractRoomCodeFromLocation(window.location);
  if (code) {
    classroom.openJoinWithCode(code);
  }
}

// Read-only diagnostic hook for checking active render mode/FPS without mutating state
window.__cqsDebug = {
  getRenderInfo() {
    return {
      mode: activeRenderMode,
      quality: active3DQuality,
      fallback: webglFallbackReason,
      fps: currentFps,
      renderer: activeRenderer?.getInfo?.() || { mode: activeRenderMode },
      storeAdapter: store.getMeta?.()?.adapter || 'unknown',
      audio: audio.getBgmInfo(),
    };
  },
};

// Initialize renderer, store adapter & UI, then start 60Hz game loop
const initialSettings = store.getState().settings;
initRenderer(initialSettings.renderMode, initialSettings.renderQuality);
renderRecipeGuide();
updateActiveSetLabels();
attachStore(localStore);
initQuizUnits().then(() => {
  const curIds = localStore.getState()?.activeUnitIds || loadActiveUnitIds();
  const pruned = pruneMissingUnitIds(curIds);
  if (pruned.length !== curIds.length || pruned.some((id, idx) => id !== curIds[idx])) {
    localStore.dispatch({ type: 'SET_ACTIVE_UNITS', payload: { unitIds: pruned } });
  }
  updateActiveSetLabels();
  admin.refresh();
});
checkSharedQuizUrl();
checkRoomJoinUrl();

function loop(now) {
  const dt = Math.min((now - lastFrameTime) / 1000, 0.05);
  lastFrameTime = now;

  // Rolling FPS measurement (0.5s window)
  fpsFrames += 1;
  const fpsElapsed = now - fpsLastTime;
  if (fpsElapsed >= 500) {
    currentFps = Math.round((fpsFrames * 1000) / fpsElapsed);
    fpsFrames = 0;
    fpsLastTime = now;
    if (settingsOpen) {
      updatePerfReadout();
    }
  }

  store.tick(dt);
  const state = store.getState();
  if (activeRenderer) {
    activeRenderer.render(state, dt);
  }

  if (now - lastHudTick >= 100 && state.phase === 'playing' && !state.paused && !state.activeQuiz) {
    lastHudTick = now;
    syncOrders(state);
  }

  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
