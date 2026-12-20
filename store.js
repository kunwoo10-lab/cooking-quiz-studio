/**
 * Cooking Quiz Studio — State Adapter (`localStore`) & Deterministic Game Simulation.
 *
 * All state mutations flow through `dispatch(action)` and `tick(dt)` so a future
 * Firebase Realtime Database / Firestore multiplayer adapter can implement the same
 * interface (`getState`, `subscribe`, `onEvent`, `dispatch`, `tick`, `getMeta`).
 */

import {
  LAYOUT,
  TOTAL_PLATES,
  INGREDIENTS,
  RECIPE_MAP,
  parseLayout,
  stationKey,
  getChopResult,
  getMixResult,
  getCookResult,
  isCookedOnStove,
  isPlateable,
  matchPlateToRecipe,
  canAddToPlate,
  canMergePlates,
  pickRandomRecipe,
  getItemDisplayName,
} from './kitchen.js';

import {
  drawQuiz,
  getActiveQuizSet,
  QUIZ_BONUS_SCORE,
  QUIZ_BONUS_TIME,
  QUIZ_SPEED_BUFF_DURATION,
  QUIZ_SPEED_BUFF_MULTIPLIER,
} from './quiz.js';

export const ROUND_DURATION = 180; // 3 minutes
export const RUSH_THRESHOLD = 45; // last 45 seconds
export const RUSH_MULTIPLIER = 1.5;
export const MAX_ORDERS = 3;
export const PLAYER_SPEED = 4.4; // tiles per second
export const PLAYER_RADIUS = 0.32;

export const CHOP_TAP_STEP = 0.22; // legacy fallback export
export const CHOP_HOLD_RATE = 0.58; // legacy fallback export
export const MIX_TAP_STEP = 0.20;
export const MIX_HOLD_RATE = 0.54;
export const WASH_TAP_STEP = 0.22;
export const WASH_HOLD_RATE = 0.52;

export const DIRTY_RETURN_DELAY = 4.0;
export const EXPIRE_PENALTY = 30;
export const AUTO_ORDER_EMPTY_DELAY = 2.5;
export const AUTO_ORDER_INTERVAL = 24.0;
export const AUTO_ORDER_INTERVAL_RUSH = 14.0;

export const DEFAULT_PLAYER_ID = 'p1';

export const DIFFICULTY_PRESETS = {
  easy: { label: '편안함', chopTaps: 3, cookTime: 3.5, burnGrace: 9.5, orderTimeScale: 1.25 },
  normal: { label: '기본', chopTaps: 5, cookTime: 4.5, burnGrace: 6.5, orderTimeScale: 1.0 },
  hard: { label: '도전', chopTaps: 8, cookTime: 5.5, burnGrace: 4.0, orderTimeScale: 0.85 },
};

const SETTINGS_KEY = 'cqs_settings_v1';
const HIGH_SCORE_KEY = 'cqs_highscore_v1';

const DEFAULT_SETTINGS = {
  soundEnabled: true,
  touchMode: 'auto', // 'auto' | 'always' | 'hidden'
  quizTrigger: 'order', // 'order' | 'serve' | 'both'
  difficultyPreset: 'normal', // 'easy' | 'normal' | 'hard' | 'custom'
  chopTaps: DIFFICULTY_PRESETS.normal.chopTaps,
  cookTime: DIFFICULTY_PRESETS.normal.cookTime,
  burnGrace: DIFFICULTY_PRESETS.normal.burnGrace,
  renderMode: '3d', // '3d' | '2d'
  renderQuality: 'auto', // 'auto' | 'low' | 'high'
};

function safeReadStorage(key, fallback) {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function safeWriteStorage(key, value) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or sandbox errors
  }
}

function roundHalf(val) {
  return Math.round(val * 2) / 2;
}

function detectMatchingPreset(chopTaps, cookTime, burnGrace) {
  for (const [key, preset] of Object.entries(DIFFICULTY_PRESETS)) {
    if (
      preset.chopTaps === chopTaps
      && Math.abs(preset.cookTime - cookTime) < 0.01
      && Math.abs(preset.burnGrace - burnGrace) < 0.01
    ) {
      return key;
    }
  }
  return 'custom';
}

function sanitizeSettings(raw = {}) {
  const chopTaps = Number.isFinite(Number(raw.chopTaps))
    ? clamp(Math.round(Number(raw.chopTaps)), 3, 10)
    : DEFAULT_SETTINGS.chopTaps;
  const cookTime = Number.isFinite(Number(raw.cookTime))
    ? clamp(roundHalf(Number(raw.cookTime)), 2.0, 8.0)
    : DEFAULT_SETTINGS.cookTime;
  const burnGrace = Number.isFinite(Number(raw.burnGrace))
    ? clamp(roundHalf(Number(raw.burnGrace)), 3.0, 12.0)
    : DEFAULT_SETTINGS.burnGrace;
  const difficultyPreset = ['easy', 'normal', 'hard', 'custom'].includes(raw.difficultyPreset)
    ? raw.difficultyPreset
    : detectMatchingPreset(chopTaps, cookTime, burnGrace);

  return {
    soundEnabled: typeof raw.soundEnabled === 'boolean' ? raw.soundEnabled : DEFAULT_SETTINGS.soundEnabled,
    touchMode: ['auto', 'always', 'hidden'].includes(raw.touchMode) ? raw.touchMode : DEFAULT_SETTINGS.touchMode,
    quizTrigger: ['order', 'serve', 'both'].includes(raw.quizTrigger) ? raw.quizTrigger : DEFAULT_SETTINGS.quizTrigger,
    difficultyPreset,
    chopTaps,
    cookTime,
    burnGrace,
    renderMode: ['3d', '2d'].includes(raw.renderMode) ? raw.renderMode : DEFAULT_SETTINGS.renderMode,
    renderQuality: ['auto', 'low', 'high'].includes(raw.renderQuality) ? raw.renderQuality : DEFAULT_SETTINGS.renderQuality,
  };
}

function loadSettings() {
  const saved = safeReadStorage(SETTINGS_KEY, {});
  return sanitizeSettings(saved);
}

function loadHighScore() {
  const val = safeReadStorage(HIGH_SCORE_KEY, 0);
  return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? Math.floor(val) : 0;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function makePlate(dirty = false, contents = []) {
  return {
    kind: 'plate',
    dirty,
    contents: contents.map((c) => ({ id: c.id, state: c.state })),
  };
}

function makeIngredient(id, state = 'raw') {
  return { kind: 'ingredient', id, state };
}

function makePlayer(id, spawn, name = '셰프') {
  return {
    id,
    name,
    color: '#D95B38',
    x: spawn.x,
    y: spawn.y,
    facingX: 0,
    facingY: -1,
    moveX: 0,
    moveY: 0,
    moving: false,
    walkPhase: 0,
    heldItem: null,
    holdingInteract: false,
    workingStationKey: null,
    workPulse: 0,
    targetStationKey: null,
    speedBuffTimer: 0,
  };
}

function createOrder(recipe, uid, opts = {}) {
  const bonusTime = opts.bonusTime || 0;
  const bonusScore = opts.bonusScore || 0;
  const scale = opts.orderTimeScale || 1.0;
  const timeLimit = Math.max(25, Math.round(recipe.timeLimit * scale) + bonusTime);
  const isQuizBonus = typeof opts.isQuizBonus === 'boolean' ? opts.isQuizBonus : bonusScore > 0;
  return {
    uid,
    recipeId: recipe.id,
    name: recipe.name,
    shortName: recipe.shortName,
    color: recipe.color,
    ingredients: recipe.ingredients.map((i) => ({ ...i })),
    timeLimit,
    timeLeft: timeLimit,
    baseScore: recipe.baseScore,
    bonusScore,
    isQuizBonus,
  };
}

function createFreshWorld(settings, highScore) {
  const parsed = parseLayout(LAYOUT);
  const state = {
    phase: 'title', // 'title' | 'playing' | 'gameover'
    paused: false,
    timeLeft: ROUND_DURATION,
    isRushTime: false,
    rushBannerTimer: 0,
    elapsed: 0,
    score: 0,
    highScore,
    combo: 0,
    maxCombo: 0,
    servedCount: 0,
    expiredCount: 0,
    burntCount: 0,
    washedCount: 0,
    quizStats: {
      asked: 0,
      correct: 0,
      firstTryCorrect: 0,
      wrongAttempts: 0,
    },
    usedQuizIds: [],
    orders: [],
    nextOrderUid: 1,
    autoOrderTimer: AUTO_ORDER_INTERVAL,
    pendingDirtyPlates: [],
    width: parsed.width,
    height: parsed.height,
    grid: parsed.grid,
    stations: parsed.stations,
    players: {
      [DEFAULT_PLAYER_ID]: makePlayer(DEFAULT_PLAYER_ID, parsed.spawn, '셰프'),
    },
    activeQuiz: null,
    toast: null, // { text, tone, timer }
    settings: { ...settings },
    hudVersion: 0,
  };

  // Seed target highlight immediately so title backdrop looks alive
  const p = state.players[DEFAULT_PLAYER_ID];
  p.targetStationKey = findTargetStationKey(state, p);
  return state;
}

function isSolidTile(state, col, row) {
  if (col < 0 || row < 0 || col >= state.width || row >= state.height) return true;
  return state.grid[row][col].solid;
}

function collidesWithWorld(state, x, y, radius = PLAYER_RADIUS) {
  const minCol = Math.floor(x - radius);
  const maxCol = Math.floor(x + radius);
  const minRow = Math.floor(y - radius);
  const maxRow = Math.floor(y + radius);

  for (let row = minRow; row <= maxRow; row += 1) {
    for (let col = minCol; col <= maxCol; col += 1) {
      if (!isSolidTile(state, col, row)) continue;
      const nearestX = clamp(x, col, col + 1);
      const nearestY = clamp(y, row, row + 1);
      const dx = x - nearestX;
      const dy = y - nearestY;
      if (dx * dx + dy * dy < radius * radius) {
        return true;
      }
    }
  }
  return false;
}

function findTargetStationKey(state, player) {
  const fx = player.facingX;
  const fy = player.facingY;
  const reach = 0.72;
  const aheadCol = Math.floor(player.x + fx * reach);
  const aheadRow = Math.floor(player.y + fy * reach);
  const directKey = stationKey(aheadCol, aheadRow);
  if (state.stations[directKey]) {
    return directKey;
  }

  let bestKey = null;
  let bestScore = -Infinity;
  const pCol = Math.floor(player.x);
  const pRow = Math.floor(player.y);

  for (let dr = -1; dr <= 1; dr += 1) {
    for (let dc = -1; dc <= 1; dc += 1) {
      if (dc === 0 && dr === 0) continue;
      const key = stationKey(pCol + dc, pRow + dr);
      const st = state.stations[key];
      if (!st) continue;
      const cx = st.col + 0.5;
      const cy = st.row + 0.5;
      const dx = cx - player.x;
      const dy = cy - player.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 1.25) continue;
      const dot = (dx * fx + dy * fy) / (dist || 1);
      if (dot < 0.05 && dist > 0.92) continue;
      const score = dot * 1.15 - dist * 0.95;
      if (score > bestScore) {
        bestScore = score;
        bestKey = key;
      }
    }
  }

  return bestKey;
}

function findStationByType(state, type) {
  for (const st of Object.values(state.stations)) {
    if (st.type === type) return st;
  }
  return null;
}

/**
 * Count every plate currently tracked anywhere in the world (conservation invariant helper).
 */
export function countTotalPlates(state) {
  let total = state.pendingDirtyPlates.length;
  for (const st of Object.values(state.stations)) {
    total += st.plateCount || 0;
    total += st.dirtyCount || 0;
    if (st.item?.kind === 'plate') total += 1;
  }
  for (const pl of Object.values(state.players)) {
    if (pl.heldItem?.kind === 'plate') total += 1;
  }
  return total;
}

/**
 * Factory for the local single-device store adapter.
 * Options allow deterministic testing or overriding storage behavior.
 */
export function createLocalStore(options = {}) {
  const persist = options.persist !== false;
  let settings = persist ? loadSettings() : { ...DEFAULT_SETTINGS };
  let highScore = persist ? loadHighScore() : 0;
  let state = createFreshWorld(settings, highScore);

  const listeners = new Set();
  const eventListeners = new Set();

  function notify() {
    state.hudVersion += 1;
    for (const fn of listeners) {
      fn(state);
    }
  }

  function emit(evt) {
    for (const fn of eventListeners) {
      fn(evt);
    }
  }

  function showToast(text, tone = 'info', duration = 2.0) {
    state.toast = { text, tone, timer: duration };
  }

  function spawnOrder(opts = {}) {
    if (state.orders.length >= MAX_ORDERS) return null;
    const isFirst = state.orders.length === 0 && state.servedCount === 0 && state.expiredCount === 0;
    const recipe = opts.recipe || pickRandomRecipe(state.orders, isFirst);
    const preset = DIFFICULTY_PRESETS[settings.difficultyPreset];
    const order = createOrder(recipe, state.nextOrderUid, {
      bonusTime: opts.bonusTime || 0,
      bonusScore: opts.bonusScore || 0,
      isQuizBonus: opts.isQuizBonus,
      orderTimeScale: opts.orderTimeScale || preset?.orderTimeScale || 1.0,
    });
    state.nextOrderUid += 1;
    state.orders.push(order);
    return order;
  }

  function pickQuizForSession(explicitQuiz = null) {
    const quiz = explicitQuiz || (options.drawQuizFn
      ? options.drawQuizFn(state.usedQuizIds)
      : drawQuiz(state.usedQuizIds, getActiveQuizSet()));
    if (quiz?.id) {
      state.usedQuizIds.push(quiz.id);
      if (state.usedQuizIds.length >= 40) {
        state.usedQuizIds = [quiz.id];
      }
    }
    return quiz;
  }

  function freezeAllPlayers() {
    for (const pl of Object.values(state.players)) {
      pl.holdingInteract = false;
      pl.moveX = 0;
      pl.moveY = 0;
      pl.moving = false;
    }
  }

  function finishGame() {
    state.phase = 'gameover';
    state.paused = false;
    state.activeQuiz = null;
    freezeAllPlayers();
    if (state.score > state.highScore) {
      state.highScore = state.score;
      highScore = state.score;
      if (persist) safeWriteStorage(HIGH_SCORE_KEY, highScore);
    }
    emit({ type: 'gameover', score: state.score });
    notify();
  }

  function startNewGame() {
    state = createFreshWorld(settings, highScore);
    state.phase = 'playing';
    state.paused = false;
    // Start with 2 starter/balanced orders so player can begin cooking right away while still having 1 open quiz slot
    spawnOrder({ recipe: pickRandomRecipe([], true) });
    spawnOrder({ recipe: pickRandomRecipe(state.orders, false) });
    state.autoOrderTimer = AUTO_ORDER_INTERVAL;
    showToast('주문을 확인하고 요리를 시작해 보세요!', 'info', 2.4);
    emit({ type: 'start' });
    notify();
  }

  function applyChopWork(station, player, amount) {
    const rule = getChopResult(station.item);
    if (!rule) return false;
    station.progress = clamp(station.progress + amount, 0, 1);
    station.lastWorkedAt = state.elapsed;
    player.workingStationKey = station.key;
    player.workPulse = 1.0;

    if (station.progress >= 1) {
      station.item = makeIngredient(station.item.id, rule.nextState);
      station.progress = 0;
      player.workingStationKey = null;
      emit({
        type: 'chop_done',
        x: station.col + 0.5,
        y: station.row + 0.5,
        text: `${getItemDisplayName(station.item)} 완성!`,
        color: '#4CA95F',
      });
    } else {
      emit({
        type: 'chop',
        x: station.col + 0.5,
        y: station.row + 0.5,
        itemId: station.item.id,
      });
    }
    return true;
  }

  function applyMixWork(station, player, amount) {
    const rule = getMixResult(station.item);
    if (!rule) return false;
    station.progress = clamp(station.progress + amount, 0, 1);
    station.lastWorkedAt = state.elapsed;
    player.workingStationKey = station.key;
    player.workPulse = 1.0;

    if (station.progress >= 1) {
      station.item = makeIngredient(station.item.id, rule.nextState);
      station.progress = 0;
      player.workingStationKey = null;
      emit({
        type: 'mix_done',
        x: station.col + 0.5,
        y: station.row + 0.5,
        text: `${getItemDisplayName(station.item)} 완성!`,
        color: '#D9436D',
      });
    } else {
      emit({
        type: 'mix',
        x: station.col + 0.5,
        y: station.row + 0.5,
        itemId: station.item.id,
      });
    }
    return true;
  }

  function applyWashWork(station, player, amount) {
    if (station.dirtyCount <= 0) return false;
    station.washProgress = clamp(station.washProgress + amount, 0, 1);
    station.lastWorkedAt = state.elapsed;
    player.workingStationKey = station.key;
    player.workPulse = 1.0;

    if (station.washProgress >= 1) {
      station.dirtyCount -= 1;
      station.washProgress = 0;
      state.washedCount += 1;
      const plateStack = findStationByType(state, 'plates');
      if (plateStack) {
        plateStack.plateCount += 1;
      } else {
        // Fallback safety so plate conservation never breaks
        station.plateCount += 1;
      }
      player.workingStationKey = null;
      emit({
        type: 'wash_done',
        x: station.col + 0.5,
        y: station.row + 0.5,
        text: '깨끗한 접시 +1',
        color: '#3A97D4',
      });
      showToast('설거지 완료! 접시 선반에 놓였어요.', 'success', 1.6);
    } else {
      emit({
        type: 'wash',
        x: station.col + 0.5,
        y: station.row + 0.5,
      });
    }
    return true;
  }

  function completeServing(player, station, orderIdx, recipe, extraQuizBonus = 0) {
    const [order] = state.orders.splice(orderIdx, 1);
    player.heldItem = null;

    state.combo += 1;
    state.maxCombo = Math.max(state.maxCombo, state.combo);
    state.servedCount += 1;

    const tip = Math.round((order.timeLeft / order.timeLimit) * 35);
    const comboBonus = Math.min(state.combo - 1, 5) * 20;
    const rawTotal = order.baseScore + tip + comboBonus + (order.bonusScore || 0) + extraQuizBonus;
    const finalPoints = state.isRushTime ? Math.round(rawTotal * RUSH_MULTIPLIER) : rawTotal;
    state.score += finalPoints;

    // Return plate as dirty after delay to keep conservation invariant
    state.pendingDirtyPlates.push({ timer: DIRTY_RETURN_DELAY });

    const comboText = state.combo > 1 ? ` · ${state.combo}콤보!` : '';
    const rushText = state.isRushTime ? ' (러시 ×1.5)' : '';
    showToast(`${recipe.name} 서빙! +${finalPoints}점${comboText}${rushText}`, 'success', 2.4);
    emit({
      type: 'serve',
      x: station.col + 0.5,
      y: station.row + 0.5,
      points: finalPoints,
      combo: state.combo,
      text: `+${finalPoints}${state.combo > 1 ? ` ×${state.combo}` : ''}`,
      color: state.isRushTime ? '#E87A24' : '#3B9A62',
    });

    if (state.orders.length === 0) {
      state.autoOrderTimer = Math.min(state.autoOrderTimer, AUTO_ORDER_EMPTY_DELAY);
    }

    return finalPoints;
  }

  function handleServing(player, station) {
    const held = player.heldItem;
    if (!held || held.kind !== 'plate' || held.dirty || held.contents.length === 0) {
      showToast('완성된 요리를 담은 접시로 서빙해 주세요!', 'warn', 1.8);
      emit({ type: 'hint', x: station.col + 0.5, y: station.row + 0.5 });
      return;
    }

    const recipe = matchPlateToRecipe(held.contents);
    if (!recipe) {
      showToast('주문 가능한 레시피가 아직 완성되지 않았어요.', 'warn', 2.0);
      emit({ type: 'hint', x: station.col + 0.5, y: station.row + 0.5 });
      return;
    }

    // Match earliest expiring order of that recipe
    let orderIdx = -1;
    let lowestTime = Infinity;
    for (let i = 0; i < state.orders.length; i += 1) {
      const o = state.orders[i];
      if (o.recipeId === recipe.id && o.timeLeft < lowestTime) {
        lowestTime = o.timeLeft;
        orderIdx = i;
      }
    }

    if (orderIdx === -1) {
      showToast(`현재 주문에 '${recipe.name}'가 없어요.`, 'warn', 2.0);
      emit({ type: 'hint', x: station.col + 0.5, y: station.row + 0.5 });
      return;
    }

    // Gate serving behind quiz when trigger mode is 'serve' or 'both'
    if (state.settings.quizTrigger === 'serve' || state.settings.quizTrigger === 'both') {
      const order = state.orders[orderIdx];
      const quiz = pickQuizForSession();
      freezeAllPlayers();
      state.activeQuiz = {
        mode: 'serve',
        quiz,
        attempts: 0,
        wrongIndices: [],
        solved: false,
        firstTryCorrect: false,
        feedbackMessage: '',
        spawnedOrderName: '',
        servedSummary: '',
        earnedBonusScore: 0,
        grantedSpeedBuff: false,
        pendingServe: {
          actorId: player.id,
          stationKey: station.key,
          orderUid: order.uid,
          recipeId: recipe.id,
        },
      };
      return;
    }

    completeServing(player, station, orderIdx, recipe, 0);
  }

  function handleInteractPress(actorId = DEFAULT_PLAYER_ID) {
    if (state.phase !== 'playing' || state.paused || state.activeQuiz) return;
    const player = state.players[actorId];
    if (!player) return;

    const targetKey = findTargetStationKey(state, player);
    player.targetStationKey = targetKey;
    if (!targetKey) return;
    const station = state.stations[targetKey];
    const held = player.heldItem;

    switch (station.type) {
      case 'crate': {
        if (!held) {
          player.heldItem = makeIngredient(station.ingredientId, 'raw');
          emit({ type: 'pickup', x: station.col + 0.5, y: station.row + 0.5 });
        } else if (held.kind === 'plate' && !held.dirty && station.ingredientId === 'bun') {
          const bun = makeIngredient('bun', 'raw');
          const check = canAddToPlate(held, bun);
          if (check.ok) {
            held.contents.push({ id: 'bun', state: 'raw' });
            emit({ type: 'pickup', x: station.col + 0.5, y: station.row + 0.5, text: '+번', color: '#E5A95C' });
          } else {
            showToast(check.reason, 'warn', 1.8);
          }
        } else {
          showToast('손을 비우거나 조리대에 내려놓은 뒤 재료를 잡으세요.', 'info', 1.8);
        }
        break;
      }

      case 'counter': {
        if (held && !station.item) {
          station.item = held;
          player.heldItem = null;
          emit({ type: 'drop', x: station.col + 0.5, y: station.row + 0.5 });
        } else if (!held && station.item) {
          player.heldItem = station.item;
          station.item = null;
          emit({ type: 'pickup', x: station.col + 0.5, y: station.row + 0.5 });
        } else if (held && station.item) {
          if (held.kind === 'plate' && station.item.kind === 'ingredient') {
            const check = canAddToPlate(held, station.item);
            if (check.ok) {
              held.contents.push({ id: station.item.id, state: station.item.state });
              station.item = null;
              emit({ type: 'pickup', x: station.col + 0.5, y: station.row + 0.5, text: '담기 완료', color: '#3B9A62' });
            } else {
              showToast(check.reason, 'warn', 1.8);
            }
          } else if (station.item.kind === 'plate' && held.kind === 'ingredient') {
            const check = canAddToPlate(station.item, held);
            if (check.ok) {
              station.item.contents.push({ id: held.id, state: held.state });
              player.heldItem = null;
              emit({ type: 'drop', x: station.col + 0.5, y: station.row + 0.5, text: '담기 완료', color: '#3B9A62' });
            } else {
              showToast(check.reason, 'warn', 1.8);
            }
          } else if (held.kind === 'plate' && station.item.kind === 'plate') {
            if (canMergePlates(held, station.item)) {
              held.contents.push(...station.item.contents);
              station.item.contents = [];
              emit({ type: 'pickup', x: station.col + 0.5, y: station.row + 0.5, text: '합치기!', color: '#3B9A62' });
            } else {
              showToast('두 접시의 재료를 합칠 수 없어요.', 'warn', 1.8);
            }
          } else {
            showToast('조리대에 이미 다른 물건이 있어요.', 'info', 1.6);
          }
        }
        break;
      }

      case 'chopping': {
        if (!held && station.item) {
          if (getChopResult(station.item)) {
            const tapStep = 1 / settings.chopTaps + 0.001;
            applyChopWork(station, player, tapStep);
          } else {
            player.heldItem = station.item;
            station.item = null;
            station.progress = 0;
            emit({ type: 'pickup', x: station.col + 0.5, y: station.row + 0.5 });
          }
        } else if (held && !station.item) {
          if (held.kind === 'ingredient' && getChopResult(held)) {
            station.item = held;
            station.progress = 0;
            player.heldItem = null;
            emit({ type: 'drop', x: station.col + 0.5, y: station.row + 0.5 });
          } else {
            showToast('생 토마토·양상추·소고기만 도마에서 손질할 수 있어요.', 'warn', 1.9);
          }
        } else if (held && station.item) {
          if (held.kind === 'plate' && station.item.kind === 'ingredient') {
            const check = canAddToPlate(held, station.item);
            if (check.ok) {
              held.contents.push({ id: station.item.id, state: station.item.state });
              station.item = null;
              station.progress = 0;
              emit({ type: 'pickup', x: station.col + 0.5, y: station.row + 0.5, text: '담기 완료', color: '#3B9A62' });
            } else {
              showToast(check.reason, 'warn', 1.8);
            }
          } else {
            showToast('먼저 도마 위 재료를 치워주세요.', 'info', 1.6);
          }
        }
        break;
      }

      case 'mixer': {
        if (!held && station.item) {
          if (getMixResult(station.item)) {
            applyMixWork(station, player, MIX_TAP_STEP);
          } else {
            player.heldItem = station.item;
            station.item = null;
            station.progress = 0;
            emit({ type: 'pickup', x: station.col + 0.5, y: station.row + 0.5 });
          }
        } else if (held && !station.item) {
          if (held.kind === 'ingredient' && getMixResult(held)) {
            station.item = held;
            station.progress = 0;
            player.heldItem = null;
            emit({ type: 'drop', x: station.col + 0.5, y: station.row + 0.5 });
          } else {
            showToast('딸기나 토마토만 믹서에 넣을 수 있어요.', 'warn', 1.9);
          }
        } else if (held && station.item) {
          if (held.kind === 'plate' && station.item.kind === 'ingredient') {
            const check = canAddToPlate(held, station.item);
            if (check.ok) {
              held.contents.push({ id: station.item.id, state: station.item.state });
              station.item = null;
              station.progress = 0;
              emit({ type: 'pickup', x: station.col + 0.5, y: station.row + 0.5, text: '담기 완료', color: '#3B9A62' });
            } else {
              showToast(check.reason, 'warn', 1.8);
            }
          } else {
            showToast('믹서가 비어 있지 않아요.', 'info', 1.6);
          }
        }
        break;
      }

      case 'stove': {
        if (!held && station.item) {
          player.heldItem = station.item;
          station.item = null;
          station.cookProgress = 0;
          station.burnProgress = 0;
          station.cookTime = 0;
          station.burnTime = 0;
          emit({ type: 'pickup', x: station.col + 0.5, y: station.row + 0.5 });
        } else if (held && !station.item) {
          const rule = getCookResult(held);
          if (rule) {
            station.item = held;
            station.cookProgress = 0;
            station.burnProgress = 0;
            station.cookTime = settings.cookTime;
            station.burnTime = settings.burnGrace;
            player.heldItem = null;
            emit({ type: 'cook_start', x: station.col + 0.5, y: station.row + 0.5 });
          } else {
            showToast('다진 패티나 토마토 퓨레만 화덕에 올릴 수 있어요!', 'warn', 2.0);
          }
        } else if (held && station.item) {
          if (held.kind === 'plate' && station.item.kind === 'ingredient') {
            const check = canAddToPlate(held, station.item);
            if (check.ok) {
              held.contents.push({ id: station.item.id, state: station.item.state });
              station.item = null;
              station.cookProgress = 0;
              station.burnProgress = 0;
              station.cookTime = 0;
              station.burnTime = 0;
              emit({ type: 'pickup', x: station.col + 0.5, y: station.row + 0.5, text: '담기 완료', color: '#3B9A62' });
            } else {
              showToast(check.reason, 'warn', 1.8);
            }
          } else {
            showToast('먼저 화덕 위 음식을 꺼내주세요.', 'info', 1.6);
          }
        }
        break;
      }

      case 'plates': {
        if (!held && station.plateCount > 0) {
          station.plateCount -= 1;
          player.heldItem = makePlate(false, []);
          emit({ type: 'pickup', x: station.col + 0.5, y: station.row + 0.5 });
        } else if (held && held.kind === 'plate' && !held.dirty && held.contents.length === 0) {
          station.plateCount += 1;
          player.heldItem = null;
          emit({ type: 'drop', x: station.col + 0.5, y: station.row + 0.5 });
        } else if (held && station.plateCount > 0 && held.kind === 'ingredient' && isPlateable(held)) {
          station.plateCount -= 1;
          player.heldItem = makePlate(false, [{ id: held.id, state: held.state }]);
          emit({ type: 'pickup', x: station.col + 0.5, y: station.row + 0.5, text: '접시 담기!', color: '#3B9A62' });
        } else if (station.plateCount === 0) {
          showToast('깨끗한 접시가 없어요! 반납대→싱크대에서 설거지하세요.', 'warn', 2.2);
        }
        break;
      }

      case 'return': {
        if (!held && station.dirtyCount > 0) {
          station.dirtyCount -= 1;
          player.heldItem = makePlate(true, []);
          emit({ type: 'pickup', x: station.col + 0.5, y: station.row + 0.5 });
        } else if (held) {
          showToast('더러운 접시를 들려면 손을 비워주세요.', 'info', 1.6);
        } else {
          showToast('반납된 더러운 접시가 없어요.', 'info', 1.5);
        }
        break;
      }

      case 'sink': {
        if (held && held.kind === 'plate' && held.dirty) {
          station.dirtyCount += 1;
          player.heldItem = null;
          emit({ type: 'drop', x: station.col + 0.5, y: station.row + 0.5 });
          showToast('사용하기 버튼을 연타하거나 꾹 눌러 설거지하세요!', 'info', 1.8);
        } else if (!held && station.dirtyCount > 0) {
          applyWashWork(station, player, WASH_TAP_STEP);
        } else if (held && !(held.kind === 'plate' && held.dirty)) {
          showToast('싱크대에는 더러운 접시만 넣을 수 있어요.', 'warn', 1.8);
        } else {
          showToast('씻을 접시가 없어요.', 'info', 1.4);
        }
        break;
      }

      case 'serving': {
        handleServing(player, station);
        break;
      }

      case 'trash': {
        if (!held) {
          showToast('버릴 재료가 손에 없어요.', 'info', 1.4);
        } else if (held.kind === 'plate') {
          if (held.dirty) {
            showToast('더러운 접시는 싱크대에서 씻어주세요!', 'warn', 2.0);
          } else if (held.contents.length > 0) {
            held.contents = [];
            emit({ type: 'trash', x: station.col + 0.5, y: station.row + 0.5, text: '접시 비움', color: '#8C624A' });
          } else {
            showToast('빈 접시는 접시 선반에 돌려놓을 수 있어요.', 'info', 1.8);
          }
        } else {
          const name = getItemDisplayName(held);
          player.heldItem = null;
          emit({ type: 'trash', x: station.col + 0.5, y: station.row + 0.5, text: `${name} 버림`, color: '#8C624A' });
        }
        break;
      }

      default:
        break;
    }

    notify();
  }

  function dispatch(action) {
    if (!action || !action.type) return;
    const actorId = action.actorId || DEFAULT_PLAYER_ID;
    const payload = action.payload || {};

    switch (action.type) {
      case 'START_GAME': {
        startNewGame();
        break;
      }

      case 'PAUSE_GAME': {
        if (state.phase === 'playing') {
          state.paused = true;
          for (const pl of Object.values(state.players)) {
            pl.holdingInteract = false;
            pl.moveX = 0;
            pl.moveY = 0;
            pl.moving = false;
          }
          notify();
        }
        break;
      }

      case 'RESUME_GAME': {
        if (state.phase === 'playing') {
          state.paused = false;
          notify();
        }
        break;
      }

      case 'RETURN_TO_TITLE': {
        state = createFreshWorld(settings, highScore);
        notify();
        break;
      }

      case 'SET_PLAYER_INPUT': {
        const player = state.players[actorId];
        if (!player) break;
        const mx = Number.isFinite(payload.moveX) ? payload.moveX : 0;
        const my = Number.isFinite(payload.moveY) ? payload.moveY : 0;
        const mag = Math.hypot(mx, my);
        if (mag > 1) {
          player.moveX = mx / mag;
          player.moveY = my / mag;
        } else {
          player.moveX = mx;
          player.moveY = my;
        }
        break;
      }

      case 'INTERACT_PRESS': {
        handleInteractPress(actorId);
        break;
      }

      case 'INTERACT_HOLD': {
        const player = state.players[actorId];
        if (!player) break;
        player.holdingInteract = Boolean(payload.active);
        if (!player.holdingInteract) {
          player.workingStationKey = null;
        }
        break;
      }

      case 'OPEN_ORDER_QUIZ': {
        if (state.phase !== 'playing' || state.paused || state.activeQuiz) break;
        if (state.orders.length >= MAX_ORDERS) {
          showToast('주문 카드가 이미 최대(3개)예요! 먼저 서빙해 주세요.', 'warn', 2.0);
          emit({ type: 'hint' });
          notify();
          break;
        }
        // When trigger mode is 'serve', orders arrive immediately without a quiz popup
        if (state.settings.quizTrigger === 'serve') {
          const order = spawnOrder();
          if (order) {
            showToast(`새 주문 접수: ${order.name}`, 'info', 1.8);
            emit({ type: 'new_order' });
          }
          state.autoOrderTimer = state.isRushTime ? AUTO_ORDER_INTERVAL_RUSH : AUTO_ORDER_INTERVAL;
          notify();
          break;
        }
        const quiz = pickQuizForSession(payload.quiz || null);
        if (!quiz) break;
        freezeAllPlayers();
        state.activeQuiz = {
          mode: 'order',
          quiz,
          attempts: 0,
          wrongIndices: [],
          solved: false,
          firstTryCorrect: false,
          feedbackMessage: '',
          spawnedOrderName: '',
          servedSummary: '',
          earnedBonusScore: 0,
          grantedSpeedBuff: false,
          pendingServe: null,
        };
        notify();
        break;
      }

      case 'SUBMIT_QUIZ_ANSWER': {
        const aq = state.activeQuiz;
        if (!aq || aq.solved) break;
        const choiceIdx = Number(payload.choiceIndex);
        if (!Number.isInteger(choiceIdx) || choiceIdx < 0 || choiceIdx > 3) break;
        if (aq.wrongIndices.includes(choiceIdx)) break;

        if (choiceIdx !== aq.quiz.answerIndex) {
          aq.attempts += 1;
          aq.wrongIndices.push(choiceIdx);
          state.quizStats.wrongAttempts += 1;
          aq.feedbackMessage = '아쉬워요! 다른 보기를 골라 다시 도전해 보세요.';
          emit({ type: 'quiz_fail', text: '다시 도전!' });
          notify();
          break;
        }

        // Solved!
        aq.solved = true;
        aq.firstTryCorrect = aq.attempts === 0;
        state.quizStats.asked += 1;
        state.quizStats.correct += 1;

        const targetPlayer = state.players[aq.pendingServe?.actorId || actorId] || state.players[DEFAULT_PLAYER_ID];
        if (aq.firstTryCorrect) {
          state.quizStats.firstTryCorrect += 1;
          aq.earnedBonusScore = QUIZ_BONUS_SCORE;
          if (targetPlayer) {
            targetPlayer.speedBuffTimer = QUIZ_SPEED_BUFF_DURATION;
            aq.grantedSpeedBuff = true;
          }
        }

        if (aq.mode === 'order') {
          if (aq.firstTryCorrect) {
            state.score += QUIZ_BONUS_SCORE;
            const order = spawnOrder({
              bonusScore: 0,
              bonusTime: QUIZ_BONUS_TIME,
              isQuizBonus: true,
            });
            aq.spawnedOrderName = order?.name || '';
            aq.feedbackMessage = `첫 시도 정답! +${QUIZ_BONUS_SCORE}점 · 스피드 업 ${QUIZ_SPEED_BUFF_DURATION}초!`;
          } else {
            const order = spawnOrder({
              bonusScore: 0,
              bonusTime: 0,
              isQuizBonus: false,
            });
            aq.spawnedOrderName = order?.name || '';
            aq.feedbackMessage = '정답이에요! 다음엔 첫 시도로 보너스를 노려보세요.';
          }
        } else if (aq.mode === 'serve' && aq.pendingServe) {
          const ps = aq.pendingServe;
          const station = state.stations[ps.stationKey];
          const orderIdx = state.orders.findIndex((o) => o.uid === ps.orderUid);
          const recipe = RECIPE_MAP[ps.recipeId];
          if (targetPlayer && station && orderIdx !== -1 && recipe) {
            const extra = aq.firstTryCorrect ? QUIZ_BONUS_SCORE : 0;
            const pts = completeServing(targetPlayer, station, orderIdx, recipe, extra);
            aq.servedSummary = `${recipe.name} 서빙 완료! +${pts}점`;
          }
          aq.feedbackMessage = aq.firstTryCorrect
            ? `첫 시도 정답! 보너스 +${QUIZ_BONUS_SCORE}점 & 스피드 업!`
            : '정답이에요! 서빙이 완료되었습니다.';
        }

        emit({
          type: 'quiz_ok',
          firstTry: aq.firstTryCorrect,
          text: aq.firstTryCorrect ? '첫 시도 정답!' : '정답!',
        });
        notify();
        break;
      }

      case 'CLOSE_QUIZ': {
        if (!state.activeQuiz) break;
        const wasOrder = state.activeQuiz.mode === 'order';
        state.activeQuiz = null;
        if (wasOrder) {
          state.autoOrderTimer = state.isRushTime ? AUTO_ORDER_INTERVAL_RUSH : AUTO_ORDER_INTERVAL;
        }
        notify();
        break;
      }

      case 'UPDATE_SETTINGS': {
        const next = { ...settings };
        if (typeof payload.soundEnabled === 'boolean') {
          next.soundEnabled = payload.soundEnabled;
        }
        if (['auto', 'always', 'hidden'].includes(payload.touchMode)) {
          next.touchMode = payload.touchMode;
        }
        if (['order', 'serve', 'both'].includes(payload.quizTrigger)) {
          next.quizTrigger = payload.quizTrigger;
        }
        if (['3d', '2d'].includes(payload.renderMode)) {
          next.renderMode = payload.renderMode;
        }
        if (['auto', 'low', 'high'].includes(payload.renderQuality)) {
          next.renderQuality = payload.renderQuality;
        }
        if (payload.difficultyPreset && DIFFICULTY_PRESETS[payload.difficultyPreset]) {
          const preset = DIFFICULTY_PRESETS[payload.difficultyPreset];
          next.difficultyPreset = payload.difficultyPreset;
          next.chopTaps = preset.chopTaps;
          next.cookTime = preset.cookTime;
          next.burnGrace = preset.burnGrace;
        } else {
          let customChanged = false;
          if (payload.chopTaps !== undefined) {
            next.chopTaps = clamp(Math.round(Number(payload.chopTaps)), 3, 10);
            customChanged = true;
          }
          if (payload.cookTime !== undefined) {
            next.cookTime = clamp(roundHalf(Number(payload.cookTime)), 2.0, 8.0);
            customChanged = true;
          }
          if (payload.burnGrace !== undefined) {
            next.burnGrace = clamp(roundHalf(Number(payload.burnGrace)), 3.0, 12.0);
            customChanged = true;
          }
          if (customChanged) {
            next.difficultyPreset = detectMatchingPreset(next.chopTaps, next.cookTime, next.burnGrace);
          }
        }
        settings = sanitizeSettings(next);
        state.settings = { ...settings };
        if (persist) safeWriteStorage(SETTINGS_KEY, settings);
        notify();
        break;
      }

      default:
        break;
    }
  }

  function tick(rawDt) {
    const dt = clamp(Number(rawDt) || 0, 0, 0.05);
    if (dt <= 0) return;

    if (state.phase !== 'playing' || state.paused || state.activeQuiz) {
      return;
    }

    let hudDirty = false;
    state.elapsed += dt;

    // 1. Round clock & Rush Time
    const prevSec = Math.ceil(state.timeLeft);
    state.timeLeft = Math.max(0, state.timeLeft - dt);
    if (Math.ceil(state.timeLeft) !== prevSec) hudDirty = true;

    if (!state.isRushTime && state.timeLeft <= RUSH_THRESHOLD && state.timeLeft > 0) {
      state.isRushTime = true;
      state.rushBannerTimer = 3.2;
      showToast('러시타임 시작! 모든 서빙 점수 1.5배!', 'rush', 3.0);
      emit({ type: 'rush' });
      hudDirty = true;
    }

    if (state.rushBannerTimer > 0) {
      state.rushBannerTimer = Math.max(0, state.rushBannerTimer - dt);
    }

    if (state.timeLeft <= 0) {
      finishGame();
      return;
    }

    // 2. Move players with smooth circle-vs-tile collision sliding & speed buff
    const chopHoldRate = 1 / (settings.chopTaps * 0.34);
    for (const player of Object.values(state.players)) {
      if (player.speedBuffTimer > 0) {
        const prevTenth = Math.ceil(player.speedBuffTimer * 10);
        player.speedBuffTimer = Math.max(0, player.speedBuffTimer - dt);
        if (Math.ceil(player.speedBuffTimer * 10) !== prevTenth || player.speedBuffTimer === 0) {
          hudDirty = true;
        }
      }

      const speedMult = player.speedBuffTimer > 0 ? QUIZ_SPEED_BUFF_MULTIPLIER : 1.0;
      const mag = Math.hypot(player.moveX, player.moveY);
      if (mag > 0.05) {
        const speedScale = Math.min(mag, 1);
        const nx = player.moveX / mag;
        const ny = player.moveY / mag;
        player.facingX = nx;
        player.facingY = ny;
        player.moving = true;
        player.walkPhase += dt * (8 + 5 * speedScale) * (player.speedBuffTimer > 0 ? 1.25 : 1);

        const stepX = nx * PLAYER_SPEED * speedMult * speedScale * dt;
        const stepY = ny * PLAYER_SPEED * speedMult * speedScale * dt;

        if (!collidesWithWorld(state, player.x + stepX, player.y)) {
          player.x += stepX;
        }
        if (!collidesWithWorld(state, player.x, player.y + stepY)) {
          player.y += stepY;
        }
      } else {
        player.moving = false;
      }

      if (player.workPulse > 0) {
        player.workPulse = Math.max(0, player.workPulse - dt * 5);
      }

      const prevTarget = player.targetStationKey;
      player.targetStationKey = findTargetStationKey(state, player);
      if (player.targetStationKey !== prevTarget) {
        hudDirty = true;
      }

      // 3. Hold-to-work for chopping board, mixer, and sink
      if (player.holdingInteract && !player.heldItem && player.targetStationKey) {
        const st = state.stations[player.targetStationKey];
        if (st?.type === 'chopping' && st.item && getChopResult(st.item)) {
          if (applyChopWork(st, player, dt * chopHoldRate)) hudDirty = true;
        } else if (st?.type === 'mixer' && st.item && getMixResult(st.item)) {
          if (applyMixWork(st, player, dt * MIX_HOLD_RATE)) hudDirty = true;
        } else if (st?.type === 'sink' && st.dirtyCount > 0) {
          if (applyWashWork(st, player, dt * WASH_HOLD_RATE)) hudDirty = true;
        } else {
          player.workingStationKey = null;
        }
      } else if (!player.holdingInteract) {
        player.workingStationKey = null;
      }
    }

    // 4. Stove automatic cooking & burning (uses settings.cookTime / settings.burnGrace)
    for (const st of Object.values(state.stations)) {
      if (st.type !== 'stove' || !st.item) continue;
      const rule = getCookResult(st.item);
      if (rule) {
        const duration = st.cookTime || settings.cookTime || rule.cookTime;
        st.cookProgress = clamp(st.cookProgress + dt / duration, 0, 1);
        if (st.cookProgress >= 1) {
          st.item = makeIngredient(st.item.id, rule.nextState);
          st.cookProgress = 0;
          st.burnProgress = 0;
          st.burnTime = settings.burnGrace || rule.burnTime;
          emit({
            type: 'cook_done',
            x: st.col + 0.5,
            y: st.row + 0.5,
            text: `${getItemDisplayName(st.item)} 완성!`,
            color: '#F2A93B',
          });
          hudDirty = true;
        }
      } else if (isCookedOnStove(st.item)) {
        const burnDuration = st.burnTime || settings.burnGrace || 6.5;
        st.burnProgress = clamp(st.burnProgress + dt / burnDuration, 0, 1);
        if (st.burnProgress >= 1) {
          st.item = makeIngredient(st.item.id, 'burnt');
          st.burnProgress = 0;
          state.burntCount += 1;
          showToast('앗, 요리가 탔어요! 쓰레기통에 버려주세요.', 'danger', 2.4);
          emit({
            type: 'burn',
            x: st.col + 0.5,
            y: st.row + 0.5,
            text: '탔어요!',
            color: '#C83E37',
          });
          hudDirty = true;
        }
      }
    }

    // 5. Dirty plates returning from dining room
    if (state.pendingDirtyPlates.length > 0) {
      const returnStation = findStationByType(state, 'return');
      for (let i = state.pendingDirtyPlates.length - 1; i >= 0; i -= 1) {
        state.pendingDirtyPlates[i].timer -= dt;
        if (state.pendingDirtyPlates[i].timer <= 0) {
          state.pendingDirtyPlates.splice(i, 1);
          if (returnStation) {
            returnStation.dirtyCount += 1;
            emit({
              type: 'dirty_return',
              x: returnStation.col + 0.5,
              y: returnStation.row + 0.5,
            });
          }
          hudDirty = true;
        }
      }
    }

    // 6. Order timers & expirations
    for (let i = state.orders.length - 1; i >= 0; i -= 1) {
      const order = state.orders[i];
      order.timeLeft -= dt;
      if (order.timeLeft <= 0) {
        state.orders.splice(i, 1);
        state.expiredCount += 1;
        state.combo = 0;
        state.score = Math.max(0, state.score - EXPIRE_PENALTY);
        showToast(`${order.name} 시간 초과! -${EXPIRE_PENALTY}점`, 'danger', 2.4);
        emit({ type: 'expire', text: `${order.shortName} 만료` });
        if (state.orders.length === 0) {
          state.autoOrderTimer = Math.min(state.autoOrderTimer, AUTO_ORDER_EMPTY_DELAY);
        }
        hudDirty = true;
      }
    }

    // 7. Auto-order cadence (prevents stall while Q/주문 받기 awards quiz bonus)
    if (state.orders.length < MAX_ORDERS) {
      state.autoOrderTimer -= dt;
      if (state.autoOrderTimer <= 0) {
        const order = spawnOrder();
        if (order) {
          showToast(`새 주문 도착: ${order.name}`, 'info', 1.8);
          emit({ type: 'new_order' });
        }
        state.autoOrderTimer = state.isRushTime ? AUTO_ORDER_INTERVAL_RUSH : AUTO_ORDER_INTERVAL;
        hudDirty = true;
      }
    } else {
      state.autoOrderTimer = state.isRushTime ? AUTO_ORDER_INTERVAL_RUSH : AUTO_ORDER_INTERVAL;
    }

    // 8. Toast TTL
    if (state.toast) {
      state.toast.timer -= dt;
      if (state.toast.timer <= 0) {
        state.toast = null;
        hudDirty = true;
      }
    }

    if (hudDirty) notify();
  }

  return {
    getState() {
      return state;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    onEvent(listener) {
      eventListeners.add(listener);
      return () => eventListeners.delete(listener);
    },
    dispatch,
    tick,
    getMeta() {
      return {
        adapter: 'localStore',
        mode: 'local',
        multiChefReady: true,
        recipesCount: Object.keys(RECIPE_MAP).length,
      };
    },
  };
}

export const localStore = createLocalStore();

let activeStore = localStore;

export function getActiveStore() {
  return activeStore;
}

export function setActiveStore(adapter) {
  activeStore = adapter;
}

export { INGREDIENTS };
