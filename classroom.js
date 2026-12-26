/**
 * Cooking Quiz Studio — Classroom Cooperative Mode Controller (`classroom.js`).
 *
 * Manages:
 * - Classroom Entry & Waiting Lobby Modal (`#classroomModal`)
 * - Large offline SVG QR Code Modal (`#qrModal`) via vendored `./vendor/qrcode.js`
 * - Synchronized Start Countdown Overlay (`#syncCountdownOverlay`)
 * - Network Disconnect / Reconnect Banner (`#network-banner`)
 * - Teacher Real-Time Group Monitor & Student Accuracy CSV Export (`#teacherMonitorOverlay`)
 *
 * Works with real Firebase RTDB (`firebase-config.js`) when configured, and provides
 * an explicit local Demo preview mode (`createMemoryRtdbBackend`) when unconfigured so
 * teachers can preview the entire flow with zero console/network errors.
 */

import qrcode from './vendor/qrcode.js';
import { FIREBASE_CONFIG, isFirebaseConfigured } from './firebase-config.js';
import {
  loadQuizLibrary,
  getActiveQuizSet,
  initQuizUnits,
  getAllQuizUnits,
  getQuizSetForUnits,
  loadActiveUnitIds,
  formatActiveUnitsBadge,
  loadSquadRoomAllowed,
  SOCIAL_UNIT_IDS,
} from './quiz.js';
import {
  createCloudStore,
  createFirebaseRtdbBackend,
  createMemoryRtdbBackend,
  buildClassroomCsv,
  computeMvpAwards,
  buildClassroomMvpEntries,
} from './store.js';
import { resolveRankingUnit } from './ranking.js';

function formatClock(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function extractRoomCodeFromLocation(loc) {
  const target = loc || (typeof window !== 'undefined' ? window.location : null);
  if (!target) return null;
  if (target.search) {
    const sp = new URLSearchParams(target.search);
    const code = sp.get('room');
    if (code && /^[A-Za-z0-9]{6}$/.test(code.trim())) return code.trim().toUpperCase();
  }
  if (target.hash && target.hash.startsWith('#')) {
    const hp = new URLSearchParams(target.hash.slice(1));
    const code = hp.get('room');
    if (code && /^[A-Za-z0-9]{6}$/.test(code.trim())) return code.trim().toUpperCase();
  }
  return null;
}

function buildJoinUrl(roomCode) {
  try {
    const url = new URL(window.location.href);
    url.hash = '';
    url.searchParams.delete('v');
    url.searchParams.set('room', roomCode);
    return url.toString();
  } catch {
    return `${window.location.origin}${window.location.pathname}?room=${roomCode}`;
  }
}

export function createClassroomController({ onAttachStore, onReturnSolo, getCurrentSettings, showNotice, rankingService, onOpenRanking } = {}) {
  const modal = document.getElementById('classroomModal');
  if (!modal) {
    return {
      open() {},
      openJoinWithCode() {},
      close() {},
      isModalOpen() { return false; },
      leaveActiveRoom() {},
      refreshSquadAccess() {},
      getActiveCloudStore() { return null; },
    };
  }

  // DOM refs
  const tabTeacher = document.getElementById('tab-class-teacher');
  const tabSquad = document.getElementById('tab-class-squad');
  const tabStudent = document.getElementById('tab-class-student');
  const panelTeacher = document.getElementById('class-panel-teacher');
  const panelSquad = document.getElementById('class-panel-squad');
  const panelStudent = document.getElementById('class-panel-student');
  const panelLobby = document.getElementById('class-panel-lobby');
  const classTabsWrap = document.getElementById('class-tabs-wrap');
  const firebaseStatusChip = document.getElementById('firebase-status-chip');
  const demoNotice = document.getElementById('class-demo-notice');
  const statusEl = document.getElementById('class-status');
  const btnClose = document.getElementById('btn-class-close');

  // Teacher form
  const teacherNameInput = document.getElementById('class-teacher-name');
  const groupCountSelect = document.getElementById('class-group-count');
  const maxPerGroupSelect = document.getElementById('class-max-per-group');
  const durationSelect = document.getElementById('class-duration');
  const quizSetSelect = document.getElementById('class-quiz-set');
  const triggerSelect = document.getElementById('class-quiz-trigger');
  const presetSelect = document.getElementById('class-difficulty-preset');
  const btnCreateRoom = document.getElementById('btn-class-create');
  const btnCreateDemo = document.getElementById('btn-class-create-demo');

  // Student squad room form
  const squadLockedNotice = document.getElementById('class-squad-locked-notice');
  const squadFormWrap = document.getElementById('class-squad-form-wrap');
  const squadNickInput = document.getElementById('class-squad-nick');
  const squadGroupNameInput = document.getElementById('class-squad-group-name');
  const squadCapBtns = Array.from(document.querySelectorAll('#class-squad-max-group .squad-cap-btn'));
  const squadQuizBtns = Array.from(document.querySelectorAll('#class-squad-quiz-group .squad-cap-btn'));
  const squadUnitBadge = document.getElementById('class-squad-unit-badge');
  const btnCreateSquad = document.getElementById('btn-class-create-squad');
  const btnCreateSquadDemo = document.getElementById('btn-class-create-squad-demo');

  // Student form
  const joinCodeInput = document.getElementById('class-join-code');
  const joinNickInput = document.getElementById('class-join-nick');
  const btnLookupRoom = document.getElementById('btn-class-lookup');
  const joinGroupStep = document.getElementById('class-join-group-step');
  const joinStepLabel = document.getElementById('class-join-step-label');
  const joinSquadHint = document.getElementById('class-join-squad-hint');
  const joinGroupGrid = document.getElementById('class-join-group-grid');
  const btnJoinRoom = document.getElementById('btn-class-join');

  // Lobby view
  const lobbyCodeEl = document.getElementById('lobby-room-code');
  const lobbyModeChip = document.getElementById('lobby-mode-chip');
  const lobbyMetaDesc = document.getElementById('lobby-meta-desc');
  const lobbyBody = document.getElementById('lobby-body');
  const lobbyGroupsGrid = document.getElementById('lobby-groups-grid');
  const lobbySquadQrCard = document.getElementById('lobby-squad-qr-card');
  const lobbyInlineQrSvg = document.getElementById('lobby-inline-qr-svg');
  const btnShowQr = document.getElementById('btn-show-qr');
  const btnCopyJoinLink = document.getElementById('btn-copy-join-link');
  const btnStartClassGame = document.getElementById('btn-class-start-game');
  const btnLobbyLeave = document.getElementById('btn-lobby-leave');

  // QR Modal
  const qrModal = document.getElementById('qrModal');
  const qrSvgWrap = document.getElementById('qr-svg-wrap');
  const qrCodeText = document.getElementById('qr-code-text');
  const qrUrlText = document.getElementById('qr-url-text');
  const btnQrCopy = document.getElementById('btn-qr-copy');
  const btnQrClose = document.getElementById('btn-qr-close');

  // Sync countdown & Network banner
  const syncCountdown = document.getElementById('syncCountdownOverlay');
  const syncCountdownNum = document.getElementById('sync-countdown-num');
  const networkBanner = document.getElementById('network-banner');

  // Teacher Monitor
  const monitorOverlay = document.getElementById('teacherMonitorOverlay');
  const monCode = document.getElementById('mon-room-code');
  const monTimer = document.getElementById('mon-timer');
  const monRushBadge = document.getElementById('mon-rush-badge');
  const monStatusBadge = document.getElementById('mon-status-badge');
  const monGroupsGrid = document.getElementById('mon-groups-grid');
  const monMvpSection = document.getElementById('mon-mvp-section');
  const monMvpGrid = document.getElementById('mon-mvp-grid');
  const monStudentsBody = document.getElementById('mon-students-body');
  const monRankingSection = document.getElementById('mon-ranking-section');
  const monRankList = document.getElementById('mon-rank-list');
  const monRankStatus = document.getElementById('mon-rank-status');
  const btnMonRankAll = document.getElementById('btn-mon-rank-all');
  const btnMonRanking = document.getElementById('btn-mon-ranking');
  const btnMonQr = document.getElementById('btn-mon-qr');
  const btnMonCsv = document.getElementById('btn-mon-csv');
  const btnMonEnd = document.getElementById('btn-mon-end');
  const btnMonRestart = document.getElementById('btn-mon-restart');
  const btnMonLeave = document.getElementById('btn-mon-leave');

  let modalOpen = false;
  let qrOpen = false;
  let monitorOpen = false;
  let cloud = null;
  let roomUnsub = null;
  let connUnsub = null;
  let selectedJoinGroupId = null;
  let foundRoomInfo = null;
  let uiTimer = null;
  let autoEndStartAt = 0;
  let lastRankSnap = null;
  let renderedRankKey = '';
  const registeredGroupKeys = new Set();
  const inFlightGroupKeys = new Set();
  const monRankDrafts = new Map();
  let rankBatchBusy = false;
  let createBusy = false;
  let joinBusy = false;
  let roundActionBusy = false;
  let squadCreateBusy = false;
  let lookupBusy = false;
  let selectedSquadMax = 4;
  const SQUAD_QUIZ_OPTIONS = ['social_5_2_unit1', 'social_5_2_unit2', 'social_5_2_unit3', 'sample-general-10'];
  let selectedSquadQuizId = 'social_5_2_unit1';
  let closingRoom = false;
  let renderedInlineQrCode = '';
  const demoSharedRoot = { data: {}, watchers: new Set(), connWatchers: new Set(), connected: true, uidSeq: 0 };

  function cleanupIdleCloud() {
    if (!cloud || cloud.getRoomSnapshot?.()?.roomCode) return;
    if (uiTimer) { clearInterval(uiTimer); uiTimer = null; }
    if (roomUnsub) { roomUnsub(); roomUnsub = null; }
    if (connUnsub) { connUnsub(); connUnsub = null; }
    cloud.dispose?.();
    cloud = null;
  }

  function setStatus(msg, tone = 'muted') {
    statusEl.textContent = msg;
    statusEl.className = `class-status tone-${tone}`;
  }

  function refreshSquadPanel() {
    const allowed = loadSquadRoomAllowed();
    if (tabSquad) {
      tabSquad.classList.toggle('locked', !allowed);
      tabSquad.textContent = allowed ? '모둠방 만들기 (2~4명)' : '🔒 모둠방 만들기';
    }
    if (squadLockedNotice) squadLockedNotice.classList.toggle('hidden', allowed);
    if (squadFormWrap) squadFormWrap.classList.toggle('hidden', !allowed);
    if (squadQuizBtns.length > 0) {
      const units = getAllQuizUnits();
      const unitMap = new Map(units.map((u) => [u.id, u]));
      for (const btn of squadQuizBtns) {
        const uid = btn.dataset.unit;
        const unit = unitMap.get(uid);
        const baseLabel = uid === 'social_5_2_unit1'
          ? '1단원'
          : uid === 'social_5_2_unit2'
            ? '2단원'
            : uid === 'social_5_2_unit3'
              ? '3단원'
              : '요리 상식';
        const cnt = unit?.questions?.length || 0;
        btn.textContent = cnt > 0 ? `${baseLabel} (${cnt})` : baseLabel;
        const active = uid === selectedSquadQuizId;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', String(active));
      }
    }
    if (squadUnitBadge) {
      const activeIds = loadActiveUnitIds();
      const activeSet = getQuizSetForUnits(activeIds);
      squadUnitBadge.textContent = `${formatActiveUnitsBadge(activeIds)} (${activeSet.questions.length}문항)`;
    }
  }

  function refreshFirebaseBanner() {
    const ready = isFirebaseConfigured(FIREBASE_CONFIG);
    firebaseStatusChip.textContent = ready ? 'Firebase 연결 준비됨' : 'Firebase 미설정 (로컬 1인 정상 동작)';
    firebaseStatusChip.className = `chip ${ready ? 'chip-ok' : 'chip-warn'}`;
    demoNotice.classList.toggle('hidden', ready);
    btnCreateRoom.classList.toggle('hidden', !ready);
    btnCreateDemo.textContent = ready ? '데모로 미리보기' : '로컬 데모로 학급방 미리보기';
    if (btnCreateSquad) btnCreateSquad.classList.toggle('hidden', !ready);
    if (btnCreateSquadDemo) {
      btnCreateSquadDemo.textContent = ready ? '데모로 미리보기' : '로컬 데모로 모둠방 미리보기';
    }
  }

  function populateQuizSets() {
    const units = getAllQuizUnits();
    const unitMap = new Map(units.map((u) => [u.id, u]));
    quizSetSelect.innerHTML = '';

    // Core 4 multiplayer quiz choices: 1단원, 2단원, 3단원, 요리 상식
    const coreIds = ['social_5_2_unit1', 'social_5_2_unit2', 'social_5_2_unit3', 'sample-general-10'];
    const added = new Set();
    for (const id of coreIds) {
      const u = unitMap.get(id);
      if (!u) continue;
      added.add(id);
      const opt = document.createElement('option');
      opt.value = `unit:${u.id}`;
      opt.textContent = `${u.shortLabel} · ${u.title} (${u.questions.length}문항)`;
      quizSetSelect.appendChild(opt);
    }

    const hasAllSocial = SOCIAL_UNIT_IDS.every((id) => unitMap.has(id));
    if (hasAllSocial) {
      const socialSet = getQuizSetForUnits(SOCIAL_UNIT_IDS);
      const socialOpt = document.createElement('option');
      socialOpt.value = '__social_all__';
      socialOpt.textContent = `1~3단원 전체 혼합 (${socialSet.questions.length}문항)`;
      quizSetSelect.appendChild(socialOpt);
    }

    for (const u of units) {
      if (added.has(u.id)) continue;
      const opt = document.createElement('option');
      opt.value = `unit:${u.id}`;
      opt.textContent = `${u.shortLabel} · ${u.title} (${u.questions.length}문항)`;
      quizSetSelect.appendChild(opt);
    }

    const curSettings = getCurrentSettings ? getCurrentSettings() : {};
    triggerSelect.value = curSettings.quizTrigger || 'serve';
    if (curSettings.difficultyPreset && ['easy', 'normal', 'hard'].includes(curSettings.difficultyPreset)) {
      presetSelect.value = curSettings.difficultyPreset;
    }
    refreshSquadPanel();
  }

  function showTab(tab) {
    const isTeacher = tab === 'teacher';
    const isSquad = tab === 'squad';
    const isStudent = tab === 'student';
    tabTeacher.classList.toggle('active', isTeacher);
    tabTeacher.setAttribute('aria-selected', String(isTeacher));
    if (tabSquad) {
      tabSquad.classList.toggle('active', isSquad);
      tabSquad.setAttribute('aria-selected', String(isSquad));
    }
    tabStudent.classList.toggle('active', isStudent);
    tabStudent.setAttribute('aria-selected', String(isStudent));
    panelTeacher.classList.toggle('hidden', !isTeacher);
    if (panelSquad) panelSquad.classList.toggle('hidden', !isSquad);
    panelStudent.classList.toggle('hidden', !isStudent);
    panelLobby.classList.add('hidden');
    classTabsWrap.classList.remove('hidden');
    if (isSquad) refreshSquadPanel();
  }

  function initCloudInstance(useDemo = false) {
    if (roomUnsub) { roomUnsub(); roomUnsub = null; }
    if (connUnsub) { connUnsub(); connUnsub = null; }
    if (cloud) {
      cloud.dispose?.();
      cloud = null;
    }

    const backend = useDemo || !isFirebaseConfigured(FIREBASE_CONFIG)
      ? createMemoryRtdbBackend(demoSharedRoot)
      : createFirebaseRtdbBackend(FIREBASE_CONFIG);

    cloud = createCloudStore({ backend, config: FIREBASE_CONFIG });

    connUnsub = cloud.onConnectionChange(({ connected, reconnected }) => {
      if (!connected) {
        networkBanner.className = 'network-banner offline';
        networkBanner.textContent = '네트워크 연결이 끊겼어요. 자동으로 재연결 중입니다...';
      } else if (reconnected) {
        networkBanner.className = 'network-banner reconnected';
        networkBanner.textContent = '네트워크에 다시 연결되었습니다!';
      } else {
        networkBanner.className = 'network-banner hidden';
      }
    });

    roomUnsub = cloud.onRoomChange((snap) => {
      if (!snap.roomCode || !snap.meta) return;
      if (snap.meta.status === 'closed') {
        if (!closingRoom) {
          closingRoom = true;
          foundRoomInfo = null;
          selectedJoinGroupId = null;
          leaveActiveRoom()
            .then(() => {
              close();
              const closedMsg = '방장이 방을 나가 소규모 모둠방이 종료되었습니다. 처음 화면으로 돌아갑니다.';
              setStatus(closedMsg, 'warn');
              if (showNotice) showNotice(closedMsg, 'warn');
            })
            .finally(() => {
              closingRoom = false;
            });
        }
        return;
      }

      renderLobby(snap);
      renderMonitor(snap);

      if (snap.role === 'teacher' && (snap.meta.status === 'playing' || snap.meta.status === 'finished')) {
        modal.classList.add('hidden');
        modalOpen = false;
        monitorOverlay.classList.remove('hidden');
        monitorOpen = true;
      }

      if (snap.role === 'student' && snap.meta.status === 'playing') {
        modal.classList.add('hidden');
        modalOpen = false;
      }
    });

    if (uiTimer) clearInterval(uiTimer);
    uiTimer = setInterval(() => {
      if (!cloud) return;
      const snap = cloud.getRoomSnapshot();
      if (!snap.roomCode || !snap.meta) return;

      // Sync 3-2-1 start countdown for students & teacher
      if (snap.meta.status === 'playing' && snap.countdownMs > 0) {
        syncCountdown.classList.remove('hidden');
        const n = Math.ceil(snap.countdownMs / 1000);
        syncCountdownNum.textContent = n > 0 ? String(n) : '시작!';
      } else {
        syncCountdown.classList.add('hidden');
      }

      // Live timer update on teacher monitor
      if (monitorOpen) {
        monTimer.textContent = formatClock(snap.timeLeftSec);
        const isRush = snap.meta.status === 'playing' && snap.timeLeftSec <= 45 && snap.timeLeftSec > 0;
        monRushBadge.classList.toggle('hidden', !isRush);
        if (
          snap.role === 'teacher'
          && snap.meta.status === 'playing'
          && snap.meta.endAt > 0
          && snap.timeLeftSec <= 0
          && autoEndStartAt !== snap.meta.startAt
        ) {
          autoEndStartAt = snap.meta.startAt;
          cloud.endRoomGame().catch(() => {});
        }
      }
    }, 150);

    return cloud;
  }

  function renderLobby(snap) {
    if (!snap?.meta) return;
    const isSquad = snap.meta.roomType === 'squad';
    const isHost = Boolean(snap.localUid && snap.meta.hostUid === snap.localUid);
    lobbyCodeEl.textContent = snap.roomCode;
    lobbyModeChip.textContent = snap.backendType === 'memory' ? '로컬 데모 미리보기' : 'Firebase 실시간';
    lobbyModeChip.className = `chip ${snap.backendType === 'memory' ? 'chip-warn' : 'chip-ok'}`;
    const qTitle = snap.quizSet?.title || '퀴즈 세트';
    const qCount = snap.quizSet?.questions?.length || 0;
    lobbyMetaDesc.textContent = isSquad
      ? `소규모 모둠방 · 최대 ${snap.meta.maxPerGroup}명 · ${Math.round(snap.meta.durationSec / 60)}분 · ${qTitle} (${qCount}문항)`
      : `${snap.meta.groupCount}모둠 · 최대 ${snap.meta.maxPerGroup}명/모둠 · ${Math.round(snap.meta.durationSec / 60)}분 · ${qTitle} (${qCount}문항)`;

    if (lobbyBody) lobbyBody.classList.toggle('is-squad', isSquad);
    if (lobbySquadQrCard) lobbySquadQrCard.classList.toggle('hidden', !isSquad);
    if (isSquad && lobbyInlineQrSvg && snap.roomCode && renderedInlineQrCode !== snap.roomCode) {
      const qr = qrcode(0, 'M');
      qr.addData(buildJoinUrl(snap.roomCode));
      qr.make();
      lobbyInlineQrSvg.innerHTML = qr.createSvgTag(4, 2);
      renderedInlineQrCode = snap.roomCode;
    }

    lobbyGroupsGrid.innerHTML = '';
    const gIds = Object.keys(snap.groups || {}).sort();
    let totalPlayers = 0;
    for (const gid of gIds) {
      const grp = snap.groups[gid];
      const players = Object.values(grp.players || {});
      totalPlayers += players.length;
      const isMine = snap.role === 'student' && snap.myGroupId === gid;

      const card = document.createElement('div');
      card.className = `lobby-group-card${isMine ? ' mine' : ''}`;

      const head = document.createElement('div');
      head.className = 'lobby-group-head';
      const title = document.createElement('strong');
      title.textContent = grp.name || gid;
      const cap = document.createElement('span');
      cap.textContent = `${players.length}/${snap.meta.maxPerGroup}명`;
      head.append(title, cap);

      const roster = document.createElement('div');
      roster.className = 'lobby-roster';
      if (players.length === 0) {
        const empty = document.createElement('span');
        empty.className = 'roster-empty';
        empty.textContent = '참여 대기 중';
        roster.appendChild(empty);
      } else {
        for (const p of players) {
          const pill = document.createElement('span');
          pill.className = 'roster-pill';
          const dot = document.createElement('span');
          dot.className = 'roster-dot';
          dot.style.background = p.color || '#D95B38';
          pill.append(dot, document.createTextNode(p.name || '셰프'));
          if (isSquad && p.id === snap.meta.hostUid) {
            const hostBadge = document.createElement('span');
            hostBadge.className = 'roster-host-badge';
            hostBadge.textContent = '👑 방장';
            pill.appendChild(hostBadge);
          }
          roster.appendChild(pill);
        }
      }

      card.append(head, roster);

      if (!isSquad && snap.role === 'student' && !isMine && snap.meta.status === 'lobby') {
        const moveBtn = document.createElement('button');
        moveBtn.type = 'button';
        moveBtn.className = 'mini-btn';
        moveBtn.textContent = '이 모둠으로 이동';
        moveBtn.disabled = players.length >= snap.meta.maxPerGroup;
        moveBtn.addEventListener('click', async () => {
          try {
            const res = await cloud.switchGroup(gid);
            if (!res.ok) setStatus(res.error, 'danger');
            else setStatus(`${grp.name}으로 이동했습니다.`, 'ok');
          } catch (err) {
            setStatus(err?.message || '모둠을 이동하지 못했습니다.', 'danger');
          }
        });
        card.appendChild(moveBtn);
      }

      lobbyGroupsGrid.appendChild(card);
    }

    const canStart = snap.role === 'teacher' || (isSquad && isHost);
    btnStartClassGame.classList.toggle('hidden', !canStart);
    if (isSquad) {
      btnStartClassGame.textContent = '🍳 게임 시작';
      btnStartClassGame.disabled = totalPlayers < 1;
    } else {
      btnStartClassGame.textContent = snap.backendType === 'memory'
        ? '게임 시작 (모니터 미리보기)'
        : '전체 게임 시작';
      btnStartClassGame.disabled = false;
    }
  }

  function renderMonitor(snap) {
    if (!snap?.meta || snap.role !== 'teacher') return;
    monCode.textContent = snap.roomCode;
    monTimer.textContent = formatClock(snap.timeLeftSec);
    monStatusBadge.textContent = snap.meta.status === 'finished' ? '라운드 종료' : snap.meta.status === 'playing' ? '진행 중' : '대기실';
    monStatusBadge.className = `chip ${snap.meta.status === 'playing' ? 'chip-ok' : snap.meta.status === 'finished' ? 'chip-mode' : ''}`;
    btnMonEnd.classList.toggle('hidden', snap.meta.status !== 'playing');
    btnMonRestart.classList.toggle('hidden', snap.meta.status === 'playing');

    const groupList = Object.values(snap.groups || {}).sort((a, b) => (b.score || 0) - (a.score || 0));
    const membersList = Object.values(snap.members || {}).filter((m) => m && m.role === 'student');

    monGroupsGrid.innerHTML = '';
    groupList.forEach((grp, idx) => {
      const card = document.createElement('article');
      card.className = 'mon-group-card';

      const head = document.createElement('div');
      head.className = 'mon-group-head';
      const rank = document.createElement('span');
      rank.className = 'mon-rank';
      rank.textContent = `${idx + 1}위`;
      const name = document.createElement('strong');
      name.textContent = grp.name || grp.id;
      const score = document.createElement('span');
      score.className = 'mon-score';
      score.textContent = `${(grp.score || 0).toLocaleString()}점`;
      head.append(rank, name, score);

      const stats = document.createElement('div');
      stats.className = 'mon-group-stats';
      stats.innerHTML = `
        <span>완성 <strong>${grp.servedCount || 0}</strong>건</span>
        <span>콤보 <strong>${grp.maxCombo || 0}</strong></span>
        <span>주문 <strong>${Array.isArray(grp.orders) ? grp.orders.length : 0}</strong>/3</span>
      `;

      const roster = document.createElement('div');
      roster.className = 'lobby-roster';
      const groupMembers = membersList.filter((m) => m.groupId === grp.id);
      if (groupMembers.length === 0) {
        const em = document.createElement('span');
        em.className = 'roster-empty';
        em.textContent = '접속 학생 없음';
        roster.appendChild(em);
      } else {
        for (const m of groupMembers) {
          const pill = document.createElement('span');
          pill.className = 'roster-pill';
          const dot = document.createElement('span');
          dot.className = 'roster-dot';
          dot.style.background = m.color || '#D95B38';
          pill.append(dot, document.createTextNode(m.name || '학생'));
          roster.appendChild(pill);
        }
      }

      card.append(head, stats, roster);
      monGroupsGrid.appendChild(card);
    });

    monStudentsBody.innerHTML = '';
    const sortedStudents = membersList.sort((a, b) => String(a.groupId || '').localeCompare(String(b.groupId || '')));
    if (sortedStudents.length === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 6;
      td.className = 'mon-empty-cell';
      td.textContent = '입장한 학생이 없습니다. QR 코드 또는 6자리 코드로 학생을 초대해 보세요.';
      tr.appendChild(td);
      monStudentsBody.appendChild(tr);
    } else {
      for (const m of sortedStudents) {
        const grp = snap.groups?.[m.groupId] || null;
        const grpName = grp?.name || m.groupId || '-';
        const grpPlayer = grp?.players?.[m.uid] || null;
        const st = m.stats || {};
        const asked = Number(st.quizAsked) || 0;
        const correct = Number(st.quizCorrect) || 0;
        const wrong = Number(st.quizWrong) || 0;
        const safeInt = (v) => {
          const n = Number(v);
          return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
        };
        const askedCount = safeInt(asked);
        const correctCount = safeInt(correct);
        const wrongCount = safeInt(wrong);
        const total = askedCount + wrongCount;
        const acc = total > 0 ? `${((correctCount / total) * 100).toFixed(1)}%` : '-';
        const chopped = safeInt(st.chopped);
        const served = safeInt(st.served);
        const washed = safeInt(st.washed);
        const dashed = safeInt(st.dashed);
        const bonked = Math.max(safeInt(st.bonked), safeInt(grpPlayer?.bonkCount));
        const contribText = `손질 ${chopped} · 서빙 ${served} · 설거지 ${washed} · 대시 ${dashed}${bonked > 0 ? ` · 꽈당 ${bonked}` : ''}`;

        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td></td><td></td>
          <td>${askedCount}회 (${correctCount}정답)</td>
          <td>${acc}</td>
          <td>${safeInt(st.interactions)}회</td>
          <td></td>
        `;
        tr.children[0].textContent = grpName;
        tr.children[1].textContent = m.name || '학생';
        tr.children[5].textContent = contribText;
        monStudentsBody.appendChild(tr);
      }
    }

    renderMonitorMvp(snap);
    renderMonitorRanking(snap);
  }

  function renderMonitorMvp(snap) {
    if (!monMvpSection || !monMvpGrid) return;
    if (snap?.meta?.status !== 'finished') {
      monMvpSection.classList.add('hidden');
      monMvpGrid.innerHTML = '';
      return;
    }
    const awards = computeMvpAwards(buildClassroomMvpEntries(snap), { mode: 'coop' });
    monMvpGrid.innerHTML = '';
    monMvpSection.classList.toggle('hidden', awards.length === 0);
    for (const award of awards) {
      const card = document.createElement('article');
      card.className = 'mvp-card';
      card.dataset.award = award.key;

      const title = document.createElement('div');
      title.className = 'mvp-title';
      title.textContent = award.fullTitle;
      card.appendChild(title);

      const winRow = document.createElement('div');
      winRow.className = 'mvp-winner-row';
      const winner = document.createElement('span');
      winner.className = 'mvp-winner';
      winner.textContent = award.winnerLabel;
      winRow.appendChild(winner);
      if (award.winnerGroupLabel) {
        const gTag = document.createElement('span');
        gTag.className = 'mvp-group-tag';
        gTag.textContent = award.winnerGroupLabel;
        winRow.appendChild(gTag);
      }
      card.appendChild(winRow);

      const metric = document.createElement('div');
      metric.className = 'mvp-metric';
      metric.textContent = award.detail;
      card.appendChild(metric);

      monMvpGrid.appendChild(card);
    }
  }

  // ---------------- Team Ranking registration (teacher monitor, round end) ----------------
  function getRankRoundKey(snap) {
    return `${snap.roomCode}:${snap.meta?.startAt || 0}`;
  }

  function buildGroupRankEntries(snap) {
    const safeInt = (v) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
    };
    const roundKey = getRankRoundKey(snap);
    const { unitKey, unitLabel } = resolveRankingUnit(snap.meta?.activeUnitIds, snap.quizSet?.title || '');
    const membersList = Object.values(snap.members || {}).filter((m) => m && m.role === 'student');
    const groupList = Object.values(snap.groups || {})
      .filter(Boolean)
      .sort((a, b) => safeInt(b.score) - safeInt(a.score));

    return groupList.map((grp) => {
      const gm = membersList.filter((m) => m.groupId === grp.id);
      let quizCorrect = 0;
      let quizTotal = 0;
      for (const m of gm) {
        const st = m.stats || {};
        quizCorrect += safeInt(st.quizCorrect);
        quizTotal += safeInt(st.quizAsked) + safeInt(st.quizWrong);
      }
      quizTotal = Math.max(quizCorrect, quizTotal);
      const draftKey = `${roundKey}:${grp.id}`;
      const draft = monRankDrafts.get(draftKey) || {};
      const defaultTeam = String(grp.name || grp.id || '모둠').slice(0, 20);
      const defaultMembers = gm.map((m) => m.name || '학생').join(', ').slice(0, 40);
      return {
        draftKey,
        group: grp,
        teamName: draft.teamName !== undefined ? draft.teamName : defaultTeam,
        members: draft.members !== undefined ? draft.members : defaultMembers,
        score: safeInt(grp.score),
        dishes: safeInt(grp.servedCount),
        quizCorrect,
        quizTotal,
        unitKey,
        unitLabel,
      };
    });
  }

  function toRankPayload(item) {
    return {
      teamName: String(item.teamName || '').trim().slice(0, 20),
      members: String(item.members || '').trim().slice(0, 40),
      score: item.score,
      dishes: item.dishes,
      quizCorrect: item.quizCorrect,
      quizTotal: item.quizTotal,
      unitKey: item.unitKey,
      unitLabel: item.unitLabel,
      mode: 'coop',
      createdAt: Date.now(),
    };
  }

  function setMonRankStatus(text, tone = 'muted') {
    if (!monRankStatus) return;
    monRankStatus.textContent = text;
    monRankStatus.className = `rank-inline-status tone-${tone}`;
  }

  function storageMsg(res) {
    return res.storage === 'firebase' ? 'Firebase에 저장' : (res.fallback ? '오프라인이라 이 기기에 저장' : '이 기기에 저장');
  }

  function syncRankAllButton(items) {
    if (!btnMonRankAll || rankBatchBusy) return;
    const pending = items.filter((it) => !registeredGroupKeys.has(it.draftKey));
    btnMonRankAll.disabled = pending.length === 0;
    btnMonRankAll.textContent = pending.length === 0 ? '전체 등록 완료' : '전체 모둠 일괄 랭킹 등록';
  }

  function renderMonitorRanking(snap, force = false) {
    if (!monRankingSection || !monRankList) return;
    const finished = snap?.meta?.status === 'finished';
    monRankingSection.classList.toggle('hidden', !finished);
    if (!finished) {
      renderedRankKey = '';
      return;
    }
    lastRankSnap = snap;
    const roundKey = getRankRoundKey(snap);
    const items = buildGroupRankEntries(snap);
    if (!force && renderedRankKey === roundKey) {
      for (const it of items) {
        const statsEl = monRankList.querySelector(`[data-draft-key="${it.draftKey}"]`);
        if (statsEl) {
          statsEl.textContent = `${it.score.toLocaleString()}점 · 요리 ${it.dishes} · 퀴즈 ${it.quizCorrect}/${it.quizTotal}`;
        }
      }
      syncRankAllButton(items);
      return;
    }
    renderedRankKey = roundKey;
    if (!force) {
      setMonRankStatus('팀명·팀원을 확인한 뒤 등록해 주세요.', 'muted');
    }
    monRankList.innerHTML = '';

    if (items.length === 0) {
      const em = document.createElement('div');
      em.className = 'rank-empty';
      em.textContent = '등록할 모둠이 없습니다.';
      monRankList.appendChild(em);
    }

    items.forEach((item, idx) => {
      const done = registeredGroupKeys.has(item.draftKey);
      const row = document.createElement('div');
      row.className = 'mon-rank-row';

      const pos = document.createElement('span');
      pos.className = 'mon-rank';
      pos.textContent = `${idx + 1}위`;

      const teamInput = document.createElement('input');
      teamInput.type = 'text';
      teamInput.className = 'mon-rank-input';
      teamInput.maxLength = 20;
      teamInput.value = item.teamName;
      teamInput.placeholder = '팀명 (필수)';
      teamInput.setAttribute('aria-label', `${item.group.name || item.group.id} 팀명`);

      const memInput = document.createElement('input');
      memInput.type = 'text';
      memInput.className = 'mon-rank-input';
      memInput.maxLength = 40;
      memInput.value = item.members;
      memInput.placeholder = '팀원 이름 (선택)';
      memInput.setAttribute('aria-label', `${item.group.name || item.group.id} 팀원`);

      const saveDraft = () => {
        monRankDrafts.set(item.draftKey, { teamName: teamInput.value, members: memInput.value });
      };
      teamInput.addEventListener('input', saveDraft);
      memInput.addEventListener('input', saveDraft);

      const stats = document.createElement('span');
      stats.className = 'mon-rank-stats';
      stats.dataset.draftKey = item.draftKey;
      stats.textContent = `${item.score.toLocaleString()}점 · 요리 ${item.dishes} · 퀴즈 ${item.quizCorrect}/${item.quizTotal}`;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gold-btn mon-rank-btn';
      btn.textContent = done ? '등록 완료' : '등록';
      btn.disabled = done;
      teamInput.disabled = done;
      memInput.disabled = done;
      btn.addEventListener('click', async () => {
        if (!rankingService || rankBatchBusy || registeredGroupKeys.has(item.draftKey) || inFlightGroupKeys.has(item.draftKey)) return;
        const latest = (lastRankSnap ? buildGroupRankEntries(lastRankSnap).find((x) => x.draftKey === item.draftKey) : null) || item;
        const payload = toRankPayload({ ...latest, teamName: teamInput.value, members: memInput.value });
        if (!payload.teamName) {
          setMonRankStatus('팀명을 입력해 주세요.', 'warn');
          teamInput.focus();
          return;
        }
        const activeRoundKey = roundKey;
        inFlightGroupKeys.add(item.draftKey);
        btn.disabled = true;
        btn.textContent = '등록 중...';
        try {
          const res = await rankingService.saveEntry(payload);
          if (!lastRankSnap || getRankRoundKey(lastRankSnap) !== activeRoundKey) return;
          if (res.ok) {
            registeredGroupKeys.add(item.draftKey);
            setMonRankStatus(`'${payload.teamName}' 랭킹 등록 완료 (${storageMsg(res)})`, 'ok');
            renderMonitorRanking(lastRankSnap, true);
          } else {
            btn.disabled = false;
            btn.textContent = '등록';
            setMonRankStatus(res.error || '등록에 실패했습니다.', 'danger');
          }
        } catch {
          if (lastRankSnap && getRankRoundKey(lastRankSnap) === activeRoundKey) {
            btn.disabled = false;
            btn.textContent = '등록';
            setMonRankStatus('등록 중 오류가 발생했습니다.', 'danger');
          }
        } finally {
          inFlightGroupKeys.delete(item.draftKey);
        }
      });

      row.append(pos, teamInput, memInput, stats, btn);
      monRankList.appendChild(row);
    });

    syncRankAllButton(items);
  }

  if (btnMonRankAll) {
    btnMonRankAll.addEventListener('click', async () => {
      if (rankBatchBusy || !rankingService || !lastRankSnap) return;
      const activeRoundKey = getRankRoundKey(lastRankSnap);
      const items = buildGroupRankEntries(lastRankSnap)
        .filter((it) => !registeredGroupKeys.has(it.draftKey) && !inFlightGroupKeys.has(it.draftKey));
      const valid = items.filter((it) => String(it.teamName || '').trim());
      if (valid.length === 0) {
        setMonRankStatus(items.length === 0 ? '이미 모든 모둠을 등록했거나 등록 중입니다.' : '팀명을 입력해 주세요.', 'warn');
        return;
      }
      btnMonRankAll.disabled = true;
      btnMonRankAll.textContent = '등록 중...';
      rankBatchBusy = true;
      let okCount = 0;
      let lastRes = null;
      try {
        for (const it of valid) {
          if (!lastRankSnap || getRankRoundKey(lastRankSnap) !== activeRoundKey) break;
          if (registeredGroupKeys.has(it.draftKey) || inFlightGroupKeys.has(it.draftKey)) continue;
          const latest = buildGroupRankEntries(lastRankSnap).find((x) => x.draftKey === it.draftKey) || it;
          const payload = toRankPayload(latest);
          if (!payload.teamName) continue;
          inFlightGroupKeys.add(it.draftKey);
          try {
            const res = await rankingService.saveEntry(payload);
            if (res.ok) {
              registeredGroupKeys.add(it.draftKey);
              okCount += 1;
              lastRes = res;
            }
          } finally {
            inFlightGroupKeys.delete(it.draftKey);
          }
        }
      } finally {
        rankBatchBusy = false;
      }
      if (!lastRankSnap || getRankRoundKey(lastRankSnap) !== activeRoundKey) return;
      const skipped = items.length - valid.length;
      setMonRankStatus(
        okCount > 0
          ? `${okCount}개 모둠 일괄 등록 완료 (${storageMsg(lastRes)})${skipped > 0 ? ` · 팀명 없는 ${skipped}개 모둠 제외` : ''}`
          : '등록에 실패했습니다.',
        okCount > 0 ? 'ok' : 'danger',
      );
      renderMonitorRanking(lastRankSnap, true);
    });
  }

  if (btnMonRanking) {
    btnMonRanking.addEventListener('click', () => {
      if (onOpenRanking) onOpenRanking();
    });
  }

  function openQrModal() {
    if (!cloud) return;
    const snap = cloud.getRoomSnapshot();
    if (!snap.roomCode) return;
    const joinUrl = buildJoinUrl(snap.roomCode);

    const qr = qrcode(0, 'M');
    qr.addData(joinUrl);
    qr.make();
    qrSvgWrap.innerHTML = qr.createSvgTag(7, 2);
    qrCodeText.textContent = snap.roomCode.split('').join(' ');
    qrUrlText.textContent = joinUrl;

    qrModal.classList.remove('hidden');
    qrOpen = true;
  }

  async function copyText(text, okMsg) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        if (showNotice) showNotice(okMsg, 'success');
        setStatus(okMsg, 'ok');
        return;
      }
    } catch {
      // Fallback below
    }
    setStatus(`링크: ${text}`, 'info');
  }

  async function handleCreateRoom(useDemo = false) {
    if (createBusy) return;
    createBusy = true;
    btnCreateRoom.disabled = true;
    btnCreateDemo.disabled = true;
    try {
      setStatus(useDemo ? '로컬 데모 학급방을 준비하는 중...' : 'Firebase 학급방을 생성하는 중...', 'info');
      await initQuizUnits();
      const instance = initCloudInstance(useDemo);
      const choice = quizSetSelect.value;
      let roomActiveUnitIds = loadActiveUnitIds();
      let chosenSet = null;
      if (choice === '__social_all__') {
        roomActiveUnitIds = [...SOCIAL_UNIT_IDS];
        chosenSet = getQuizSetForUnits(roomActiveUnitIds);
      } else if (choice && choice.startsWith('unit:')) {
        roomActiveUnitIds = [choice.slice(5)];
        chosenSet = getQuizSetForUnits(roomActiveUnitIds);
      } else {
        chosenSet = getQuizSetForUnits(roomActiveUnitIds);
      }
      if (!chosenSet || !Array.isArray(chosenSet.questions) || chosenSet.questions.length === 0) {
        const lib = loadQuizLibrary();
        chosenSet = getActiveQuizSet(lib);
      }

      const res = await instance.createRoom({
        teacherName: teacherNameInput.value.trim() || '선생님',
        groupCount: Number(groupCountSelect.value),
        maxPerGroup: Number(maxPerGroupSelect.value),
        durationSec: Number(durationSelect.value),
        quizSet: chosenSet,
        activeUnitIds: roomActiveUnitIds,
        quizTrigger: triggerSelect.value || 'serve',
        difficultyPreset: presetSelect.value,
      });

      if (!res.ok) {
        cleanupIdleCloud();
        setStatus(res.error || '학급방 생성에 실패했습니다.', 'danger');
        return;
      }

      classTabsWrap.classList.add('hidden');
      panelTeacher.classList.add('hidden');
      if (panelSquad) panelSquad.classList.add('hidden');
      panelStudent.classList.add('hidden');
      panelLobby.classList.remove('hidden');
      renderLobby(res.room);
      setStatus(`방 코드 ${res.roomCode} 생성 완료! 학생들에게 공유해 주세요.`, 'ok');
    } catch (err) {
      cleanupIdleCloud();
      setStatus(err?.message || 'Firebase 연결 오류. FIREBASE_SETUP.md를 확인해 주세요.', 'danger');
    } finally {
      createBusy = false;
      btnCreateRoom.disabled = false;
      btnCreateDemo.disabled = false;
    }
  }

  btnCreateRoom.addEventListener('click', () => handleCreateRoom(false));
  btnCreateDemo.addEventListener('click', () => handleCreateRoom(true));

  async function handleCreateSquadRoom(useDemo = false) {
    if (!loadSquadRoomAllowed()) {
      refreshSquadPanel();
      setStatus('선생님이 학생 소규모 모둠방 만들기를 잠가 두었습니다.', 'warn');
      return;
    }
    if (squadCreateBusy) return;
    const nick = squadNickInput?.value.trim() || '';
    if (!nick) {
      setStatus('내 닉네임을 입력해 주세요.', 'warn');
      squadNickInput?.focus();
      return;
    }
    const groupName = squadGroupNameInput?.value.trim() || '1모둠';
    const maxPlayers = selectedSquadMax;

    squadCreateBusy = true;
    if (btnCreateSquad) btnCreateSquad.disabled = true;
    if (btnCreateSquadDemo) btnCreateSquadDemo.disabled = true;
    try {
      setStatus(useDemo ? '로컬 데모 모둠방을 준비하는 중...' : '소규모 모둠방을 생성하는 중...', 'info');
      await initQuizUnits();
      const activeUnitIds = [selectedSquadQuizId];
      let chosenSet = getQuizSetForUnits(activeUnitIds);
      if (!chosenSet || !Array.isArray(chosenSet.questions) || chosenSet.questions.length === 0) {
        const lib = loadQuizLibrary();
        chosenSet = getActiveQuizSet(lib);
      }
      const curSettings = getCurrentSettings ? getCurrentSettings() : {};
      const instance = initCloudInstance(useDemo);
      const res = await instance.createSquadRoom({
        nickname: nick,
        groupName,
        maxPlayers,
        durationSec: 180,
        quizSet: chosenSet,
        activeUnitIds,
        quizTrigger: curSettings.quizTrigger || 'serve',
        difficultyPreset: curSettings.difficultyPreset || 'normal',
      });
      if (!res.ok) {
        cleanupIdleCloud();
        setStatus(res.error || '모둠방 생성에 실패했습니다.', 'danger');
        return;
      }
      if (onAttachStore) onAttachStore(instance);
      classTabsWrap.classList.add('hidden');
      panelTeacher.classList.add('hidden');
      if (panelSquad) panelSquad.classList.add('hidden');
      panelStudent.classList.add('hidden');
      panelLobby.classList.remove('hidden');
      renderLobby(res.room);
      setStatus(`모둠방 코드 ${res.roomCode} 생성 완료! 친구들이 입장하면 [🍳 게임 시작]을 눌러 주세요.`, 'ok');
    } catch (err) {
      cleanupIdleCloud();
      setStatus(err?.message || '모둠방 생성 중 오류가 발생했습니다.', 'danger');
    } finally {
      squadCreateBusy = false;
      if (btnCreateSquad) btnCreateSquad.disabled = false;
      if (btnCreateSquadDemo) btnCreateSquadDemo.disabled = false;
    }
  }

  for (const btn of squadCapBtns) {
    btn.addEventListener('click', () => {
      const cap = Number(btn.dataset.max);
      if (![2, 3, 4].includes(cap)) return;
      selectedSquadMax = cap;
      for (const b of squadCapBtns) {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      }
    });
  }

  for (const btn of squadQuizBtns) {
    btn.addEventListener('click', () => {
      const unitId = btn.dataset.unit;
      if (!SQUAD_QUIZ_OPTIONS.includes(unitId)) return;
      selectedSquadQuizId = unitId;
      for (const b of squadQuizBtns) {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      }
    });
  }

  if (btnCreateSquad) btnCreateSquad.addEventListener('click', () => handleCreateSquadRoom(false));
  if (btnCreateSquadDemo) btnCreateSquadDemo.addEventListener('click', () => handleCreateSquadRoom(true));
  for (const inputEl of [squadNickInput, squadGroupNameInput]) {
    if (!inputEl) continue;
    inputEl.addEventListener('keydown', (e) => {
      if (e.code === 'Enter') {
        e.preventDefault();
        handleCreateSquadRoom(!isFirebaseConfigured(FIREBASE_CONFIG));
      }
    });
  }

  async function performStudentJoin() {
    if (joinBusy || !foundRoomInfo || !selectedJoinGroupId || !cloud) return;
    const nick = joinNickInput.value.trim();
    if (!nick) {
      setStatus('닉네임을 입력해 주세요.', 'warn');
      joinNickInput.focus();
      return;
    }
    const isSquad = foundRoomInfo.meta?.roomType === 'squad';
    joinBusy = true;
    btnJoinRoom.disabled = true;
    try {
      const res = await cloud.joinRoom({
        roomCode: foundRoomInfo.roomCode,
        nickname: nick,
        groupId: selectedJoinGroupId,
      });
      if (!res.ok) {
        setStatus(res.error, 'danger');
        return;
      }
      if (onAttachStore) onAttachStore(cloud);
      if (res.rejoined) {
        modal.classList.add('hidden');
        modalOpen = false;
        if (showNotice) showNotice('기존 모둠에 다시 연결되었습니다!', 'success');
        return;
      }
      classTabsWrap.classList.add('hidden');
      panelTeacher.classList.add('hidden');
      if (panelSquad) panelSquad.classList.add('hidden');
      panelStudent.classList.add('hidden');
      panelLobby.classList.remove('hidden');
      renderLobby(res.room);
      setStatus(
        isSquad
          ? '소규모 모둠 대기실에 입장했어요! 방장이 게임을 시작할 때까지 기다려 주세요.'
          : '대기실에 입장했어요! 선생님이 시작할 때까지 기다려 주세요.',
        'ok',
      );
    } catch (err) {
      setStatus(err?.message || '입장 중 오류가 발생했습니다.', 'danger');
    } finally {
      joinBusy = false;
      btnJoinRoom.disabled = !selectedJoinGroupId;
    }
  }

  joinCodeInput.addEventListener('input', () => {
    foundRoomInfo = null;
    selectedJoinGroupId = null;
    joinGroupStep.classList.add('hidden');
  });

  joinCodeInput.addEventListener('keydown', (e) => {
    if (e.code === 'Enter') {
      e.preventDefault();
      btnLookupRoom.click();
    }
  });

  joinNickInput.addEventListener('keydown', (e) => {
    if (e.code === 'Enter') {
      e.preventDefault();
      if (foundRoomInfo?.meta?.roomType === 'squad' && selectedJoinGroupId) {
        performStudentJoin();
      } else {
        btnLookupRoom.click();
      }
    }
  });

  btnLookupRoom.addEventListener('click', async () => {
    if (lookupBusy) return;
    const code = joinCodeInput.value.trim().toUpperCase();
    if (code.length !== 6) {
      setStatus('6자리 방 코드를 입력해 주세요.', 'warn');
      return;
    }
    if (!isFirebaseConfigured(FIREBASE_CONFIG) && !demoSharedRoot.data.rooms?.[code]) {
      setStatus('실제 기기 간 입장은 firebase-config.js 설정이 필요합니다. (FIREBASE_SETUP.md 참고)', 'warn');
      return;
    }
    lookupBusy = true;
    btnLookupRoom.disabled = true;
    try {
      const useDemo = !isFirebaseConfigured(FIREBASE_CONFIG) || Boolean(demoSharedRoot.data.rooms?.[code]);
      const instance = initCloudInstance(useDemo);
      const res = await instance.lookupRoom(code);
      if (!res.ok) {
        cleanupIdleCloud();
        foundRoomInfo = null;
        selectedJoinGroupId = null;
        setStatus(res.error, 'danger');
        joinGroupStep.classList.add('hidden');
        return;
      }

      if (res.meta?.roomType === 'squad') {
        const squadGid = Object.keys(res.groups || {}).sort()[0] || 'g1';
        const squadGroup = res.groups?.[squadGid];
        const myUid = instance.getRoomSnapshot()?.localUid;
        const playerIds = Object.keys(squadGroup?.players || {});
        const othersCount = playerIds.filter((id) => id !== myUid).length;
        const maxCap = Number(res.meta?.maxPerGroup) || 4;
        if (!res.rejoin && othersCount >= maxCap) {
          cleanupIdleCloud();
          foundRoomInfo = null;
          selectedJoinGroupId = null;
          joinGroupStep.classList.add('hidden');
          setStatus('이 모둠방은 인원이 가득 찼습니다.', 'danger');
          return;
        }
        foundRoomInfo = res;
        selectedJoinGroupId = res.rejoin ? res.rejoinGroupId : squadGid;
        if (res.rejoin && res.rejoinName && !joinNickInput.value.trim()) {
          joinNickInput.value = res.rejoinName;
        }
        if (joinNickInput.value.trim()) {
          await performStudentJoin();
          return;
        }
        joinGroupGrid.classList.add('hidden');
        if (joinStepLabel) joinStepLabel.classList.add('hidden');
        if (joinSquadHint) {
          joinSquadHint.textContent = `🍳 ${squadGroup?.name || '1모둠'} 소규모 모둠방 (${playerIds.length}/${maxCap}명) — 내 닉네임을 입력하고 바로 입장하세요!`;
          joinSquadHint.classList.remove('hidden');
        }
        joinGroupStep.classList.remove('hidden');
        btnJoinRoom.disabled = false;
        btnJoinRoom.textContent = '모둠 대기실 바로 입장';
        joinNickInput.focus();
        setStatus(
          res.rejoin
            ? '진행 중인 모둠방에 바로 재접속할 수 있어요!'
            : `'${res.roomCode}' 모둠방 확인! 닉네임을 입력하고 바로 입장하세요.`,
          'ok',
        );
        return;
      }

      joinGroupGrid.classList.remove('hidden');
      if (joinStepLabel) joinStepLabel.classList.remove('hidden');
      if (joinSquadHint) joinSquadHint.classList.add('hidden');
      btnJoinRoom.textContent = '대기실 입장';

      foundRoomInfo = res;
      selectedJoinGroupId = res.rejoin ? res.rejoinGroupId : null;
      if (res.rejoin && res.rejoinName && !joinNickInput.value.trim()) {
        joinNickInput.value = res.rejoinName;
      }
      joinGroupGrid.innerHTML = '';
      for (const gid of Object.keys(res.groups).sort()) {
        const g = res.groups[gid];
        const count = Object.keys(g.players || {}).length;
        const max = Number(res.meta.maxPerGroup) || 5;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'join-group-btn';
        if (res.rejoin) {
          const isMine = gid === res.rejoinGroupId;
          btn.disabled = !isMine;
          if (isMine) btn.classList.add('selected');
        } else {
          btn.disabled = count >= max;
        }
        const gStrong = document.createElement('strong');
        gStrong.textContent = g.name || gid;
        const gSpan = document.createElement('span');
        gSpan.textContent = res.rejoin && gid === res.rejoinGroupId ? '기존 모둠 (재접속)' : `${count}/${max}명`;
        btn.append(gStrong, gSpan);
        btn.addEventListener('click', () => {
          if (btn.disabled) return;
          selectedJoinGroupId = gid;
          for (const b of joinGroupGrid.querySelectorAll('.join-group-btn')) b.classList.remove('selected');
          btn.classList.add('selected');
          btnJoinRoom.disabled = false;
        });
        joinGroupGrid.appendChild(btn);
      }
      btnJoinRoom.disabled = !res.rejoin;
      joinGroupStep.classList.remove('hidden');
      setStatus(
        res.rejoin
          ? '진행 중인 방에 기존 모둠으로 재접속할 수 있어요!'
          : `'${res.roomCode}' 방 확인! 모둠을 선택하고 입장해 주세요.`,
        'ok',
      );
    } catch (err) {
      cleanupIdleCloud();
      setStatus(err?.message || '방 조회 중 오류가 발생했습니다.', 'danger');
    } finally {
      lookupBusy = false;
      btnLookupRoom.disabled = false;
    }
  });

  btnJoinRoom.addEventListener('click', performStudentJoin);

  btnShowQr.addEventListener('click', openQrModal);
  if (lobbySquadQrCard) lobbySquadQrCard.addEventListener('click', openQrModal);
  btnMonQr.addEventListener('click', openQrModal);
  btnQrClose.addEventListener('click', () => {
    qrModal.classList.add('hidden');
    qrOpen = false;
  });
  btnCopyJoinLink.addEventListener('click', () => {
    const code = cloud?.getRoomSnapshot()?.roomCode;
    if (code) copyText(buildJoinUrl(code), '학생 입장 링크를 복사했습니다.');
  });
  btnQrCopy.addEventListener('click', () => {
    const code = cloud?.getRoomSnapshot()?.roomCode;
    if (code) copyText(buildJoinUrl(code), '학생 입장 링크를 복사했습니다.');
  });

  btnStartClassGame.addEventListener('click', async () => {
    if (!cloud || roundActionBusy) return;
    roundActionBusy = true;
    btnStartClassGame.disabled = true;
    try {
      const res = await cloud.startRoomGame();
      if (!res?.ok) {
        setStatus(res?.error || '게임을 시작하지 못했습니다.', 'danger');
        return;
      }
      modal.classList.add('hidden');
      modalOpen = false;
      if (cloud.getRoomSnapshot()?.role === 'teacher') {
        monitorOverlay.classList.remove('hidden');
        monitorOpen = true;
      }
    } finally {
      roundActionBusy = false;
      btnStartClassGame.disabled = false;
    }
  });

  btnMonEnd.addEventListener('click', async () => {
    if (!cloud || roundActionBusy) return;
    roundActionBusy = true;
    btnMonEnd.disabled = true;
    try {
      await cloud.endRoomGame();
    } catch (err) {
      if (showNotice) showNotice(err?.message || '라운드를 종료하지 못했습니다.', 'danger');
    } finally {
      roundActionBusy = false;
      btnMonEnd.disabled = false;
    }
  });

  btnMonRestart.addEventListener('click', async () => {
    if (!cloud || roundActionBusy) return;
    roundActionBusy = true;
    btnMonRestart.disabled = true;
    try {
      await cloud.startRoomGame();
    } catch (err) {
      if (showNotice) showNotice(err?.message || '새 라운드를 시작하지 못했습니다.', 'danger');
    } finally {
      roundActionBusy = false;
      btnMonRestart.disabled = false;
    }
  });

  btnMonCsv.addEventListener('click', () => {
    if (!cloud) return;
    const snap = cloud.getRoomSnapshot();
    const csv = buildClassroomCsv(snap);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cooking-quiz-${snap.roomCode || 'results'}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (showNotice) showNotice('학생별 정답률·참여도 CSV를 내려받았습니다.', 'success');
  });

  async function leaveActiveRoom() {
    if (uiTimer) { clearInterval(uiTimer); uiTimer = null; }
    autoEndStartAt = 0;
    if (roomUnsub) { roomUnsub(); roomUnsub = null; }
    if (connUnsub) { connUnsub(); connUnsub = null; }
    if (cloud) {
      try {
        await cloud.leaveRoom();
      } finally {
        cloud.dispose?.();
      }
    }
    cloud = null;
    foundRoomInfo = null;
    selectedJoinGroupId = null;
    renderedInlineQrCode = '';
    joinGroupStep.classList.add('hidden');
    if (lobbySquadQrCard) lobbySquadQrCard.classList.add('hidden');
    if (lobbyBody) lobbyBody.classList.remove('is-squad');
    lastRankSnap = null;
    renderedRankKey = '';
    registeredGroupKeys.clear();
    inFlightGroupKeys.clear();
    rankBatchBusy = false;
    monRankDrafts.clear();
    if (monRankingSection) monRankingSection.classList.add('hidden');
    if (monRankList) monRankList.innerHTML = '';
    if (monMvpSection) monMvpSection.classList.add('hidden');
    if (monMvpGrid) monMvpGrid.innerHTML = '';
    setMonRankStatus('팀명·팀원을 확인한 뒤 등록해 주세요.', 'muted');
    monitorOverlay.classList.add('hidden');
    monitorOpen = false;
    syncCountdown.classList.add('hidden');
    qrModal.classList.add('hidden');
    qrOpen = false;
    networkBanner.className = 'network-banner hidden';
    if (onReturnSolo) onReturnSolo();
  }

  btnLobbyLeave.addEventListener('click', async () => {
    const snap = cloud?.getRoomSnapshot();
    const wasSquad = snap?.roomType === 'squad';
    const wasHost = Boolean(snap?.isHost);
    try {
      await leaveActiveRoom();
      if (wasSquad) {
        showTab(loadSquadRoomAllowed() ? 'squad' : 'student');
        setStatus(wasHost ? '소규모 모둠방을 종료하고 나왔습니다.' : '소규모 모둠방에서 나왔습니다.', 'info');
      } else {
        showTab('teacher');
        setStatus('학급방에서 나왔습니다.', 'info');
      }
    } catch (err) {
      setStatus(err?.message || '방에서 나오는 중 오류가 발생했습니다.', 'danger');
    }
  });

  btnMonLeave.addEventListener('click', async () => {
    try {
      await leaveActiveRoom();
      close();
    } catch (err) {
      if (showNotice) showNotice(err?.message || '방에서 나오는 중 오류가 발생했습니다.', 'danger');
    }
  });

  tabTeacher.addEventListener('click', () => showTab('teacher'));
  if (tabSquad) tabSquad.addEventListener('click', () => showTab('squad'));
  tabStudent.addEventListener('click', () => showTab('student'));

  btnClose.addEventListener('click', close);

  function open(defaultTab = 'teacher') {
    refreshFirebaseBanner();
    populateQuizSets();
    refreshSquadPanel();
    initQuizUnits().then(() => {
      if (modalOpen) {
        populateQuizSets();
        refreshSquadPanel();
      }
    });
    modalOpen = true;
    modal.classList.remove('hidden');
    const snap = cloud?.getRoomSnapshot();
    if (snap?.roomCode && snap.meta?.status === 'lobby') {
      classTabsWrap.classList.add('hidden');
      panelTeacher.classList.add('hidden');
      if (panelSquad) panelSquad.classList.add('hidden');
      panelStudent.classList.add('hidden');
      panelLobby.classList.remove('hidden');
      renderLobby(snap);
    } else {
      showTab(defaultTab);
    }
    setStatus(
      isFirebaseConfigured(FIREBASE_CONFIG)
        ? '모둠 학급방을 만들거나 6자리 코드로 입장하세요.'
        : 'Firebase 미설정 상태입니다. 1인 모드·퀴즈 스튜디오는 정상 작동하며, 데모 미리보기를 체험할 수 있습니다.',
      'muted',
    );
  }

  function openJoinWithCode(code) {
    const cleanCode = String(code || '').trim().toUpperCase().slice(0, 6);
    open('student');
    joinCodeInput.value = cleanCode;
    setStatus(`QR/링크로 코드 '${cleanCode}'가 자동 입력되었습니다. 닉네임 입력 후 방 찾기를 눌러주세요.`, 'info');
    if (cleanCode.length === 6 && (isFirebaseConfigured(FIREBASE_CONFIG) || Boolean(demoSharedRoot.data.rooms?.[cleanCode]))) {
      btnLookupRoom.click();
    }
  }

  function close() {
    modalOpen = false;
    modal.classList.add('hidden');
    cleanupIdleCloud();
  }

  function closeTopmost() {
    if (qrOpen) {
      qrModal.classList.add('hidden');
      qrOpen = false;
      return true;
    }
    if (modalOpen) {
      close();
      return true;
    }
    return false;
  }

  return {
    open,
    openJoinWithCode,
    close,
    closeTopmost,
    isModalOpen() { return modalOpen || qrOpen || monitorOpen; },
    leaveActiveRoom,
    refreshSquadAccess: refreshSquadPanel,
    getActiveCloudStore() { return cloud; },
  };
}