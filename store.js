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
  pickCustomerPersona,
  getItemDisplayName,
  canThrowItem,
} from './kitchen.js';

export { canThrowItem };

import {
  drawQuiz,
  getActiveQuizSet,
  DEFAULT_ACTIVE_UNIT_IDS,
  loadActiveUnitIds,
  saveActiveUnitIds,
  sanitizeUnitIds,
  getQuizSetForUnits,
  QUIZ_BONUS_SCORE,
  QUIZ_BONUS_TIME,
  QUIZ_SPEED_BUFF_DURATION,
  QUIZ_SPEED_BUFF_MULTIPLIER,
} from './quiz.js';

import {
  FIREBASE_CONFIG,
  FIREBASE_SDK_VERSION,
  isFirebaseConfigured,
} from './firebase-config.js';

export const ROUND_DURATION = 180; // 3 minutes
export const RUSH_THRESHOLD = 45; // last 45 seconds
export const RUSH_MULTIPLIER = 1.5;
export const MAX_ORDERS = 3;
export const PLAYER_SPEED = 4.4; // tiles per second
export const PLAYER_RADIUS = 0.32;

export const CHEF_COLORS = ['#D95B38', '#2D88C4', '#3B9A62', '#E59A24', '#B84B84'];

function normalizeChefColor(color) {
  const upper = String(color || '').trim().toUpperCase();
  return CHEF_COLORS.includes(upper) ? upper : null;
}

export function pickDistinctChefColor(existingPlayers, excludeUid = null, preferredColor = null) {
  const used = new Set();
  if (existingPlayers && typeof existingPlayers === 'object') {
    for (const [uid, p] of Object.entries(existingPlayers)) {
      if (!p || (excludeUid && uid === excludeUid)) continue;
      const norm = normalizeChefColor(p.color);
      if (norm) used.add(norm);
    }
  }
  const pref = normalizeChefColor(preferredColor);
  if (pref && !used.has(pref)) return pref;
  for (const col of CHEF_COLORS) {
    if (!used.has(col)) return col;
  }
  const otherCount = existingPlayers
    ? Object.keys(existingPlayers).filter((uid) => !excludeUid || uid !== excludeUid).length
    : 0;
  return CHEF_COLORS[otherCount % CHEF_COLORS.length];
}
export const GROUP_SPAWN_OFFSETS = [
  [0, 0],
  [-1.1, 0],
  [1.1, 0],
  [-0.6, 1.0],
  [0.6, 1.0],
];

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(length = 6) {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
  }
  return out;
}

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

export const DASH_DURATION = 0.18;
export const DASH_SPEED_MULTIPLIER = 2.85;
export const DASH_COOLDOWN = 3.5;

export const CHEF_COLLIDE_RADIUS = PLAYER_RADIUS * 2.05;
export const STUN_DURATION = 1.0;
export const STUN_IMMUNITY_DURATION = 0.6;
export const COLLIDE_KNOCKBACK_DIST = 0.42;

export const THROW_MAX_DISTANCE = 2.85;
export const THROW_DURATION_MIN = 0.24;
export const THROW_DURATION_MAX = 0.38;
export const THROW_CATCH_RADIUS = 0.62;
export const FLOOR_PICKUP_RADIUS = 0.95;
export const MAX_FLOOR_ITEMS = 16;
export const BURNT_FIRE_DELAY = 6.0;
export const EXTINGUISH_DURATION = 1.0;

export const TIME_QUIZ_COOLDOWN = 120.0;
export const TIME_QUIZ_MAX_USES = 3;
export const TIME_QUIZ_BONUS_SEC = 30;
export const TIME_QUIZ_PENALTY_SEC = 10;
export const TIME_QUIZ_MIN_REMAINING = 5;
export const TIME_QUIZ_BONUS_FIRST = TIME_QUIZ_BONUS_SEC;
export const TIME_QUIZ_BONUS_RETRY = TIME_QUIZ_BONUS_SEC;
export const LOW_TIME_THRESHOLD = 60;
export const LOW_TIME_QUIZ_BONUS = 5;
export const MAX_ROUND_TIME = ROUND_DURATION + TIME_QUIZ_BONUS_SEC * TIME_QUIZ_MAX_USES;
export const QUIZ_TRIGGER_LABELS = { serve: '서빙 제출', order: '주문 받기', both: '둘 다' };
export function getQuizTriggerLabel(trigger) {
  return QUIZ_TRIGGER_LABELS[trigger] || QUIZ_TRIGGER_LABELS.serve;
}

export const DIFFICULTY_STAGES = [
  { level: 1, label: 'Lv.1 영업 시작', orderTimeScale: 1.0, autoOrderInterval: 22, burnGraceScale: 1.0, expireScorePenalty: 40, expireTimePenalty: 6 },
  { level: 2, label: 'Lv.2 손님 몰림', orderTimeScale: 0.88, autoOrderInterval: 17, burnGraceScale: 0.94, expireScorePenalty: 50, expireTimePenalty: 8 },
  { level: 3, label: 'Lv.3 피크 타임', orderTimeScale: 0.76, autoOrderInterval: 13, burnGraceScale: 0.86, expireScorePenalty: 60, expireTimePenalty: 9 },
  { level: 4, label: 'Lv.4 분노의 피크', orderTimeScale: 0.66, autoOrderInterval: 10, burnGraceScale: 0.78, expireScorePenalty: 70, expireTimePenalty: 10 },
];

export function getDifficultySpec(elapsed = 0, isRushTime = false) {
  if (isRushTime || elapsed >= 135) return { ...DIFFICULTY_STAGES[3] };
  if (elapsed >= 90) return { ...DIFFICULTY_STAGES[2] };
  if (elapsed >= 45) return { ...DIFFICULTY_STAGES[1] };
  return { ...DIFFICULTY_STAGES[0] };
}

export const SOLO_DIFFICULTY_TUNING = [
  { level: 1, orderTimeScale: 1.8, autoOrderInterval: 32, warnRatio: 0.38, angryRatio: 0.16 },
  { level: 2, orderTimeScale: 1.5, autoOrderInterval: 24, warnRatio: 0.44, angryRatio: 0.20 },
  { level: 3, orderTimeScale: 1.25, autoOrderInterval: 18, warnRatio: 0.50, angryRatio: 0.23 },
  { level: 4, orderTimeScale: 1.05, autoOrderInterval: 14, warnRatio: 0.55, angryRatio: 0.25 },
];

export function getSoloDifficultySpec(elapsed = 0, isRushTime = false) {
  const base = getDifficultySpec(elapsed, isRushTime);
  const tuning = SOLO_DIFFICULTY_TUNING[Math.max(0, Math.min(SOLO_DIFFICULTY_TUNING.length - 1, base.level - 1))];
  return {
    ...base,
    orderTimeScale: tuning.orderTimeScale,
    autoOrderInterval: tuning.autoOrderInterval,
    warnRatio: tuning.warnRatio,
    angryRatio: tuning.angryRatio,
  };
}

export function getServingTimeBonus(ratio) {
  const r = Number(ratio) || 0;
  if (r >= 0.65) return 10;
  if (r >= 0.40) return 6;
  if (r >= 0.15) return 3;
  return 0;
}

export const FEVER_COMBO_THRESHOLD = 3;

export function getComboMultiplier(combo) {
  const c = Math.max(0, Math.floor(Number(combo) || 0));
  if (c >= 5) return 2.0;
  if (c >= 3) return 1.5;
  if (c >= 2) return 1.2;
  return 1.0;
}

export function isFeverCombo(combo) {
  return Math.max(0, Math.floor(Number(combo) || 0)) >= FEVER_COMBO_THRESHOLD;
}

function makeEmptyActionStats() {
  return {
    chopped: 0,
    washed: 0,
    served: 0,
    dashed: 0,
    quizCorrect: 0,
    bonked: 0,
  };
}

function toNonNegInt(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
}

export const MVP_TITLE_SPECS = [
  {
    key: 'chop',
    emoji: '🔪',
    title: '칼질 장인',
    fullTitle: '🔪 칼질 장인',
    soloAllowed: true,
    getValue: (s) => toNonNegInt(s?.chopped),
    formatDetail: (_s, v) => `손질 ${v}회`,
  },
  {
    key: 'quiz',
    emoji: '🧠',
    title: '사회 박사',
    fullTitle: '🧠 사회 박사',
    soloAllowed: true,
    getValue: (s) => toNonNegInt(s?.quizCorrect),
    formatDetail: (_s, v) => `퀴즈 정답 ${v}회`,
  },
  {
    key: 'wash',
    emoji: '🫧',
    title: '설거지 요정',
    fullTitle: '🫧 설거지 요정',
    soloAllowed: true,
    getValue: (s) => toNonNegInt(s?.washed),
    formatDetail: (_s, v) => `설거지 ${v}회`,
  },
  {
    key: 'lightning',
    emoji: '🏃‍♂️',
    title: '번개 셰프',
    fullTitle: '🏃‍♂️ 번개 셰프',
    soloAllowed: true,
    getValue: (s) => toNonNegInt(s?.dashed) + toNonNegInt(s?.served),
    formatDetail: (s, v, tied) => (tied ? `대시·서빙 ${v}회` : `대시 ${toNonNegInt(s?.dashed)} · 서빙 ${toNonNegInt(s?.served)}`),
  },
  {
    key: 'bonk',
    emoji: '💥',
    title: '오늘의 꽈당왕',
    fullTitle: '💥 오늘의 꽈당왕',
    soloAllowed: false,
    getValue: (s) => toNonNegInt(s?.bonked),
    formatDetail: (_s, v) => `충돌 ${v}회`,
  },
];

function normalizeActionStatsInput(raw) {
  const s = raw || {};
  return {
    chopped: toNonNegInt(s.chopped),
    washed: toNonNegInt(s.washed),
    served: toNonNegInt(s.served),
    dashed: toNonNegInt(s.dashed),
    quizCorrect: toNonNegInt(s.quizCorrect),
    bonked: toNonNegInt(s.bonked),
  };
}

export function computeMvpAwards(entries = [], options = {}) {
  const mode = options.mode === 'solo' ? 'solo' : 'coop';
  const maxAwards = Number.isInteger(options.maxAwards)
    ? options.maxAwards
    : (mode === 'solo' ? 2 : MVP_TITLE_SPECS.length);

  const normalized = (Array.isArray(entries) ? entries : [])
    .filter(Boolean)
    .map((e, idx) => ({
      id: e.id || `p${idx}`,
      name: e.name || '셰프',
      color: e.color || '#D95B38',
      groupName: e.groupName || '',
      stats: normalizeActionStatsInput(e.stats),
    }));

  if (normalized.length === 0 || maxAwards <= 0) return [];

  if (mode === 'solo') {
    const entry = normalized[0];
    return MVP_TITLE_SPECS
      .map((spec, orderIdx) => ({
        spec,
        orderIdx,
        value: spec.getValue(entry.stats),
      }))
      .filter((item) => item.spec.soloAllowed && item.value >= 1)
      .sort((a, b) => (b.value - a.value) || (a.orderIdx - b.orderIdx))
      .slice(0, maxAwards)
      .map(({ spec, value }) => ({
        key: spec.key,
        emoji: spec.emoji,
        title: spec.title,
        fullTitle: spec.fullTitle,
        value,
        detail: spec.formatDetail(entry.stats, value, false),
        winnerLabel: entry.name,
        winnerGroupLabel: entry.groupName,
        winners: [{ id: entry.id, name: entry.name, color: entry.color, groupName: entry.groupName }],
      }));
  }

  const awards = [];
  for (const spec of MVP_TITLE_SPECS) {
    let maxVal = 0;
    for (const e of normalized) {
      const val = spec.getValue(e.stats);
      if (val > maxVal) maxVal = val;
    }
    if (maxVal < 1) continue;
    const winners = normalized.filter((e) => spec.getValue(e.stats) === maxVal);
    let winnerLabel = winners[0].name;
    if (winners.length === 2) {
      winnerLabel = `${winners[0].name}, ${winners[1].name}`;
    } else if (winners.length >= 3) {
      winnerLabel = `${winners[0].name} 외 ${winners.length - 1}명`;
    }
    const groupSet = new Set(winners.map((w) => w.groupName).filter(Boolean));
    const winnerGroupLabel = groupSet.size === 1 ? Array.from(groupSet)[0] : '';
    awards.push({
      key: spec.key,
      emoji: spec.emoji,
      title: spec.title,
      fullTitle: spec.fullTitle,
      value: maxVal,
      detail: spec.formatDetail(winners[0].stats, maxVal, winners.length > 1),
      winnerLabel,
      winnerGroupLabel,
      winners: winners.map((w) => ({ id: w.id, name: w.name, color: w.color, groupName: w.groupName })),
    });
  }
  return awards.slice(0, maxAwards);
}

export function buildClassroomMvpEntries(roomSnapshot, { groupId = null, localUid = null, localFallbackStats = null } = {}) {
  const snap = roomSnapshot || {};
  const membersMap = snap.members && typeof snap.members === 'object' ? snap.members : {};
  const groupsMap = snap.groups && typeof snap.groups === 'object' ? snap.groups : {};
  const entryByUid = new Map();

  for (const [uid, m] of Object.entries(membersMap)) {
    if (!m || m.role !== 'student') continue;
    const gid = m.groupId || null;
    if (groupId && gid !== groupId) continue;
    const grp = gid ? groupsMap[gid] : null;
    const grpPlayer = grp?.players?.[uid] || null;
    const st = m.stats || {};
    const stats = normalizeActionStatsInput({
      ...st,
      bonked: Math.max(toNonNegInt(st.bonked), toNonNegInt(grpPlayer?.bonkCount)),
    });
    entryByUid.set(uid, {
      id: uid,
      name: m.name || grpPlayer?.name || '학생',
      color: m.color || grpPlayer?.color || '#D95B38',
      groupId: gid,
      groupName: grp?.name || gid || '',
      stats,
    });
  }

  for (const [gid, grp] of Object.entries(groupsMap)) {
    if (groupId && gid !== groupId) continue;
    if (!grp || !grp.players || typeof grp.players !== 'object') continue;
    for (const [uid, p] of Object.entries(grp.players)) {
      if (!p || entryByUid.has(uid)) continue;
      entryByUid.set(uid, {
        id: uid,
        name: p.name || '학생',
        color: p.color || '#D95B38',
        groupId: gid,
        groupName: grp.name || gid || '',
        stats: normalizeActionStatsInput({ bonked: Number(p.bonkCount) || 0 }),
      });
    }
  }

  if (localUid && localFallbackStats) {
    const fb = normalizeActionStatsInput(localFallbackStats);
    const existing = entryByUid.get(localUid);
    if (existing) {
      for (const k of Object.keys(existing.stats)) {
        existing.stats[k] = Math.max(existing.stats[k], fb[k]);
      }
    } else if (!groupId || groupsMap[groupId]?.players?.[localUid]) {
      const grp = groupId ? groupsMap[groupId] : null;
      entryByUid.set(localUid, {
        id: localUid,
        name: grp?.players?.[localUid]?.name || '나',
        color: grp?.players?.[localUid]?.color || '#D95B38',
        groupId: groupId || null,
        groupName: grp?.name || groupId || '',
        stats: fb,
      });
    }
  }

  return Array.from(entryByUid.values());
}

export const DEFAULT_PLAYER_ID = 'p1';

export const DIFFICULTY_PRESETS = {
  easy: { label: '편안함', chopTaps: 3, cookTime: 3.5, burnGrace: 9.5, orderTimeScale: 1.25 },
  normal: { label: '기본', chopTaps: 5, cookTime: 4.5, burnGrace: 6.5, orderTimeScale: 1.0 },
  hard: { label: '도전', chopTaps: 8, cookTime: 5.5, burnGrace: 4.0, orderTimeScale: 0.85 },
};

const SETTINGS_KEY = 'cqs_settings_v1';
export const QUIZ_TRIGGER_MIGRATION_KEY = 'cqs_quiz_trigger_serve_v1';
const HIGH_SCORE_KEY = 'cqs_highscore_v1';

const DEFAULT_SETTINGS = {
  soundEnabled: true,
  bgmEnabled: true,
  bgmVolume: 0.45,
  showLabels: true,
  touchMode: 'auto', // 'auto' | 'always' | 'hidden'
  quizTrigger: 'serve', // 'order' | 'serve' | 'both'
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
  const bgmVolume = Number.isFinite(Number(raw.bgmVolume))
    ? clamp(Math.round(Number(raw.bgmVolume) * 100) / 100, 0, 1)
    : DEFAULT_SETTINGS.bgmVolume;
  const difficultyPreset = ['easy', 'normal', 'hard', 'custom'].includes(raw.difficultyPreset)
    ? raw.difficultyPreset
    : detectMatchingPreset(chopTaps, cookTime, burnGrace);

  return {
    soundEnabled: typeof raw.soundEnabled === 'boolean' ? raw.soundEnabled : DEFAULT_SETTINGS.soundEnabled,
    bgmEnabled: typeof raw.bgmEnabled === 'boolean' ? raw.bgmEnabled : DEFAULT_SETTINGS.bgmEnabled,
    bgmVolume,
    showLabels: typeof raw.showLabels === 'boolean' ? raw.showLabels : DEFAULT_SETTINGS.showLabels,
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
  const saved = safeReadStorage(SETTINGS_KEY, null);
  const migrated = safeReadStorage(QUIZ_TRIGGER_MIGRATION_KEY, false) === true;
  if (!migrated) {
    const next = sanitizeSettings({
      ...(saved && typeof saved === 'object' ? saved : {}),
      quizTrigger: 'serve',
    });
    safeWriteStorage(SETTINGS_KEY, next);
    safeWriteStorage(QUIZ_TRIGGER_MIGRATION_KEY, true);
    return next;
  }
  return sanitizeSettings(saved && typeof saved === 'object' ? saved : {});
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
    dashTimer: 0,
    dashCooldown: 0,
    dashDirX: 0,
    dashDirY: -1,
    stunTimer: 0,
    stunUntil: 0,
    stunImmuneUntil: 0,
    knockbackSeq: 0,
    stats: makeEmptyActionStats(),
  };
}

function createOrder(recipe, uid, opts = {}) {
  const bonusTime = opts.bonusTime || 0;
  const bonusScore = opts.bonusScore || 0;
  const scale = opts.orderTimeScale || 1.0;
  const timeLimit = Math.max(20, Math.round(recipe.timeLimit * scale) + bonusTime);
  const isQuizBonus = typeof opts.isQuizBonus === 'boolean' ? opts.isQuizBonus : bonusScore > 0;
  const customer = opts.customer || pickCustomerPersona(opts.usedCustomerIds || []);
  const order = {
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
    customer,
    impatienceStage: 0,
  };
  if (Number.isFinite(opts.warnRatio)) order.warnRatio = opts.warnRatio;
  if (Number.isFinite(opts.angryRatio)) order.angryRatio = opts.angryRatio;
  if (Number.isFinite(opts.syncedAt) && opts.syncedAt > 0) order.syncedAt = opts.syncedAt;
  return order;
}

function createFreshWorld(settings, highScore, activeUnitIds = DEFAULT_ACTIVE_UNIT_IDS) {
  const parsed = parseLayout(LAYOUT);
  const state = {
    phase: 'title', // 'title' | 'playing' | 'gameover'
    paused: false,
    timeLeft: ROUND_DURATION,
    isRushTime: false,
    rushBannerTimer: 0,
    elapsed: 0,
    difficultyLevel: 1,
    difficultyLabel: DIFFICULTY_STAGES[0].label,
    timeQuizCooldown: 0,
    timeQuizUsed: 0,
    timeQuizMaxUses: TIME_QUIZ_MAX_USES,
    groupTimeOffsetSec: 0,
    timeDeltaFx: null, // { delta, seq }
    score: 0,
    highScore,
    combo: 0,
    isFever: false,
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
    activeUnitIds: sanitizeUnitIds(activeUnitIds),
    usedQuizIds: [],
    orders: [],
    nextOrderUid: 1,
    autoOrderTimer: AUTO_ORDER_INTERVAL,
    pendingDirtyPlates: [],
    floorItems: [],
    thrownItems: [],
    nextThrowUid: 1,
    width: parsed.width,
    height: parsed.height,
    grid: parsed.grid,
    stations: parsed.stations,
    localPlayerId: DEFAULT_PLAYER_ID,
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

function moveWithCollision(state, player, stepX, stepY) {
  const dist = Math.hypot(stepX, stepY);
  if (dist <= 0) return;
  const steps = Math.max(1, Math.ceil(dist / 0.14));
  const dx = stepX / steps;
  const dy = stepY / steps;
  for (let i = 0; i < steps; i += 1) {
    if (dx !== 0 && !collidesWithWorld(state, player.x + dx, player.y)) {
      player.x += dx;
    }
    if (dy !== 0 && !collidesWithWorld(state, player.x, player.y + dy)) {
      player.y += dy;
    }
  }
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

function makeExtinguisher() {
  return { kind: 'extinguisher' };
}

function findNearestFloorItem(world, player, maxDist = FLOOR_PICKUP_RADIUS) {
  const list = Array.isArray(world?.floorItems) ? world.floorItems : [];
  if (list.length === 0 || !player) return null;
  const fx = Number(player.facingX) || 0;
  const fy = Number(player.facingY) || 0;
  const biasX = player.x + fx * 0.25;
  const biasY = player.y + fy * 0.25;
  let best = null;
  let bestScore = Infinity;
  for (let i = 0; i < list.length; i += 1) {
    const entry = list[i];
    if (!entry || !entry.item) continue;
    const dist = Math.hypot(entry.x - player.x, entry.y - player.y);
    if (dist > maxDist) continue;
    const score = Math.hypot(entry.x - biasX, entry.y - biasY) + dist * 0.25;
    if (score < bestScore) {
      bestScore = score;
      best = { itemEntry: entry, index: i, dist };
    }
  }
  return best;
}

export function resolveThrowTrajectory(world, actorId, player, now = 0) {
  let dx = Number(player.facingX) || 0;
  let dy = Number(player.facingY) || 0;
  const mag = Math.hypot(dx, dy);
  if (mag > 0.01) {
    dx /= mag;
    dy /= mag;
  } else {
    dx = 0;
    dy = -1;
  }

  const startAheadX = player.x + dx * 0.3;
  const startAheadY = player.y + dy * 0.3;
  const aheadSolid = isSolidTile(world, Math.floor(startAheadX), Math.floor(startAheadY));
  const fromX = aheadSolid ? player.x : startAheadX;
  const fromY = aheadSolid ? player.y : startAheadY;
  let lastSafeX = player.x;
  let lastSafeY = player.y;

  const stepSize = 0.12;
  for (let d = stepSize; d <= THROW_MAX_DISTANCE + 0.001; d += stepSize) {
    const px = player.x + dx * d;
    const py = player.y + dy * d;

    // 1. Check solid tile FIRST so throws cannot phase through wall/counter corners to catch teammates behind them
    const col = Math.floor(px);
    const row = Math.floor(py);
    if (isSolidTile(world, col, row)) {
      const key = stationKey(col, row);
      const st = world.stations?.[key];
      if (st && (st.type === 'counter' || st.type === 'chopping') && !st.item) {
        const toX = st.col + 0.5;
        const toY = st.row + 0.5;
        const dist = Math.hypot(toX - fromX, toY - fromY);
        return {
          landingType: 'station',
          targetPlayerId: null,
          targetStationKey: st.key,
          fromX,
          fromY,
          toX,
          toY,
          safeX: lastSafeX,
          safeY: lastSafeY,
          distance: dist,
          duration: clamp(0.18 + dist * 0.065, THROW_DURATION_MIN, THROW_DURATION_MAX),
          arcHeight: clamp(0.65 + dist * 0.16, 0.72, 1.15),
        };
      }
      const dist = Math.hypot(lastSafeX - fromX, lastSafeY - fromY);
      return {
        landingType: 'floor',
        targetPlayerId: null,
        targetStationKey: null,
        fromX,
        fromY,
        toX: lastSafeX,
        toY: lastSafeY,
        safeX: lastSafeX,
        safeY: lastSafeY,
        distance: dist,
        duration: clamp(0.18 + dist * 0.065, THROW_DURATION_MIN, THROW_DURATION_MAX),
        arcHeight: clamp(0.55 + dist * 0.16, 0.62, 1.05),
      };
    }

    // 2. Check empty-handed online teammate catch along open flight path
    if (world.players && typeof world.players === 'object') {
      for (const [otherId, other] of Object.entries(world.players)) {
        if (!other || otherId === actorId || other.online === false) continue;
        if (other.heldItem) continue;
        if ((other.stunTimer || 0) > 0 || (other.stunUntil || 0) > now) continue;
        if (Math.hypot(other.x - px, other.y - py) <= THROW_CATCH_RADIUS) {
          const dist = Math.hypot(other.x - fromX, other.y - fromY);
          return {
            landingType: 'catch',
            targetPlayerId: otherId,
            targetStationKey: null,
            fromX,
            fromY,
            toX: other.x,
            toY: other.y,
            safeX: lastSafeX,
            safeY: lastSafeY,
            distance: dist,
            duration: clamp(0.18 + dist * 0.065, THROW_DURATION_MIN, THROW_DURATION_MAX),
            arcHeight: clamp(0.65 + dist * 0.16, 0.72, 1.15),
          };
        }
      }
    }

    if (!collidesWithWorld(world, px, py, 0.22)) {
      lastSafeX = px;
      lastSafeY = py;
    }
  }

  const dist = Math.hypot(lastSafeX - fromX, lastSafeY - fromY);
  return {
    landingType: 'floor',
    targetPlayerId: null,
    targetStationKey: null,
    fromX,
    fromY,
    toX: lastSafeX,
    toY: lastSafeY,
    safeX: lastSafeX,
    safeY: lastSafeY,
    distance: dist,
    duration: clamp(0.18 + dist * 0.065, THROW_DURATION_MIN, THROW_DURATION_MAX),
    arcHeight: clamp(0.65 + dist * 0.16, 0.72, 1.15),
  };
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
  let activeUnitIds = persist
    ? loadActiveUnitIds()
    : sanitizeUnitIds(options.activeUnitIds || DEFAULT_ACTIVE_UNIT_IDS);
  let state = createFreshWorld(settings, highScore, activeUnitIds);
  let timeDeltaSeq = 0;
  let rushAnnounced = false;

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
    const diff = getSoloDifficultySpec(state.elapsed, state.isRushTime);
    const usedCustomerIds = state.orders.map((o) => o.customer?.id).filter(Boolean);
    const order = createOrder(recipe, state.nextOrderUid, {
      bonusTime: opts.bonusTime || 0,
      bonusScore: opts.bonusScore || 0,
      isQuizBonus: opts.isQuizBonus,
      orderTimeScale: (opts.orderTimeScale || preset?.orderTimeScale || 1.0) * diff.orderTimeScale,
      warnRatio: diff.warnRatio,
      angryRatio: diff.angryRatio,
      usedCustomerIds,
    });
    state.nextOrderUid += 1;
    state.orders.push(order);
    return order;
  }

  function pickQuizForSession(explicitQuiz = null) {
    const unitPoolSet = getQuizSetForUnits(state.activeUnitIds);
    const quiz = explicitQuiz || (options.drawQuizFn
      ? options.drawQuizFn(state.usedQuizIds)
      : drawQuiz(state.usedQuizIds, unitPoolSet));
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
      pl.workingStationKey = null;
      pl.moveX = 0;
      pl.moveY = 0;
      pl.moving = false;
      pl.dashTimer = 0;
      pl.stunTimer = 0;
    }
  }

  function finishGame() {
    if (state.phase === 'gameover') return;
    state.phase = 'gameover';
    state.paused = false;
    state.activeQuiz = null;
    state.isRushTime = false;
    state.isFever = false;
    state.rushBannerTimer = 0;
    state.thrownItems = [];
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
    state = createFreshWorld(settings, highScore, activeUnitIds);
    state.phase = 'playing';
    state.paused = false;
    rushAnnounced = false;
    // Start with 2 starter/balanced orders so player can begin cooking right away while still having 1 open quiz slot
    spawnOrder({ recipe: pickRandomRecipe([], true) });
    spawnOrder({ recipe: pickRandomRecipe(state.orders, false) });
    state.autoOrderTimer = getSoloDifficultySpec(0, false).autoOrderInterval;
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
      if (player?.stats) {
        player.stats.chopped = (Number(player.stats.chopped) || 0) + 1;
      }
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
      if (player?.stats) {
        player.stats.washed = (Number(player.stats.washed) || 0) + 1;
      }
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

  function applyExtinguishWork(station, player, amount) {
    if (!station || station.type !== 'stove' || !station.onFire) return false;
    station.extinguishProgress = clamp((station.extinguishProgress || 0) + amount, 0, 1);
    station.lastWorkedAt = state.elapsed;
    player.workingStationKey = station.key;
    player.workPulse = 1.0;

    if (station.extinguishProgress >= 1) {
      station.onFire = false;
      station.extinguishProgress = 0;
      station.burntTimer = 0;
      station.burnProgress = 0;
      station.cookProgress = 0;
      station.cookTime = 0;
      station.burnTime = 0;
      station.item = null;
      player.workingStationKey = null;
      showToast('🔥 불 껐다! 화덕을 다시 사용할 수 있어요!', 'success', 2.4);
      emit({
        type: 'fire_extinguished',
        x: station.col + 0.5,
        y: station.row + 0.5,
        text: '🔥 불 껐다!',
        color: '#2E9FD6',
      });
    } else if (!station._lastSprayAt || state.elapsed - station._lastSprayAt >= 0.2) {
      station._lastSprayAt = state.elapsed;
      emit({
        type: 'extinguish_spray',
        x: station.col + 0.5,
        y: station.row + 0.5,
        fromX: player.x,
        fromY: player.y,
      });
    }
    return true;
  }

  function completeServing(player, station, orderIdx, recipe, extraQuizBonus = 0) {
    const [order] = state.orders.splice(orderIdx, 1);
    player.heldItem = null;

    state.combo += 1;
    state.maxCombo = Math.max(state.maxCombo, state.combo);
    state.isFever = isFeverCombo(state.combo);
    state.servedCount += 1;
    if (player?.stats) {
      player.stats.served = (Number(player.stats.served) || 0) + 1;
    }

    const ratio = Math.max(0, order.timeLeft) / Math.max(1, order.timeLimit);
    const tip = Math.round(ratio * 35);
    const timeBonus = getServingTimeBonus(ratio);
    const comboMult = getComboMultiplier(state.combo);
    const baseTotal = order.baseScore + tip + (order.bonusScore || 0) + extraQuizBonus;
    const totalMult = comboMult * (state.isRushTime ? RUSH_MULTIPLIER : 1.0);
    const finalPoints = Math.round(baseTotal * totalMult);
    state.score += finalPoints;

    if (timeBonus > 0) {
      state.timeLeft = Math.min(MAX_ROUND_TIME, state.timeLeft + timeBonus);
      state.isRushTime = state.timeLeft <= RUSH_THRESHOLD && state.timeLeft > 0;
      timeDeltaSeq += 1;
      state.timeDeltaFx = { delta: timeBonus, seq: timeDeltaSeq };
    }

    // Return plate as dirty after delay to keep conservation invariant
    state.pendingDirtyPlates.push({ timer: DIRTY_RETURN_DELAY });

    const comboText = state.isFever
      ? ` · 🔥 ${state.combo}콤보 FEVER ×${comboMult.toFixed(1)}`
      : (state.combo >= 2 ? ` · ${state.combo}콤보 ×${comboMult.toFixed(1)}` : '');
    const rushText = state.isRushTime ? ' (러시 ×1.5)' : '';
    const timeText = timeBonus > 0 ? ` · ⏱️+${timeBonus}초` : '';
    showToast(`${recipe.name} 서빙! +${finalPoints}점${timeText}${comboText}${rushText}`, 'success', 2.4);
    emit({
      type: 'serve',
      x: station.col + 0.5,
      y: station.row + 0.5,
      points: finalPoints,
      combo: state.combo,
      comboMultiplier: comboMult,
      fever: state.isFever,
      timeBonus,
      text: `+${finalPoints}점${timeBonus > 0 ? ` · +${timeBonus}초` : ''}`,
      color: state.isRushTime ? '#E87A24' : (state.isFever ? '#F59E0B' : '#3B9A62'),
    });
    if (timeBonus > 0) {
      emit({ type: 'time_bonus', delta: timeBonus, x: station.col + 0.5, y: station.row + 0.5 });
    }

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
      const hadCombo = state.combo > 0;
      state.combo = 0;
      state.isFever = false;
      showToast(
        hadCombo
          ? '잘못된 요리예요! 콤보가 초기화되었어요.'
          : '주문 가능한 레시피가 아직 완성되지 않았어요.',
        'warn',
        2.2,
      );
      emit({
        type: 'wrong_serve',
        x: station.col + 0.5,
        y: station.row + 0.5,
        comboBroken: hadCombo,
        text: hadCombo ? '콤보 초기화!' : undefined,
        color: '#C83E37',
      });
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
      const hadCombo = state.combo > 0;
      state.combo = 0;
      state.isFever = false;
      showToast(
        hadCombo
          ? `현재 주문에 '${recipe.name}'가 없어요! 콤보가 초기화되었어요.`
          : `현재 주문에 '${recipe.name}'가 없어요.`,
        'warn',
        2.2,
      );
      emit({
        type: 'wrong_serve',
        x: station.col + 0.5,
        y: station.row + 0.5,
        comboBroken: hadCombo,
        text: hadCombo ? '콤보 초기화!' : undefined,
        color: '#C83E37',
      });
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
    const held = player.heldItem;
    const nearestFloor = findNearestFloorItem(state, player);
    if (!targetKey && !nearestFloor) return;

    const targetSt = targetKey ? state.stations[targetKey] : null;
    if (!held && nearestFloor && (!targetSt || nearestFloor.dist <= 0.68 || (targetSt.type === 'counter' && !targetSt.item))) {
      state.floorItems.splice(nearestFloor.index, 1);
      player.heldItem = nearestFloor.itemEntry.item;
      emit({ type: 'pickup', x: nearestFloor.itemEntry.x, y: nearestFloor.itemEntry.y });
      notify();
      return;
    }

    if (!targetSt) {
      if (held?.kind === 'plate' && !held.dirty && nearestFloor && canAddToPlate(held, nearestFloor.itemEntry.item).ok) {
        held.contents.push({ id: nearestFloor.itemEntry.item.id, state: nearestFloor.itemEntry.item.state });
        state.floorItems.splice(nearestFloor.index, 1);
        emit({ type: 'plate', x: nearestFloor.itemEntry.x, y: nearestFloor.itemEntry.y, text: '담기 완료', color: '#3B9A62' });
        notify();
      }
      return;
    }

    const station = targetSt;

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
              emit({ type: 'plate', x: station.col + 0.5, y: station.row + 0.5, text: '담기 완료', color: '#3B9A62' });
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
              emit({ type: 'plate', x: station.col + 0.5, y: station.row + 0.5, text: '담기 완료', color: '#3B9A62' });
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
            showToast('🌀 사용하기를 눌러 갈면 걸쭉한 퓨레(간 재료)가 돼요!', 'info', 2.2);
          } else {
            showToast('💡 퓨레(간 재료)는 🍓딸기나 🍅토마토만 🌀믹서에 넣을 수 있어요!', 'warn', 2.2);
          }
        } else if (held && station.item) {
          if (held.kind === 'plate' && station.item.kind === 'ingredient') {
            const check = canAddToPlate(held, station.item);
            if (check.ok) {
              held.contents.push({ id: station.item.id, state: station.item.state });
              station.item = null;
              station.progress = 0;
              emit({ type: 'plate', x: station.col + 0.5, y: station.row + 0.5, text: '담기 완료', color: '#3B9A62' });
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
        if (station.onFire) {
          if (held?.kind === 'extinguisher') {
            player.workingStationKey = station.key;
            player.workPulse = 1.0;
            emit({ type: 'extinguish_spray', x: station.col + 0.5, y: station.row + 0.5, fromX: player.x, fromY: player.y });
            showToast('소화기를 꾹 눌러 불을 끄세요!', 'info', 1.4);
          } else {
            showToast('🔥 불이 나서 사용할 수 없어요! 🧯 소화기로 불을 꺼주세요!', 'danger', 2.2);
            emit({ type: 'hint', x: station.col + 0.5, y: station.row + 0.5 });
          }
          break;
        }
        if (held?.kind === 'extinguisher') {
          showToast('불이 난 화덕에만 소화기를 사용할 수 있어요!', 'info', 1.8);
          break;
        }
        if (!held && station.item) {
          player.heldItem = station.item;
          station.item = null;
          station.cookProgress = 0;
          station.burnProgress = 0;
          station.burntTimer = 0;
          station.extinguishProgress = 0;
          station.cookTime = 0;
          station.burnTime = 0;
          emit({ type: 'pickup', x: station.col + 0.5, y: station.row + 0.5 });
        } else if (held && !station.item) {
          const rule = getCookResult(held);
          if (rule) {
            station.item = held;
            station.cookProgress = 0;
            station.burnProgress = 0;
            station.burntTimer = 0;
            station.extinguishProgress = 0;
            station.cookTime = settings.cookTime;
            station.burnTime = settings.burnGrace;
            player.heldItem = null;
            emit({ type: 'cook_start', x: station.col + 0.5, y: station.row + 0.5 });
          } else {
            showToast('다진 패티나 토마토 퓨레(간 토마토)만 화덕에 올릴 수 있어요!', 'warn', 2.0);
          }
        } else if (held && station.item) {
          if (held.kind === 'plate' && station.item.kind === 'ingredient') {
            const check = canAddToPlate(held, station.item);
            if (check.ok) {
              held.contents.push({ id: station.item.id, state: station.item.state });
              station.item = null;
              station.cookProgress = 0;
              station.burnProgress = 0;
              station.burntTimer = 0;
              station.extinguishProgress = 0;
              station.cookTime = 0;
              station.burnTime = 0;
              emit({ type: 'plate', x: station.col + 0.5, y: station.row + 0.5, text: '담기 완료', color: '#3B9A62' });
            } else {
              showToast(check.reason, 'warn', 1.8);
            }
          } else {
            showToast('먼저 화덕 위 음식을 꺼내주세요.', 'info', 1.6);
          }
        }
        break;
      }

      case 'extinguisher_rack': {
        if (!held) {
          const anyHeld = Object.values(state.players).some((p) => p?.heldItem?.kind === 'extinguisher');
          const anyCounter = Object.values(state.stations).some((s) => s?.item?.kind === 'extinguisher');
          if (!station.hasExtinguisher && !anyHeld && !anyCounter) {
            station.hasExtinguisher = true;
          }
          if (station.hasExtinguisher) {
            station.hasExtinguisher = false;
            player.heldItem = makeExtinguisher();
            emit({ type: 'pickup', x: station.col + 0.5, y: station.row + 0.5, text: '🧯 소화기!', color: '#D92B2B' });
          } else {
            showToast('소화기가 이미 사용 중이에요!', 'info', 1.6);
          }
        } else if (held.kind === 'extinguisher' && !station.hasExtinguisher) {
          station.hasExtinguisher = true;
          player.heldItem = null;
          emit({ type: 'drop', x: station.col + 0.5, y: station.row + 0.5, text: '소화기 보관', color: '#3B9A62' });
        } else {
          showToast('소화기 거치대에는 소화기만 놓을 수 있어요.', 'info', 1.6);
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
          emit({ type: 'plate', x: station.col + 0.5, y: station.row + 0.5, text: '접시 담기!', color: '#3B9A62' });
        } else if (held && station.plateCount > 0 && held.kind === 'ingredient') {
          showToast(canAddToPlate(makePlate(false, []), held).reason, 'warn', 2.2);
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
        } else if (held.kind === 'extinguisher') {
          showToast('소화기는 버릴 수 없어요! 거치대에 돌려놓으세요.', 'warn', 2.0);
          emit({ type: 'hint', x: station.col + 0.5, y: station.row + 0.5 });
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

    if (!held && !player.heldItem && nearestFloor) {
      state.floorItems.splice(nearestFloor.index, 1);
      player.heldItem = nearestFloor.itemEntry.item;
      emit({ type: 'pickup', x: nearestFloor.itemEntry.x, y: nearestFloor.itemEntry.y });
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
          freezeAllPlayers();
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
        rushAnnounced = false;
        state = createFreshWorld(settings, highScore, activeUnitIds);
        notify();
        break;
      }

      case 'SET_PLAYER_INPUT': {
        const player = state.players[actorId];
        if (!player) break;
        const mx = Number.isFinite(payload.moveX) ? payload.moveX : 0;
        const my = Number.isFinite(payload.moveY) ? payload.moveY : 0;
        if ((mx !== 0 || my !== 0) && (state.phase !== 'playing' || state.paused || state.activeQuiz)) {
          player.moveX = 0;
          player.moveY = 0;
          break;
        }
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
        if (payload.active && (state.phase !== 'playing' || state.paused || state.activeQuiz)) {
          player.holdingInteract = false;
          player.workingStationKey = null;
          break;
        }
        player.holdingInteract = Boolean(payload.active);
        if (!player.holdingInteract) {
          player.workingStationKey = null;
        }
        break;
      }

      case 'DASH': {
        const player = state.players[actorId];
        if (!player || state.phase !== 'playing' || state.paused || state.activeQuiz) break;
        if ((player.stunTimer || 0) > 0) break;
        if (player.dashCooldown > 0 || player.dashTimer > 0) {
          emit({ type: 'dash_cd' });
          break;
        }
        const mvMag = Math.hypot(player.moveX, player.moveY);
        let dx = player.facingX;
        let dy = player.facingY;
        if (mvMag > 0.05) {
          dx = player.moveX / mvMag;
          dy = player.moveY / mvMag;
          player.facingX = dx;
          player.facingY = dy;
        } else {
          const fMag = Math.hypot(dx, dy);
          if (fMag > 0.01) {
            dx /= fMag;
            dy /= fMag;
          } else {
            dx = 0;
            dy = -1;
          }
        }
        player.dashDirX = dx;
        player.dashDirY = dy;
        player.dashTimer = DASH_DURATION;
        player.dashCooldown = DASH_COOLDOWN;
        if (player.stats) {
          player.stats.dashed = (Number(player.stats.dashed) || 0) + 1;
        }
        emit({ type: 'dash', x: player.x, y: player.y, dx, dy });
        notify();
        break;
      }

      case 'THROW_ITEM': {
        const player = state.players[actorId];
        if (!player || state.phase !== 'playing' || state.paused || state.activeQuiz) break;
        if ((player.stunTimer || 0) > 0) break;
        if (!player.heldItem) break;
        if (!canThrowItem(player.heldItem)) {
          showToast('생재료나 손질된 재료만 던질 수 있어요!', 'warn', 1.8);
          emit({ type: 'hint', x: player.x, y: player.y });
          notify();
          break;
        }
        const traj = resolveThrowTrajectory(state, actorId, player, 0);
        const item = player.heldItem;
        player.heldItem = null;
        const id = `th-${state.nextThrowUid}`;
        state.nextThrowUid += 1;
        state.thrownItems.push({
          id,
          item,
          ...traj,
          elapsed: 0,
          throwerId: actorId,
        });
        emit({
          type: 'throw',
          x: traj.fromX,
          y: traj.fromY,
          item,
          fromX: traj.fromX,
          fromY: traj.fromY,
          toX: traj.toX,
          toY: traj.toY,
          duration: traj.duration,
          arcHeight: traj.arcHeight,
          landingType: traj.landingType,
        });
        notify();
        break;
      }

      case 'OPEN_TIME_QUIZ': {
        if (state.phase !== 'playing' || state.paused || state.activeQuiz) break;
        if ((state.timeQuizUsed || 0) >= TIME_QUIZ_MAX_USES) {
          showToast('시간 연장 퀴즈는 한 판당 최대 3회까지 사용할 수 있어요!', 'warn', 2.0);
          emit({ type: 'hint' });
          notify();
          break;
        }
        if ((state.timeQuizCooldown || 0) > 0) {
          const totalCd = Math.ceil(state.timeQuizCooldown);
          const m = Math.floor(totalCd / 60);
          const ss = String(totalCd % 60).padStart(2, '0');
          showToast(`시간 연장 퀴즈 쿨타임 중 (${m}:${ss})`, 'warn', 1.8);
          emit({ type: 'hint' });
          notify();
          break;
        }
        const quiz = pickQuizForSession(payload.quiz || null);
        if (!quiz) break;
        freezeAllPlayers();
        state.activeQuiz = {
          mode: 'time',
          quiz,
          attempts: 0,
          wrongIndices: [],
          solved: false,
          failed: false,
          firstTryCorrect: false,
          feedbackMessage: '',
          spawnedOrderName: '',
          servedSummary: '',
          earnedBonusScore: 0,
          earnedTimeBonus: 0,
          grantedSpeedBuff: false,
          pendingServe: null,
        };
        notify();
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
          state.autoOrderTimer = getSoloDifficultySpec(state.elapsed, state.isRushTime).autoOrderInterval;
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
          failed: false,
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

        // Time-extension quiz: single attempt, instant judgment (+30s / -10s with 5s floor)
        if (aq.mode === 'time') {
          const targetPlayer = state.players[actorId] || state.players[DEFAULT_PLAYER_ID];
          const isCorrect = choiceIdx === aq.quiz.answerIndex;
          state.timeQuizUsed = Math.min(TIME_QUIZ_MAX_USES, (Number(state.timeQuizUsed) || 0) + 1);
          state.timeQuizCooldown = TIME_QUIZ_COOLDOWN;
          state.quizStats.asked += 1;

          if (isCorrect) {
            aq.solved = true;
            aq.failed = false;
            aq.firstTryCorrect = true;
            state.quizStats.correct += 1;
            state.quizStats.firstTryCorrect += 1;
            if (targetPlayer?.stats) {
              targetPlayer.stats.quizCorrect = (Number(targetPlayer.stats.quizCorrect) || 0) + 1;
            }
            if (targetPlayer) {
              targetPlayer.speedBuffTimer = QUIZ_SPEED_BUFF_DURATION;
              aq.grantedSpeedBuff = true;
            }
            state.timeLeft = Math.min(MAX_ROUND_TIME, state.timeLeft + TIME_QUIZ_BONUS_SEC);
            state.isRushTime = state.timeLeft <= RUSH_THRESHOLD && state.timeLeft > 0;
            if (state.timeLeft > RUSH_THRESHOLD) rushAnnounced = false;
            timeDeltaSeq += 1;
            state.timeDeltaFx = { delta: TIME_QUIZ_BONUS_SEC, seq: timeDeltaSeq };
            aq.earnedTimeBonus = TIME_QUIZ_BONUS_SEC;
            aq.feedbackMessage = `정답! 남은 시간 +${TIME_QUIZ_BONUS_SEC}초 연장 · 스피드 업 ${QUIZ_SPEED_BUFF_DURATION}초!`;
            emit({
              type: 'time_bonus',
              delta: TIME_QUIZ_BONUS_SEC,
              x: targetPlayer?.x,
              y: targetPlayer?.y,
              text: `+${TIME_QUIZ_BONUS_SEC}초!`,
              color: '#1F8A4D',
            });
            emit({ type: 'quiz_ok', firstTry: true });
          } else {
            aq.attempts = 1;
            aq.wrongIndices.push(choiceIdx);
            aq.solved = true;
            aq.failed = true;
            aq.firstTryCorrect = false;
            state.quizStats.wrongAttempts += 1;
            const prevLeft = state.timeLeft;
            const nextLeft = prevLeft <= TIME_QUIZ_MIN_REMAINING
              ? prevLeft
              : Math.max(TIME_QUIZ_MIN_REMAINING, prevLeft - TIME_QUIZ_PENALTY_SEC);
            state.timeLeft = nextLeft;
            state.isRushTime = state.timeLeft <= RUSH_THRESHOLD && state.timeLeft > 0;
            if (state.isRushTime && !rushAnnounced) {
              rushAnnounced = true;
              state.rushBannerTimer = 3.2;
              emit({ type: 'rush' });
            }
            timeDeltaSeq += 1;
            state.timeDeltaFx = { delta: -TIME_QUIZ_PENALTY_SEC, seq: timeDeltaSeq };
            aq.earnedTimeBonus = -TIME_QUIZ_PENALTY_SEC;
            aq.feedbackMessage = (prevLeft - nextLeft) < TIME_QUIZ_PENALTY_SEC
              ? `아쉬워요! 남은 시간 -${TIME_QUIZ_PENALTY_SEC}초 (최소 ${TIME_QUIZ_MIN_REMAINING}초 유지)`
              : `아쉬워요! 남은 시간 -${TIME_QUIZ_PENALTY_SEC}초 패널티`;
            emit({
              type: 'time_penalty',
              delta: -TIME_QUIZ_PENALTY_SEC,
              x: targetPlayer?.x,
              y: targetPlayer?.y,
              text: `-${TIME_QUIZ_PENALTY_SEC}초`,
              color: '#E03131',
            });
          }
          notify();
          break;
        }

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
        if (targetPlayer?.stats) {
          targetPlayer.stats.quizCorrect = (Number(targetPlayer.stats.quizCorrect) || 0) + 1;
        }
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
            let timeNote = '';
            if (state.timeLeft <= LOW_TIME_THRESHOLD) {
              state.timeLeft = Math.min(MAX_ROUND_TIME, state.timeLeft + LOW_TIME_QUIZ_BONUS);
              state.isRushTime = state.timeLeft <= RUSH_THRESHOLD && state.timeLeft > 0;
              timeDeltaSeq += 1;
              state.timeDeltaFx = { delta: LOW_TIME_QUIZ_BONUS, seq: timeDeltaSeq };
              aq.earnedTimeBonus = LOW_TIME_QUIZ_BONUS;
              timeNote = ` · ⏱️+${LOW_TIME_QUIZ_BONUS}초!`;
              emit({ type: 'time_bonus', delta: LOW_TIME_QUIZ_BONUS });
            }
            aq.feedbackMessage = `첫 시도 정답! +${QUIZ_BONUS_SCORE}점 · 스피드 업 ${QUIZ_SPEED_BUFF_DURATION}초${timeNote}`;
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
          let timeNote = '';
          if (aq.firstTryCorrect && state.timeLeft <= LOW_TIME_THRESHOLD) {
            state.timeLeft = Math.min(MAX_ROUND_TIME, state.timeLeft + LOW_TIME_QUIZ_BONUS);
            state.isRushTime = state.timeLeft <= RUSH_THRESHOLD && state.timeLeft > 0;
            timeDeltaSeq += 1;
            state.timeDeltaFx = { delta: LOW_TIME_QUIZ_BONUS, seq: timeDeltaSeq };
            aq.earnedTimeBonus = LOW_TIME_QUIZ_BONUS;
            timeNote = ` · ⏱️+${LOW_TIME_QUIZ_BONUS}초!`;
            emit({ type: 'time_bonus', delta: LOW_TIME_QUIZ_BONUS });
          }
          aq.feedbackMessage = aq.firstTryCorrect
            ? `첫 시도 정답! 보너스 +${QUIZ_BONUS_SCORE}점 & 스피드 업${timeNote}`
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
          state.autoOrderTimer = getSoloDifficultySpec(state.elapsed, state.isRushTime).autoOrderInterval;
        }
        notify();
        break;
      }

      case 'UPDATE_SETTINGS': {
        const next = { ...settings };
        if (typeof payload.soundEnabled === 'boolean') {
          next.soundEnabled = payload.soundEnabled;
        }
        if (typeof payload.bgmEnabled === 'boolean') {
          next.bgmEnabled = payload.bgmEnabled;
        }
        if (payload.bgmVolume !== undefined && Number.isFinite(Number(payload.bgmVolume))) {
          next.bgmVolume = clamp(Number(payload.bgmVolume), 0, 1);
        }
        if (typeof payload.showLabels === 'boolean') {
          next.showLabels = payload.showLabels;
        }
        if (['auto', 'always', 'hidden'].includes(payload.touchMode)) {
          next.touchMode = payload.touchMode;
        }
        if (payload.adminAuthorized === true && ['order', 'serve', 'both'].includes(payload.quizTrigger)) {
          next.quizTrigger = payload.quizTrigger;
          if (persist) safeWriteStorage(QUIZ_TRIGGER_MIGRATION_KEY, true);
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

      case 'SET_ACTIVE_UNITS': {
        const nextIds = sanitizeUnitIds(payload.unitIds);
        activeUnitIds = nextIds;
        state.activeUnitIds = [...nextIds];
        state.usedQuizIds = [];
        if (persist) saveActiveUnitIds(nextIds);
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

    // 1. Round clock, Rush Time, Time-Quiz Cooldown & Progressive Difficulty
    const prevSec = Math.ceil(state.timeLeft);
    state.timeLeft = Math.max(0, state.timeLeft - dt);
    if (Math.ceil(state.timeLeft) !== prevSec) hudDirty = true;

    if (state.timeQuizCooldown > 0) {
      const prevCd = Math.ceil(state.timeQuizCooldown);
      state.timeQuizCooldown = Math.max(0, state.timeQuizCooldown - dt);
      if (Math.ceil(state.timeQuizCooldown) !== prevCd) hudDirty = true;
    }

    const nowRush = state.timeLeft <= RUSH_THRESHOLD && state.timeLeft > 0;
    if (nowRush !== state.isRushTime) {
      state.isRushTime = nowRush;
      hudDirty = true;
    }
    if (nowRush && !rushAnnounced) {
      rushAnnounced = true;
      state.rushBannerTimer = 3.2;
      showToast('러시타임 시작! 모든 서빙 점수 1.5배!', 'rush', 3.0);
      emit({ type: 'rush' });
      hudDirty = true;
    }

    if (state.rushBannerTimer > 0) {
      state.rushBannerTimer = Math.max(0, state.rushBannerTimer - dt);
      if (state.rushBannerTimer === 0) hudDirty = true;
    }

    const diff = getSoloDifficultySpec(state.elapsed, state.isRushTime);
    if (diff.level > state.difficultyLevel) {
      state.difficultyLevel = diff.level;
      state.difficultyLabel = diff.label;
      showToast(`🔥 난이도 ${diff.label}! 주문 시간이 더 빨라집니다!`, 'warn', 2.6);
      emit({ type: 'difficulty_up', level: diff.level });
      hudDirty = true;
    }

    if (state.timeLeft <= 0) {
      finishGame();
      return;
    }

    // 2. Move players with smooth circle-vs-tile collision sliding, dash & speed buff
    const chopHoldRate = 1 / (settings.chopTaps * 0.34);
    for (const player of Object.values(state.players)) {
      if (player.speedBuffTimer > 0) {
        const prevTenth = Math.ceil(player.speedBuffTimer * 10);
        player.speedBuffTimer = Math.max(0, player.speedBuffTimer - dt);
        if (Math.ceil(player.speedBuffTimer * 10) !== prevTenth || player.speedBuffTimer === 0) {
          hudDirty = true;
        }
      }

      if (player.dashCooldown > 0) {
        const prevDashCd = Math.ceil(player.dashCooldown * 10);
        player.dashCooldown = Math.max(0, player.dashCooldown - dt);
        if (Math.ceil(player.dashCooldown * 10) !== prevDashCd || player.dashCooldown === 0) {
          hudDirty = true;
        }
      }

      if (player.dashTimer > 0) {
        player.dashTimer = Math.max(0, player.dashTimer - dt);
        player.moving = true;
        player.walkPhase += dt * 22;
        const dStepX = player.dashDirX * PLAYER_SPEED * DASH_SPEED_MULTIPLIER * dt;
        const dStepY = player.dashDirY * PLAYER_SPEED * DASH_SPEED_MULTIPLIER * dt;
        moveWithCollision(state, player, dStepX, dStepY);
      } else {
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
          moveWithCollision(state, player, stepX, stepY);
        } else {
          player.moving = false;
        }
      }

      if (player.workPulse > 0) {
        player.workPulse = Math.max(0, player.workPulse - dt * 5);
      }

      const prevTarget = player.targetStationKey;
      player.targetStationKey = findTargetStationKey(state, player);
      if (player.targetStationKey !== prevTarget) {
        hudDirty = true;
      }

      // 3. Hold-to-work for chopping board, mixer, sink, and fire extinguisher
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
      } else if (player.holdingInteract && player.heldItem?.kind === 'extinguisher' && player.targetStationKey) {
        const st = state.stations[player.targetStationKey];
        if (st?.type === 'stove' && st.onFire) {
          if (applyExtinguishWork(st, player, dt / EXTINGUISH_DURATION)) hudDirty = true;
        } else {
          player.workingStationKey = null;
        }
      } else if (!player.holdingInteract) {
        player.workingStationKey = null;
      }
    }

    // 4. Stove automatic cooking, burning & fire (isolated to the burning stove only)
    for (const st of Object.values(state.stations)) {
      if (st.type !== 'stove' || !st.item || st.onFire) continue;
      const rule = getCookResult(st.item);
      if (rule) {
        const duration = st.cookTime || settings.cookTime || rule.cookTime;
        st.cookProgress = clamp(st.cookProgress + dt / duration, 0, 1);
        if (st.cookProgress >= 1) {
          st.item = makeIngredient(st.item.id, rule.nextState);
          st.cookProgress = 0;
          st.burnProgress = 0;
          st.burntTimer = 0;
          st.extinguishProgress = 0;
          st.burnTime = (settings.burnGrace || rule.burnTime) * diff.burnGraceScale;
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
        const burnDuration = st.burnTime || (settings.burnGrace || 6.5) * diff.burnGraceScale;
        st.burnProgress = clamp(st.burnProgress + dt / burnDuration, 0, 1);
        if (st.burnProgress >= 1) {
          st.item = makeIngredient(st.item.id, 'burnt');
          st.burnProgress = 0;
          st.burntTimer = 0;
          st.onFire = false;
          st.extinguishProgress = 0;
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
      } else if (st.item.state === 'burnt' && !st.onFire) {
        st.burntTimer = (st.burntTimer || 0) + dt;
        if (st.burntTimer >= BURNT_FIRE_DELAY) {
          st.onFire = true;
          st.burntTimer = BURNT_FIRE_DELAY;
          st.extinguishProgress = 0;
          showToast('🔥 화덕에 불이 났어요! 🧯 소화기로 불을 꺼주세요!', 'danger', 3.0);
          emit({
            type: 'fire_start',
            x: st.col + 0.5,
            y: st.row + 0.5,
            text: '🔥 화재 발생!',
            color: '#FF4D1F',
          });
          hudDirty = true;
        }
      }
    }

    // 4.5. In-flight thrown ingredients landing safely
    if (Array.isArray(state.thrownItems) && state.thrownItems.length > 0) {
      for (let i = state.thrownItems.length - 1; i >= 0; i -= 1) {
        const th = state.thrownItems[i];
        th.elapsed += dt;
        if (th.elapsed < th.duration) continue;
        state.thrownItems.splice(i, 1);
        const catchPl = th.targetPlayerId ? state.players[th.targetPlayerId] : null;
        const dstSt = th.targetStationKey ? state.stations[th.targetStationKey] : null;
        if (th.landingType === 'catch' && catchPl && catchPl.online !== false && (catchPl.stunTimer || 0) <= 0 && !catchPl.heldItem) {
          catchPl.heldItem = th.item;
          emit({
            type: 'catch',
            x: catchPl.x,
            y: catchPl.y,
            landingType: 'catch',
            text: '패스 캐치!',
            color: '#2EC4B6',
          });
        } else if (th.landingType === 'station' && dstSt && !dstSt.item) {
          dstSt.item = th.item;
          dstSt.progress = 0;
          emit({
            type: 'catch',
            x: dstSt.col + 0.5,
            y: dstSt.row + 0.5,
            landingType: 'station',
            text: '안착!',
            color: '#3B9A62',
          });
        } else {
          const fx = typeof th.safeX === 'number' ? th.safeX : th.toX;
          const fy = typeof th.safeY === 'number' ? th.safeY : th.toY;
          state.floorItems.push({
            id: `fi-${state.nextThrowUid}`,
            x: fx,
            y: fy,
            item: th.item,
            createdAt: state.elapsed,
          });
          state.nextThrowUid += 1;
          if (state.floorItems.length > MAX_FLOOR_ITEMS) {
            state.floorItems.splice(0, state.floorItems.length - MAX_FLOOR_ITEMS);
          }
          emit({ type: 'catch', x: fx, y: fy, landingType: 'floor' });
        }
        hudDirty = true;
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

    // 6. Order timers, customer impatience cues & expiration penalty (score + time)
    for (let i = state.orders.length - 1; i >= 0; i -= 1) {
      const order = state.orders[i];
      order.timeLeft -= dt;
      const ratio = order.timeLeft / Math.max(1, order.timeLimit);
      const warnRatio = Number.isFinite(order.warnRatio) ? order.warnRatio : 0.55;
      const angryRatio = Number.isFinite(order.angryRatio) ? order.angryRatio : 0.25;
      if (ratio <= warnRatio && ratio > angryRatio && (order.impatienceStage || 0) < 1) {
        order.impatienceStage = 1;
        emit({ type: 'customer_impatient', level: 1, orderUid: order.uid });
        hudDirty = true;
      } else if (ratio <= angryRatio && ratio > 0 && (order.impatienceStage || 0) < 2) {
        order.impatienceStage = 2;
        emit({ type: 'customer_impatient', level: 2, orderUid: order.uid });
        hudDirty = true;
      }
      if (order.timeLeft <= 0) {
        state.orders.splice(i, 1);
        state.expiredCount += 1;
        state.combo = 0;
        state.isFever = false;
        state.score = Math.max(0, state.score - diff.expireScorePenalty);
        state.timeLeft = Math.max(0, state.timeLeft - diff.expireTimePenalty);
        timeDeltaSeq += 1;
        state.timeDeltaFx = { delta: -diff.expireTimePenalty, seq: timeDeltaSeq };
        const custName = order.customer?.name || '손님';
        showToast(`😡 ${custName}이 화나서 나갔어요! -${diff.expireScorePenalty}점 · ⏱️-${diff.expireTimePenalty}초`, 'danger', 2.8);
        emit({ type: 'expire', text: `-${diff.expireScorePenalty}점 · -${diff.expireTimePenalty}초` });
        if (state.orders.length === 0) {
          state.autoOrderTimer = Math.min(state.autoOrderTimer, AUTO_ORDER_EMPTY_DELAY);
        }
        hudDirty = true;
        if (state.timeLeft <= 0) {
          finishGame();
          return;
        }
      }
    }

    // 7. Auto-order cadence (scales with progressive difficulty)
    if (state.orders.length < MAX_ORDERS) {
      state.autoOrderTimer -= dt;
      if (state.autoOrderTimer <= 0) {
        const order = spawnOrder();
        if (order) {
          showToast(`새 주문 도착: ${order.name}`, 'info', 1.8);
          emit({ type: 'new_order' });
        }
        state.autoOrderTimer = diff.autoOrderInterval;
        hudDirty = true;
      }
    } else {
      state.autoOrderTimer = diff.autoOrderInterval;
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

// =============================================================================
// STEP 4: Classroom Cooperative Cloud Store (Firebase RTDB + Atomic Transactions)
// =============================================================================

function deepClone(val) {
  if (val === undefined) return undefined;
  return JSON.parse(JSON.stringify(val));
}

function splitPath(path) {
  return String(path || '').split('/').filter(Boolean);
}

function getAtPath(root, path) {
  const parts = splitPath(path);
  let cur = root;
  for (const p of parts) {
    if (cur == null || typeof cur !== 'object') return null;
    cur = cur[p];
  }
  return cur === undefined ? null : cur;
}

function setAtPath(root, path, value) {
  const parts = splitPath(path);
  if (parts.length === 0) return;
  let cur = root;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const p = parts[i];
    if (cur[p] == null || typeof cur[p] !== 'object') {
      cur[p] = {};
    }
    cur = cur[p];
  }
  const leaf = parts[parts.length - 1];
  if (value === null || value === undefined) {
    delete cur[leaf];
  } else {
    cur[leaf] = deepClone(value);
  }
}

function normalizePlateContents(item) {
  if (!item || typeof item !== 'object') return null;
  if (item.kind === 'extinguisher') {
    return { kind: 'extinguisher' };
  }
  if (item.kind === 'plate') {
    const rawContents = item.contents;
    const contents = Array.isArray(rawContents)
      ? rawContents
      : rawContents && typeof rawContents === 'object'
        ? Object.values(rawContents)
        : [];
    return {
      kind: 'plate',
      dirty: Boolean(item.dirty),
      contents: contents.filter((c) => c && c.id && c.state).map((c) => ({ id: c.id, state: c.state })),
    };
  }
  if (item.kind === 'ingredient' && item.id) {
    return { kind: 'ingredient', id: item.id, state: item.state || 'raw' };
  }
  return null;
}

function normalizeStationData(baseStation, rawStation) {
  const merged = {
    ...baseStation,
    ...(rawStation || {}),
    item: normalizePlateContents(rawStation?.item),
    progress: Number(rawStation?.progress) || 0,
    cookProgress: Number(rawStation?.cookProgress) || 0,
    burnProgress: Number(rawStation?.burnProgress) || 0,
    cookTime: Number(rawStation?.cookTime) || 0,
    burnTime: Number(rawStation?.burnTime) || 0,
    plateCount: typeof rawStation?.plateCount === 'number' ? rawStation.plateCount : baseStation.plateCount,
    dirtyCount: typeof rawStation?.dirtyCount === 'number' ? rawStation.dirtyCount : 0,
    washProgress: Number(rawStation?.washProgress) || 0,
    burntTimer: Number(rawStation?.burntTimer) || 0,
    onFire: Boolean(rawStation?.onFire),
    extinguishProgress: Number(rawStation?.extinguishProgress) || 0,
    hasExtinguisher: typeof rawStation?.hasExtinguisher === 'boolean'
      ? rawStation.hasExtinguisher
      : Boolean(baseStation.hasExtinguisher),
    lastWorkedAt: Number(rawStation?.lastWorkedAt) || 0,
  };
  return merged;
}

function normalizeList(val) {
  if (Array.isArray(val)) return val.filter(Boolean);
  if (val && typeof val === 'object') return Object.values(val).filter(Boolean);
  return [];
}

function buildInitialGroupState(groupId, groupName, existingPlayers = null, settings = DEFAULT_SETTINGS, now = Date.now()) {
  const parsed = parseLayout(LAYOUT);
  const players = {};
  if (existingPlayers && typeof existingPlayers === 'object') {
    const ids = Object.keys(existingPlayers).sort();
    const usedColors = new Set();
    ids.forEach((uid, idx) => {
      const p = existingPlayers[uid];
      const offset = GROUP_SPAWN_OFFSETS[idx % GROUP_SPAWN_OFFSETS.length];
      const existingCol = normalizeChefColor(p?.color);
      let assignedColor = null;
      if (existingCol && !usedColors.has(existingCol)) {
        assignedColor = existingCol;
      } else {
        assignedColor = CHEF_COLORS.find((c) => !usedColors.has(c)) || CHEF_COLORS[idx % CHEF_COLORS.length];
      }
      usedColors.add(assignedColor);
      players[uid] = {
        id: uid,
        name: p.name || `셰프 ${idx + 1}`,
        color: assignedColor,
        online: p.online !== false,
        x: parsed.spawn.x + offset[0],
        y: parsed.spawn.y + offset[1],
        facingX: 0,
        facingY: -1,
        moving: false,
        heldItem: null,
        speedBuffUntil: 0,
        stunUntil: 0,
        stunImmuneUntil: 0,
        knockbackX: 0,
        knockbackY: 0,
        knockbackSeq: 0,
        bonkCount: 0,
        updatedAt: now,
      };
    });
  }

  const starter1 = pickRandomRecipe([], true);
  const order1 = createOrder(starter1, 1, {
    orderTimeScale: DIFFICULTY_PRESETS[settings.difficultyPreset]?.orderTimeScale || 1.0,
    syncedAt: now,
  });
  const starter2 = pickRandomRecipe([{ recipeId: starter1.id }], false);
  const order2 = createOrder(starter2, 2, {
    orderTimeScale: DIFFICULTY_PRESETS[settings.difficultyPreset]?.orderTimeScale || 1.0,
    usedCustomerIds: [order1.customer?.id].filter(Boolean),
    syncedAt: now,
  });

  return {
    id: groupId,
    name: groupName,
    score: 0,
    combo: 0,
    maxCombo: 0,
    servedCount: 0,
    expiredCount: 0,
    burntCount: 0,
    washedCount: 0,
    timeQuizUsed: 0,
    groupTimeOffsetSec: 0,
    nextOrderUid: 3,
    autoOrderAt: now + AUTO_ORDER_INTERVAL * 1000,
    orders: [order1, order2],
    pendingDirtyPlates: [],
    floorItems: [],
    stations: parsed.stations,
    players,
    lastTickAt: now,
    lastEvent: null,
  };
}

const CACHED_BASE_LAYOUT = parseLayout(LAYOUT);

function normalizeGroupForTx(rawGroup) {
  const g = rawGroup && typeof rawGroup === 'object' ? rawGroup : {};
  const stations = {};
  const rawStations = g.stations && typeof g.stations === 'object' ? g.stations : null;
  for (const [k, base] of Object.entries(CACHED_BASE_LAYOUT.stations)) {
    stations[k] = normalizeStationData(base, rawStations?.[k]);
  }
  const players = {};
  if (g.players && typeof g.players === 'object') {
    for (const [uid, p] of Object.entries(g.players)) {
      if (!p) continue;
      players[uid] = {
        ...p,
        id: uid,
        heldItem: normalizePlateContents(p.heldItem),
        stunUntil: Number(p.stunUntil) || 0,
        stunImmuneUntil: Number(p.stunImmuneUntil) || 0,
        knockbackX: Number(p.knockbackX) || 0,
        knockbackY: Number(p.knockbackY) || 0,
        knockbackSeq: Number(p.knockbackSeq) || 0,
        bonkCount: Number(p.bonkCount) || 0,
      };
    }
  }
  const orders = normalizeList(g.orders).map((o) => {
    const copy = {
      ...o,
      ingredients: normalizeList(o?.ingredients).map((ing) => ({ ...ing })),
    };
    if (o?.customer && typeof o.customer === 'object') {
      copy.customer = { ...o.customer };
    }
    return copy;
  });
  const floorItems = normalizeList(g.floorItems)
    .map((fi) => ({
      id: fi.id || `fi-${Math.random().toString(36).slice(2, 6)}`,
      x: Number(fi.x) || CACHED_BASE_LAYOUT.spawn.x,
      y: Number(fi.y) || CACHED_BASE_LAYOUT.spawn.y,
      item: normalizePlateContents(fi.item),
      createdAt: Number(fi.createdAt) || 0,
    }))
    .filter((fi) => Boolean(fi.item))
    .slice(-MAX_FLOOR_ITEMS);
  let lastEvent = null;
  if (g.lastEvent && typeof g.lastEvent === 'object') {
    lastEvent = { ...g.lastEvent };
    if (g.lastEvent.item !== undefined) {
      const normItem = normalizePlateContents(g.lastEvent.item);
      if (normItem) lastEvent.item = normItem;
      else delete lastEvent.item;
    }
  }
  return {
    id: g.id || 'g1',
    name: g.name || '1모둠',
    score: Number(g.score) || 0,
    combo: Number(g.combo) || 0,
    maxCombo: Number(g.maxCombo) || 0,
    servedCount: Number(g.servedCount) || 0,
    expiredCount: Number(g.expiredCount) || 0,
    burntCount: Number(g.burntCount) || 0,
    washedCount: Number(g.washedCount) || 0,
    timeQuizUsed: Math.max(0, Math.min(TIME_QUIZ_MAX_USES, Math.floor(Number(g.timeQuizUsed) || 0))),
    groupTimeOffsetSec: Number.isFinite(Number(g.groupTimeOffsetSec)) ? Number(g.groupTimeOffsetSec) : 0,
    nextOrderUid: Number(g.nextOrderUid) || 1,
    autoOrderAt: Number(g.autoOrderAt) || 0,
    orders,
    pendingDirtyPlates: normalizeList(g.pendingDirtyPlates).map((p) => ({ ...p })),
    floorItems,
    stations,
    players,
    lastTickAt: Number(g.lastTickAt) || 0,
    lastEvent,
  };
}

function ensurePlayerStats(member) {
  if (!member.stats || typeof member.stats !== 'object') {
    member.stats = {};
  }
  member.stats.quizAsked = Number(member.stats.quizAsked) || 0;
  member.stats.quizCorrect = Number(member.stats.quizCorrect) || 0;
  member.stats.quizFirstTry = Number(member.stats.quizFirstTry) || 0;
  member.stats.quizWrong = Number(member.stats.quizWrong) || 0;
  member.stats.interactions = Number(member.stats.interactions) || 0;
  member.stats.served = Number(member.stats.served) || 0;
  member.stats.washed = Number(member.stats.washed) || 0;
  member.stats.chopped = Number(member.stats.chopped) || 0;
  member.stats.dashed = Number(member.stats.dashed) || 0;
  member.stats.bonked = Number(member.stats.bonked) || 0;
  return member.stats;
}

/**
 * Pure in-memory RTDB backend for automated testing and local Demo Classroom preview
 * when firebase-config.js is empty. Shares exact contract with Firebase RTDB backend.
 */
export function createMemoryRtdbBackend(sharedStore = null) {
  const storeObj = sharedStore || {
    data: {},
    watchers: new Set(),
    connWatchers: new Set(),
    connected: true,
    uidSeq: 0,
  };

  let uid = null;

  function notifyPath(changedPath) {
    for (const w of storeObj.watchers) {
      if (
        changedPath === w.path
        || changedPath.startsWith(`${w.path}/`)
        || w.path.startsWith(`${changedPath}/`)
      ) {
        const snapVal = getAtPath(storeObj.data, w.path);
        w.callback(snapVal === null ? null : deepClone(snapVal));
      }
    }
  }

  return {
    type: 'memory',
    async signIn(preferredUid = null) {
      if (preferredUid) {
        uid = preferredUid;
      } else if (!uid) {
        storeObj.uidSeq += 1;
        uid = `demo-u${storeObj.uidSeq}-${Math.random().toString(36).slice(2, 6)}`;
      }
      return uid;
    },
    getUid() {
      return uid;
    },
    getServerTimeOffset() {
      return 0;
    },
    async get(path) {
      const val = getAtPath(storeObj.data, path);
      return val === null ? null : deepClone(val);
    },
    async set(path, value) {
      setAtPath(storeObj.data, path, value);
      notifyPath(path);
    },
    async update(path, patch) {
      if (!patch || typeof patch !== 'object') return;
      for (const [k, v] of Object.entries(patch)) {
        const full = path ? `${path}/${k}` : k;
        setAtPath(storeObj.data, full, v);
      }
      notifyPath(path);
    },
    async runTransaction(path, updater) {
      const cur = getAtPath(storeObj.data, path);
      const input = cur === null ? null : deepClone(cur);
      const result = updater(input);
      if (result === undefined) {
        return { committed: false, value: cur === null ? null : deepClone(cur) };
      }
      setAtPath(storeObj.data, path, result);
      notifyPath(path);
      return { committed: true, value: result === null ? null : deepClone(result) };
    },
    subscribe(path, callback) {
      const watcher = { path, callback };
      storeObj.watchers.add(watcher);
      const cur = getAtPath(storeObj.data, path);
      callback(cur === null ? null : deepClone(cur));
      return () => storeObj.watchers.delete(watcher);
    },
    subscribeConnected(callback) {
      storeObj.connWatchers.add(callback);
      callback(storeObj.connected);
      return () => storeObj.connWatchers.delete(callback);
    },
    setDisconnectOffline() {
      // No-op in memory backend
    },
    simulateConnection(isOnline) {
      storeObj.connected = Boolean(isOnline);
      for (const cb of storeObj.connWatchers) cb(storeObj.connected);
    },
    dispose() {
      // Individual listener unsubs handle cleanup
    },
  };
}

/**
 * Real Firebase Realtime Database backend (modular v10.14.1 ESM loaded lazily ONLY when configured).
 */
export function createFirebaseRtdbBackend(config = FIREBASE_CONFIG) {
  let appMod = null;
  let authMod = null;
  let dbMod = null;
  let app = null;
  let auth = null;
  let db = null;
  let uid = null;
  let serverTimeOffset = 0;
  let offsetUnsub = null;
  const subscribedPaths = new Map();

  function isPathSubscribed(path) {
    if (!path) return false;
    for (const subPath of subscribedPaths.keys()) {
      if (path === subPath || path.startsWith(`${subPath}/`)) return true;
    }
    return false;
  }

  async function ensureInit() {
    if (db) return;
    if (!isFirebaseConfigured(config)) {
      throw new Error('Firebase 설정이 비어 있습니다. firebase-config.js를 확인해 주세요.');
    }
    const base = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;
    [appMod, authMod, dbMod] = await Promise.all([
      import(`${base}/firebase-app.js`),
      import(`${base}/firebase-auth.js`),
      import(`${base}/firebase-database.js`),
    ]);
    const existing = appMod.getApps();
    app = existing.length > 0 ? existing[0] : appMod.initializeApp(config);
    auth = authMod.getAuth(app);
    db = dbMod.getDatabase(app);

    const offsetRef = dbMod.ref(db, '.info/serverTimeOffset');
    offsetUnsub = dbMod.onValue(offsetRef, (snap) => {
      serverTimeOffset = Number(snap.val()) || 0;
    });
  }

  return {
    type: 'firebase',
    async signIn() {
      await ensureInit();
      if (auth.currentUser) {
        uid = auth.currentUser.uid;
        return uid;
      }
      const cred = await authMod.signInAnonymously(auth);
      uid = cred.user.uid;
      return uid;
    },
    getUid() {
      return uid;
    },
    getServerTimeOffset() {
      return serverTimeOffset;
    },
    async get(path) {
      await ensureInit();
      const snap = await dbMod.get(dbMod.ref(db, path));
      return snap.exists() ? snap.val() : null;
    },
    async set(path, value) {
      await ensureInit();
      await dbMod.set(dbMod.ref(db, path), value);
    },
    async update(path, patch) {
      await ensureInit();
      await dbMod.update(dbMod.ref(db, path), patch);
    },
    async runTransaction(path, updater) {
      await ensureInit();
      const txRef = dbMod.ref(db, path);
      // Warm Firebase RTDB local cache via a brief onValue listener ONLY on cold
      // (unsubscribed) paths (e.g. student joinRoom / squad host startRoomGame) so
      // active gameplay paths never attach/detach redundant listeners.
      let warmUnsub = null;
      try {
        if (!isPathSubscribed(path)) {
          await new Promise((resolve, reject) => {
            let settled = false;
            const timer = setTimeout(() => {
              if (!settled) {
                settled = true;
                resolve();
              }
            }, 4000);
            warmUnsub = dbMod.onValue(
              txRef,
              () => {
                if (!settled) {
                  settled = true;
                  clearTimeout(timer);
                  resolve();
                }
              },
              (err) => {
                if (!settled) {
                  settled = true;
                  clearTimeout(timer);
                  reject(err);
                }
              },
            );
          });
        }
        const res = await dbMod.runTransaction(txRef, (cur) => updater(cur));
        return {
          committed: res.committed,
          value: res.snapshot.exists() ? res.snapshot.val() : null,
        };
      } finally {
        if (typeof warmUnsub === 'function') {
          try { warmUnsub(); } catch { /* ignore */ }
        }
      }
    },
    subscribe(path, callback) {
      if (!db || !dbMod) return () => {};
      const r = dbMod.ref(db, path);
      subscribedPaths.set(path, (subscribedPaths.get(path) || 0) + 1);
      const unsub = dbMod.onValue(r, (snap) => {
        callback(snap.exists() ? snap.val() : null);
      });
      let released = false;
      return () => {
        if (!released) {
          released = true;
          const nextCount = (subscribedPaths.get(path) || 1) - 1;
          if (nextCount <= 0) subscribedPaths.delete(path);
          else subscribedPaths.set(path, nextCount);
        }
        unsub();
      };
    },
    subscribeConnected(callback) {
      if (!db || !dbMod) return () => {};
      const r = dbMod.ref(db, '.info/connected');
      return dbMod.onValue(r, (snap) => {
        callback(Boolean(snap.val()));
      });
    },
    setDisconnectOffline(path) {
      if (!db || !dbMod) return;
      try {
        dbMod.onDisconnect(dbMod.ref(db, path)).update({ online: false });
      } catch {
        // Ignore disconnect registration errors
      }
    },
    dispose() {
      if (offsetUnsub) {
        offsetUnsub();
        offsetUnsub = null;
      }
    },
  };
}

/**
 * Classroom Cooperative Cloud Store implementing the exact same store contract as `localStore`
 * (`getState`, `subscribe`, `onEvent`, `dispatch`, `tick`, `getMeta`) plus room lifecycle APIs.
 */
export function createCloudStore(options = {}) {
  const backend = options.backend || createFirebaseRtdbBackend(options.config || FIREBASE_CONFIG);
  const parsedBase = parseLayout(LAYOUT);
  let settings = loadSettings();

  let roomCode = null;
  let role = null; // 'teacher' | 'student'
  let myGroupId = null;
  let myNickname = '셰프';
  let localUid = null;
  let connected = true;
  let hadConnectedOnce = false;
  let reconnectedFlash = false;

  let roomMeta = null;
  let roomQuizSet = null;
  let roomMembers = {};
  let roomGroups = {}; // teacher monitor holds all groups; student holds own group

  let unsubs = [];
  let connUnsub = null;
  let reconnectBannerTimer = null;
  let remotePosCache = {};
  let pendingRoundSpawnSnap = false;
  let actingLeaderUntil = 0;
  let lastLeaderTickWrittenAt = 0;

  const listeners = new Set();
  const eventListeners = new Set();
  const roomListeners = new Set();
  const connListeners = new Set();

  let posSyncAccum = 0;
  let holdSyncAccum = 0;
  let localHoldFxAccum = 0;
  let leaderTickAccum = 0;
  let leaderTickInFlight = false;
  let holdWorkInFlight = false;
  let interactInFlight = false;
  let lastSentPos = null;
  let lastPosSentAt = 0;
  let lastWorldSig = null;
  let lastSyncWarnAt = 0;
  let permissionWarned = false;
  let dashCollisionInFlight = false;
  let throwInFlight = false;
  let pendingStatsPatch = { interactions: 0, served: 0, washed: 0, chopped: 0, dashed: 0, bonked: 0 };
  let localRoundStats = makeEmptyActionStats();
  let lastSyncedBonkCount = 0;
  let activeRoundStartAt = 0;
  let statsFlushTimer = 0;
  let lastRushEmitted = false;
  let lastGameOverEmitted = false;
  let timeDeltaSeq = 0;
  let closedEmitted = false;
  let autoEndSentStartAt = 0;

  let state = {
    ...createFreshWorld(settings, 0),
    phase: 'title',
    classroomMode: true,
    roomQuizTitle: '',
    roomQuizCount: 0,
    localPlayerStats: makeEmptyActionStats(),
  };

  function isSquadHost() {
    return Boolean(roomMeta?.roomType === 'squad' && localUid && roomMeta?.hostUid === localUid);
  }

  function canManageRoom() {
    return role === 'teacher' || isSquadHost();
  }

  function bumpLocalRoundStat(key, delta = 1) {
    if (!delta || !(key in localRoundStats)) return;
    localRoundStats[key] = (Number(localRoundStats[key]) || 0) + delta;
    state.localPlayerStats = { ...localRoundStats };
  }

  function syncRoomQuizInfo() {
    state.roomQuizTitle = roomQuizSet?.title || '';
    state.roomQuizCount = Array.isArray(roomQuizSet?.questions) ? roomQuizSet.questions.length : 0;
  }

  function serverNow() {
    return Date.now() + (backend.getServerTimeOffset ? backend.getServerTimeOffset() : 0);
  }

  function getOrderElapsedSec(order, now, groupLastTickAt = 0, roundStartAt = 0) {
    if (roundStartAt > 0 && now < roundStartAt) return 0;
    const syncedAt = Number(order?.syncedAt) || 0;
    const tickAt = Number(groupLastTickAt) || 0;
    if (syncedAt > 0) {
      let anchor = syncedAt;
      if (anchor > now) {
        anchor = (tickAt > 0 && tickAt <= now) ? tickAt : now;
      }
      if (roundStartAt > anchor && roundStartAt <= now) {
        anchor = roundStartAt;
      }
      return Math.max(0, (now - anchor) / 1000);
    }
    if (tickAt > 0 && now > tickAt) {
      return clamp((now - tickAt) / 1000, 0, 1.2);
    }
    return 0;
  }

  function getSafeActorCoords(pl) {
    const live = state.players?.[localUid];
    const lx = Number(live?.x);
    const ly = Number(live?.y);
    if (Number.isFinite(lx) && Number.isFinite(ly)) {
      return { x: Number(lx.toFixed(2)), y: Number(ly.toFixed(2)) };
    }
    const px = Number(pl?.x);
    const py = Number(pl?.y);
    if (Number.isFinite(px) && Number.isFinite(py)) {
      return { x: Number(px.toFixed(2)), y: Number(py.toFixed(2)) };
    }
    return {
      x: Number(Number(parsedBase.spawn.x).toFixed(2)),
      y: Number(Number(parsedBase.spawn.y).toFixed(2)),
    };
  }

  function flushStoppedPos() {
    if (!roomCode || !myGroupId || !localUid) return;
    const me = state.players?.[localUid];
    if (!me) return;
    const now = serverNow();
    const px = Number.isFinite(Number(me.x)) ? Number(Number(me.x).toFixed(3)) : Number(parsedBase.spawn.x.toFixed(3));
    const py = Number.isFinite(Number(me.y)) ? Number(Number(me.y).toFixed(3)) : Number(parsedBase.spawn.y.toFixed(3));
    const fx = Number.isFinite(Number(me.facingX)) ? Number(Number(me.facingX).toFixed(2)) : 0;
    const fy = Number.isFinite(Number(me.facingY)) ? Number(Number(me.facingY).toFixed(2)) : -1;
    lastSentPos = { x: px, y: py, fx, fy, mv: false };
    lastPosSentAt = now;
    posSyncAccum = 0;
    backend.update(`rooms/${roomCode}/pos/${myGroupId}/${localUid}`, {
      x: px,
      y: py,
      vx: 0,
      vy: 0,
      facingX: fx,
      facingY: fy,
      moving: false,
      updatedAt: now,
    }).catch((err) => reportSyncError('pos', err));
  }

  function isStunned(pl, now = serverNow()) {
    return Boolean(pl && ((pl.stunTimer || 0) > 0 || (pl.stunUntil || 0) > now));
  }

  async function commitDashCollision(targetUid, midX, midY, nx, ny, dasherPos, targetLivePos, stunUntil, immuneUntil) {
    if (!roomCode || !myGroupId || !localUid || !targetUid) return;
    const parsedBase = parseLayout(LAYOUT);
    const now = serverNow();

    await backend.runTransaction(`rooms/${roomCode}/groups/${myGroupId}`, (raw) => {
      if (!raw) return undefined;
      const group = normalizeGroupForTx(raw);
      const pA = group.players[localUid];
      const pB = group.players[targetUid];
      if (!pA || !pB) return undefined;
      // Guard against duplicate simultaneous head-on bonk transactions
      if (now < (pA.stunImmuneUntil || 0) || now < (pB.stunImmuneUntil || 0)) {
        return undefined;
      }

      const kbX = nx * COLLIDE_KNOCKBACK_DIST;
      const kbY = ny * COLLIDE_KNOCKBACK_DIST;
      const liveTx = Number(targetLivePos?.x);
      const liveTy = Number(targetLivePos?.y);
      const targetPos = {
        x: Number.isFinite(liveTx) ? liveTx : (Number(pB.x) || midX),
        y: Number.isFinite(liveTy) ? liveTy : (Number(pB.y) || midY),
      };
      moveWithCollision(
        { width: parsedBase.width, height: parsedBase.height, grid: parsedBase.grid },
        targetPos,
        kbX,
        kbY,
      );

      // Update dasher (pA) & collided teammate (pB) while strictly preserving heldItem
      pA.x = Number(dasherPos.x.toFixed(3));
      pA.y = Number(dasherPos.y.toFixed(3));
      pA.moving = false;
      pA.stunUntil = stunUntil;
      pA.stunImmuneUntil = immuneUntil;
      pA.bonkCount = (Number(pA.bonkCount) || 0) + 1;
      pA.updatedAt = now;

      pB.x = Number(targetPos.x.toFixed(3));
      pB.y = Number(targetPos.y.toFixed(3));
      pB.moving = false;
      pB.stunUntil = stunUntil;
      pB.stunImmuneUntil = immuneUntil;
      pB.knockbackX = Number(kbX.toFixed(3));
      pB.knockbackY = Number(kbY.toFixed(3));
      pB.knockbackSeq = (Number(pB.knockbackSeq) || 0) + 1;
      pB.bonkCount = (Number(pB.bonkCount) || 0) + 1;
      pB.updatedAt = now;

      group.lastEvent = {
        id: `${now}-bonk-${localUid.slice(0, 4)}-${targetUid.slice(0, 4)}`,
        at: now,
        type: 'bonk',
        x: Number(midX.toFixed(2)),
        y: Number(midY.toFixed(2)),
        actorId: localUid,
        targetId: targetUid,
        text: '💥 꽈당!',
        color: '#FF4D1F',
      };
      return group;
    });
  }

  function notify() {
    state.hudVersion += 1;
    for (const fn of listeners) fn(state);
  }

  function notifyRoom() {
    const snap = getRoomSnapshot();
    for (const fn of roomListeners) fn(snap);
  }

  function emit(evt) {
    for (const fn of eventListeners) fn(evt);
  }

  function showToast(text, tone = 'info', duration = 2.2) {
    state.toast = { text, tone, timer: duration };
    notify();
  }

  function reportSyncError(tag, err) {
    const now = Date.now();
    const msg = String(err?.code || err?.message || err || '');
    if (now - lastSyncWarnAt >= 5000) {
      lastSyncWarnAt = now;
      if (typeof console !== 'undefined' && console.warn) {
        console.warn(`[CookingQuiz Sync:${tag}]`, msg);
      }
    }
    if (!permissionWarned && /permission_denied|permission denied/i.test(msg)) {
      permissionWarned = true;
      showToast('⚠️ Firebase 동기화 권한 오류 — 보안 규칙을 확인해 주세요.', 'danger', 5.0);
    }
  }

  function clearSubscriptions() {
    for (const fn of unsubs) {
      try { fn(); } catch { /* ignore */ }
    }
    unsubs = [];
    lastWorldSig = null;
  }

  function getRoomSnapshot() {
    const now = serverNow();
    const startAt = Number(roomMeta?.startAt) || 0;
    const endAt = Number(roomMeta?.endAt) || 0;
    const countdownMs = roomMeta?.status === 'playing' && startAt > now ? startAt - now : 0;
    const groupOffsetMs = myGroupId ? (Number(roomGroups?.[myGroupId]?.groupTimeOffsetSec) || 0) * 1000 : 0;
    const effectiveEndAt = endAt > 0 ? endAt + groupOffsetMs : 0;
    const timeLeftSec = roomMeta?.status === 'finished'
      ? 0
      : (roomMeta?.status === 'playing' && effectiveEndAt > 0
        ? Math.max(0, (effectiveEndAt - Math.max(now, startAt)) / 1000)
        : Number(roomMeta?.durationSec) || ROUND_DURATION);

    return {
      backendType: backend.type,
      roomCode,
      role,
      myGroupId,
      localUid,
      isHost: Boolean(roomMeta && localUid && roomMeta.hostUid === localUid),
      roomType: roomMeta?.roomType || 'classroom',
      connected,
      reconnectedFlash,
      meta: roomMeta ? deepClone(roomMeta) : null,
      quizSet: roomQuizSet ? deepClone(roomQuizSet) : null,
      members: deepClone(roomMembers || {}),
      groups: deepClone(roomGroups || {}),
      countdownMs,
      timeLeftSec,
    };
  }

  const pendingCatchTimers = new Set();
  function clearCatchTimers() {
    for (const tid of pendingCatchTimers) {
      clearTimeout(tid);
    }
    pendingCatchTimers.clear();
  }

  function syncLocalWorldFromGroup(rawGroup) {
    if (!rawGroup) return;
    const norm = normalizeGroupForTx(rawGroup);
    const now = serverNow();
    const roundStart = Number(roomMeta?.startAt) || 0;
    if (roomMeta?.status === 'playing') {
      for (const o of norm.orders) {
        if (Number(o.syncedAt) > 0) {
          o.timeLeft = Math.max(0.1, o.timeLeft - getOrderElapsedSec(o, now, norm.lastTickAt, roundStart));
        }
      }
    }
    if (actingLeaderUntil > 0 && Number(norm.lastTickAt) > lastLeaderTickWrittenAt + 50) {
      actingLeaderUntil = 0;
    }
    state.stations = norm.stations;
    state.orders = norm.orders;
    state.pendingDirtyPlates = norm.pendingDirtyPlates;
    state.floorItems = norm.floorItems;
    state.score = norm.score;
    state.combo = norm.combo;
    state.isFever = isFeverCombo(norm.combo);
    state.maxCombo = norm.maxCombo;
    state.servedCount = norm.servedCount;
    state.expiredCount = norm.expiredCount;
    state.burntCount = norm.burntCount;
    state.washedCount = norm.washedCount;
    state.timeQuizUsed = norm.timeQuizUsed;
    state.timeQuizMaxUses = TIME_QUIZ_MAX_USES;
    state.groupTimeOffsetSec = norm.groupTimeOffsetSec;

    // Merge remote players cleanly while keeping local player position smooth
    if (roomMeta?.status === 'playing' && Number(roomMeta.endAt) > 0) {
      const startAt = Number(roomMeta.startAt) || 0;
      const effectiveEndAt = Number(roomMeta.endAt) + state.groupTimeOffsetSec * 1000;
      state.timeLeft = Math.max(0, (effectiveEndAt - Math.max(now, startAt)) / 1000);
      state.isRushTime = state.timeLeft <= RUSH_THRESHOLD && state.timeLeft > 0;
      if (state.timeLeft > RUSH_THRESHOLD) lastRushEmitted = false;
    }
    const shouldSnapLocal = state.phase !== 'playing'
      || (pendingRoundSpawnSnap && activeRoundStartAt > 0 && (Number(norm.lastTickAt) || 0) >= activeRoundStartAt);
    const nextPlayers = {};
    const existing = state.players || {};
    for (const [uid, p] of Object.entries(norm.players)) {
      const prev = existing[uid];
      const remoteStunUntil = Number(p.stunUntil) || 0;
      const remoteImmuneUntil = Number(p.stunImmuneUntil) || 0;
      const remoteKbSeq = Number(p.knockbackSeq) || 0;
      const remoteBonkCount = Number(p.bonkCount) || 0;

      if (uid === localUid) {
        if (remoteBonkCount > lastSyncedBonkCount) {
          const delta = remoteBonkCount - lastSyncedBonkCount;
          lastSyncedBonkCount = remoteBonkCount;
          pendingStatsPatch.bonked += delta;
          localRoundStats.bonked = Math.max(localRoundStats.bonked, remoteBonkCount);
          state.localPlayerStats = { ...localRoundStats };
        }
      }

      if (uid === localUid && prev) {
        const nextStunUntil = Math.max(prev.stunUntil || 0, remoteStunUntil);
        const nextImmuneUntil = Math.max(prev.stunImmuneUntil || 0, remoteImmuneUntil);
        const nextStunTimer = nextStunUntil > now ? (nextStunUntil - now) / 1000 : 0;
        const mergedLocal = {
          ...prev,
          name: p.name || prev.name,
          color: p.color || prev.color,
          online: p.online !== false,
          heldItem: p.heldItem,
          // Keep smooth local x/y during gameplay unless first sync, phase transition, or Round 2 delayed snap
          x: shouldSnapLocal ? p.x : prev.x,
          y: shouldSnapLocal ? p.y : prev.y,
          stunUntil: nextStunUntil,
          stunImmuneUntil: nextImmuneUntil,
          stunTimer: nextStunTimer,
          knockbackSeq: shouldSnapLocal ? 0 : (prev.knockbackSeq || 0),
          bonkCount: remoteBonkCount,
        };
        if (shouldSnapLocal && pendingRoundSpawnSnap) {
          pendingRoundSpawnSnap = false;
          lastSentPos = null;
        }
        if (state.phase === 'playing' && !shouldSnapLocal && remoteKbSeq > (prev.knockbackSeq || 0)) {
          mergedLocal.knockbackSeq = remoteKbSeq;
          mergedLocal.dashTimer = 0;
          mergedLocal.moving = false;
          mergedLocal.workingStationKey = null;
          // Skip double knockback when a simultaneous head-on dash already knocked locally
          if (!(prev.stunTimer > 0.7 && Math.abs((prev.stunUntil || 0) - remoteStunUntil) < 350)) {
            moveWithCollision(state, mergedLocal, Number(p.knockbackX) || 0, Number(p.knockbackY) || 0);
          }
          posSyncAccum = 0.08;
          lastSentPos = null;
        }
        nextPlayers[uid] = mergedLocal;
      } else if (prev) {
        const keepLivePos = state.phase === 'playing' && prev.hasLivePos && remoteKbSeq <= (prev.knockbackSeq || 0);
        nextPlayers[uid] = {
          ...prev,
          name: p.name || prev.name,
          color: p.color || prev.color,
          online: p.online !== false,
          heldItem: p.heldItem,
          targetX: keepLivePos ? prev.targetX : (Number.isFinite(Number(p.x)) ? Number(p.x) : prev.targetX),
          targetY: keepLivePos ? prev.targetY : (Number.isFinite(Number(p.y)) ? Number(p.y) : prev.targetY),
          netVx: keepLivePos ? (prev.netVx || 0) : (Number.isFinite(Number(p.vx)) ? Number(p.vx) : 0),
          netVy: keepLivePos ? (prev.netVy || 0) : (Number.isFinite(Number(p.vy)) ? Number(p.vy) : 0),
          lastNetAt: keepLivePos ? (prev.lastNetAt || now) : now,
          facingX: keepLivePos ? prev.facingX : (p.facingX ?? prev.facingX),
          facingY: keepLivePos ? prev.facingY : (p.facingY ?? prev.facingY),
          moving: keepLivePos ? Boolean(prev.moving) : Boolean(p.moving),
          hasLivePos: state.phase === 'playing' ? Boolean(prev.hasLivePos) : false,
          stunUntil: remoteStunUntil,
          stunImmuneUntil: remoteImmuneUntil,
          stunTimer: remoteStunUntil > now ? (remoteStunUntil - now) / 1000 : 0,
          knockbackSeq: remoteKbSeq,
          bonkCount: remoteBonkCount,
        };
      } else {
        const cachedPos = state.phase === 'playing' ? remotePosCache[uid] : null;
        nextPlayers[uid] = {
          ...makePlayer(uid, { x: p.x, y: p.y }, p.name || '셰프'),
          color: normalizeChefColor(p.color) || pickDistinctChefColor(nextPlayers, uid),
          online: p.online !== false,
          facingX: cachedPos ? cachedPos.facingX : (p.facingX ?? 0),
          facingY: cachedPos ? cachedPos.facingY : (p.facingY ?? -1),
          targetX: cachedPos ? cachedPos.x : (Number(p.x) || parsedBase.spawn.x),
          targetY: cachedPos ? cachedPos.y : (Number(p.y) || parsedBase.spawn.y),
          netVx: cachedPos ? cachedPos.vx : (Number.isFinite(Number(p.vx)) ? Number(p.vx) : 0),
          netVy: cachedPos ? cachedPos.vy : (Number.isFinite(Number(p.vy)) ? Number(p.vy) : 0),
          lastNetAt: cachedPos ? cachedPos.updatedAt : now,
          hasLivePos: Boolean(cachedPos),
          moving: cachedPos ? cachedPos.moving : Boolean(p.moving),
          heldItem: p.heldItem,
          stunUntil: remoteStunUntil,
          stunImmuneUntil: remoteImmuneUntil,
          stunTimer: remoteStunUntil > now ? (remoteStunUntil - now) / 1000 : 0,
          knockbackSeq: remoteKbSeq,
          bonkCount: remoteBonkCount,
        };
      }
    }
    state.players = nextPlayers;
    state.localPlayerId = localUid;

    if (norm.lastEvent && norm.lastEvent.at && norm.lastEvent.id !== state._lastEventId) {
      state._lastEventId = norm.lastEvent.id;
      const evtAgeMs = Math.abs(now - (Number(norm.lastEvent.at) || 0));
      if (evtAgeMs <= 4000) {
        const evt = norm.lastEvent;
        if (evt.type === 'time_bonus' || evt.type === 'time_penalty') {
          if (evt.actorId !== localUid) {
            timeDeltaSeq += 1;
            const dVal = Number(evt.delta) || (evt.type === 'time_bonus' ? TIME_QUIZ_BONUS_SEC : -TIME_QUIZ_PENALTY_SEC);
            state.timeDeltaFx = { delta: dVal, seq: timeDeltaSeq };
            emit(evt);
          }
        } else {
          emit(evt);
        }
        if (evt.type === 'fire_start') {
          state.toast = { text: '🔥 화덕에 불이 났어요! 🧯 소화기로 불을 꺼주세요!', tone: 'danger', timer: 3.0 };
        } else if (evt.type === 'fire_extinguished') {
          state.toast = { text: '🔥 불 껐다! 화덕을 다시 사용할 수 있어요!', tone: 'success', timer: 2.4 };
        } else if (evt.type === 'throw') {
          const delayMs = Math.max(80, Math.round((Number(evt.duration) || 0.3) * 1000));
          const tid = setTimeout(() => {
            pendingCatchTimers.delete(tid);
            if (state.phase === 'playing') {
              emit({
                type: 'catch',
                x: evt.toX,
                y: evt.toY,
                landingType: evt.landingType,
                text: evt.landingType === 'catch' ? '패스 캐치!' : (evt.landingType === 'station' ? '안착!' : undefined),
                color: evt.landingType === 'catch' ? '#2EC4B6' : '#3B9A62',
              });
            }
          }, delayMs);
          pendingCatchTimers.add(tid);
        }
      }
    }
  }

  function buildNonPositionGroupSig(rawGroup) {
    if (!rawGroup || typeof rawGroup !== 'object') return '';
    const playerMeta = {};
    if (rawGroup.players && typeof rawGroup.players === 'object') {
      for (const [uid, p] of Object.entries(rawGroup.players)) {
        if (!p) continue;
        playerMeta[uid] = [
          p.name || '',
          p.color || '',
          p.online !== false,
          p.heldItem || null,
          Number(p.stunUntil) || 0,
          Number(p.stunImmuneUntil) || 0,
          Number(p.knockbackSeq) || 0,
          Number(p.bonkCount) || 0,
        ];
      }
    }
    return JSON.stringify([
      rawGroup.score || 0,
      rawGroup.combo || 0,
      rawGroup.maxCombo || 0,
      rawGroup.servedCount || 0,
      rawGroup.expiredCount || 0,
      rawGroup.burntCount || 0,
      rawGroup.washedCount || 0,
      rawGroup.timeQuizUsed || 0,
      rawGroup.groupTimeOffsetSec || 0,
      rawGroup.lastEvent?.id || '',
      rawGroup.orders || null,
      rawGroup.pendingDirtyPlates || null,
      rawGroup.floorItems || null,
      rawGroup.stations || null,
      playerMeta,
    ]);
  }

  function syncRemotePlayersFast(rawPlayers) {
    if (!rawPlayers || typeof rawPlayers !== 'object') return;
    const now = serverNow();
    const existing = state.players || {};
    for (const [uid, p] of Object.entries(rawPlayers)) {
      if (!p || uid === localUid) continue;
      const nx = Number(p.x);
      const ny = Number(p.y);
      const vx = Number.isFinite(Number(p.vx)) ? Number(p.vx) : 0;
      const vy = Number.isFinite(Number(p.vy)) ? Number(p.vy) : 0;
      const fx = Number.isFinite(Number(p.facingX)) ? Number(p.facingX) : 0;
      const fy = Number.isFinite(Number(p.facingY)) ? Number(p.facingY) : -1;
      const mv = Boolean(p.moving);
      if (Number.isFinite(nx) && Number.isFinite(ny)) {
        remotePosCache[uid] = { x: nx, y: ny, vx, vy, facingX: fx, facingY: fy, moving: mv, updatedAt: now };
      }
      const prev = existing[uid];
      if (!prev) continue;
      if (Number.isFinite(nx)) prev.targetX = nx;
      if (Number.isFinite(ny)) prev.targetY = ny;
      prev.netVx = vx;
      prev.netVy = vy;
      prev.lastNetAt = now;
      prev.hasLivePos = true;
      if (Number.isFinite(Number(p.facingX))) prev.facingX = Number(p.facingX);
      if (Number.isFinite(Number(p.facingY))) prev.facingY = Number(p.facingY);
      prev.moving = mv;
    }
  }

  function syncPhaseFromMeta() {
    if (!roomMeta) return;
    if (Array.isArray(roomMeta.activeUnitIds) && roomMeta.activeUnitIds.length > 0) {
      state.activeUnitIds = sanitizeUnitIds(roomMeta.activeUnitIds);
    }
    if (roomMeta.quizTrigger) state.settings.quizTrigger = roomMeta.quizTrigger;
    if (roomMeta.difficultyPreset && DIFFICULTY_PRESETS[roomMeta.difficultyPreset]) {
      const preset = DIFFICULTY_PRESETS[roomMeta.difficultyPreset];
      state.settings.difficultyPreset = roomMeta.difficultyPreset;
      state.settings.chopTaps = preset.chopTaps;
      state.settings.cookTime = preset.cookTime;
      state.settings.burnGrace = preset.burnGrace;
    }

    if (roomMeta.status === 'playing') {
      const roundStart = Number(roomMeta.startAt) || 0;
      const isNewRound = roundStart > 0 && roundStart !== activeRoundStartAt;
      if (role === 'student' && (state.phase !== 'playing' || isNewRound)) {
        clearCatchTimers();
        lastRushEmitted = false;
        lastGameOverEmitted = false;
        closedEmitted = false;
        dashCollisionInFlight = false;
        throwInFlight = false;
        leaderTickInFlight = false;
        holdWorkInFlight = false;
        interactInFlight = false;
        actingLeaderUntil = 0;
        lastLeaderTickWrittenAt = 0;
        localHoldFxAccum = 0;
        remotePosCache = {};
        lastSentPos = null;
        lastPosSentAt = 0;
        lastWorldSig = null;
        permissionWarned = false;
        state.phase = 'playing';
        state.paused = false;
        state.isRushTime = false;
        state.activeQuiz = null;
        const endAtMs = Number(roomMeta.endAt) || 0;
        const offsetMs = isNewRound ? 0 : (Number(state.groupTimeOffsetSec) || 0) * 1000;
        state.timeLeft = endAtMs > 0
          ? Math.max(0, (endAtMs + offsetMs - Math.max(serverNow(), roundStart)) / 1000)
          : (Number(roomMeta.durationSec) || ROUND_DURATION);
        state.timeQuizCooldown = 0;
        state.timeQuizMaxUses = TIME_QUIZ_MAX_USES;
        state.difficultyLevel = 1;
        state.difficultyLabel = DIFFICULTY_STAGES[0].label;
        state.quizStats = { asked: 0, correct: 0, firstTryCorrect: 0, wrongAttempts: 0 };
        state.usedQuizIds = [];
        state.washedCount = 0;
        if (isNewRound) {
          activeRoundStartAt = roundStart;
          state.timeQuizUsed = 0;
          state.groupTimeOffsetSec = 0;
          state.combo = 0;
          state.isFever = false;
          lastSyncedBonkCount = 0;
          localRoundStats = makeEmptyActionStats();
          state.localPlayerStats = makeEmptyActionStats();
          pendingStatsPatch = { interactions: 0, served: 0, washed: 0, chopped: 0, dashed: 0, bonked: 0 };
          emit({ type: 'start' });
        }
        for (const pl of Object.values(state.players)) {
          pl.hasLivePos = false;
          pl.netVx = 0;
          pl.netVy = 0;
        }
        // Snap local player to synchronized spawn if group state for this round has already arrived
        const grpObj = roomGroups?.[myGroupId];
        const grpReady = !isNewRound || (Number(grpObj?.lastTickAt) || 0) >= roundStart;
        const p = grpObj?.players?.[localUid];
        if (state.players[localUid]) {
          const me = state.players[localUid];
          if (grpReady && p) {
            me.x = p.x;
            me.y = p.y;
            pendingRoundSpawnSnap = false;
          } else {
            pendingRoundSpawnSnap = isNewRound;
          }
          me.dashTimer = 0;
          me.dashCooldown = 0;
          me.speedBuffTimer = 0;
          me.stunTimer = 0;
          me.stunUntil = 0;
          me.stunImmuneUntil = 0;
          me.knockbackSeq = 0;
          me.moveX = 0;
          me.moveY = 0;
          me.moving = false;
          me.holdingInteract = false;
          me.workingStationKey = null;
        } else {
          pendingRoundSpawnSnap = isNewRound && !grpReady;
        }
      }
    } else if (roomMeta.status === 'finished') {
      if (state.phase !== 'gameover') {
        clearCatchTimers();
        dashCollisionInFlight = false;
        throwInFlight = false;
        leaderTickInFlight = false;
        holdWorkInFlight = false;
        interactInFlight = false;
        pendingRoundSpawnSnap = false;
        actingLeaderUntil = 0;
        lastLeaderTickWrittenAt = 0;
        localHoldFxAccum = 0;
        state.isRushTime = false;
        state.isFever = false;
        state.rushBannerTimer = 0;
        state.phase = 'gameover';
        state.activeQuiz = null;
        const me = state.players[localUid];
        if (me) {
          me.dashTimer = 0;
          me.stunTimer = 0;
          me.stunUntil = 0;
          me.stunImmuneUntil = 0;
          me.knockbackSeq = 0;
          me.moveX = 0;
          me.moveY = 0;
          me.moving = false;
          me.holdingInteract = false;
          me.workingStationKey = null;
        }
        flushMemberStats().catch(() => {});
        if (!lastGameOverEmitted) {
          lastGameOverEmitted = true;
          emit({ type: 'gameover', score: state.score });
        }
      }
    } else if (roomMeta.status === 'lobby') {
      clearCatchTimers();
      dashCollisionInFlight = false;
      throwInFlight = false;
      leaderTickInFlight = false;
      holdWorkInFlight = false;
      interactInFlight = false;
      pendingRoundSpawnSnap = false;
      actingLeaderUntil = 0;
      lastLeaderTickWrittenAt = 0;
      localHoldFxAccum = 0;
      remotePosCache = {};
      activeRoundStartAt = 0;
      lastSyncedBonkCount = 0;
      localRoundStats = makeEmptyActionStats();
      state.localPlayerStats = makeEmptyActionStats();
      state.timeQuizCooldown = 0;
      state.timeQuizUsed = 0;
      state.groupTimeOffsetSec = 0;
      state.combo = 0;
      state.isFever = false;
      state.isRushTime = false;
      state.rushBannerTimer = 0;
      state.floorItems = [];
      state.thrownItems = [];
      state.phase = 'title';
      state.activeQuiz = null;
    } else if (roomMeta.status === 'closed') {
      clearCatchTimers();
      dashCollisionInFlight = false;
      throwInFlight = false;
      leaderTickInFlight = false;
      holdWorkInFlight = false;
      interactInFlight = false;
      pendingRoundSpawnSnap = false;
      actingLeaderUntil = 0;
      lastLeaderTickWrittenAt = 0;
      localHoldFxAccum = 0;
      remotePosCache = {};
      state.isRushTime = false;
      state.isFever = false;
      state.rushBannerTimer = 0;
      state.floorItems = [];
      state.thrownItems = [];
      state.activeQuiz = null;
      state.phase = 'title';
      const me = state.players[localUid];
      if (me) {
        me.dashTimer = 0;
        me.stunTimer = 0;
        me.stunUntil = 0;
        me.stunImmuneUntil = 0;
        me.knockbackSeq = 0;
        me.moveX = 0;
        me.moveY = 0;
        me.moving = false;
        me.holdingInteract = false;
        me.workingStationKey = null;
      }
      if (!closedEmitted) {
        closedEmitted = true;
        emit({ type: 'room_closed', reason: roomMeta.closedReason || 'host_left' });
      }
    }
  }

  async function flushMemberStats() {
    if (!roomCode || !localUid) return;
    const p = pendingStatsPatch;
    if (!p.interactions && !p.served && !p.washed && !p.chopped && !p.dashed && !p.bonked) return;
    const snapshotPatch = { ...p };
    pendingStatsPatch = { interactions: 0, served: 0, washed: 0, chopped: 0, dashed: 0, bonked: 0 };

    try {
      await backend.runTransaction(`rooms/${roomCode}/members/${localUid}/stats`, (cur) => {
        const next = cur ? { ...cur } : {};
        next.quizAsked = Number(next.quizAsked) || 0;
        next.quizCorrect = Number(next.quizCorrect) || 0;
        next.quizFirstTry = Number(next.quizFirstTry) || 0;
        next.quizWrong = Number(next.quizWrong) || 0;
        next.interactions = (Number(next.interactions) || 0) + snapshotPatch.interactions;
        next.served = (Number(next.served) || 0) + snapshotPatch.served;
        next.washed = (Number(next.washed) || 0) + snapshotPatch.washed;
        next.chopped = (Number(next.chopped) || 0) + snapshotPatch.chopped;
        next.dashed = (Number(next.dashed) || 0) + snapshotPatch.dashed;
        next.bonked = (Number(next.bonked) || 0) + snapshotPatch.bonked;
        return next;
      });
    } catch (err) {
      pendingStatsPatch.interactions += snapshotPatch.interactions;
      pendingStatsPatch.served += snapshotPatch.served;
      pendingStatsPatch.washed += snapshotPatch.washed;
      pendingStatsPatch.chopped += snapshotPatch.chopped;
      pendingStatsPatch.dashed += snapshotPatch.dashed;
      pendingStatsPatch.bonked += snapshotPatch.bonked;
      throw err;
    }
  }

  async function recordQuizStat(delta) {
    if (!roomCode || !localUid) return;
    await backend.runTransaction(`rooms/${roomCode}/members/${localUid}/stats`, (cur) => {
      const next = cur ? { ...cur } : {};
      next.quizAsked = (Number(next.quizAsked) || 0) + (delta.asked || 0);
      next.quizCorrect = (Number(next.quizCorrect) || 0) + (delta.correct || 0);
      next.quizFirstTry = (Number(next.quizFirstTry) || 0) + (delta.firstTry || 0);
      next.quizWrong = (Number(next.quizWrong) || 0) + (delta.wrong || 0);
      next.interactions = Number(next.interactions) || 0;
      next.served = Number(next.served) || 0;
      next.washed = Number(next.washed) || 0;
      next.chopped = Number(next.chopped) || 0;
      next.dashed = Number(next.dashed) || 0;
      next.bonked = Number(next.bonked) || 0;
      return next;
    });
  }

  // Atomic transaction helper for station interaction on a shared group state
  function applyGroupInteraction(group, actorId, targetKey, now, activeSettings, allowServeQuiz) {
    const player = group.players[actorId];
    if (!player) return { changed: false };
    const station = targetKey ? group.stations[targetKey] : null;
    if (!Array.isArray(group.floorItems)) group.floorItems = [];
    const held = player.heldItem;
    const nearestFloor = findNearestFloorItem({ floorItems: group.floorItems }, player);
    const evtId = `${now}-${Math.random().toString(36).slice(2, 6)}`;
    let outcome = { changed: false, toast: null, event: null, stat: { interactions: 0, served: 0, washed: 0, chopped: 0 } };

    function setEvent(evt) {
      group.lastEvent = { ...evt, id: evtId, at: now };
      outcome.event = group.lastEvent;
    }

    if (!held && nearestFloor && (!station || nearestFloor.dist <= 0.68 || (station.type === 'counter' && !station.item))) {
      group.floorItems.splice(nearestFloor.index, 1);
      player.heldItem = nearestFloor.itemEntry.item;
      setEvent({ type: 'pickup', x: nearestFloor.itemEntry.x, y: nearestFloor.itemEntry.y });
      outcome.changed = true;
      outcome.stat.interactions = 1;
      return outcome;
    }

    if (!station) {
      if (held?.kind === 'plate' && !held.dirty && nearestFloor && canAddToPlate(held, nearestFloor.itemEntry.item).ok) {
        held.contents.push({ id: nearestFloor.itemEntry.item.id, state: nearestFloor.itemEntry.item.state });
        group.floorItems.splice(nearestFloor.index, 1);
        setEvent({ type: 'plate', x: nearestFloor.itemEntry.x, y: nearestFloor.itemEntry.y, text: '담기 완료', color: '#3B9A62' });
        outcome.changed = true;
        outcome.stat.interactions = 1;
      }
      return outcome;
    }

    function applyWork(kind, amount) {
      if (kind === 'chop') {
        const rule = getChopResult(station.item);
        if (!rule) return false;
        station.progress = clamp(station.progress + amount, 0, 1);
        station.lastWorkedAt = now;
        if (station.progress >= 1) {
          station.item = makeIngredient(station.item.id, rule.nextState);
          station.progress = 0;
          outcome.stat.chopped += 1;
          setEvent({ type: 'chop_done', x: station.col + 0.5, y: station.row + 0.5, text: `${getItemDisplayName(station.item)} 완성!`, color: '#4CA95F' });
        } else {
          setEvent({ type: 'chop', x: station.col + 0.5, y: station.row + 0.5, itemId: station.item.id });
        }
        return true;
      }
      if (kind === 'mix') {
        const rule = getMixResult(station.item);
        if (!rule) return false;
        station.progress = clamp(station.progress + amount, 0, 1);
        station.lastWorkedAt = now;
        if (station.progress >= 1) {
          station.item = makeIngredient(station.item.id, rule.nextState);
          station.progress = 0;
          setEvent({ type: 'mix_done', x: station.col + 0.5, y: station.row + 0.5, text: `${getItemDisplayName(station.item)} 완성!`, color: '#D9436D' });
        } else {
          setEvent({ type: 'mix', x: station.col + 0.5, y: station.row + 0.5, itemId: station.item.id });
        }
        return true;
      }
      if (kind === 'wash') {
        if (station.dirtyCount <= 0) return false;
        station.washProgress = clamp(station.washProgress + amount, 0, 1);
        station.lastWorkedAt = now;
        if (station.washProgress >= 1) {
          station.dirtyCount -= 1;
          station.washProgress = 0;
          group.washedCount += 1;
          const plateStack = Object.values(group.stations).find((s) => s.type === 'plates');
          if (plateStack) plateStack.plateCount += 1;
          else station.plateCount += 1;
          outcome.stat.washed += 1;
          setEvent({ type: 'wash_done', x: station.col + 0.5, y: station.row + 0.5, text: '깨끗한 접시 +1', color: '#3A97D4' });
        } else {
          setEvent({ type: 'wash', x: station.col + 0.5, y: station.row + 0.5 });
        }
        return true;
      }
      return false;
    }

    switch (station.type) {
      case 'crate': {
        if (!held) {
          player.heldItem = makeIngredient(station.ingredientId, 'raw');
          setEvent({ type: 'pickup', x: station.col + 0.5, y: station.row + 0.5 });
          outcome.changed = true;
          outcome.stat.interactions = 1;
        } else if (held.kind === 'plate' && !held.dirty && station.ingredientId === 'bun') {
          const check = canAddToPlate(held, makeIngredient('bun', 'raw'));
          if (check.ok) {
            held.contents.push({ id: 'bun', state: 'raw' });
            setEvent({ type: 'pickup', x: station.col + 0.5, y: station.row + 0.5, text: '+번', color: '#E5A95C' });
            outcome.changed = true;
            outcome.stat.interactions = 1;
          } else {
            outcome.toast = { text: check.reason, tone: 'warn' };
          }
        }
        break;
      }

      case 'counter': {
        if (held && !station.item) {
          station.item = held;
          player.heldItem = null;
          setEvent({ type: 'drop', x: station.col + 0.5, y: station.row + 0.5 });
          outcome.changed = true;
          outcome.stat.interactions = 1;
        } else if (!held && station.item) {
          player.heldItem = station.item;
          station.item = null;
          setEvent({ type: 'pickup', x: station.col + 0.5, y: station.row + 0.5 });
          outcome.changed = true;
          outcome.stat.interactions = 1;
        } else if (held && station.item) {
          if (held.kind === 'plate' && station.item.kind === 'ingredient') {
            const check = canAddToPlate(held, station.item);
            if (check.ok) {
              held.contents.push({ id: station.item.id, state: station.item.state });
              station.item = null;
              setEvent({ type: 'plate', x: station.col + 0.5, y: station.row + 0.5, text: '담기 완료', color: '#3B9A62' });
              outcome.changed = true;
              outcome.stat.interactions = 1;
            } else {
              outcome.toast = { text: check.reason, tone: 'warn' };
            }
          } else if (station.item.kind === 'plate' && held.kind === 'ingredient') {
            const check = canAddToPlate(station.item, held);
            if (check.ok) {
              station.item.contents.push({ id: held.id, state: held.state });
              player.heldItem = null;
              setEvent({ type: 'drop', x: station.col + 0.5, y: station.row + 0.5, text: '담기 완료', color: '#3B9A62' });
              outcome.changed = true;
              outcome.stat.interactions = 1;
            } else {
              outcome.toast = { text: check.reason, tone: 'warn' };
            }
          } else if (held.kind === 'plate' && station.item.kind === 'plate') {
            if (canMergePlates(held, station.item)) {
              held.contents.push(...station.item.contents);
              station.item.contents = [];
              setEvent({ type: 'pickup', x: station.col + 0.5, y: station.row + 0.5, text: '합치기!', color: '#3B9A62' });
              outcome.changed = true;
              outcome.stat.interactions = 1;
            } else {
              outcome.toast = { text: '이 두 접시는 같은 메뉴로 합칠 수 없어요!', tone: 'warn' };
            }
          } else {
            outcome.toast = { text: '조리대에 이미 다른 물건이 있어요.', tone: 'info' };
          }
        }
        break;
      }

      case 'chopping': {
        if (!held && station.item) {
          if (getChopResult(station.item)) {
            const tapStep = 1 / activeSettings.chopTaps + 0.001;
            if (applyWork('chop', tapStep)) {
              outcome.changed = true;
              outcome.stat.interactions = 1;
            }
          } else {
            player.heldItem = station.item;
            station.item = null;
            station.progress = 0;
            setEvent({ type: 'pickup', x: station.col + 0.5, y: station.row + 0.5 });
            outcome.changed = true;
            outcome.stat.interactions = 1;
          }
        } else if (held && !station.item) {
          if (held.kind === 'ingredient' && getChopResult(held)) {
            station.item = held;
            station.progress = 0;
            player.heldItem = null;
            setEvent({ type: 'drop', x: station.col + 0.5, y: station.row + 0.5 });
            outcome.changed = true;
            outcome.stat.interactions = 1;
          } else {
            outcome.toast = { text: '생 토마토·양상추·소고기만 도마에서 손질할 수 있어요.', tone: 'warn' };
          }
        } else if (held && station.item) {
          if (held.kind === 'plate' && station.item.kind === 'ingredient') {
            const check = canAddToPlate(held, station.item);
            if (check.ok) {
              held.contents.push({ id: station.item.id, state: station.item.state });
              station.item = null;
              station.progress = 0;
              setEvent({ type: 'plate', x: station.col + 0.5, y: station.row + 0.5, text: '담기 완료', color: '#3B9A62' });
              outcome.changed = true;
              outcome.stat.interactions = 1;
            } else {
              outcome.toast = { text: check.reason, tone: 'warn' };
            }
          } else {
            outcome.toast = { text: '먼저 도마 위 재료를 치워주세요.', tone: 'info' };
          }
        }
        break;
      }

      case 'mixer': {
        if (!held && station.item) {
          if (getMixResult(station.item)) {
            if (applyWork('mix', MIX_TAP_STEP)) {
              outcome.changed = true;
              outcome.stat.interactions = 1;
            }
          } else {
            player.heldItem = station.item;
            station.item = null;
            station.progress = 0;
            setEvent({ type: 'pickup', x: station.col + 0.5, y: station.row + 0.5 });
            outcome.changed = true;
            outcome.stat.interactions = 1;
          }
        } else if (held && !station.item) {
          if (held.kind === 'ingredient' && getMixResult(held)) {
            station.item = held;
            station.progress = 0;
            player.heldItem = null;
            setEvent({ type: 'drop', x: station.col + 0.5, y: station.row + 0.5 });
            outcome.changed = true;
            outcome.stat.interactions = 1;
            outcome.toast = { text: '🌀 사용하기를 눌러 갈면 걸쭉한 퓨레(간 재료)가 돼요!', tone: 'info' };
          } else {
            outcome.toast = { text: '💡 퓨레(간 재료)는 🍓딸기나 🍅토마토만 🌀믹서에 넣을 수 있어요!', tone: 'warn' };
          }
        } else if (held && station.item) {
          if (held.kind === 'plate' && station.item.kind === 'ingredient') {
            const check = canAddToPlate(held, station.item);
            if (check.ok) {
              held.contents.push({ id: station.item.id, state: station.item.state });
              station.item = null;
              station.progress = 0;
              setEvent({ type: 'plate', x: station.col + 0.5, y: station.row + 0.5, text: '담기 완료', color: '#3B9A62' });
              outcome.changed = true;
              outcome.stat.interactions = 1;
            } else {
              outcome.toast = { text: check.reason, tone: 'warn' };
            }
          } else {
            outcome.toast = { text: '믹서가 비어 있지 않아요.', tone: 'info' };
          }
        }
        break;
      }

      case 'stove': {
        if (station.onFire) {
          if (held?.kind === 'extinguisher') {
            setEvent({ type: 'extinguish_spray', x: station.col + 0.5, y: station.row + 0.5, fromX: player.x, fromY: player.y });
            outcome.changed = true;
            outcome.toast = { text: '소화기를 꾹 눌러 불을 끄세요!', tone: 'info' };
          } else {
            outcome.toast = { text: '🔥 불이 나서 사용할 수 없어요! 🧯 소화기로 불을 꺼주세요!', tone: 'danger' };
          }
          break;
        }
        if (held?.kind === 'extinguisher') {
          outcome.toast = { text: '불이 난 화덕에만 소화기를 사용할 수 있어요!', tone: 'info' };
          break;
        }
        if (!held && station.item) {
          player.heldItem = station.item;
          station.item = null;
          station.cookProgress = 0;
          station.burnProgress = 0;
          station.burntTimer = 0;
          station.extinguishProgress = 0;
          station.cookTime = 0;
          station.burnTime = 0;
          station.lastWorkedAt = 0;
          setEvent({ type: 'pickup', x: station.col + 0.5, y: station.row + 0.5 });
          outcome.changed = true;
          outcome.stat.interactions = 1;
        } else if (held && !station.item) {
          if (getCookResult(held)) {
            station.item = held;
            station.cookProgress = 0;
            station.burnProgress = 0;
            station.burntTimer = 0;
            station.extinguishProgress = 0;
            station.cookTime = activeSettings.cookTime;
            station.burnTime = activeSettings.burnGrace;
            station.lastWorkedAt = now;
            player.heldItem = null;
            setEvent({ type: 'cook_start', x: station.col + 0.5, y: station.row + 0.5 });
            outcome.changed = true;
            outcome.stat.interactions = 1;
          } else {
            outcome.toast = { text: '다진 패티나 토마토 퓨레(간 토마토)만 화덕에 올릴 수 있어요!', tone: 'warn' };
          }
        } else if (held && station.item) {
          if (held.kind === 'plate' && station.item.kind === 'ingredient') {
            const check = canAddToPlate(held, station.item);
            if (check.ok) {
              held.contents.push({ id: station.item.id, state: station.item.state });
              station.item = null;
              station.cookProgress = 0;
              station.burnProgress = 0;
              station.burntTimer = 0;
              station.extinguishProgress = 0;
              station.cookTime = 0;
              station.burnTime = 0;
              station.lastWorkedAt = 0;
              setEvent({ type: 'plate', x: station.col + 0.5, y: station.row + 0.5, text: '담기 완료', color: '#3B9A62' });
              outcome.changed = true;
              outcome.stat.interactions = 1;
            } else {
              outcome.toast = { text: check.reason, tone: 'warn' };
            }
          } else {
            outcome.toast = { text: '먼저 화덕 위 음식을 꺼내주세요.', tone: 'info' };
          }
        }
        break;
      }

      case 'extinguisher_rack': {
        if (!held) {
          // Safety self-heal if no online chef or counter currently holds the extinguisher
          const anyOnlineHeld = Object.values(group.players).some((p) => p?.online !== false && p?.heldItem?.kind === 'extinguisher');
          const anyCounter = Object.values(group.stations).some((s) => s?.item?.kind === 'extinguisher');
          if (!station.hasExtinguisher && !anyOnlineHeld && !anyCounter) {
            for (const p of Object.values(group.players)) {
              if (p?.online === false && p?.heldItem?.kind === 'extinguisher') {
                p.heldItem = null;
              }
            }
            station.hasExtinguisher = true;
          }
          if (station.hasExtinguisher) {
            station.hasExtinguisher = false;
            player.heldItem = makeExtinguisher();
            setEvent({ type: 'pickup', x: station.col + 0.5, y: station.row + 0.5, text: '🧯 소화기!', color: '#D92B2B' });
            outcome.changed = true;
            outcome.stat.interactions = 1;
          } else {
            outcome.toast = { text: '소화기가 이미 사용 중이에요!', tone: 'info' };
          }
        } else if (held.kind === 'extinguisher' && !station.hasExtinguisher) {
          station.hasExtinguisher = true;
          player.heldItem = null;
          setEvent({ type: 'drop', x: station.col + 0.5, y: station.row + 0.5, text: '소화기 보관', color: '#3B9A62' });
          outcome.changed = true;
          outcome.stat.interactions = 1;
        } else {
          outcome.toast = { text: '소화기 거치대에는 소화기만 놓을 수 있어요.', tone: 'info' };
        }
        break;
      }

      case 'plates': {
        if (!held && station.plateCount > 0) {
          station.plateCount -= 1;
          player.heldItem = makePlate(false, []);
          setEvent({ type: 'pickup', x: station.col + 0.5, y: station.row + 0.5 });
          outcome.changed = true;
          outcome.stat.interactions = 1;
        } else if (held && held.kind === 'plate' && !held.dirty && held.contents.length === 0) {
          station.plateCount += 1;
          player.heldItem = null;
          setEvent({ type: 'drop', x: station.col + 0.5, y: station.row + 0.5 });
          outcome.changed = true;
          outcome.stat.interactions = 1;
        } else if (held && station.plateCount > 0 && held.kind === 'ingredient' && isPlateable(held)) {
          station.plateCount -= 1;
          player.heldItem = makePlate(false, [{ id: held.id, state: held.state }]);
          setEvent({ type: 'plate', x: station.col + 0.5, y: station.row + 0.5, text: '접시 담기!', color: '#3B9A62' });
          outcome.changed = true;
          outcome.stat.interactions = 1;
        } else if (held && station.plateCount > 0 && held.kind === 'ingredient') {
          outcome.toast = { text: canAddToPlate(makePlate(false, []), held).reason, tone: 'warn' };
        } else if (station.plateCount === 0) {
          outcome.toast = { text: '깨끗한 접시가 없어요! 반납대→싱크대에서 설거지하세요.', tone: 'warn' };
        }
        break;
      }

      case 'return': {
        if (!held && station.dirtyCount > 0) {
          station.dirtyCount -= 1;
          player.heldItem = makePlate(true, []);
          setEvent({ type: 'pickup', x: station.col + 0.5, y: station.row + 0.5 });
          outcome.changed = true;
          outcome.stat.interactions = 1;
        } else if (held) {
          outcome.toast = { text: '더러운 접시를 들려면 손을 비워주세요.', tone: 'info' };
        } else {
          outcome.toast = { text: '반납된 더러운 접시가 없어요.', tone: 'info' };
        }
        break;
      }

      case 'sink': {
        if (held && held.kind === 'plate' && held.dirty) {
          station.dirtyCount += 1;
          player.heldItem = null;
          setEvent({ type: 'drop', x: station.col + 0.5, y: station.row + 0.5 });
          outcome.changed = true;
          outcome.stat.interactions = 1;
        } else if (!held && station.dirtyCount > 0) {
          if (applyWork('wash', WASH_TAP_STEP)) {
            outcome.changed = true;
            outcome.stat.interactions = 1;
          }
        } else if (held && !(held.kind === 'plate' && held.dirty)) {
          outcome.toast = { text: '싱크대에는 더러운 접시만 넣을 수 있어요.', tone: 'warn' };
        } else {
          outcome.toast = { text: '씻을 접시가 없어요.', tone: 'info' };
        }
        break;
      }

      case 'serving': {
        if (allowServeQuiz) break;
        if (!held || held.kind !== 'plate' || held.dirty || held.contents.length === 0) break;
        const recipe = matchPlateToRecipe(held.contents);
        if (!recipe) {
          const hadCombo = group.combo > 0;
          outcome.toast = {
            text: hadCombo
              ? '잘못된 요리예요! 콤보가 초기화되었어요.'
              : '주문 가능한 레시피가 아직 완성되지 않았어요.',
            tone: 'warn',
          };
          if (hadCombo) {
            group.combo = 0;
            outcome.changed = true;
            setEvent({ type: 'wrong_serve', x: station.col + 0.5, y: station.row + 0.5, comboBroken: true, text: '콤보 초기화!', color: '#C83E37' });
          } else {
            outcome.wrongServe = true;
          }
          break;
        }
        let orderIdx = -1;
        let lowest = Infinity;
        for (let i = 0; i < group.orders.length; i += 1) {
          const o = group.orders[i];
          if (o.recipeId === recipe.id && o.timeLeft < lowest) {
            lowest = o.timeLeft;
            orderIdx = i;
          }
        }
        if (orderIdx === -1) {
          const hadCombo = group.combo > 0;
          outcome.toast = {
            text: hadCombo
              ? `현재 주문에 '${recipe.name}'가 없어요! 콤보가 초기화되었어요.`
              : `현재 주문에 '${recipe.name}'가 없어요.`,
            tone: 'warn',
          };
          if (hadCombo) {
            group.combo = 0;
            outcome.changed = true;
            setEvent({ type: 'wrong_serve', x: station.col + 0.5, y: station.row + 0.5, comboBroken: true, text: '콤보 초기화!', color: '#C83E37' });
          } else {
            outcome.wrongServe = true;
          }
          break;
        }
        const [order] = group.orders.splice(orderIdx, 1);
        player.heldItem = null;
        group.combo += 1;
        group.maxCombo = Math.max(group.maxCombo, group.combo);
        group.servedCount += 1;
        const startAt = Number(roomMeta?.startAt) || 0;
        const effOrderLeft = Math.max(0, order.timeLeft - getOrderElapsedSec(order, now, group.lastTickAt, startAt));
        const ratio = effOrderLeft / Math.max(1, order.timeLimit);
        const tip = Math.round(ratio * 35);
        const orderExt = Math.min(8, getServingTimeBonus(ratio));
        if (orderExt > 0) {
          for (const rem of group.orders) {
            const remEff = Math.max(0.1, rem.timeLeft - getOrderElapsedSec(rem, now, group.lastTickAt, startAt));
            rem.timeLeft = Number(Math.min(rem.timeLimit + 10, remEff + orderExt).toFixed(2));
            rem.syncedAt = now;
          }
        }
        const comboMult = getComboMultiplier(group.combo);
        const isFever = isFeverCombo(group.combo);
        const endAt = Number(roomMeta?.endAt) || 0;
        const effectiveEndAt = endAt > 0 ? endAt + (Number(group.groupTimeOffsetSec) || 0) * 1000 : 0;
        const isRush = effectiveEndAt > 0 && (effectiveEndAt - now) / 1000 <= RUSH_THRESHOLD;
        const baseTotal = order.baseScore + tip + (order.bonusScore || 0);
        const totalMult = comboMult * (isRush ? RUSH_MULTIPLIER : 1.0);
        const pts = Math.round(baseTotal * totalMult);
        group.score += pts;
        group.pendingDirtyPlates.push({ returnAt: now + DIRTY_RETURN_DELAY * 1000 });
        setEvent({
          type: 'serve',
          x: station.col + 0.5,
          y: station.row + 0.5,
          points: pts,
          combo: group.combo,
          comboMultiplier: comboMult,
          fever: isFever,
          timeBonus: orderExt,
          text: `+${pts}점${orderExt > 0 ? ` · +${orderExt}초` : ''}`,
          color: isRush ? '#E87A24' : (isFever ? '#F59E0B' : '#3B9A62'),
        });
        const comboText = isFever
          ? ` · 🔥 ${group.combo}콤보 FEVER ×${comboMult.toFixed(1)}`
          : (group.combo >= 2 ? ` · ${group.combo}콤보 ×${comboMult.toFixed(1)}` : '');
        const rushText = isRush ? ' (러시 ×1.5)' : '';
        outcome.changed = true;
        outcome.stat.interactions = 1;
        outcome.stat.served = 1;
        outcome.toast = { text: `${recipe.name} 서빙! +${pts}점${orderExt > 0 ? ` · 주문+${orderExt}초` : ''}${comboText}${rushText}`, tone: 'success' };
        if (group.orders.length === 0) {
          group.autoOrderAt = Math.min(group.autoOrderAt || Infinity, now + AUTO_ORDER_EMPTY_DELAY * 1000);
        }
        break;
      }

      case 'trash': {
        if (!held) break;
        if (held.kind === 'extinguisher') {
          outcome.toast = { text: '소화기는 버릴 수 없어요! 거치대에 돌려놓으세요.', tone: 'warn' };
          break;
        }
        if (held.kind === 'plate') {
          if (held.dirty) {
            outcome.toast = { text: '더러운 접시는 싱크대에서 씻어주세요!', tone: 'warn' };
          } else if (held.contents.length > 0) {
            held.contents = [];
            setEvent({ type: 'trash', x: station.col + 0.5, y: station.row + 0.5, text: '접시 비움', color: '#8C624A' });
            outcome.changed = true;
            outcome.stat.interactions = 1;
          }
        } else {
          player.heldItem = null;
          setEvent({ type: 'trash', x: station.col + 0.5, y: station.row + 0.5, text: '버림', color: '#8C624A' });
          outcome.changed = true;
          outcome.stat.interactions = 1;
        }
        break;
      }

      default:
        break;
    }

    if (!outcome.changed && !held && !player.heldItem && nearestFloor) {
      group.floorItems.splice(nearestFloor.index, 1);
      player.heldItem = nearestFloor.itemEntry.item;
      setEvent({ type: 'pickup', x: nearestFloor.itemEntry.x, y: nearestFloor.itemEntry.y });
      outcome.changed = true;
      outcome.stat.interactions = 1;
    }

    return outcome;
  }

  async function commitGroupOrder(opts = {}) {
    if (!roomCode || !myGroupId) return null;
    let created = null;
    const res = await backend.runTransaction(`rooms/${roomCode}/groups/${myGroupId}`, (raw) => {
      created = null;
      const group = normalizeGroupForTx(raw);
      if (group.orders.length >= MAX_ORDERS) return undefined;
      const recipe = pickRandomRecipe(group.orders, group.orders.length === 0 && group.servedCount === 0);
      const preset = DIFFICULTY_PRESETS[state.settings.difficultyPreset];
      const now = serverNow();
      const startAt = Number(roomMeta?.startAt) || 0;
      const endAt = Number(roomMeta?.endAt) || 0;
      const effectiveEndAt = endAt > 0 ? endAt + (Number(group.groupTimeOffsetSec) || 0) * 1000 : 0;
      const diff = getDifficultySpec(
        startAt > 0 ? Math.max(0, (now - startAt) / 1000) : 0,
        effectiveEndAt > 0 && (effectiveEndAt - now) / 1000 <= RUSH_THRESHOLD,
      );
      const usedCustomerIds = group.orders.map((o) => o.customer?.id).filter(Boolean);
      const order = createOrder(recipe, group.nextOrderUid, {
        bonusScore: opts.bonusScore || 0,
        bonusTime: opts.bonusTime || 0,
        isQuizBonus: Boolean(opts.isQuizBonus),
        orderTimeScale: (preset?.orderTimeScale || 1.0) * diff.orderTimeScale,
        usedCustomerIds,
        syncedAt: now,
      });
      group.nextOrderUid += 1;
      group.orders.push(order);
      if (opts.directBonusScore) {
        group.score += opts.directBonusScore;
      }
      group.autoOrderAt = now + diff.autoOrderInterval * 1000;
      created = order;
      return group;
    });
    return res.committed ? created : null;
  }

  async function commitGroupTimeQuizResult(isCorrect) {
    if (!roomCode || !myGroupId) return { ok: false, limitReached: false };
    let limitReached = false;
    const res = await backend.runTransaction(`rooms/${roomCode}/groups/${myGroupId}`, (raw) => {
      limitReached = false;
      const group = normalizeGroupForTx(raw);
      if (group.timeQuizUsed >= TIME_QUIZ_MAX_USES) {
        limitReached = true;
        return undefined;
      }
      const now = serverNow();
      const startAt = Number(roomMeta?.startAt) || 0;
      const baseEndAt = Number(roomMeta?.endAt) || 0;
      const baseDur = Number(roomMeta?.durationSec) || ROUND_DURATION;
      const maxAllowed = baseDur + TIME_QUIZ_BONUS_SEC * TIME_QUIZ_MAX_USES;
      const curOffset = Number(group.groupTimeOffsetSec) || 0;
      const curRem = baseEndAt > 0
        ? Math.max(0, (baseEndAt + curOffset * 1000 - Math.max(now, startAt)) / 1000)
        : baseDur;

      group.timeQuizUsed += 1;
      const pl = group.players[localUid];
      const { x: evX, y: evY } = getSafeActorCoords(pl);
      if (isCorrect) {
        const nextRem = Math.min(maxAllowed, curRem + TIME_QUIZ_BONUS_SEC);
        group.groupTimeOffsetSec = Number((curOffset + (nextRem - curRem)).toFixed(3));
        for (const rem of group.orders) {
          const remEff = Math.max(0.1, rem.timeLeft - getOrderElapsedSec(rem, now, group.lastTickAt, startAt));
          rem.timeLeft = Number(Math.min(rem.timeLimit + TIME_QUIZ_BONUS_SEC, remEff + TIME_QUIZ_BONUS_SEC).toFixed(2));
          rem.syncedAt = now;
        }
        group.lastEvent = {
          id: `${now}-tq-${Math.random().toString(36).slice(2, 6)}`,
          at: now,
          actorId: localUid,
          type: 'time_bonus',
          delta: TIME_QUIZ_BONUS_SEC,
          x: evX,
          y: evY,
          text: `+${TIME_QUIZ_BONUS_SEC}초!`,
          color: '#1F8A4D',
        };
      } else {
        const nextRem = curRem <= TIME_QUIZ_MIN_REMAINING
          ? curRem
          : Math.max(TIME_QUIZ_MIN_REMAINING, curRem - TIME_QUIZ_PENALTY_SEC);
        group.groupTimeOffsetSec = Number((curOffset + (nextRem - curRem)).toFixed(3));
        for (const rem of group.orders) {
          const remEff = Math.max(0.1, rem.timeLeft - getOrderElapsedSec(rem, now, group.lastTickAt, startAt));
          rem.timeLeft = remEff <= TIME_QUIZ_MIN_REMAINING
            ? Number(remEff.toFixed(2))
            : Number(Math.max(TIME_QUIZ_MIN_REMAINING, remEff - TIME_QUIZ_PENALTY_SEC).toFixed(2));
          rem.syncedAt = now;
        }
        group.lastEvent = {
          id: `${now}-tqp-${Math.random().toString(36).slice(2, 6)}`,
          at: now,
          actorId: localUid,
          type: 'time_penalty',
          delta: -TIME_QUIZ_PENALTY_SEC,
          x: evX,
          y: evY,
          text: `-${TIME_QUIZ_PENALTY_SEC}초`,
          color: '#E03131',
        };
      }
      return group;
    });
    return { ok: Boolean(res.committed), limitReached };
  }

  async function commitGroupServeWithQuiz(ps, extraBonus) {
    if (!roomCode || !myGroupId) return { ok: false };
    let servedPoints = 0;
    let recipeName = '';
    const res = await backend.runTransaction(`rooms/${roomCode}/groups/${myGroupId}`, (raw) => {
      const group = normalizeGroupForTx(raw);
      const player = group.players[localUid];
      const station = group.stations[ps.stationKey];
      if (!player?.heldItem || player.heldItem.kind !== 'plate' || player.heldItem.dirty || !station) return undefined;
      if (matchPlateToRecipe(player.heldItem.contents)?.id !== ps.recipeId) return undefined;
      const now = serverNow();
      const startAt = Number(roomMeta?.startAt) || 0;
      let orderIdx = group.orders.findIndex((o) => o.uid === ps.orderUid);
      if (orderIdx === -1) {
        let lowestEff = Infinity;
        for (let i = 0; i < group.orders.length; i += 1) {
          const cand = group.orders[i];
          if (cand.recipeId !== ps.recipeId) continue;
          const candEff = Math.max(0, cand.timeLeft - getOrderElapsedSec(cand, now, group.lastTickAt, startAt));
          if (candEff < lowestEff) {
            lowestEff = candEff;
            orderIdx = i;
          }
        }
      }
      if (orderIdx === -1) return undefined;
      const recipe = RECIPE_MAP[ps.recipeId];
      if (!recipe) return undefined;
      const [order] = group.orders.splice(orderIdx, 1);
      player.heldItem = null;
      group.combo += 1;
      group.maxCombo = Math.max(group.maxCombo, group.combo);
      group.servedCount += 1;
      const effOrderLeft = Math.max(0, order.timeLeft - getOrderElapsedSec(order, now, group.lastTickAt, startAt));
      const ratio = effOrderLeft / Math.max(1, order.timeLimit);
      const tip = Math.round(ratio * 35);
      const orderExt = Math.min(8, getServingTimeBonus(ratio));
      if (orderExt > 0) {
        for (const rem of group.orders) {
          const remEff = Math.max(0.1, rem.timeLeft - getOrderElapsedSec(rem, now, group.lastTickAt, startAt));
          rem.timeLeft = Number(Math.min(rem.timeLimit + 10, remEff + orderExt).toFixed(2));
          rem.syncedAt = now;
        }
      }
      const comboMult = getComboMultiplier(group.combo);
      const isFever = isFeverCombo(group.combo);
      const endAt = Number(roomMeta?.endAt) || 0;
      const effectiveEndAt = endAt > 0 ? endAt + (Number(group.groupTimeOffsetSec) || 0) * 1000 : 0;
      const isRush = effectiveEndAt > 0 && (effectiveEndAt - now) / 1000 <= RUSH_THRESHOLD;
      const baseTotal = order.baseScore + tip + (order.bonusScore || 0) + extraBonus;
      const totalMult = comboMult * (isRush ? RUSH_MULTIPLIER : 1.0);
      servedPoints = Math.round(baseTotal * totalMult);
      group.score += servedPoints;
      recipeName = recipe.name;
      group.pendingDirtyPlates.push({ returnAt: now + DIRTY_RETURN_DELAY * 1000 });
      group.lastEvent = {
        id: `${now}-${Math.random().toString(36).slice(2, 6)}`,
        at: now,
        type: 'serve',
        x: station.col + 0.5,
        y: station.row + 0.5,
        points: servedPoints,
        combo: group.combo,
        comboMultiplier: comboMult,
        fever: isFever,
        timeBonus: orderExt,
        text: `+${servedPoints}점${orderExt > 0 ? ` · +${orderExt}초` : ''}`,
        color: isRush ? '#E87A24' : (isFever ? '#F59E0B' : '#3B9A62'),
      };
      if (group.orders.length === 0) {
        group.autoOrderAt = Math.min(group.autoOrderAt || Infinity, now + AUTO_ORDER_EMPTY_DELAY * 1000);
      }
      return group;
    });
    if (res.committed) {
      pendingStatsPatch.interactions += 1;
      pendingStatsPatch.served += 1;
      bumpLocalRoundStat('served', 1);
      flushMemberStats().catch(() => {});
      return { ok: true, points: servedPoints, recipeName };
    }
    return { ok: false };
  }

  async function runLeaderMaintenance() {
    if (leaderTickInFlight || !roomCode || !myGroupId || !roomMeta || roomMeta.status !== 'playing') return;
    const now = serverNow();
    const startAt = Number(roomMeta.startAt) || 0;
    if (now < startAt) return;

    const raw = roomGroups[myGroupId];
    if (!raw) return;

    const playersObj = state.players || {};
    const onlineIds = Object.keys(playersObj)
      .filter((uid) => playersObj[uid].online !== false)
      .sort();
    const myIdx = onlineIds.indexOf(localUid);
    const rawLastTickAt = Number(raw.lastTickAt) || 0;

    const IDLE_HEARTBEAT_MS = 1500;
    if (myIdx === 0) {
      actingLeaderUntil = 0;
    } else if (myIdx > 0) {
      if (now >= actingLeaderUntil) {
        const takeoverMs = 3600 + myIdx * 1400;
        if (!(rawLastTickAt > 0 && (now - rawLastTickAt) >= takeoverMs)) return;
      }
      actingLeaderUntil = now + 10000;
    } else {
      if (!playersObj[localUid] || !connected) return;
      if (now >= actingLeaderUntil && !(rawLastTickAt > 0 && (now - rawLastTickAt) >= 5000)) return;
      actingLeaderUntil = now + 10000;
    }

    const group = normalizeGroupForTx(raw);
    const dt = clamp((now - (group.lastTickAt || now)) / 1000, 0, 1.2);
    if (dt < 0.05) return;

    const endAt = Number(roomMeta.endAt) || 0;
    const effectiveEndAt = endAt > 0 ? endAt + (Number(group.groupTimeOffsetSec) || 0) * 1000 : 0;
    const elapsedSec = startAt > 0 ? Math.max(0, (now - startAt) / 1000) : 0;
    const isRush = effectiveEndAt > 0 && (effectiveEndAt - now) / 1000 <= RUSH_THRESHOLD;
    const diff = getDifficultySpec(elapsedSec, isRush);

    // Collect active stoves to advance via isolated per-station transactions
    // (prevents overwriting a player's pickup/drop or colliding with chopping/orders)
    const activeStoveKeys = [];
    for (const st of Object.values(group.stations)) {
      if (st.type === 'stove' && st.item && !st.onFire) {
        activeStoveKeys.push(st.key);
      }
    }

    const returnSt = Object.values(group.stations).find((s) => s.type === 'return');
    const hasMaturedDirty = group.pendingDirtyPlates.some((p) => now >= (Number(p?.returnAt) || 0));

    // Only run an `orders` transaction when an ACTUAL eventful change is due
    // (impatience stage cross, expiry, auto-order spawn, or legacy order missing syncedAt).
    let needsOrderTx = group.orders.length < MAX_ORDERS && now >= (group.autoOrderAt || 0);
    if (!needsOrderTx) {
      for (const order of group.orders) {
        if (!(Number(order.syncedAt) > 0)) {
          needsOrderTx = true;
          break;
        }
        const effLeft = order.timeLeft - getOrderElapsedSec(order, now, group.lastTickAt, startAt);
        const ratio = effLeft / Math.max(1, order.timeLimit);
        if (
          effLeft <= 0
          || (ratio <= 0.55 && ratio > 0.25 && (order.impatienceStage || 0) < 1)
          || (ratio <= 0.25 && ratio > 0 && (order.impatienceStage || 0) < 2)
        ) {
          needsOrderTx = true;
          break;
        }
      }
    }

    // Relax idle heartbeat to 1.5s when no stoves/returns/order events need attention
    if (activeStoveKeys.length === 0 && !hasMaturedDirty && !needsOrderTx) {
      if (rawLastTickAt > 0 && (now - rawLastTickAt) < IDLE_HEARTBEAT_MS) return;
    }

    leaderTickInFlight = true;
    try {
      let burntDelta = 0;
      let stoveEvent = null;

      // 1. Stoves: isolated per-station transactions (v4.9.7 preserved)
      if (activeStoveKeys.length > 0) {
        const stovePromises = activeStoveKeys.map(async (stKey) => {
          const baseSt = parsedBase.stations[stKey];
          if (!baseSt) return;
          let localStoveEvent = null;
          let didBurn = false;
          const txRes = await backend.runTransaction(`rooms/${roomCode}/groups/${myGroupId}/stations/${stKey}`, (rawSt) => {
            localStoveEvent = null;
            didBurn = false;
            if (!rawSt) return undefined;
            const st = normalizeStationData(baseSt, rawSt);
            if (st.type !== 'stove' || !st.item || st.onFire) return undefined;
            const stoveDt = st.lastWorkedAt > 0 && now > st.lastWorkedAt
              ? clamp((now - st.lastWorkedAt) / 1000, 0.05, 1.2)
              : dt;
            const rule = getCookResult(st.item);
            if (rule) {
              const dur = st.cookTime || state.settings.cookTime || rule.cookTime;
              st.cookProgress = clamp(st.cookProgress + stoveDt / dur, 0, 1);
              st.lastWorkedAt = now;
              if (st.cookProgress >= 1) {
                st.item = makeIngredient(st.item.id, rule.nextState);
                st.cookProgress = 0;
                st.burnProgress = 0;
                st.burntTimer = 0;
                st.extinguishProgress = 0;
                st.burnTime = (state.settings.burnGrace || rule.burnTime) * diff.burnGraceScale;
                localStoveEvent = { id: `${now}-ck-${stKey}`, at: now, type: 'cook_done', x: st.col + 0.5, y: st.row + 0.5, text: '조리 완성!', color: '#F2A93B' };
              }
              return st;
            }
            if (isCookedOnStove(st.item)) {
              const bDur = st.burnTime || (state.settings.burnGrace || 6.5) * diff.burnGraceScale;
              st.burnProgress = clamp(st.burnProgress + stoveDt / bDur, 0, 1);
              st.lastWorkedAt = now;
              if (st.burnProgress >= 1) {
                st.item = makeIngredient(st.item.id, 'burnt');
                st.burnProgress = 0;
                st.burntTimer = 0;
                st.onFire = false;
                st.extinguishProgress = 0;
                didBurn = true;
                localStoveEvent = { id: `${now}-bn-${stKey}`, at: now, type: 'burn', x: st.col + 0.5, y: st.row + 0.5, text: '탔어요!', color: '#C83E37' };
              }
              return st;
            }
            if (st.item.state === 'burnt' && !st.onFire) {
              st.burntTimer = (st.burntTimer || 0) + stoveDt;
              st.lastWorkedAt = now;
              if (st.burntTimer >= BURNT_FIRE_DELAY) {
                st.onFire = true;
                st.burntTimer = BURNT_FIRE_DELAY;
                st.extinguishProgress = 0;
                localStoveEvent = {
                  id: `${now}-fire-${stKey}`,
                  at: now,
                  type: 'fire_start',
                  x: st.col + 0.5,
                  y: st.row + 0.5,
                  text: '🔥 화재 발생!',
                  color: '#FF4D1F',
                };
              }
              return st;
            }
            return undefined;
          });
          if (txRes.committed) {
            if (didBurn) burntDelta += 1;
            if (localStoveEvent) stoveEvent = localStoveEvent;
          }
        });
        await Promise.all(stovePromises);
      }

      if (burntDelta > 0) {
        await backend.runTransaction(`rooms/${roomCode}/groups/${myGroupId}/burntCount`, (cur) => (Number(cur) || 0) + burntDelta);
      }

      // 2. Dirty plate returns: atomic sub-transactions (only when matured plates exist)
      if (hasMaturedDirty) {
        let returnedPlates = 0;
        const dirtyNow = serverNow();
        const dirtyTx = await backend.runTransaction(`rooms/${roomCode}/groups/${myGroupId}/pendingDirtyPlates`, (rawList) => {
          returnedPlates = 0;
          const list = normalizeList(rawList);
          const remaining = [];
          for (const item of list) {
            if (dirtyNow >= (Number(item?.returnAt) || 0)) {
              returnedPlates += 1;
            } else {
              remaining.push(item);
            }
          }
          if (returnedPlates === 0) return undefined;
          return remaining;
        });
        if (dirtyTx.committed && returnedPlates > 0 && returnSt) {
          await backend.runTransaction(
            `rooms/${roomCode}/groups/${myGroupId}/stations/${returnSt.key}/dirtyCount`,
            (cur) => (Number(cur) || 0) + returnedPlates,
          );
        }
      }

      // 3. Orders: atomic transaction ONLY on actual eventful changes
      let orderTxCommitted = false;
      let orderTxNow = 0;
      if (needsOrderTx) {
        let orderEvent = null;
        const txRes = await backend.runTransaction(`rooms/${roomCode}/groups/${myGroupId}`, (freshRaw) => {
          orderEvent = null;
          if (!freshRaw) return undefined;
          const g = normalizeGroupForTx(freshRaw);
          const txNow = serverNow();
          orderTxNow = txNow;
          const txEffEndAt = endAt > 0 ? endAt + (Number(g.groupTimeOffsetSec) || 0) * 1000 : 0;
          const txElapsedSec = startAt > 0 ? Math.max(0, (txNow - startAt) / 1000) : 0;
          const txIsRush = txEffEndAt > 0 && (txEffEndAt - txNow) / 1000 <= RUSH_THRESHOLD;
          const txDiff = getDifficultySpec(txElapsedSec, txIsRush);

          let txChanged = false;
          for (let i = g.orders.length - 1; i >= 0; i -= 1) {
            const order = g.orders[i];
            const hasSynced = Number(order.syncedAt) > 0;
            const effLeft = hasSynced
              ? order.timeLeft - getOrderElapsedSec(order, txNow, g.lastTickAt, startAt)
              : order.timeLeft - dt;
            const ratio = effLeft / Math.max(1, order.timeLimit);
            if (!hasSynced) {
              order.timeLeft = Number(Math.max(0.1, effLeft).toFixed(2));
              order.syncedAt = txNow;
              txChanged = true;
            }
            if (ratio <= 0.55 && ratio > 0.25 && (order.impatienceStage || 0) < 1) {
              order.impatienceStage = 1;
              order.timeLeft = Number(Math.max(0.1, effLeft).toFixed(2));
              order.syncedAt = txNow;
              orderEvent = { id: `${txNow}-imp1-${order.uid}`, at: txNow, type: 'customer_impatient', level: 1 };
              txChanged = true;
            } else if (ratio <= 0.25 && ratio > 0 && (order.impatienceStage || 0) < 2) {
              order.impatienceStage = 2;
              order.timeLeft = Number(Math.max(0.1, effLeft).toFixed(2));
              order.syncedAt = txNow;
              orderEvent = { id: `${txNow}-imp2-${order.uid}`, at: txNow, type: 'customer_impatient', level: 2 };
              txChanged = true;
            }
            if (effLeft <= 0) {
              g.orders.splice(i, 1);
              g.expiredCount += 1;
              g.combo = 0;
              g.score = Math.max(0, g.score - txDiff.expireScorePenalty);
              txChanged = true;
              for (const rem of g.orders) {
                const remEff = Number(rem.syncedAt) > 0
                  ? rem.timeLeft - getOrderElapsedSec(rem, txNow, g.lastTickAt, startAt)
                  : rem.timeLeft - dt;
                rem.timeLeft = Number(Math.max(1, remEff - 5).toFixed(2));
                rem.syncedAt = txNow;
              }
              orderEvent = { id: `${txNow}-exp-${order.uid}`, at: txNow, type: 'expire', text: `-${txDiff.expireScorePenalty}점` };
              if (g.orders.length === 0) {
                g.autoOrderAt = Math.min(g.autoOrderAt || Infinity, txNow + AUTO_ORDER_EMPTY_DELAY * 1000);
              }
            }
          }

          if (g.orders.length < MAX_ORDERS && txNow >= (g.autoOrderAt || 0)) {
            const recipe = pickRandomRecipe(g.orders, g.orders.length === 0 && g.servedCount === 0);
            const preset = DIFFICULTY_PRESETS[state.settings.difficultyPreset];
            const usedCustomerIds = g.orders.map((o) => o.customer?.id).filter(Boolean);
            g.orders.push(createOrder(recipe, g.nextOrderUid, {
              orderTimeScale: (preset?.orderTimeScale || 1.0) * txDiff.orderTimeScale,
              usedCustomerIds,
              syncedAt: txNow,
            }));
            g.nextOrderUid += 1;
            g.autoOrderAt = txNow + txDiff.autoOrderInterval * 1000;
            txChanged = true;
          }

          if (!txChanged) return undefined;
          g.lastTickAt = txNow;
          if (orderEvent || stoveEvent) {
            g.lastEvent = orderEvent || stoveEvent;
          }
          return g;
        });
        orderTxCommitted = Boolean(txRes.committed);
        if (orderTxCommitted) {
          lastLeaderTickWrittenAt = orderTxNow;
        }
      }

      // 4. Normal tick heartbeat: lightweight `lastTickAt` (+ stove event) update ONLY
      if (!orderTxCommitted) {
        const hbNow = serverNow();
        const heartbeat = { lastTickAt: hbNow };
        if (stoveEvent) {
          heartbeat.lastEvent = stoveEvent;
        }
        lastLeaderTickWrittenAt = hbNow;
        await backend.update(`rooms/${roomCode}/groups/${myGroupId}`, heartbeat);
      }
    } finally {
      leaderTickInFlight = false;
    }
  }

  function pickQuizFromRoom() {
    const qSet = roomQuizSet || getActiveQuizSet();
    const q = drawQuiz(state.usedQuizIds, qSet);
    if (q?.id) {
      state.usedQuizIds.push(q.id);
      if (state.usedQuizIds.length >= 40) state.usedQuizIds = [q.id];
    }
    return q;
  }

  async function handleInteractPressCloud() {
    if (interactInFlight || holdWorkInFlight || !roomCode || !myGroupId || state.phase !== 'playing' || state.paused || state.activeQuiz) return;
    if (serverNow() < (Number(roomMeta?.startAt) || 0)) return;
    const player = state.players[localUid];
    if (!player || isStunned(player)) return;

    const targetKey = findTargetStationKey(state, player);
    player.targetStationKey = targetKey;
    const nearestFloor = findNearestFloorItem(state, player);
    if (!targetKey && !nearestFloor) return;

    // Gate serve bell behind quiz locally before atomic serve transaction
    const localStation = state.stations[targetKey];
    if (
      localStation?.type === 'serving'
      && (state.settings.quizTrigger === 'serve' || state.settings.quizTrigger === 'both')
      && player.heldItem?.kind === 'plate'
      && !player.heldItem.dirty
    ) {
      const recipe = matchPlateToRecipe(player.heldItem.contents);
      let matchOrder = null;
      if (recipe) {
        let lowest = Infinity;
        for (const o of state.orders) {
          if (o.recipeId === recipe.id && o.timeLeft < lowest) {
            lowest = o.timeLeft;
            matchOrder = o;
          }
        }
      }
      if (recipe && matchOrder) {
        const quiz = pickQuizFromRoom();
        if (!quiz) return;
        player.moveX = 0;
        player.moveY = 0;
        player.moving = false;
        player.holdingInteract = false;
        player.dashTimer = 0;
        flushStoppedPos();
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
            actorId: localUid,
            stationKey: targetKey,
            orderUid: matchOrder.uid,
            recipeId: recipe.id,
          },
        };
        notify();
        return;
      }
    }

    let lastOutcome = null;
    interactInFlight = true;
    let txRes = { committed: false, value: null };
    try {
      txRes = await backend.runTransaction(`rooms/${roomCode}/groups/${myGroupId}`, (raw) => {
      lastOutcome = null;
      if (!raw) return undefined;
      const group = normalizeGroupForTx(raw);
      if (group.players[localUid]) {
        group.players[localUid].x = Number(player.x.toFixed(3));
        group.players[localUid].y = Number(player.y.toFixed(3));
        group.players[localUid].facingX = Number(player.facingX.toFixed(2));
        group.players[localUid].facingY = Number(player.facingY.toFixed(2));
      }
      const out = applyGroupInteraction(
        group,
        localUid,
        targetKey,
        serverNow(),
        state.settings,
        false,
      );
      lastOutcome = out;
      if (!out.changed) return undefined;
      return group;
      });
    } catch (err) {
      reportSyncError('interact', err);
    } finally {
      interactInFlight = false;
    }

    if (txRes.committed && lastOutcome?.stat) {
      pendingStatsPatch.interactions += lastOutcome.stat.interactions || 0;
      pendingStatsPatch.served += lastOutcome.stat.served || 0;
      pendingStatsPatch.washed += lastOutcome.stat.washed || 0;
      pendingStatsPatch.chopped += lastOutcome.stat.chopped || 0;
      if (lastOutcome.stat.served) bumpLocalRoundStat('served', lastOutcome.stat.served);
      if (lastOutcome.stat.washed) bumpLocalRoundStat('washed', lastOutcome.stat.washed);
      if (lastOutcome.stat.chopped) bumpLocalRoundStat('chopped', lastOutcome.stat.chopped);
    } else if (!txRes.committed && lastOutcome?.wrongServe && localStation) {
      emit({ type: 'wrong_serve', x: localStation.col + 0.5, y: localStation.row + 0.5, comboBroken: false });
    }
    if (lastOutcome?.toast) {
      showToast(lastOutcome.toast.text, lastOutcome.toast.tone, 2.0);
    }
  }

  async function handleHoldWorkPulse(dt) {
    if (holdWorkInFlight || interactInFlight || !roomCode || !myGroupId || state.phase !== 'playing' || state.paused || state.activeQuiz) return;
    const player = state.players[localUid];
    if (!player || isStunned(player) || !player.holdingInteract || !player.targetStationKey) return;
    const targetKey = player.targetStationKey;
    const st = state.stations[targetKey];
    const baseSt = parsedBase.stations[targetKey];
    if (!st || !baseSt) return;
    const canExtinguish = Boolean(player.heldItem?.kind === 'extinguisher' && st.type === 'stove' && st.onFire);
    if (!canExtinguish && player.heldItem) return;
    const canChop = st.type === 'chopping' && st.item && getChopResult(st.item);
    const canMix = st.type === 'mixer' && st.item && getMixResult(st.item);
    const canWash = st.type === 'sink' && st.dirtyCount > 0;
    if (!canChop && !canMix && !canWash && !canExtinguish) return;

    holdWorkInFlight = true;
    let didWash = false;
    let didChop = false;
    let workEvent = null;
    let txRes = { committed: false, value: null };
    try {
      // Isolated per-station transaction: NEVER collides with leader order ticks or other stations!
      txRes = await backend.runTransaction(`rooms/${roomCode}/groups/${myGroupId}/stations/${targetKey}`, (rawSt) => {
        didWash = false;
        didChop = false;
        workEvent = null;
        if (!rawSt) return undefined;
        const gSt = normalizeStationData(baseSt, rawSt);
        const now = serverNow();
        if (canExtinguish && gSt.type === 'stove' && gSt.onFire) {
          if (state.players[localUid]?.heldItem?.kind !== 'extinguisher') return undefined;
          gSt.extinguishProgress = clamp((gSt.extinguishProgress || 0) + dt / EXTINGUISH_DURATION, 0, 1);
          gSt.lastWorkedAt = now;
          if (gSt.extinguishProgress >= 1) {
            gSt.onFire = false;
            gSt.extinguishProgress = 0;
            gSt.burntTimer = 0;
            gSt.burnProgress = 0;
            gSt.cookProgress = 0;
            gSt.cookTime = 0;
            gSt.burnTime = 0;
            gSt.item = null;
            workEvent = {
              id: `${now}-ext-${gSt.key}`,
              at: now,
              type: 'fire_extinguished',
              x: gSt.col + 0.5,
              y: gSt.row + 0.5,
              text: '🔥 불 껐다!',
              color: '#2E9FD6',
            };
          } else {
            const { x: fx, y: fy } = getSafeActorCoords(player);
            workEvent = {
              id: `${now}-spr-${gSt.key}`,
              at: now,
              type: 'extinguish_spray',
              x: gSt.col + 0.5,
              y: gSt.row + 0.5,
              fromX: fx,
              fromY: fy,
            };
          }
          return gSt;
        }
        if (canChop && getChopResult(gSt.item)) {
          const rate = 1 / (state.settings.chopTaps * 0.34);
          gSt.progress = clamp(gSt.progress + dt * rate, 0, 1);
          gSt.lastWorkedAt = now;
          if (gSt.progress >= 1) {
            gSt.item = makeIngredient(gSt.item.id, getChopResult(gSt.item).nextState);
            gSt.progress = 0;
            didChop = true;
            workEvent = { id: `${now}-chd`, at: now, type: 'chop_done', x: gSt.col + 0.5, y: gSt.row + 0.5, text: '손질 완성!', color: '#4CA95F' };
          }
          return gSt;
        }
        if (canMix && getMixResult(gSt.item)) {
          gSt.progress = clamp(gSt.progress + dt * MIX_HOLD_RATE, 0, 1);
          gSt.lastWorkedAt = now;
          if (gSt.progress >= 1) {
            gSt.item = makeIngredient(gSt.item.id, getMixResult(gSt.item).nextState);
            gSt.progress = 0;
            workEvent = { id: `${now}-mxd`, at: now, type: 'mix_done', x: gSt.col + 0.5, y: gSt.row + 0.5, text: '믹서 완성!', color: '#D9436D' };
          }
          return gSt;
        }
        if (canWash && gSt.dirtyCount > 0) {
          gSt.washProgress = clamp(gSt.washProgress + dt * WASH_HOLD_RATE, 0, 1);
          gSt.lastWorkedAt = now;
          if (gSt.washProgress >= 1) {
            gSt.dirtyCount -= 1;
            gSt.washProgress = 0;
            didWash = true;
            workEvent = { id: `${now}-wsd`, at: now, type: 'wash_done', x: gSt.col + 0.5, y: gSt.row + 0.5, text: '깨끗한 접시 +1', color: '#3A97D4' };
          }
          return gSt;
        }
        return undefined;
      });

      if (txRes.committed) {
        if (didWash) {
          const plateSt = Object.values(state.stations).find((s) => s.type === 'plates');
          let plateOk = true;
          if (plateSt) {
            plateOk = false;
            for (let attempt = 0; attempt < 2; attempt += 1) {
              try {
                const pTx = await backend.runTransaction(
                  `rooms/${roomCode}/groups/${myGroupId}/stations/${plateSt.key}/plateCount`,
                  (cur) => (Number(cur) || 0) + 1,
                );
                if (pTx?.committed) {
                  plateOk = true;
                  break;
                }
              } catch {
                // Retry once before restoring sink dirtyCount
              }
            }
          }
          if (!plateOk) {
            didWash = false;
            await backend.runTransaction(
              `rooms/${roomCode}/groups/${myGroupId}/stations/${targetKey}/dirtyCount`,
              (cur) => (Number(cur) || 0) + 1,
            ).catch(() => {});
          } else {
            await backend.runTransaction(
              `rooms/${roomCode}/groups/${myGroupId}/washedCount`,
              (cur) => (Number(cur) || 0) + 1,
            ).catch(() => {});
            if (workEvent) {
              await backend.update(`rooms/${roomCode}/groups/${myGroupId}`, { lastEvent: workEvent });
            }
          }
        } else if (workEvent) {
          await backend.update(`rooms/${roomCode}/groups/${myGroupId}`, { lastEvent: workEvent });
        }
      }
    } catch (err) {
      reportSyncError('hold', err);
    } finally {
      holdWorkInFlight = false;
    }

    if (txRes.committed && didChop) {
      pendingStatsPatch.chopped += 1;
      bumpLocalRoundStat('chopped', 1);
    }
    if (txRes.committed && didWash) {
      pendingStatsPatch.washed += 1;
      bumpLocalRoundStat('washed', 1);
    }
  }

  async function commitThrowItemCloud() {
    if (throwInFlight || interactInFlight) return;
    if (!roomCode || !myGroupId || state.phase !== 'playing' || state.paused || state.activeQuiz) return;
    const now = serverNow();
    if (now < (Number(roomMeta?.startAt) || 0)) return;
    const me = state.players[localUid];
    if (!me || isStunned(me, now)) return;
    if (!me.heldItem) return;
    if (!canThrowItem(me.heldItem)) {
      showToast('생재료나 손질된 재료만 던질 수 있어요!', 'warn', 1.8);
      emit({ type: 'hint', x: me.x, y: me.y });
      return;
    }

    throwInFlight = true;
    try {
      const txRes = await backend.runTransaction(`rooms/${roomCode}/groups/${myGroupId}`, (raw) => {
        if (!raw) return undefined;
        const group = normalizeGroupForTx(raw);
        const player = group.players[localUid];
        if (!player || isStunned(player, now) || !canThrowItem(player.heldItem)) return undefined;

        // Sync latest local position & facing so the throw aims exactly where the chef looks
        player.x = Number(me.x.toFixed(3));
        player.y = Number(me.y.toFixed(3));
        player.facingX = Number(me.facingX.toFixed(2));
        player.facingY = Number(me.facingY.toFixed(2));
        player.updatedAt = now;

        // Use live teammate positions from the isolated `pos` channel for accurate pass catching
        const txPlayers = {};
        for (const [uid, gp] of Object.entries(group.players)) {
          if (uid === localUid) {
            txPlayers[uid] = gp;
          } else {
            const livePl = state.players?.[uid];
            const cached = remotePosCache[uid];
            const useLive = livePl?.hasLivePos && Number.isFinite(livePl.x) && Number.isFinite(livePl.y);
            const lx = useLive ? livePl.x : (cached && Number.isFinite(cached.x) ? cached.x : gp.x);
            const ly = useLive ? livePl.y : (cached && Number.isFinite(cached.y) ? cached.y : gp.y);
            txPlayers[uid] = { ...gp, x: lx, y: ly };
          }
        }

        const traj = resolveThrowTrajectory(
          { width: parsedBase.width, height: parsedBase.height, grid: parsedBase.grid, stations: group.stations, players: txPlayers },
          localUid,
          player,
          now,
        );
        const thrownItem = player.heldItem;
        player.heldItem = null;

        let actualLandingType = 'floor';
        let actualToX = Number((typeof traj.safeX === 'number' ? traj.safeX : traj.toX).toFixed(3));
        let actualToY = Number((typeof traj.safeY === 'number' ? traj.safeY : traj.toY).toFixed(3));
        let actualTargetPlayerId = null;
        let actualTargetStationKey = null;

        if (traj.landingType === 'catch' && group.players[traj.targetPlayerId] && !group.players[traj.targetPlayerId].heldItem) {
          group.players[traj.targetPlayerId].heldItem = thrownItem;
          actualLandingType = 'catch';
          actualToX = Number(traj.toX.toFixed(3));
          actualToY = Number(traj.toY.toFixed(3));
          actualTargetPlayerId = traj.targetPlayerId;
        } else if (traj.landingType === 'station' && group.stations[traj.targetStationKey] && !group.stations[traj.targetStationKey].item) {
          group.stations[traj.targetStationKey].item = thrownItem;
          group.stations[traj.targetStationKey].progress = 0;
          actualLandingType = 'station';
          actualToX = Number(traj.toX.toFixed(3));
          actualToY = Number(traj.toY.toFixed(3));
          actualTargetStationKey = traj.targetStationKey;
        } else {
          if (!Array.isArray(group.floorItems)) group.floorItems = [];
          group.floorItems.push({
            id: `fi-${now}-${Math.random().toString(36).slice(2, 6)}`,
            x: actualToX,
            y: actualToY,
            item: thrownItem,
            createdAt: now,
          });
          if (group.floorItems.length > MAX_FLOOR_ITEMS) {
            group.floorItems.splice(0, group.floorItems.length - MAX_FLOOR_ITEMS);
          }
        }

        group.lastEvent = {
          id: `${now}-throw-${localUid.slice(0, 4)}-${Math.random().toString(36).slice(2, 5)}`,
          at: now,
          type: 'throw',
          x: Number(traj.fromX.toFixed(2)),
          y: Number(traj.fromY.toFixed(2)),
          item: thrownItem,
          fromX: Number(traj.fromX.toFixed(3)),
          fromY: Number(traj.fromY.toFixed(3)),
          toX: actualToX,
          toY: actualToY,
          duration: traj.duration,
          arcHeight: traj.arcHeight,
          landingType: actualLandingType,
          targetPlayerId: actualTargetPlayerId,
          targetStationKey: actualTargetStationKey,
        };
        return group;
      });

      if (txRes.committed) {
        pendingStatsPatch.interactions += 1;
      }
    } finally {
      throwInFlight = false;
    }
  }

  function dispatch(action) {
    if (!action || !action.type) return;
    const payload = action.payload || {};

    switch (action.type) {
      case 'SET_PLAYER_INPUT': {
        const pl = state.players[localUid];
        if (!pl) break;
        const mx = Number.isFinite(payload.moveX) ? payload.moveX : 0;
        const my = Number.isFinite(payload.moveY) ? payload.moveY : 0;
        if ((mx !== 0 || my !== 0) && (state.phase !== 'playing' || state.paused || state.activeQuiz)) {
          pl.moveX = 0;
          pl.moveY = 0;
          break;
        }
        const mag = Math.hypot(mx, my);
        pl.moveX = mag > 1 ? mx / mag : mx;
        pl.moveY = mag > 1 ? my / mag : my;
        break;
      }

      case 'INTERACT_PRESS': {
        handleInteractPressCloud().catch(() => {});
        break;
      }

      case 'INTERACT_HOLD': {
        const pl = state.players[localUid];
        if (!pl) break;
        if (payload.active && (state.phase !== 'playing' || state.paused || state.activeQuiz)) {
          pl.holdingInteract = false;
          pl.workingStationKey = null;
          break;
        }
        pl.holdingInteract = Boolean(payload.active);
        if (!pl.holdingInteract) pl.workingStationKey = null;
        break;
      }

      case 'DASH': {
        const pl = state.players[localUid];
        if (!pl || state.phase !== 'playing' || state.paused || state.activeQuiz) break;
        if (serverNow() < (Number(roomMeta?.startAt) || 0)) break;
        if (isStunned(pl)) break;
        if ((pl.dashCooldown || 0) > 0 || (pl.dashTimer || 0) > 0) {
          emit({ type: 'dash_cd' });
          break;
        }
        const mvMag = Math.hypot(pl.moveX, pl.moveY);
        let dx = pl.facingX;
        let dy = pl.facingY;
        if (mvMag > 0.05) {
          dx = pl.moveX / mvMag;
          dy = pl.moveY / mvMag;
          pl.facingX = dx;
          pl.facingY = dy;
        } else {
          const fMag = Math.hypot(dx, dy);
          if (fMag > 0.01) { dx /= fMag; dy /= fMag; } else { dx = 0; dy = -1; }
        }
        pl.dashDirX = dx;
        pl.dashDirY = dy;
        pl.dashTimer = DASH_DURATION;
        pl.dashCooldown = DASH_COOLDOWN;
        pendingStatsPatch.dashed += 1;
        bumpLocalRoundStat('dashed', 1);
        emit({ type: 'dash', x: pl.x, y: pl.y, dx, dy });
        notify();
        break;
      }

      case 'OPEN_TIME_QUIZ': {
        if (state.phase !== 'playing' || state.paused || state.activeQuiz) break;
        if (serverNow() < (Number(roomMeta?.startAt) || 0)) break;
        if ((state.timeQuizUsed || 0) >= TIME_QUIZ_MAX_USES) {
          showToast('시간 연장 퀴즈는 한 판당 최대 3회까지 사용할 수 있어요!', 'warn', 2.0);
          emit({ type: 'hint' });
          notify();
          break;
        }
        if ((state.timeQuizCooldown || 0) > 0) {
          const totalCd = Math.ceil(state.timeQuizCooldown);
          const m = Math.floor(totalCd / 60);
          const ss = String(totalCd % 60).padStart(2, '0');
          showToast(`시간 연장 퀴즈 쿨타임 중 (${m}:${ss})`, 'warn', 1.8);
          emit({ type: 'hint' });
          notify();
          break;
        }
        const quiz = pickQuizFromRoom();
        if (!quiz) break;
        const pl = state.players[localUid];
        if (pl) {
          pl.moveX = 0;
          pl.moveY = 0;
          pl.moving = false;
          pl.holdingInteract = false;
          pl.dashTimer = 0;
          flushStoppedPos();
        }
        state.activeQuiz = {
          mode: 'time',
          quiz,
          attempts: 0,
          wrongIndices: [],
          solved: false,
          failed: false,
          firstTryCorrect: false,
          feedbackMessage: '',
          spawnedOrderName: '',
          servedSummary: '',
          earnedBonusScore: 0,
          earnedTimeBonus: 0,
          grantedSpeedBuff: false,
          pendingServe: null,
        };
        notify();
        break;
      }

      case 'OPEN_ORDER_QUIZ': {
        if (state.phase !== 'playing' || state.paused || state.activeQuiz) break;
        if (serverNow() < (Number(roomMeta?.startAt) || 0)) break;
        if (state.orders.length >= MAX_ORDERS) {
          showToast('주문 카드가 이미 최대(3개)예요! 먼저 서빙해 주세요.', 'warn', 2.0);
          break;
        }
        if (state.settings.quizTrigger === 'serve') {
          commitGroupOrder().catch(() => {});
          break;
        }
        const quiz = pickQuizFromRoom();
        if (!quiz) break;
        const pl = state.players[localUid];
        if (pl) {
          pl.moveX = 0;
          pl.moveY = 0;
          pl.moving = false;
          pl.holdingInteract = false;
          pl.dashTimer = 0;
          flushStoppedPos();
        }
        state.activeQuiz = {
          mode: 'order',
          quiz,
          attempts: 0,
          wrongIndices: [],
          solved: false,
          failed: false,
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
        const idx = Number(payload.choiceIndex);
        if (!Number.isInteger(idx) || idx < 0 || idx > 3 || aq.wrongIndices.includes(idx)) break;

        // Time-extension quiz: single attempt, instant judgment synced strictly via groups/$groupId
        if (aq.mode === 'time') {
          const isCorrect = idx === aq.quiz.answerIndex;
          const pl = state.players[localUid];
          aq.solved = true;
          aq.failed = !isCorrect;
          aq.firstTryCorrect = isCorrect;
          if (!isCorrect) {
            aq.attempts = 1;
            aq.wrongIndices.push(idx);
          }
          state.timeQuizCooldown = TIME_QUIZ_COOLDOWN;
          state.timeQuizUsed = Math.min(TIME_QUIZ_MAX_USES, (Number(state.timeQuizUsed) || 0) + 1);
          state.quizStats.asked += 1;

          if (isCorrect) {
            state.quizStats.correct += 1;
            state.quizStats.firstTryCorrect += 1;
            bumpLocalRoundStat('quizCorrect', 1);
            recordQuizStat({ asked: 1, correct: 1, firstTry: 1 }).catch(() => {});
            if (pl) {
              pl.speedBuffTimer = QUIZ_SPEED_BUFF_DURATION;
              aq.grantedSpeedBuff = true;
            }
            timeDeltaSeq += 1;
            state.timeDeltaFx = { delta: TIME_QUIZ_BONUS_SEC, seq: timeDeltaSeq };
            aq.earnedTimeBonus = TIME_QUIZ_BONUS_SEC;
            aq.feedbackMessage = `정답! 모둠 시간 & 주문 +${TIME_QUIZ_BONUS_SEC}초 · 스피드 업 ${QUIZ_SPEED_BUFF_DURATION}초!`;
            emit({
              type: 'time_bonus',
              delta: TIME_QUIZ_BONUS_SEC,
              x: pl?.x,
              y: pl?.y,
              text: `+${TIME_QUIZ_BONUS_SEC}초!`,
              color: '#1F8A4D',
            });
            emit({ type: 'quiz_ok', firstTry: true });
          } else {
            state.quizStats.wrongAttempts += 1;
            recordQuizStat({ asked: 1, wrong: 1 }).catch(() => {});
            timeDeltaSeq += 1;
            state.timeDeltaFx = { delta: -TIME_QUIZ_PENALTY_SEC, seq: timeDeltaSeq };
            aq.earnedTimeBonus = -TIME_QUIZ_PENALTY_SEC;
            aq.feedbackMessage = `아쉬워요! 모둠 시간 -${TIME_QUIZ_PENALTY_SEC}초 패널티 (최소 ${TIME_QUIZ_MIN_REMAINING}초 유지)`;
            emit({
              type: 'time_penalty',
              delta: -TIME_QUIZ_PENALTY_SEC,
              x: pl?.x,
              y: pl?.y,
              text: `-${TIME_QUIZ_PENALTY_SEC}초`,
              color: '#E03131',
            });
          }

          commitGroupTimeQuizResult(isCorrect).then((res) => {
            if (!res.ok && res.limitReached && state.activeQuiz) {
              state.activeQuiz.feedbackMessage = '다른 모둠원이 마지막 시간 연장 기회를 먼저 사용했어요.';
              state.activeQuiz.grantedSpeedBuff = false;
              if (pl) pl.speedBuffTimer = 0;
              notify();
            }
          }).catch(() => {});
          notify();
          break;
        }

        if (idx !== aq.quiz.answerIndex) {
          aq.attempts += 1;
          aq.wrongIndices.push(idx);
          state.quizStats.wrongAttempts += 1;
          aq.feedbackMessage = '아쉬워요! 다른 보기를 골라 다시 도전해 보세요.';
          recordQuizStat({ wrong: 1 }).catch(() => {});
          emit({ type: 'quiz_fail', text: '다시 도전!' });
          notify();
          break;
        }

        aq.solved = true;
        aq.firstTryCorrect = aq.attempts === 0;
        state.quizStats.asked += 1;
        state.quizStats.correct += 1;
        bumpLocalRoundStat('quizCorrect', 1);
        recordQuizStat({ asked: 1, correct: 1, firstTry: aq.firstTryCorrect ? 1 : 0 }).catch(() => {});

        const pl = state.players[localUid];
        if (aq.firstTryCorrect) {
          state.quizStats.firstTryCorrect += 1;
          aq.earnedBonusScore = QUIZ_BONUS_SCORE;
          if (pl) {
            pl.speedBuffTimer = QUIZ_SPEED_BUFF_DURATION;
            aq.grantedSpeedBuff = true;
          }
        }

        if (aq.mode === 'order') {
          commitGroupOrder({
            directBonusScore: aq.firstTryCorrect ? QUIZ_BONUS_SCORE : 0,
            bonusTime: aq.firstTryCorrect ? QUIZ_BONUS_TIME : 0,
            isQuizBonus: aq.firstTryCorrect,
          }).then((order) => {
            if (state.activeQuiz && order) {
              state.activeQuiz.spawnedOrderName = order.name;
              notify();
            }
          }).catch(() => {});
          aq.feedbackMessage = aq.firstTryCorrect
            ? `첫 시도 정답! +${QUIZ_BONUS_SCORE}점 · 스피드 업 ${QUIZ_SPEED_BUFF_DURATION}초!`
            : '정답이에요!';
        } else if (aq.mode === 'serve' && aq.pendingServe) {
          commitGroupServeWithQuiz(aq.pendingServe, aq.firstTryCorrect ? QUIZ_BONUS_SCORE : 0).then((res) => {
            if (state.activeQuiz) {
              if (res.ok) {
                state.activeQuiz.servedSummary = `${res.recipeName} 서빙 완료! +${res.points}점`;
              } else {
                state.activeQuiz.servedSummary = '다른 모둠원이 이미 해당 주문을 서빙했어요.';
                state.activeQuiz.feedbackMessage = '정답이지만 다른 모둠원이 이미 해당 주문을 서빙했어요.';
              }
              notify();
            }
          }).catch(() => {});
          aq.feedbackMessage = aq.firstTryCorrect
            ? `첫 시도 정답! 보너스 +${QUIZ_BONUS_SCORE}점 & 스피드 업!`
            : '정답이에요! 서빙이 완료되었습니다.';
        }

        emit({ type: 'quiz_ok', firstTry: aq.firstTryCorrect });
        notify();
        break;
      }

      case 'CLOSE_QUIZ': {
        if (!state.activeQuiz) break;
        state.activeQuiz = null;
        notify();
        break;
      }

      case 'UPDATE_SETTINGS': {
        const devicePatch = {};
        if (typeof payload.soundEnabled === 'boolean') devicePatch.soundEnabled = payload.soundEnabled;
        if (typeof payload.bgmEnabled === 'boolean') devicePatch.bgmEnabled = payload.bgmEnabled;
        if (payload.bgmVolume !== undefined && Number.isFinite(Number(payload.bgmVolume))) {
          devicePatch.bgmVolume = clamp(Number(payload.bgmVolume), 0, 1);
        }
        if (typeof payload.showLabels === 'boolean') devicePatch.showLabels = payload.showLabels;
        if (['auto', 'always', 'hidden'].includes(payload.touchMode)) devicePatch.touchMode = payload.touchMode;
        if (['3d', '2d'].includes(payload.renderMode)) devicePatch.renderMode = payload.renderMode;
        if (['auto', 'low', 'high'].includes(payload.renderQuality)) devicePatch.renderQuality = payload.renderQuality;
        const next = sanitizeSettings({ ...state.settings, ...devicePatch });
        settings = next;
        state.settings = { ...next };
        const stored = sanitizeSettings(safeReadStorage(SETTINGS_KEY, {}));
        const mergedDevicePrefs = sanitizeSettings({
          ...stored,
          soundEnabled: next.soundEnabled,
          bgmEnabled: next.bgmEnabled,
          bgmVolume: next.bgmVolume,
          showLabels: next.showLabels,
          touchMode: next.touchMode,
          renderMode: next.renderMode,
          renderQuality: next.renderQuality,
        });
        safeWriteStorage(SETTINGS_KEY, mergedDevicePrefs);
        notify();
        break;
      }

      case 'SET_ACTIVE_UNITS': {
        state.activeUnitIds = sanitizeUnitIds(payload.unitIds);
        saveActiveUnitIds(state.activeUnitIds);
        notify();
        break;
      }

      case 'PAUSE_GAME':
      case 'RESUME_GAME': {
        // Classroom games run on shared clock; modal opens locally without freezing teammates
        notify();
        break;
      }

      case 'THROW_ITEM': {
        commitThrowItemCloud().catch(() => {});
        break;
      }

      case 'RETURN_TO_TITLE': {
        leaveRoom().catch(() => {});
        break;
      }

      default:
        break;
    }
  }

  function tick(rawDt) {
    const dt = clamp(Number(rawDt) || 0, 0, 0.05);
    if (dt <= 0 || !roomMeta) return;

    if (roomMeta.status === 'playing') {
      const now = serverNow();
      const startAt = Number(roomMeta.startAt) || 0;
      const endAt = Number(roomMeta.endAt) || 0;
      if (state.timeQuizCooldown > 0) {
        const prevCd = Math.ceil(state.timeQuizCooldown);
        state.timeQuizCooldown = Math.max(0, state.timeQuizCooldown - dt);
        if (Math.ceil(state.timeQuizCooldown) !== prevCd) notify();
      }
      if (endAt > 0) {
        const effectiveEndAt = endAt + (Number(state.groupTimeOffsetSec) || 0) * 1000;
        const nextLeft = Math.max(0, (effectiveEndAt - Math.max(now, startAt)) / 1000);
        if (Math.ceil(nextLeft) !== Math.ceil(state.timeLeft)) {
          state.timeLeft = nextLeft;
          notify();
        } else {
          state.timeLeft = nextLeft;
        }
        const elapsedSec = startAt > 0 ? Math.max(0, (now - startAt) / 1000) : 0;
        if (nextLeft > RUSH_THRESHOLD) {
          state.isRushTime = false;
          lastRushEmitted = false;
        }
        const diff = getDifficultySpec(elapsedSec, state.timeLeft <= RUSH_THRESHOLD && state.timeLeft > 0);
        if (diff.level > (state.difficultyLevel || 1)) {
          state.difficultyLevel = diff.level;
          state.difficultyLabel = diff.label;
          showToast(`🔥 난이도 ${diff.label}!`, 'warn', 2.4);
          emit({ type: 'difficulty_up', level: diff.level });
          notify();
        }
        if (!lastRushEmitted && state.timeLeft <= RUSH_THRESHOLD && state.timeLeft > 0) {
          lastRushEmitted = true;
          state.isRushTime = true;
          state.rushBannerTimer = 3.2;
          emit({ type: 'rush' });
          notify();
        }
        if (state.rushBannerTimer > 0) {
          state.rushBannerTimer = Math.max(0, state.rushBannerTimer - dt);
          if (state.rushBannerTimer === 0) notify();
        }
        if (now >= effectiveEndAt && state.phase === 'playing') {
          clearCatchTimers();
          dashCollisionInFlight = false;
          throwInFlight = false;
          leaderTickInFlight = false;
          holdWorkInFlight = false;
          interactInFlight = false;
          pendingRoundSpawnSnap = false;
          actingLeaderUntil = 0;
          lastLeaderTickWrittenAt = 0;
          localHoldFxAccum = 0;
          state.isRushTime = false;
          state.isFever = false;
          state.rushBannerTimer = 0;
          state.phase = 'gameover';
          state.activeQuiz = null;
          const me = state.players[localUid];
          if (me) {
            me.moveX = 0;
            me.moveY = 0;
            me.moving = false;
            me.holdingInteract = false;
            me.dashTimer = 0;
            me.stunTimer = 0;
            me.stunUntil = 0;
            me.stunImmuneUntil = 0;
            me.knockbackSeq = 0;
            me.workingStationKey = null;
          }
          flushMemberStats().catch(() => {});
          if (isSquadHost() && roomMeta.status === 'playing' && autoEndSentStartAt !== Number(roomMeta.startAt)) {
            autoEndSentStartAt = Number(roomMeta.startAt) || 0;
            endRoomGame().catch(() => {});
          }
          lastGameOverEmitted = true;
          emit({ type: 'gameover', score: state.score });
          notify();
          notifyRoom();
        }
      }
    }

    if (role !== 'student' || state.phase !== 'playing') return;
    const now = serverNow();
    const inCountdown = now < (Number(roomMeta.startAt) || 0);

    // Update remaining stun duration for local and remote chefs
    for (const [uid, pl] of Object.entries(state.players)) {
      const nextStun = (pl.stunUntil || 0) > now ? (pl.stunUntil - now) / 1000 : 0;
      if (uid === localUid) {
        const prevTenths = Math.ceil((pl.stunTimer || 0) * 10);
        const nextTenths = Math.ceil(nextStun * 10);
        pl.stunTimer = nextStun;
        if (nextTenths !== prevTenths || (prevTenths > 0 && nextStun === 0)) {
          notify();
        }
      } else {
        pl.stunTimer = nextStun;
      }
    }

    // Move local chef smoothly at 60Hz (with dash burst, cooldown & stun handling)
    const me = state.players[localUid];
    if (me && !inCountdown && !state.activeQuiz) {
      const prevMeX = me.x;
      const prevMeY = me.y;
      if (me.speedBuffTimer > 0) {
        const prevTenth = Math.ceil(me.speedBuffTimer * 10);
        me.speedBuffTimer = Math.max(0, me.speedBuffTimer - dt);
        if (Math.ceil(me.speedBuffTimer * 10) !== prevTenth || me.speedBuffTimer === 0) {
          notify();
        }
      }
      if (me.workPulse > 0) {
        me.workPulse = Math.max(0, me.workPulse - dt * 5);
      }
      if ((me.dashCooldown || 0) > 0) {
        const prevD = Math.ceil(me.dashCooldown * 10);
        me.dashCooldown = Math.max(0, me.dashCooldown - dt);
        if (Math.ceil(me.dashCooldown * 10) !== prevD || me.dashCooldown === 0) notify();
      }

      const localStunned = isStunned(me, now);
      if (localStunned) {
        // Freeze action during stun while keeping moveX/moveY/holdingInteract intact
        me.dashTimer = 0;
        me.moving = false;
        me.workingStationKey = null;
      } else if ((me.dashTimer || 0) > 0) {
        me.dashTimer = Math.max(0, me.dashTimer - dt);
        me.moving = true;
        me.walkPhase += dt * 22;
        const sx = me.dashDirX * PLAYER_SPEED * DASH_SPEED_MULTIPLIER * dt;
        const sy = me.dashDirY * PLAYER_SPEED * DASH_SPEED_MULTIPLIER * dt;
        moveWithCollision(state, me, sx, sy);

        // Coop-only dash collision against another online teammate
        if (!dashCollisionInFlight && now >= (me.stunImmuneUntil || 0)) {
          for (const [uid, other] of Object.entries(state.players)) {
            if (uid === localUid || other.online === false) continue;
            if (isStunned(other, now) || now < (other.stunImmuneUntil || 0)) continue;
            const dx = other.x - me.x;
            const dy = other.y - me.y;
            const dist = Math.hypot(dx, dy);
            if (dist <= CHEF_COLLIDE_RADIUS) {
              let nx;
              let ny;
              if (dist > 0.001) {
                nx = dx / dist;
                ny = dy / dist;
              } else {
                const dMag = Math.hypot(me.dashDirX, me.dashDirY);
                if (dMag > 0.001) {
                  nx = me.dashDirX / dMag;
                  ny = me.dashDirY / dMag;
                } else {
                  nx = 1;
                  ny = 0;
                }
              }
              const midX = (me.x + other.x) * 0.5;
              const midY = (me.y + other.y) * 0.5;
              me.dashTimer = 0;
              me.moving = false;
              me.workingStationKey = null;
              moveWithCollision(state, me, -nx * COLLIDE_KNOCKBACK_DIST, -ny * COLLIDE_KNOCKBACK_DIST);
              flushStoppedPos();

              const stunUntil = now + Math.round(STUN_DURATION * 1000);
              const immuneUntil = stunUntil + Math.round(STUN_IMMUNITY_DURATION * 1000);
              me.stunUntil = stunUntil;
              me.stunImmuneUntil = immuneUntil;
              me.stunTimer = STUN_DURATION;
              other.stunUntil = stunUntil;
              other.stunImmuneUntil = immuneUntil;
              other.stunTimer = Math.max(other.stunTimer || 0, STUN_DURATION);

              dashCollisionInFlight = true;
              commitDashCollision(
                uid,
                midX,
                midY,
                nx,
                ny,
                { x: me.x, y: me.y },
                { x: other.x, y: other.y },
                stunUntil,
                immuneUntil,
              ).catch(() => {}).finally(() => {
                dashCollisionInFlight = false;
              });
              notify();
              break;
            }
          }
        }
      } else {
        const speedMult = me.speedBuffTimer > 0 ? QUIZ_SPEED_BUFF_MULTIPLIER : 1.0;
        const mag = Math.hypot(me.moveX, me.moveY);
        if (mag > 0.05) {
          const scale = Math.min(mag, 1);
          const nx = me.moveX / mag;
          const ny = me.moveY / mag;
          me.facingX = nx;
          me.facingY = ny;
          me.moving = true;
          me.walkPhase += dt * (8 + 5 * scale);
          const sx = nx * PLAYER_SPEED * speedMult * scale * dt;
          const sy = ny * PLAYER_SPEED * speedMult * scale * dt;
          moveWithCollision(state, me, sx, sy);
        } else {
          me.moving = false;
        }
      }

      const prevTarget = me.targetStationKey;
      me.targetStationKey = findTargetStationKey(state, me);
      if (me.targetStationKey !== prevTarget) notify();

      // Isolated position channel (`rooms/{code}/pos/{gid}/{uid}`): completely decoupled from `groups/{gid}` transactions!
      // Dirty-checked ~15Hz (65ms) while moving, immediate on stop, 2s heartbeat while idle.
      posSyncAccum += dt;
      if (roomCode && myGroupId) {
        const px = Number(me.x.toFixed(3));
        const py = Number(me.y.toFixed(3));
        const fx = Number(me.facingX.toFixed(2));
        const fy = Number(me.facingY.toFixed(2));
        const mv = Boolean(me.moving);
        const sendDt = lastPosSentAt > 0 && now > lastPosSentAt ? clamp((now - lastPosSentAt) / 1000, 0.03, 0.25) : Math.max(dt, 0.016);
        const vx = mv
          ? Number(clamp(lastSentPos ? (px - lastSentPos.x) / sendDt : (me.x - prevMeX) / Math.max(dt, 0.016), -12, 12).toFixed(2))
          : 0;
        const vy = mv
          ? Number(clamp(lastSentPos ? (py - lastSentPos.y) / sendDt : (me.y - prevMeY) / Math.max(dt, 0.016), -12, 12).toFixed(2))
          : 0;
        const posChanged = !lastSentPos
          || lastSentPos.x !== px
          || lastSentPos.y !== py
          || lastSentPos.fx !== fx
          || lastSentPos.fy !== fy
          || lastSentPos.mv !== mv;
        const justStopped = Boolean(lastSentPos && lastSentPos.mv && !mv);
        const needsHeartbeat = now - lastPosSentAt >= 2000;
        if ((posChanged && posSyncAccum >= 0.065) || justStopped || needsHeartbeat) {
          posSyncAccum = 0;
          lastSentPos = { x: px, y: py, fx, fy, mv };
          lastPosSentAt = now;
          backend.update(`rooms/${roomCode}/pos/${myGroupId}/${localUid}`, {
            x: px,
            y: py,
            vx,
            vy,
            facingX: fx,
            facingY: fy,
            moving: mv,
            updatedAt: now,
          }).catch((err) => reportSyncError('pos', err));
        }
      }

      // Throttled hold-to-work pulse (~180ms) + smooth 60fps local animation/progress/FX
      if (!isStunned(me, now) && me.holdingInteract) {
        const hSt = me.targetStationKey ? state.stations[me.targetStationKey] : null;
        const canExtHold = Boolean(me.heldItem?.kind === 'extinguisher' && hSt?.type === 'stove' && hSt.onFire);
        const canChopHold = Boolean(!me.heldItem && hSt?.type === 'chopping' && hSt.item && getChopResult(hSt.item));
        const canMixHold = Boolean(!me.heldItem && hSt?.type === 'mixer' && hSt.item && getMixResult(hSt.item));
        const canWashHold = Boolean(!me.heldItem && hSt?.type === 'sink' && hSt.dirtyCount > 0);
        if (canExtHold || canChopHold || canMixHold || canWashHold) {
          me.workingStationKey = me.targetStationKey;
          me.workPulse = 1.0;
          if (canChopHold) {
            hSt.progress = Math.min(0.96, (hSt.progress || 0) + dt / (state.settings.chopTaps * 0.34));
          } else if (canMixHold) {
            hSt.progress = Math.min(0.96, (hSt.progress || 0) + dt * MIX_HOLD_RATE);
          } else if (canWashHold) {
            hSt.washProgress = Math.min(0.96, (hSt.washProgress || 0) + dt * WASH_HOLD_RATE);
          } else if (canExtHold) {
            hSt.extinguishProgress = Math.min(0.96, (hSt.extinguishProgress || 0) + dt / EXTINGUISH_DURATION);
          }
          if (canChopHold || canMixHold || canWashHold) {
            localHoldFxAccum += dt;
            if (localHoldFxAccum >= 0.24) {
              localHoldFxAccum = 0;
              if (canChopHold) emit({ type: 'chop', x: hSt.col + 0.5, y: hSt.row + 0.5, itemId: hSt.item.id });
              else if (canMixHold) emit({ type: 'mix', x: hSt.col + 0.5, y: hSt.row + 0.5, itemId: hSt.item.id });
              else emit({ type: 'wash', x: hSt.col + 0.5, y: hSt.row + 0.5 });
            }
          } else {
            localHoldFxAccum = 0;
          }
        } else {
          me.workingStationKey = null;
          localHoldFxAccum = 0;
        }
        holdSyncAccum += dt;
        if (holdSyncAccum >= 0.18 && !holdWorkInFlight && !interactInFlight) {
          const pulseDt = holdSyncAccum;
          holdSyncAccum = 0;
          handleHoldWorkPulse(pulseDt).catch((err) => reportSyncError('hold', err));
        }
      } else {
        me.workingStationKey = null;
        localHoldFxAccum = 0;
        holdSyncAccum = 0;
      }
    }

    // Real-time remote teammate damped dead-reckoning + gentle frame-rate-independent smoothing
    const smoothAlpha = 1 - Math.exp(-10.5 * dt);
    for (const [uid, pl] of Object.entries(state.players)) {
      if (uid === localUid) continue;
      if (typeof pl.targetX === 'number' && typeof pl.targetY === 'number') {
        const rawAge = pl.lastNetAt ? clamp((now - pl.lastNetAt) / 1000, 0, 0.22) : 0;
        const effAge = rawAge * Math.max(0, 1 - rawAge * 2.4);
        const predX = pl.moving ? pl.targetX + (pl.netVx || 0) * effAge : pl.targetX;
        const predY = pl.moving ? pl.targetY + (pl.netVy || 0) * effAge : pl.targetY;
        const dx = predX - pl.x;
        const dy = predY - pl.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 2.5) {
          pl.x = pl.targetX;
          pl.y = pl.targetY;
        } else {
          pl.x += dx * smoothAlpha;
          pl.y += dy * smoothAlpha;
        }
        if (pl.moving || dist > 0.04) pl.walkPhase += dt * 11;
      }
    }

    // Flush throttled participation stats
    statsFlushTimer += dt;
    if (statsFlushTimer >= 1.2) {
      statsFlushTimer = 0;
      flushMemberStats().catch(() => {});
    }

    // Smooth client-side order timer interpolation between leader syncs (leader remains authoritative for expiry)
    if (!inCountdown && Array.isArray(state.orders) && state.orders.length > 0) {
      for (const order of state.orders) {
        if (typeof order.timeLeft === 'number' && order.timeLeft > 0.1) {
          order.timeLeft = Math.max(0.1, order.timeLeft - dt);
        }
      }
    }

    // Smooth 60fps client-side stove progress interpolation (leader tx remains authoritative for state flips)
    if (!inCountdown && state.stations) {
      for (const st of Object.values(state.stations)) {
        if (st.type !== 'stove' || !st.item || st.onFire) continue;
        const rule = getCookResult(st.item);
        if (rule) {
          const dur = st.cookTime || state.settings.cookTime || rule.cookTime;
          st.cookProgress = Math.min(0.98, (st.cookProgress || 0) + dt / dur);
        } else if (isCookedOnStove(st.item)) {
          const bDur = st.burnTime || (state.settings.burnGrace || 6.5);
          st.burnProgress = Math.min(0.98, (st.burnProgress || 0) + dt / bDur);
        }
      }
    }

    // Elected group leader maintenance (stove, dirty plates, order timers)
    leaderTickAccum += dt;
    if (leaderTickAccum >= 0.45 && !leaderTickInFlight) {
      leaderTickAccum = 0;
      runLeaderMaintenance().catch((err) => reportSyncError('leader', err));
    }

    if (state.toast) {
      state.toast.timer -= dt;
      if (state.toast.timer <= 0) {
        state.toast = null;
        notify();
      }
    }
  }

  async function connect() {
    localUid = await backend.signIn();
    if (!connUnsub) {
      connUnsub = backend.subscribeConnected((isOnline) => {
        const wasOffline = !connected;
        connected = isOnline;
        if (isOnline) {
          if (roomCode && localUid) {
            backend.setDisconnectOffline(`rooms/${roomCode}/members/${localUid}`);
            if (myGroupId && role === 'student') {
              backend.setDisconnectOffline(`rooms/${roomCode}/groups/${myGroupId}/players/${localUid}`);
            }
          }
          if (hadConnectedOnce && wasOffline) {
            if (roomCode && localUid) {
              backend.update(`rooms/${roomCode}/members/${localUid}`, { online: true }).catch(() => {});
              if (myGroupId && role === 'student') {
                backend.update(`rooms/${roomCode}/groups/${myGroupId}/players/${localUid}`, {
                  online: true,
                  updatedAt: serverNow(),
                }).catch(() => {});
              }
            }
            reconnectedFlash = true;
            if (reconnectBannerTimer) clearTimeout(reconnectBannerTimer);
            reconnectBannerTimer = setTimeout(() => {
              reconnectBannerTimer = null;
              reconnectedFlash = false;
              for (const fn of connListeners) fn({ connected, reconnected: false });
            }, 2200);
          }
          hadConnectedOnce = true;
        }
        for (const fn of connListeners) fn({ connected, reconnected: isOnline && wasOffline && hadConnectedOnce });
        notifyRoom();
      });
    }
    return localUid;
  }

  function attachStudentSubscriptions(targetCode, targetGroupId) {
    function rebuildOtherGroupRosters(membersMap) {
      const counts = {};
      for (const gid of Object.keys(roomGroups)) {
        if (gid !== targetGroupId) counts[gid] = {};
      }
      for (const [uid, m] of Object.entries(membersMap || {})) {
        if (!m || m.role !== 'student' || !m.groupId || m.groupId === targetGroupId) continue;
        if (!counts[m.groupId]) continue;
        counts[m.groupId][uid] = {
          id: uid,
          name: m.name || '학생',
          color: m.color || CHEF_COLORS[0],
          online: m.online !== false,
        };
      }
      for (const [gid, playersMap] of Object.entries(counts)) {
        roomGroups[gid] = {
          ...roomGroups[gid],
          players: playersMap,
        };
      }
    }

    backend.setDisconnectOffline(`rooms/${targetCode}/members/${localUid}`);
    backend.setDisconnectOffline(`rooms/${targetCode}/groups/${targetGroupId}/players/${localUid}`);

    unsubs.push(
      backend.subscribe(`rooms/${targetCode}/meta`, (meta) => {
        if (!meta) return;
        roomMeta = meta;
        syncPhaseFromMeta();
        notify();
        notifyRoom();
      }),
      backend.subscribe(`rooms/${targetCode}/quizSet`, (qSet) => {
        if (qSet) {
          roomQuizSet = qSet;
          syncRoomQuizInfo();
          notify();
        }
      }),
      backend.subscribe(`rooms/${targetCode}/members`, (members) => {
        if (members) {
          roomMembers = members;
          rebuildOtherGroupRosters(members);
        }
        if (state.phase !== 'playing') {
          notifyRoom();
        }
        if (state.phase === 'gameover') {
          notify();
        }
      }),
      backend.subscribe(`rooms/${targetCode}/pos/${targetGroupId}`, (posMap) => {
        if (!posMap) return;
        syncRemotePlayersFast(posMap);
      }),
      backend.subscribe(`rooms/${targetCode}/groups/${targetGroupId}`, (grp) => {
        if (!grp) return;
        roomGroups[targetGroupId] = grp;
        if (actingLeaderUntil > 0 && Number(grp.lastTickAt) > lastLeaderTickWrittenAt + 50) {
          actingLeaderUntil = 0;
        }
        const worldSig = buildNonPositionGroupSig(grp);
        if (state.phase === 'playing' && !pendingRoundSpawnSnap && lastWorldSig !== null && worldSig === lastWorldSig) {
          // Position-only update: skip heavy parseLayout/deepClone/HUD DOM sync
          syncRemotePlayersFast(grp.players);
          return;
        }
        lastWorldSig = worldSig;
        syncLocalWorldFromGroup(grp);
        notify();
        if (state.phase !== 'playing') {
          notifyRoom();
        }
      }),
    );
  }

  async function createRoom({ teacherName = '선생님', groupCount = 4, maxPerGroup = 4, durationSec = 180, quizSet = null, activeUnitIds = null, quizTrigger = 'serve', difficultyPreset = 'normal' } = {}) {
    await connect();
    clearSubscriptions();

    let code = generateRoomCode(6);
    for (let i = 0; i < 6; i += 1) {
      const existing = await backend.get(`rooms/${code}/meta`);
      if (!existing) break;
      code = generateRoomCode(6);
    }

    const gc = clamp(Math.round(Number(groupCount) || 4), 1, 6);
    const mp = clamp(Math.round(Number(maxPerGroup) || 4), 2, 5);
    const dur = clamp(Math.round(Number(durationSec) || 180), 60, 600);
    const roomActiveUnitIds = sanitizeUnitIds(activeUnitIds || loadActiveUnitIds());
    const qSet = quizSet || getQuizSetForUnits(roomActiveUnitIds) || getActiveQuizSet();
    const now = serverNow();

    const groups = {};
    for (let i = 1; i <= gc; i += 1) {
      const gid = `g${i}`;
      groups[gid] = buildInitialGroupState(gid, `${i}모둠`, null, { difficultyPreset }, now);
    }

    const meta = {
      roomCode: code,
      roomType: 'classroom',
      hostUid: localUid,
      teacherName: String(teacherName || '선생님').slice(0, 20),
      status: 'lobby', // 'lobby' | 'playing' | 'finished' | 'closed'
      groupCount: gc,
      maxPerGroup: mp,
      durationSec: dur,
      activeUnitIds: roomActiveUnitIds,
      quizTrigger: ['order', 'serve', 'both'].includes(quizTrigger) ? quizTrigger : 'serve',
      difficultyPreset: DIFFICULTY_PRESETS[difficultyPreset] ? difficultyPreset : 'normal',
      startAt: 0,
      endAt: 0,
      createdAt: now,
    };

    const roomData = {
      meta,
      quizSet: {
        id: qSet.id,
        title: qSet.title,
        questions: qSet.questions,
      },
      members: {
        [localUid]: {
          uid: localUid,
          name: meta.teacherName,
          role: 'teacher',
          groupId: null,
          online: true,
          joinedAt: now,
        },
      },
      groups,
    };

    await backend.set(`rooms/${code}`, roomData);
    backend.setDisconnectOffline(`rooms/${code}/members/${localUid}`);

    roomCode = code;
    role = 'teacher';
    myGroupId = null;
    closedEmitted = false;
    autoEndSentStartAt = 0;
    roomMeta = meta;
    roomQuizSet = roomData.quizSet;
    syncRoomQuizInfo();
    roomMembers = roomData.members;
    roomGroups = groups;

    // Subscribe separately to exclude high-frequency `rooms/${code}/pos` traffic from teacher monitor
    unsubs.push(
      backend.subscribe(`rooms/${code}/meta`, (nextMeta) => {
        if (!nextMeta) return;
        roomMeta = nextMeta;
        syncPhaseFromMeta();
        notifyRoom();
      }),
      backend.subscribe(`rooms/${code}/quizSet`, (nextQuizSet) => {
        if (!nextQuizSet) return;
        roomQuizSet = nextQuizSet;
        syncRoomQuizInfo();
        notifyRoom();
      }),
      backend.subscribe(`rooms/${code}/members`, (nextMembers) => {
        roomMembers = nextMembers || {};
        notifyRoom();
      }),
      backend.subscribe(`rooms/${code}/groups`, (nextGroups) => {
        roomGroups = nextGroups || {};
        notifyRoom();
      }),
    );

    return { ok: true, roomCode: code, room: getRoomSnapshot() };
  }

  async function createSquadRoom({ nickname, groupName = '1모둠', maxPlayers = 4, durationSec = 180, quizSet = null, activeUnitIds = null, quizTrigger = 'serve', difficultyPreset = 'normal' } = {}) {
    const cleanNick = String(nickname || '').trim().slice(0, 12);
    if (!cleanNick) {
      return { ok: false, error: '닉네임을 입력해 주세요.' };
    }
    const cleanGroupName = String(groupName || '').trim().slice(0, 16) || '1모둠';
    await connect();
    clearSubscriptions();

    let code = generateRoomCode(6);
    for (let i = 0; i < 6; i += 1) {
      const existing = await backend.get(`rooms/${code}/meta`);
      if (!existing) break;
      code = generateRoomCode(6);
    }

    const mp = clamp(Math.round(Number(maxPlayers) || 4), 2, 4);
    const dur = clamp(Math.round(Number(durationSec) || 180), 60, 600);
    const roomActiveUnitIds = sanitizeUnitIds(activeUnitIds || loadActiveUnitIds());
    const qSet = quizSet || getQuizSetForUnits(roomActiveUnitIds) || getActiveQuizSet();
    const now = serverNow();

    const hostPlayerMap = {
      [localUid]: {
        id: localUid,
        name: cleanNick,
        color: CHEF_COLORS[0],
        online: true,
      },
    };
    const groups = {
      g1: buildInitialGroupState('g1', cleanGroupName, hostPlayerMap, { difficultyPreset }, now),
    };

    const meta = {
      roomCode: code,
      roomType: 'squad',
      hostUid: localUid,
      hostName: cleanNick,
      teacherName: cleanNick,
      status: 'lobby', // 'lobby' | 'playing' | 'finished' | 'closed'
      groupCount: 1,
      maxPerGroup: mp,
      durationSec: dur,
      activeUnitIds: roomActiveUnitIds,
      quizTrigger: ['order', 'serve', 'both'].includes(quizTrigger) ? quizTrigger : 'serve',
      difficultyPreset: DIFFICULTY_PRESETS[difficultyPreset] ? difficultyPreset : 'normal',
      startAt: 0,
      endAt: 0,
      createdAt: now,
    };

    const roomData = {
      meta,
      quizSet: {
        id: qSet.id,
        title: qSet.title,
        questions: qSet.questions,
      },
      members: {
        [localUid]: {
          uid: localUid,
          name: cleanNick,
          role: 'student',
          isHost: true,
          groupId: 'g1',
          color: CHEF_COLORS[0],
          online: true,
          joinedAt: now,
          stats: {
            quizAsked: 0,
            quizCorrect: 0,
            quizFirstTry: 0,
            quizWrong: 0,
            interactions: 0,
            served: 0,
            washed: 0,
            chopped: 0,
            dashed: 0,
            bonked: 0,
          },
        },
      },
      groups,
    };

    await backend.set(`rooms/${code}`, roomData);

    roomCode = code;
    role = 'student';
    myGroupId = 'g1';
    myNickname = cleanNick;
    closedEmitted = false;
    autoEndSentStartAt = 0;
    roomMeta = meta;
    roomQuizSet = roomData.quizSet;
    roomMembers = roomData.members;
    roomGroups = groups;
    syncRoomQuizInfo();
    syncLocalWorldFromGroup(roomData.groups.g1);
    syncPhaseFromMeta();
    attachStudentSubscriptions(code, 'g1');
    notifyRoom();
    notify();

    return { ok: true, roomCode: code, groupId: 'g1', room: getRoomSnapshot() };
  }

  async function lookupRoom(rawCode) {
    const code = String(rawCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 6) {
      return { ok: false, error: '6자리 방 코드를 정확히 입력해 주세요.' };
    }
    await connect();
    const room = await backend.get(`rooms/${code}`);
    if (!room || !room.meta) {
      return { ok: false, error: `'${code}' 방을 찾을 수 없습니다.` };
    }
    if (room.meta.status === 'closed') {
      return { ok: false, error: '방장이 나가 종료된 모둠방입니다.' };
    }
    if (room.meta.status === 'finished') {
      return { ok: false, error: '이미 종료된 학급방입니다.' };
    }
    if (room.meta.status === 'playing') {
      const existing = room.members?.[localUid];
      if (existing && existing.role === 'student' && existing.groupId && room.groups?.[existing.groupId]) {
        return {
          ok: true,
          rejoin: true,
          rejoinGroupId: existing.groupId,
          rejoinName: existing.name || '',
          roomCode: code,
          meta: room.meta,
          groups: room.groups || {},
          members: room.members || {},
        };
      }
      return { ok: false, error: '이미 게임이 시작된 방입니다. 다음 라운드 대기실에서 입장해 주세요.' };
    }
    return { ok: true, roomCode: code, meta: room.meta, groups: room.groups || {}, members: room.members || {} };
  }

  async function joinRoom({ roomCode: rawCode, nickname, groupId }) {
    const code = String(rawCode || '').trim().toUpperCase();
    const cleanName = String(nickname || '').trim().slice(0, 12) || '학생 셰프';
    await connect();
    clearSubscriptions();

    // Mid-game student rejoin (strictly updates only own member & own group player nodes)
    const preRoom = await backend.get(`rooms/${code}`);
    if (preRoom?.meta?.status === 'playing') {
      const prevMem = preRoom.members?.[localUid];
      const targetGroupId = prevMem?.groupId;
      if (prevMem && prevMem.role === 'student' && targetGroupId && preRoom.groups?.[targetGroupId]) {
        const now = serverNow();
        await backend.update(`rooms/${code}/members/${localUid}`, { online: true });
        await backend.update(`rooms/${code}/groups/${targetGroupId}/players/${localUid}`, {
          online: true,
          updatedAt: now,
        });
        roomCode = code;
        role = 'student';
        myGroupId = targetGroupId;
        myNickname = prevMem.name || cleanName;
        closedEmitted = false;
        autoEndSentStartAt = 0;
        roomMeta = preRoom.meta;
        roomQuizSet = preRoom.quizSet || null;
        syncRoomQuizInfo();
        roomMembers = preRoom.members || {};
        if (roomMembers[localUid]) roomMembers[localUid].online = true;

        const nextGroups = {};
        for (const [gid, gObj] of Object.entries(preRoom.groups || {})) {
          if (gid === targetGroupId) {
            nextGroups[gid] = gObj;
            if (nextGroups[gid]?.players?.[localUid]) {
              nextGroups[gid].players[localUid].online = true;
            }
          } else {
            nextGroups[gid] = {
              id: gObj?.id || gid,
              name: gObj?.name || gid,
              players: deepClone(gObj?.players || {}),
            };
          }
        }
        roomGroups = nextGroups;
        const rejoinMemStats = preRoom.members?.[localUid]?.stats || {};
        const rejoinGroupBonk = Number(preRoom.groups?.[targetGroupId]?.players?.[localUid]?.bonkCount) || 0;
        const memberBonk = Number(rejoinMemStats.bonked) || 0;
        const missingBonk = Math.max(0, rejoinGroupBonk - memberBonk);
        activeRoundStartAt = Number(preRoom.meta.startAt) || 0;
        localRoundStats = {
          chopped: Number(rejoinMemStats.chopped) || 0,
          washed: Number(rejoinMemStats.washed) || 0,
          served: Number(rejoinMemStats.served) || 0,
          dashed: Number(rejoinMemStats.dashed) || 0,
          quizCorrect: Number(rejoinMemStats.quizCorrect) || 0,
          bonked: Math.max(memberBonk, rejoinGroupBonk),
        };
        lastSyncedBonkCount = Math.max(memberBonk, rejoinGroupBonk);
        pendingStatsPatch = { interactions: 0, served: 0, washed: 0, chopped: 0, dashed: 0, bonked: missingBonk };
        state.localPlayerStats = { ...localRoundStats };
        state._lastEventId = preRoom.groups?.[targetGroupId]?.lastEvent?.id || null;
        syncLocalWorldFromGroup(roomGroups[targetGroupId]);
        syncPhaseFromMeta();
        attachStudentSubscriptions(code, targetGroupId);
        return { ok: true, rejoined: true, roomCode: code, groupId: targetGroupId, room: getRoomSnapshot() };
      }
      return { ok: false, error: '이미 게임이 시작된 방입니다. 다음 라운드 대기실에서 입장해 주세요.' };
    }

    let joinError = null;
    const res = await backend.runTransaction(`rooms/${code}`, (room) => {
      joinError = null;
      if (!room || !room.meta) {
        joinError = '존재하지 않는 방 코드입니다.';
        return undefined;
      }
      if (room.meta.status === 'closed') {
        joinError = '방장이 나가 종료된 모둠방입니다.';
        return undefined;
      }
      if (room.meta.status === 'finished') {
        joinError = '이미 종료된 학급방입니다.';
        return undefined;
      }
      if (room.meta.status === 'playing') {
        joinError = '이미 게임이 시작된 방입니다. 다음 라운드 대기실에서 입장해 주세요.';
        return undefined;
      }
      if (!room.groups || !room.groups[groupId]) {
        joinError = '선택한 모둠을 찾을 수 없습니다.';
        return undefined;
      }
      const grp = room.groups[groupId];
      if (!grp.players) grp.players = {};
      const currentCount = Object.keys(grp.players).filter((id) => id !== localUid).length;
      if (currentCount >= (Number(room.meta.maxPerGroup) || 5)) {
        joinError = '선택한 모둠 인원이 가득 찼습니다.';
        return undefined;
      }
      // Remove from previous group if re-joining
      for (const [gid, gObj] of Object.entries(room.groups)) {
        if (gid !== groupId && gObj?.players?.[localUid]) {
          delete gObj.players[localUid];
        }
      }
      const slotIdx = Object.keys(grp.players).filter((id) => id !== localUid).length;
      const offset = GROUP_SPAWN_OFFSETS[slotIdx % GROUP_SPAWN_OFFSETS.length];
      const existingMember = room.members?.[localUid];
      const color = pickDistinctChefColor(grp.players, localUid, existingMember?.color);
      const now = serverNow();

      grp.players[localUid] = {
        id: localUid,
        name: cleanName,
        color,
        online: true,
        x: parsedBase.spawn.x + offset[0],
        y: parsedBase.spawn.y + offset[1],
        facingX: 0,
        facingY: -1,
        moving: false,
        heldItem: null,
        stunUntil: 0,
        stunImmuneUntil: 0,
        knockbackX: 0,
        knockbackY: 0,
        knockbackSeq: 0,
        bonkCount: 0,
        updatedAt: now,
      };
      if (!room.members) room.members = {};
      const nextMember = {
        uid: localUid,
        name: cleanName,
        role: 'student',
        groupId,
        color,
        online: true,
        joinedAt: existingMember?.joinedAt || now,
        stats: existingMember?.stats || {
          quizAsked: 0,
          quizCorrect: 0,
          quizFirstTry: 0,
          quizWrong: 0,
          interactions: 0,
          served: 0,
          washed: 0,
          chopped: 0,
          dashed: 0,
          bonked: 0,
        },
      };
      ensurePlayerStats(nextMember);
      room.members[localUid] = nextMember;
      return room;
    });

    if (!res.committed) {
      return { ok: false, error: joinError || '입장할 수 없습니다. 다시 시도해 주세요.' };
    }

    roomCode = code;
    role = 'student';
    myGroupId = groupId;
    myNickname = cleanName;
    closedEmitted = false;
    autoEndSentStartAt = 0;
    roomMeta = res.value.meta;
    roomQuizSet = res.value.quizSet;
    syncRoomQuizInfo();
    roomMembers = res.value.members || {};

    // Keep lightweight shells for all groups so students see full lobby cards & can switch groups
    const nextGroups = {};
    for (const [gid, gObj] of Object.entries(res.value.groups || {})) {
      if (gid === groupId) {
        nextGroups[gid] = gObj;
      } else {
        nextGroups[gid] = {
          id: gObj?.id || gid,
          name: gObj?.name || gid,
          players: deepClone(gObj?.players || {}),
        };
      }
    }
    roomGroups = nextGroups;

    syncLocalWorldFromGroup(res.value.groups[groupId]);
    syncPhaseFromMeta();
    attachStudentSubscriptions(code, groupId);

    return { ok: true, roomCode: code, groupId, room: getRoomSnapshot() };
  }

  async function switchGroup(newGroupId) {
    if (!roomCode || role !== 'student' || roomMeta?.status !== 'lobby') {
      return { ok: false, error: '대기실에서만 모둠을 변경할 수 있습니다.' };
    }
    return joinRoom({ roomCode, nickname: myNickname, groupId: newGroupId });
  }

  async function startRoomGame() {
    if (!roomCode || !canManageRoom()) return { ok: false };
    const now = serverNow();
    const dur = Number(roomMeta?.durationSec) || ROUND_DURATION;
    const startAt = now + 2500;
    const endAt = startAt + dur * 1000;

    let startError = null;
    const txRes = await backend.runTransaction(`rooms/${roomCode}`, (room) => {
      startError = null;
      if (!room || !room.meta) return undefined;
      if (room.meta.status === 'closed') {
        startError = '종료된 모둠방입니다.';
        return undefined;
      }
      room.meta.status = 'playing';
      room.meta.startAt = startAt;
      room.meta.endAt = endAt;
      const presetSettings = {
        difficultyPreset: room.meta.difficultyPreset || 'normal',
      };
      room.pos = {};
      if (room.groups) {
        for (const [gid, gObj] of Object.entries(room.groups)) {
          room.groups[gid] = buildInitialGroupState(gid, gObj.name || gid, gObj.players, presetSettings, startAt);
          room.pos[gid] = {};
          for (const [uid, pl] of Object.entries(room.groups[gid].players || {})) {
            room.pos[gid][uid] = {
              x: pl.x,
              y: pl.y,
              vx: 0,
              vy: 0,
              facingX: pl.facingX ?? 0,
              facingY: pl.facingY ?? -1,
              moving: false,
              updatedAt: startAt,
            };
            if (room.members && room.members[uid] && pl?.color) {
              room.members[uid].color = pl.color;
            }
          }
        }
      }
      if (room.members) {
        for (const m of Object.values(room.members)) {
          if (m && m.role === 'student') {
            m.stats = {
              quizAsked: 0,
              quizCorrect: 0,
              quizFirstTry: 0,
              quizWrong: 0,
              interactions: 0,
              served: 0,
              washed: 0,
              chopped: 0,
              dashed: 0,
              bonked: 0,
            };
          }
        }
      }
      return room;
    });
    if (!txRes.committed) {
      return { ok: false, error: startError || '게임을 시작하지 못했습니다.' };
    }
    return { ok: true, startAt, endAt };
  }

  async function endRoomGame() {
    if (!roomCode || !canManageRoom()) return { ok: false };
    await backend.update(`rooms/${roomCode}/meta`, { status: 'finished', endAt: serverNow() });
    return { ok: true };
  }

  async function leaveRoom() {
    if (roomCode && localUid) {
      await flushMemberStats().catch(() => {});
      const hostClosingSquad = isSquadHost() && roomMeta?.status !== 'closed';
      const lobbyLeaveNonHost = !hostClosingSquad && roomMeta?.status === 'lobby' && myGroupId && role === 'student';
      let removedFromLobby = false;

      if (hostClosingSquad) {
        try {
          await backend.update(`rooms/${roomCode}/meta`, {
            status: 'closed',
            closedReason: 'host_left',
            endAt: serverNow(),
          });
        } catch {
          // Ignore offline room-close errors
        }
      } else if (lobbyLeaveNonHost) {
        try {
          const txRes = await backend.runTransaction(`rooms/${roomCode}/groups/${myGroupId}`, (raw) => {
            if (!raw) return undefined;
            const group = normalizeGroupForTx(raw);
            if (!group.players[localUid]) return undefined;
            delete group.players[localUid];
            return group;
          });
          removedFromLobby = Boolean(txRes.committed);
        } catch {
          // Ignore offline lobby-seat cleanup errors
        }
      } else if (myGroupId && role === 'student') {
        try {
          await backend.runTransaction(`rooms/${roomCode}/groups/${myGroupId}`, (raw) => {
            if (!raw) return undefined;
            const group = normalizeGroupForTx(raw);
            const pl = group.players[localUid];
            if (!pl?.heldItem) return undefined;
            if (pl.heldItem.kind === 'extinguisher') {
              pl.heldItem = null;
              const rack = Object.values(group.stations).find((s) => s.type === 'extinguisher_rack');
              if (rack) rack.hasExtinguisher = true;
              return group;
            }
            if (pl.heldItem.kind !== 'plate') return undefined;
            const plate = pl.heldItem;
            pl.heldItem = null;
            if (plate.dirty) {
              const retSt = Object.values(group.stations).find((s) => s.type === 'return');
              if (retSt) retSt.dirtyCount += 1;
              else {
                const sinkSt = Object.values(group.stations).find((s) => s.type === 'sink');
                if (sinkSt) sinkSt.dirtyCount += 1;
              }
            } else if (!plate.contents || plate.contents.length === 0) {
              const plateSt = Object.values(group.stations).find((s) => s.type === 'plates');
              if (plateSt) plateSt.plateCount += 1;
            } else {
              const emptyCounter = Object.values(group.stations).find((s) => s.type === 'counter' && !s.item);
              if (emptyCounter) emptyCounter.item = plate;
              else {
                const plateSt = Object.values(group.stations).find((s) => s.type === 'plates');
                if (plateSt) plateSt.plateCount += 1;
              }
            }
            return group;
          });
        } catch {
          // Ignore offline plate-return errors
        }
      }
      try {
        await backend.update(
          `rooms/${roomCode}/members/${localUid}`,
          removedFromLobby ? { online: false, groupId: null } : { online: false },
        );
        if (myGroupId && !removedFromLobby) {
          await backend.update(`rooms/${roomCode}/groups/${myGroupId}/players/${localUid}`, { online: false });
        }
      } catch {
        // Ignore offline cleanup errors
      }
    }
    clearCatchTimers();
    clearSubscriptions();
    if (reconnectBannerTimer) {
      clearTimeout(reconnectBannerTimer);
      reconnectBannerTimer = null;
    }
    if (connUnsub) {
      try { connUnsub(); } catch { /* ignore */ }
      connUnsub = null;
    }
    throwInFlight = false;
    dashCollisionInFlight = false;
    leaderTickInFlight = false;
    holdWorkInFlight = false;
    interactInFlight = false;
    pendingRoundSpawnSnap = false;
    actingLeaderUntil = 0;
    lastLeaderTickWrittenAt = 0;
    localHoldFxAccum = 0;
    remotePosCache = {};
    closedEmitted = false;
    autoEndSentStartAt = 0;
    roomCode = null;
    role = null;
    myGroupId = null;
    roomMeta = null;
    roomQuizSet = null;
    roomMembers = {};
    roomGroups = {};
    activeRoundStartAt = 0;
    lastSyncedBonkCount = 0;
    localRoundStats = makeEmptyActionStats();
    pendingStatsPatch = { interactions: 0, served: 0, washed: 0, chopped: 0, dashed: 0, bonked: 0 };
    state = { ...createFreshWorld(settings, 0), phase: 'title', classroomMode: true, localPlayerStats: makeEmptyActionStats() };
    notifyRoom();
    notify();
  }

  function dispose() {
    clearCatchTimers();
    clearSubscriptions();
    if (reconnectBannerTimer) {
      clearTimeout(reconnectBannerTimer);
      reconnectBannerTimer = null;
    }
    if (connUnsub) {
      try { connUnsub(); } catch { /* ignore */ }
      connUnsub = null;
    }
    backend.dispose?.();
  }

  return {
    // Store adapter contract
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
        adapter: 'cloudStore',
        mode: backend.type === 'memory' ? 'cloud-demo' : 'cloud',
        roomCode,
        role,
        isHost: Boolean(roomMeta && localUid && roomMeta.hostUid === localUid),
        roomType: roomMeta?.roomType || 'classroom',
        groupId: myGroupId,
        connected,
        multiChefReady: true,
      };
    },
    // Classroom lifecycle APIs
    connect,
    createRoom,
    createSquadRoom,
    lookupRoom,
    joinRoom,
    switchGroup,
    startRoomGame,
    endRoomGame,
    leaveRoom,
    dispose,
    getRoomSnapshot,
    getServerNow: serverNow,
    onRoomChange(fn) {
      roomListeners.add(fn);
      return () => roomListeners.delete(fn);
    },
    onConnectionChange(fn) {
      connListeners.add(fn);
      return () => connListeners.delete(fn);
    },
  };
}

function csvCell(val) {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Export per-student accuracy & participation CSV string (with UTF-8 BOM for Excel Korean support).
 */
export function buildClassroomCsv(roomSnapshot) {
  const code = roomSnapshot?.roomCode || '';
  const groups = roomSnapshot?.groups || {};
  const members = Object.values(roomSnapshot?.members || {})
    .filter((m) => m && m.role === 'student')
    .sort((a, b) => String(a.groupId || '').localeCompare(String(b.groupId || '')) || String(a.name || '').localeCompare(String(b.name || '')));

  const header = [
    '방코드',
    '모둠',
    '닉네임',
    '퀴즈시도',
    '퀴즈정답',
    '첫시도정답',
    '정답률(%)',
    '오답횟수',
    '참여액션수',
    '서빙기여',
    '설거지기여',
    '모둠최종점수',
    '모둠완성요리수',
  ];

  const rows = [header.map(csvCell).join(',')];
  for (const m of members) {
    const g = groups[m.groupId] || {};
    const stats = m.stats || {};
    const asked = Number(stats.quizAsked) || 0;
    const correct = Number(stats.quizCorrect) || 0;
    const firstTry = Number(stats.quizFirstTry) || 0;
    const wrong = Number(stats.quizWrong) || 0;
    const totalAttempts = asked + wrong;
    const accuracy = totalAttempts > 0 ? ((correct / totalAttempts) * 100).toFixed(1) : '0.0';
    rows.push([
      code,
      g.name || m.groupId || '',
      m.name || '',
      asked,
      correct,
      firstTry,
      accuracy,
      wrong,
      Number(stats.interactions) || 0,
      Number(stats.served) || 0,
      Number(stats.washed) || 0,
      Number(g.score) || 0,
      Number(g.servedCount) || 0,
    ].map(csvCell).join(','));
  }

  return `\uFEFF${rows.join('\r\n')}`;
}