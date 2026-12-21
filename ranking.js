/**
 * Cooking Quiz Studio — Team Ranking Registration & Hall of Fame (`ranking.js`).
 *
 * Features:
 * - Saves & queries team rankings at Firebase Realtime Database `rankings/{entryId}`
 *   with automatic Anonymous Auth sign-in when `firebase-config.js` is configured.
 * - Falls back seamlessly to `localStorage` when Firebase is unconfigured, offline,
 *   timed out, or blocked by rules (keeping solo/offline play 100% functional).
 * - Filters by unit (전체 / 1단원 / 2단원 / 3단원 / 혼합), sorts by
 *   score DESC → quiz accuracy DESC → dishes DESC, and shows top 30 teams.
 * - Shows delete / clear-all controls strictly when Teacher Admin PIN is unlocked.
 */

import {
  FIREBASE_CONFIG,
  FIREBASE_SDK_VERSION,
  isFirebaseConfigured,
} from './firebase-config.js';
import { formatActiveUnitsBadge, sanitizeUnitIds } from './quiz.js';

export const RANKING_STORAGE_KEY = 'cqs_rankings_v1';
export const RANKING_LIMIT = 30;
export const RANKING_FILTERS = [
  { key: 'all', label: '전체' },
  { key: 'unit1', label: '1단원' },
  { key: 'unit2', label: '2단원' },
  { key: 'unit3', label: '3단원' },
  { key: 'mixed', label: '혼합' },
];

const VALID_UNIT_KEYS = new Set(['unit1', 'unit2', 'unit3', 'mixed']);
const FIREBASE_COOLDOWN_MS = 20000;

function generateRankingId() {
  const rand = Math.random().toString(36).slice(2, 8);
  return `rk-${Date.now().toString(36)}-${rand}`;
}

function toSafeInt(value, min = 0, max = 999999) {
  const num = Number(value);
  if (!Number.isFinite(num)) return min;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function withTimeout(promise, timeoutMs) {
  if (!timeoutMs || timeoutMs <= 0) return promise;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
    Promise.resolve(promise).then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export function resolveRankingUnit(activeUnitIds, fallbackLabel = '') {
  const ids = Array.isArray(activeUnitIds) && activeUnitIds.length > 0
    ? sanitizeUnitIds(activeUnitIds)
    : [];

  if (ids.length === 1) {
    if (ids[0] === 'social_5_2_unit1') return { unitKey: 'unit1', unitLabel: '1단원' };
    if (ids[0] === 'social_5_2_unit2') return { unitKey: 'unit2', unitLabel: '2단원' };
    if (ids[0] === 'social_5_2_unit3') return { unitKey: 'unit3', unitLabel: '3단원' };
  }

  const label = (typeof fallbackLabel === 'string' && fallbackLabel.trim())
    ? fallbackLabel.trim().slice(0, 40)
    : (ids.length > 0 ? formatActiveUnitsBadge(ids) : '혼합');

  return { unitKey: 'mixed', unitLabel: label || '혼합' };
}

export function sanitizeRankingEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const teamName = typeof raw.teamName === 'string' ? raw.teamName.trim().slice(0, 20) : '';
  if (!teamName) return null;

  const members = typeof raw.members === 'string' ? raw.members.trim().slice(0, 40) : '';
  const score = toSafeInt(raw.score, 0, 1000000);
  const dishes = toSafeInt(raw.dishes, 0, 9999);
  const quizCorrect = toSafeInt(raw.quizCorrect, 0, 9999);
  const quizTotal = Math.max(quizCorrect, toSafeInt(raw.quizTotal, 0, 9999));

  const unitKey = VALID_UNIT_KEYS.has(raw.unitKey) ? raw.unitKey : 'mixed';
  const defaultLabel = unitKey === 'unit1' ? '1단원'
    : unitKey === 'unit2' ? '2단원'
      : unitKey === 'unit3' ? '3단원'
        : '혼합';
  const unitLabel = typeof raw.unitLabel === 'string' && raw.unitLabel.trim()
    ? raw.unitLabel.trim().slice(0, 40)
    : defaultLabel;

  const mode = raw.mode === 'coop' ? 'coop' : 'solo';
  const createdAt = Number.isFinite(Number(raw.createdAt)) && Number(raw.createdAt) > 0
    ? Math.floor(Number(raw.createdAt))
    : Date.now();
  const rawId = typeof raw.id === 'string' ? raw.id.trim() : '';
  const id = /^[A-Za-z0-9_-]{4,64}$/.test(rawId) ? rawId : generateRankingId();

  return {
    id,
    teamName,
    members,
    score,
    dishes,
    quizCorrect,
    quizTotal,
    unitKey,
    unitLabel,
    mode,
    createdAt,
  };
}

export function getQuizAccuracy(entry) {
  const total = Number(entry?.quizTotal) || 0;
  const correct = Number(entry?.quizCorrect) || 0;
  if (total <= 0) return 0;
  return correct / total;
}

export function compareRankingEntries(a, b) {
  const scoreDiff = (Number(b.score) || 0) - (Number(a.score) || 0);
  if (scoreDiff !== 0) return scoreDiff;

  const accDiff = getQuizAccuracy(b) - getQuizAccuracy(a);
  if (Math.abs(accDiff) > 1e-9) return accDiff > 0 ? 1 : -1;

  const dishDiff = (Number(b.dishes) || 0) - (Number(a.dishes) || 0);
  if (dishDiff !== 0) return dishDiff;

  const correctDiff = (Number(b.quizCorrect) || 0) - (Number(a.quizCorrect) || 0);
  if (correctDiff !== 0) return correctDiff;

  return (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0);
}

export function filterAndSortRankings(entries, filterKey = 'all', limit = RANKING_LIMIT) {
  const valid = (Array.isArray(entries) ? entries : [])
    .map((item) => sanitizeRankingEntry(item))
    .filter(Boolean);

  const filtered = (!filterKey || filterKey === 'all')
    ? valid
    : valid.filter((e) => e.unitKey === filterKey);

  filtered.sort(compareRankingEntries);
  return filtered.slice(0, Math.max(1, limit));
}

function readLocalRankings() {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(RANKING_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => sanitizeRankingEntry(item)).filter(Boolean);
  } catch {
    return [];
  }
}

function writeLocalRankings(entries) {
  try {
    if (typeof localStorage === 'undefined') return { ok: true };
    const clean = (Array.isArray(entries) ? entries : [])
      .map((item) => sanitizeRankingEntry(item))
      .filter(Boolean);
    localStorage.setItem(RANKING_STORAGE_KEY, JSON.stringify(clean));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || '로컬 저장 공간이 부족합니다.' };
  }
}

function upsertLocalEntry(entry) {
  const list = readLocalRankings();
  const idx = list.findIndex((item) => item.id === entry.id);
  if (idx >= 0) list[idx] = entry;
  else list.push(entry);
  return writeLocalRankings(list);
}

function removeLocalEntry(entryId) {
  const list = readLocalRankings().filter((item) => item.id !== entryId);
  return writeLocalRankings(list);
}

function mapToEntryList(rawMap) {
  if (!rawMap || typeof rawMap !== 'object') return [];
  return Object.entries(rawMap)
    .map(([key, val]) => sanitizeRankingEntry({ ...(val || {}), id: val?.id || key }))
    .filter(Boolean);
}

function mergeById(primary, extra) {
  const map = new Map();
  for (const e of primary || []) map.set(e.id, e);
  for (const e of extra || []) if (!map.has(e.id)) map.set(e.id, e);
  return Array.from(map.values());
}

export function createRankingService({
  config = FIREBASE_CONFIG,
  backend = null,
  timeoutMs = 5000,
} = {}) {
  let appMod = null;
  let authMod = null;
  let dbMod = null;
  let db = null;
  let auth = null;
  let firebaseSkipUntil = 0;

  async function ensureFirebase() {
    if (!isFirebaseConfigured(config)) {
      throw new Error('firebase-unconfigured');
    }
    if (Date.now() < firebaseSkipUntil) {
      throw new Error('firebase-cooldown');
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error('offline');
    }
    if (!db || !auth || !dbMod || !authMod) {
      const base = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;
      const mods = await withTimeout(
        Promise.all([
          import(`${base}/firebase-app.js`),
          import(`${base}/firebase-auth.js`),
          import(`${base}/firebase-database.js`),
        ]),
        timeoutMs,
      );
      [appMod, authMod, dbMod] = mods;
      const apps = appMod.getApps();
      const app = apps.length > 0 ? apps[0] : appMod.initializeApp(config);
      auth = authMod.getAuth(app);
      db = dbMod.getDatabase(app);
    }
    if (!auth.currentUser) {
      await withTimeout(authMod.signInAnonymously(auth), timeoutMs);
    }
    return { db, dbMod };
  }

  async function ensureInjectedBackend() {
    if (!backend.getUid || !backend.getUid()) {
      await backend.signIn();
    }
    return backend;
  }

  async function saveEntry(rawInput) {
    const entry = sanitizeRankingEntry(rawInput);
    if (!entry) {
      return { ok: false, error: '팀 이름을 입력해 주세요. (최대 20자)' };
    }

    if (backend) {
      try {
        const b = await withTimeout(ensureInjectedBackend(), timeoutMs);
        await withTimeout(b.set(`rankings/${entry.id}`, entry), timeoutMs);
        return { ok: true, entry, storage: 'firebase' };
      } catch {
        upsertLocalEntry(entry);
        return { ok: true, entry, storage: 'local', fallback: true };
      }
    }

    if (!isFirebaseConfigured(config)) {
      const localRes = upsertLocalEntry(entry);
      return localRes.ok
        ? { ok: true, entry, storage: 'local' }
        : { ok: false, error: localRes.error };
    }

    try {
      const { db: rtdb, dbMod: mod } = await ensureFirebase();
      await withTimeout(mod.set(mod.ref(rtdb, `rankings/${entry.id}`), entry), timeoutMs);
      return { ok: true, entry, storage: 'firebase' };
    } catch {
      firebaseSkipUntil = Date.now() + FIREBASE_COOLDOWN_MS;
      const localRes = upsertLocalEntry(entry);
      return localRes.ok
        ? { ok: true, entry, storage: 'local', fallback: true }
        : { ok: false, error: localRes.error };
    }
  }

  async function saveEntries(rawList) {
    const inputs = Array.isArray(rawList) ? rawList : [];
    const saved = [];
    let failedCount = 0;
    let storage = isFirebaseConfigured(config) || backend ? 'firebase' : 'local';
    let fallback = false;

    for (const item of inputs) {
      const res = await saveEntry(item);
      if (res.ok) {
        saved.push(res.entry);
        if (res.storage === 'local') storage = 'local';
        if (res.fallback) fallback = true;
      } else {
        failedCount += 1;
      }
    }
    return {
      ok: saved.length > 0,
      saved,
      storage,
      fallback,
      failedCount,
    };
  }

  async function listEntries({ filter = 'all', limit = RANKING_LIMIT, forceRetry = false } = {}) {
    if (forceRetry) {
      firebaseSkipUntil = 0;
    }
    if (backend) {
      try {
        const b = await withTimeout(ensureInjectedBackend(), timeoutMs);
        const rawMap = await withTimeout(b.get('rankings'), timeoutMs);
        const all = mergeById(mapToEntryList(rawMap), readLocalRankings());
        return {
          ok: true,
          entries: filterAndSortRankings(all, filter, limit),
          allCount: all.length,
          storage: 'firebase',
        };
      } catch {
        const localAll = readLocalRankings();
        return {
          ok: true,
          entries: filterAndSortRankings(localAll, filter, limit),
          allCount: localAll.length,
          storage: 'local',
          fallback: true,
        };
      }
    }

    if (!isFirebaseConfigured(config)) {
      const localAll = readLocalRankings();
      return {
        ok: true,
        entries: filterAndSortRankings(localAll, filter, limit),
        allCount: localAll.length,
        storage: 'local',
      };
    }

    try {
      const { db: rtdb, dbMod: mod } = await ensureFirebase();
      const snap = await withTimeout(mod.get(mod.ref(rtdb, 'rankings')), timeoutMs);
      const all = mergeById(snap.exists() ? mapToEntryList(snap.val()) : [], readLocalRankings());
      return {
        ok: true,
        entries: filterAndSortRankings(all, filter, limit),
        allCount: all.length,
        storage: 'firebase',
      };
    } catch {
      firebaseSkipUntil = Date.now() + FIREBASE_COOLDOWN_MS;
      const localAll = readLocalRankings();
      return {
        ok: true,
        entries: filterAndSortRankings(localAll, filter, limit),
        allCount: localAll.length,
        storage: 'local',
        fallback: true,
      };
    }
  }

  async function deleteEntry(entryId) {
    const cleanId = String(entryId || '').trim();
    if (!cleanId) return { ok: false, error: '잘못된 기록 ID입니다.' };
    removeLocalEntry(cleanId);

    if (backend) {
      try {
        const b = await withTimeout(ensureInjectedBackend(), timeoutMs);
        await withTimeout(b.set(`rankings/${cleanId}`, null), timeoutMs);
        return { ok: true, storage: 'firebase' };
      } catch {
        return { ok: true, storage: 'local', fallback: true };
      }
    }

    if (!isFirebaseConfigured(config)) {
      return { ok: true, storage: 'local' };
    }

    try {
      const { db: rtdb, dbMod: mod } = await ensureFirebase();
      await withTimeout(mod.set(mod.ref(rtdb, `rankings/${cleanId}`), null), timeoutMs);
      return { ok: true, storage: 'firebase' };
    } catch {
      firebaseSkipUntil = Date.now() + FIREBASE_COOLDOWN_MS;
      return { ok: true, storage: 'local', fallback: true };
    }
  }

  async function clearAll() {
    writeLocalRankings([]);

    if (backend) {
      try {
        const b = await withTimeout(ensureInjectedBackend(), timeoutMs);
        await withTimeout(b.set('rankings', null), timeoutMs);
        return { ok: true, storage: 'firebase' };
      } catch {
        return { ok: true, storage: 'local', fallback: true };
      }
    }

    if (!isFirebaseConfigured(config)) {
      return { ok: true, storage: 'local' };
    }

    try {
      const { db: rtdb, dbMod: mod } = await ensureFirebase();
      await withTimeout(mod.set(mod.ref(rtdb, 'rankings'), null), timeoutMs);
      return { ok: true, storage: 'firebase' };
    } catch {
      firebaseSkipUntil = Date.now() + FIREBASE_COOLDOWN_MS;
      return { ok: true, storage: 'local', fallback: true };
    }
  }

  return {
    saveEntry,
    saveEntries,
    listEntries,
    deleteEntry,
    clearAll,
    isFirebaseReady: () => Boolean(backend) || isFirebaseConfigured(config),
  };
}

export const rankingService = createRankingService();

function formatShortDate(ms) {
  try {
    const d = new Date(Number(ms) || Date.now());
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${m}.${day} ${hh}:${mm}`;
  } catch {
    return '';
  }
}

/**
 * Hall of Fame Modal Controller (`#rankingModal`).
 */
export function createRankingModalController({
  service = rankingService,
  isAdminUnlocked,
  onRequestAdminUnlock,
  onLockAdmin,
  onClose,
  showNotice,
} = {}) {
  const modal = document.getElementById('rankingModal');
  if (!modal) {
    return {
      open() {},
      close() {},
      isOpen() { return false; },
      refresh() {},
      setFilter() {},
    };
  }

  const sourceChip = document.getElementById('ranking-source-chip');
  const filterTabsWrap = document.getElementById('ranking-filter-tabs');
  const filterBtns = filterTabsWrap ? Array.from(filterTabsWrap.querySelectorAll('.rank-filter-btn')) : [];
  const adminBar = document.getElementById('ranking-admin-bar');
  const listEl = document.getElementById('ranking-list');
  const statusEl = document.getElementById('ranking-status');

  const btnAdmin = document.getElementById('btn-ranking-admin');
  const btnLock = document.getElementById('btn-ranking-lock');
  const btnClearAll = document.getElementById('btn-ranking-clear-all');
  const btnRefresh = document.getElementById('btn-ranking-refresh');
  const btnClose = document.getElementById('btn-ranking-close');

  let openState = false;
  let currentFilter = 'all';
  let loadedEntries = [];
  let loadSeq = 0;
  let actionBusy = false;

  function setStatus(text, tone = 'muted') {
    if (!statusEl) return;
    statusEl.textContent = text;
    statusEl.className = `rank-status tone-${tone}`;
  }

  function syncAdminVisibility() {
    const unlocked = Boolean(isAdminUnlocked && isAdminUnlocked());
    if (adminBar) adminBar.classList.toggle('hidden', !unlocked);
    if (btnAdmin) btnAdmin.classList.toggle('hidden', unlocked);
    return unlocked;
  }

  function syncFilterTabs() {
    for (const btn of filterBtns) {
      const active = btn.dataset.filter === currentFilter;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    }
  }

  function renderList() {
    if (!listEl) return;
    const unlocked = syncAdminVisibility();
    listEl.innerHTML = '';

    if (loadedEntries.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'rank-empty';
      empty.textContent = '아직 등록된 팀 기록이 없습니다. 게임을 마치고 첫 번째 명예의 전당 주인공이 되어 보세요!';
      listEl.appendChild(empty);
      return;
    }

    loadedEntries.forEach((entry, idx) => {
      const pos = idx + 1;
      const row = document.createElement('article');
      row.className = `rank-row${pos <= 3 ? ` rank-top-${pos}` : ''}`;

      const medal = document.createElement('div');
      medal.className = `rank-badge${pos <= 3 ? ` rank-medal-${pos}` : ''}`;
      medal.textContent = pos === 1 ? '🥇' : pos === 2 ? '🥈' : pos === 3 ? '🥉' : String(pos);

      const main = document.createElement('div');
      main.className = 'rank-main';

      const titleRow = document.createElement('div');
      titleRow.className = 'rank-title-row';
      const teamEl = document.createElement('strong');
      teamEl.className = 'rank-team-name';
      teamEl.textContent = entry.teamName;

      const unitChip = document.createElement('span');
      unitChip.className = 'chip rank-unit-chip';
      unitChip.textContent = entry.unitLabel || '혼합';

      const modeChip = document.createElement('span');
      modeChip.className = `chip ${entry.mode === 'coop' ? 'chip-ok' : 'rank-mode-solo'}`;
      modeChip.textContent = entry.mode === 'coop' ? '협동' : '1인';

      titleRow.append(teamEl, unitChip, modeChip);

      const subRow = document.createElement('div');
      subRow.className = 'rank-sub-row';
      const memberPart = entry.members ? `팀원: ${entry.members}` : '팀원 미입력';
      const datePart = formatShortDate(entry.createdAt);
      subRow.textContent = datePart ? `${memberPart} · ${datePart}` : memberPart;

      main.append(titleRow, subRow);

      const metrics = document.createElement('div');
      metrics.className = 'rank-metrics';

      const scoreEl = document.createElement('strong');
      scoreEl.className = 'rank-score';
      scoreEl.textContent = `${entry.score.toLocaleString()}점`;

      const accPct = entry.quizTotal > 0 ? Math.round((entry.quizCorrect / entry.quizTotal) * 100) : 0;
      const detailEl = document.createElement('span');
      detailEl.className = 'rank-detail';
      detailEl.textContent = `요리 ${entry.dishes}건 · 퀴즈 ${entry.quizCorrect}/${entry.quizTotal} (${accPct}%)`;

      metrics.append(scoreEl, detailEl);
      row.append(medal, main, metrics);

      if (unlocked) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'rank-del-btn';
        delBtn.textContent = '삭제';
        delBtn.setAttribute('aria-label', `${entry.teamName} 기록 삭제`);
        delBtn.addEventListener('click', async () => {
          if (actionBusy || !isAdminUnlocked || !isAdminUnlocked()) return;
          if (typeof window !== 'undefined' && !window.confirm(`'${entry.teamName}' (${entry.score.toLocaleString()}점) 기록을 삭제할까요?`)) {
            return;
          }
          actionBusy = true;
          delBtn.disabled = true;
          try {
            const res = await service.deleteEntry(entry.id);
            if (res.ok) {
              if (showNotice) {
                const msg = res.fallback
                  ? `'${entry.teamName}' 기록을 이 기기에서만 삭제했습니다 (오프라인 폴백).`
                  : `'${entry.teamName}' 기록을 삭제했습니다.`;
                showNotice(msg, 'info');
              }
              await refresh();
            } else {
              delBtn.disabled = false;
              setStatus(res.error || '삭제에 실패했습니다.', 'danger');
            }
          } finally {
            actionBusy = false;
          }
        });
        row.appendChild(delBtn);
      }

      listEl.appendChild(row);
    });
  }

  async function refresh({ forceRetry = false } = {}) {
    const seq = ++loadSeq;
    syncFilterTabs();
    syncAdminVisibility();
    setStatus('랭킹을 불러오는 중...', 'info');
    const res = await service.listEntries({ filter: currentFilter, limit: RANKING_LIMIT, forceRetry });
    if (seq !== loadSeq) return;
    loadedEntries = res.entries || [];

    if (sourceChip) {
      if (res.storage === 'firebase') {
        sourceChip.textContent = 'Firebase 실시간';
        sourceChip.className = 'chip chip-ok';
      } else {
        sourceChip.textContent = res.fallback ? '로컬 저장(오프라인 폴백)' : '로컬 저장';
        sourceChip.className = 'chip chip-warn';
      }
    }

    renderList();
    const filterLabel = RANKING_FILTERS.find((f) => f.key === currentFilter)?.label || '전체';
    setStatus(
      `${filterLabel} 상위 ${loadedEntries.length}팀 표시 (최대 ${RANKING_LIMIT}팀)`,
      'muted',
    );
  }

  function setFilter(key) {
    currentFilter = RANKING_FILTERS.some((f) => f.key === key) ? key : 'all';
    refresh();
  }

  function open(defaultFilter = 'all') {
    currentFilter = RANKING_FILTERS.some((f) => f.key === defaultFilter) ? defaultFilter : 'all';
    openState = true;
    modal.classList.remove('hidden');
    refresh();
  }

  function close() {
    const wasOpen = openState;
    openState = false;
    modal.classList.add('hidden');
    if (wasOpen && onLockAdmin) onLockAdmin();
    if (wasOpen && onClose) onClose();
  }

  for (const btn of filterBtns) {
    btn.addEventListener('click', () => {
      setFilter(btn.dataset.filter);
    });
  }

  if (btnAdmin) {
    btnAdmin.addEventListener('click', () => {
      if (onRequestAdminUnlock) onRequestAdminUnlock();
    });
  }

  if (btnLock) {
    btnLock.addEventListener('click', () => {
      if (onLockAdmin) onLockAdmin();
      renderList();
      setStatus('관리자 모드를 잠갔습니다.', 'info');
    });
  }

  if (btnClearAll) {
    btnClearAll.addEventListener('click', async () => {
      if (actionBusy || !isAdminUnlocked || !isAdminUnlocked()) return;
      if (typeof window !== 'undefined' && !window.confirm('모든 팀 랭킹 기록을 초기화할까요? 이 작업은 되돌릴 수 없습니다.')) {
        return;
      }
      actionBusy = true;
      btnClearAll.disabled = true;
      try {
        const res = await service.clearAll();
        if (res.ok) {
          if (showNotice) {
            const msg = res.fallback
              ? '이 기기의 랭킹만 초기화했습니다 (오프라인 폴백).'
              : '전체 랭킹을 초기화했습니다.';
            showNotice(msg, 'info');
          }
          await refresh();
        } else {
          setStatus(res.error || '초기화에 실패했습니다.', 'danger');
        }
      } finally {
        btnClearAll.disabled = false;
        actionBusy = false;
      }
    });
  }

  if (btnRefresh) {
    btnRefresh.addEventListener('click', () => refresh({ forceRetry: true }));
  }

  if (btnClose) {
    btnClose.addEventListener('click', () => close());
  }

  return {
    open,
    close,
    isOpen() { return openState; },
    refresh,
    setFilter,
  };
}
