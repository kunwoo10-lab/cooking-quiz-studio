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
  SOCIAL_UNIT_IDS,
} from './quiz.js';
import {
  createCloudStore,
  createFirebaseRtdbBackend,
  createMemoryRtdbBackend,
  buildClassroomCsv,
} from './store.js';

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

export function createClassroomController({ onAttachStore, onReturnSolo, getCurrentSettings, showNotice } = {}) {
  const modal = document.getElementById('classroomModal');
  if (!modal) {
    return {
      open() {},
      openJoinWithCode() {},
      close() {},
      isModalOpen() { return false; },
      leaveActiveRoom() {},
      getActiveCloudStore() { return null; },
    };
  }

  // DOM refs
  const tabTeacher = document.getElementById('tab-class-teacher');
  const tabStudent = document.getElementById('tab-class-student');
  const panelTeacher = document.getElementById('class-panel-teacher');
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

  // Student form
  const joinCodeInput = document.getElementById('class-join-code');
  const joinNickInput = document.getElementById('class-join-nick');
  const btnLookupRoom = document.getElementById('btn-class-lookup');
  const joinGroupStep = document.getElementById('class-join-group-step');
  const joinGroupGrid = document.getElementById('class-join-group-grid');
  const btnJoinRoom = document.getElementById('btn-class-join');

  // Lobby view
  const lobbyCodeEl = document.getElementById('lobby-room-code');
  const lobbyModeChip = document.getElementById('lobby-mode-chip');
  const lobbyMetaDesc = document.getElementById('lobby-meta-desc');
  const lobbyGroupsGrid = document.getElementById('lobby-groups-grid');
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
  const monStudentsBody = document.getElementById('mon-students-body');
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
  const demoSharedRoot = { data: {}, watchers: new Set(), connWatchers: new Set(), connected: true, uidSeq: 0 };

  function setStatus(msg, tone = 'muted') {
    statusEl.textContent = msg;
    statusEl.className = `class-status tone-${tone}`;
  }

  function refreshFirebaseBanner() {
    const ready = isFirebaseConfigured(FIREBASE_CONFIG);
    firebaseStatusChip.textContent = ready ? 'Firebase 연결 준비됨' : 'Firebase 미설정 (로컬 1인 정상 동작)';
    firebaseStatusChip.className = `chip ${ready ? 'chip-ok' : 'chip-warn'}`;
    demoNotice.classList.toggle('hidden', ready);
    btnCreateRoom.classList.toggle('hidden', !ready);
    btnCreateDemo.textContent = ready ? '데모로 미리보기' : '로컬 데모로 학급방 미리보기';
  }

  function populateQuizSets() {
    const activeIds = loadActiveUnitIds();
    const activeSet = getQuizSetForUnits(activeIds);
    const units = getAllQuizUnits();
    quizSetSelect.innerHTML = '';

    const activeOpt = document.createElement('option');
    activeOpt.value = '__active__';
    activeOpt.textContent = `현재 확정 단원 · ${formatActiveUnitsBadge(activeIds)} (${activeSet.questions.length}문항)`;
    activeOpt.selected = true;
    quizSetSelect.appendChild(activeOpt);

    const hasAllSocial = SOCIAL_UNIT_IDS.every((id) => units.some((u) => u.id === id));
    if (hasAllSocial) {
      const socialSet = getQuizSetForUnits(SOCIAL_UNIT_IDS);
      const socialOpt = document.createElement('option');
      socialOpt.value = '__social_all__';
      socialOpt.textContent = `5-2 사회 1~3단원 전체(혼합) (${socialSet.questions.length}문항)`;
      quizSetSelect.appendChild(socialOpt);
    }

    for (const u of units) {
      const opt = document.createElement('option');
      opt.value = `unit:${u.id}`;
      opt.textContent = `${u.shortLabel} · ${u.title} (${u.questions.length}문항)`;
      quizSetSelect.appendChild(opt);
    }

    const curSettings = getCurrentSettings ? getCurrentSettings() : {};
    if (curSettings.quizTrigger) triggerSelect.value = curSettings.quizTrigger;
    if (curSettings.difficultyPreset && ['easy', 'normal', 'hard'].includes(curSettings.difficultyPreset)) {
      presetSelect.value = curSettings.difficultyPreset;
    }
  }

  function showTab(tab) {
    const isTeacher = tab === 'teacher';
    tabTeacher.classList.toggle('active', isTeacher);
    tabTeacher.setAttribute('aria-selected', String(isTeacher));
    tabStudent.classList.toggle('active', !isTeacher);
    tabStudent.setAttribute('aria-selected', String(!isTeacher));
    panelTeacher.classList.toggle('hidden', !isTeacher);
    panelStudent.classList.toggle('hidden', isTeacher);
    panelLobby.classList.add('hidden');
    classTabsWrap.classList.remove('hidden');
  }

  function initCloudInstance(useDemo = false) {
    if (roomUnsub) { roomUnsub(); roomUnsub = null; }
    if (connUnsub) { connUnsub(); connUnsub = null; }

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
          cloud.endRoomGame();
        }
      }
    }, 150);

    return cloud;
  }

  function renderLobby(snap) {
    if (!snap?.meta) return;
    lobbyCodeEl.textContent = snap.roomCode;
    lobbyModeChip.textContent = snap.backendType === 'memory' ? '로컬 데모 미리보기' : 'Firebase 실시간';
    lobbyModeChip.className = `chip ${snap.backendType === 'memory' ? 'chip-warn' : 'chip-ok'}`;
    const qTitle = snap.quizSet?.title || '퀴즈 세트';
    const qCount = snap.quizSet?.questions?.length || 0;
    lobbyMetaDesc.textContent = `${snap.meta.groupCount}모둠 · 최대 ${snap.meta.maxPerGroup}명/모둠 · ${Math.round(snap.meta.durationSec / 60)}분 · ${qTitle} (${qCount}문항)`;

    lobbyGroupsGrid.innerHTML = '';
    const gIds = Object.keys(snap.groups || {}).sort();
    for (const gid of gIds) {
      const grp = snap.groups[gid];
      const players = Object.values(grp.players || {});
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
          roster.appendChild(pill);
        }
      }

      card.append(head, roster);

      if (snap.role === 'student' && !isMine && snap.meta.status === 'lobby') {
        const moveBtn = document.createElement('button');
        moveBtn.type = 'button';
        moveBtn.className = 'mini-btn';
        moveBtn.textContent = '이 모둠으로 이동';
        moveBtn.disabled = players.length >= snap.meta.maxPerGroup;
        moveBtn.addEventListener('click', async () => {
          const res = await cloud.switchGroup(gid);
          if (!res.ok) setStatus(res.error, 'danger');
          else setStatus(`${grp.name}으로 이동했습니다.`, 'ok');
        });
        card.appendChild(moveBtn);
      }

      lobbyGroupsGrid.appendChild(card);
    }

    btnStartClassGame.classList.toggle('hidden', snap.role !== 'teacher');
    btnStartClassGame.textContent = snap.backendType === 'memory'
      ? '게임 시작 (모니터 미리보기)'
      : '전체 게임 시작';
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
        const grpName = snap.groups?.[m.groupId]?.name || m.groupId || '-';
        const st = m.stats || {};
        const asked = Number(st.quizAsked) || 0;
        const correct = Number(st.quizCorrect) || 0;
        const wrong = Number(st.quizWrong) || 0;
        const total = asked + wrong;
        const acc = total > 0 ? `${((correct / total) * 100).toFixed(1)}%` : '-';

        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td></td><td></td>
          <td>${asked}회 (${correct}정답)</td>
          <td>${acc}</td>
          <td>${Number(st.interactions) || 0}회</td>
          <td>서빙 ${Number(st.served) || 0} · 설거지 ${Number(st.washed) || 0}</td>
        `;
        tr.children[0].textContent = grpName;
        tr.children[1].textContent = m.name || '학생';
        monStudentsBody.appendChild(tr);
      }
    }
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
    try {
      setStatus(useDemo ? '로컬 데모 학급방을 준비하는 중...' : 'Firebase 학급방을 생성하는 중...', 'info');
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
        quizTrigger: triggerSelect.value,
        difficultyPreset: presetSelect.value,
      });

      if (!res.ok) {
        setStatus(res.error || '학급방 생성에 실패했습니다.', 'danger');
        return;
      }

      classTabsWrap.classList.add('hidden');
      panelTeacher.classList.add('hidden');
      panelStudent.classList.add('hidden');
      panelLobby.classList.remove('hidden');
      renderLobby(res.room);
      setStatus(`방 코드 ${res.roomCode} 생성 완료! 학생들에게 공유해 주세요.`, 'ok');
    } catch (err) {
      setStatus(err?.message || 'Firebase 연결 오류. FIREBASE_SETUP.md를 확인해 주세요.', 'danger');
    }
  }

  btnCreateRoom.addEventListener('click', () => handleCreateRoom(false));
  btnCreateDemo.addEventListener('click', () => handleCreateRoom(true));

  btnLookupRoom.addEventListener('click', async () => {
    const code = joinCodeInput.value.trim().toUpperCase();
    if (code.length !== 6) {
      setStatus('6자리 방 코드를 입력해 주세요.', 'warn');
      return;
    }
    if (!isFirebaseConfigured(FIREBASE_CONFIG) && !demoSharedRoot.data.rooms?.[code]) {
      setStatus('실제 기기 간 입장은 firebase-config.js 설정이 필요합니다. (FIREBASE_SETUP.md 참고)', 'warn');
      return;
    }
    try {
      const useDemo = !isFirebaseConfigured(FIREBASE_CONFIG) || Boolean(demoSharedRoot.data.rooms?.[code]);
      const instance = initCloudInstance(useDemo);
      const res = await instance.lookupRoom(code);
      if (!res.ok) {
        setStatus(res.error, 'danger');
        joinGroupStep.classList.add('hidden');
        return;
      }
      foundRoomInfo = res;
      selectedJoinGroupId = null;
      joinGroupGrid.innerHTML = '';
      for (const gid of Object.keys(res.groups).sort()) {
        const g = res.groups[gid];
        const count = Object.keys(g.players || {}).length;
        const max = Number(res.meta.maxPerGroup) || 5;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'join-group-btn';
        btn.disabled = count >= max;
        const gStrong = document.createElement('strong');
        gStrong.textContent = g.name || gid;
        const gSpan = document.createElement('span');
        gSpan.textContent = `${count}/${max}명`;
        btn.append(gStrong, gSpan);
        btn.addEventListener('click', () => {
          selectedJoinGroupId = gid;
          for (const b of joinGroupGrid.querySelectorAll('.join-group-btn')) b.classList.remove('selected');
          btn.classList.add('selected');
          btnJoinRoom.disabled = false;
        });
        joinGroupGrid.appendChild(btn);
      }
      btnJoinRoom.disabled = true;
      joinGroupStep.classList.remove('hidden');
      setStatus(`'${res.roomCode}' 방 확인! 모둠을 선택하고 입장해 주세요.`, 'ok');
    } catch (err) {
      setStatus(err?.message || '방 조회 중 오류가 발생했습니다.', 'danger');
    }
  });

  btnJoinRoom.addEventListener('click', async () => {
    if (!foundRoomInfo || !selectedJoinGroupId || !cloud) return;
    const nick = joinNickInput.value.trim();
    if (!nick) {
      setStatus('닉네임을 입력해 주세요.', 'warn');
      joinNickInput.focus();
      return;
    }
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
    classTabsWrap.classList.add('hidden');
    panelTeacher.classList.add('hidden');
    panelStudent.classList.add('hidden');
    panelLobby.classList.remove('hidden');
    renderLobby(res.room);
    setStatus('대기실에 입장했어요! 선생님이 시작할 때까지 기다려 주세요.', 'ok');
  });

  btnShowQr.addEventListener('click', openQrModal);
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
    if (!cloud) return;
    await cloud.startRoomGame();
    modal.classList.add('hidden');
    modalOpen = false;
    monitorOverlay.classList.remove('hidden');
    monitorOpen = true;
  });

  btnMonEnd.addEventListener('click', async () => {
    if (!cloud) return;
    await cloud.endRoomGame();
  });

  btnMonRestart.addEventListener('click', async () => {
    if (!cloud) return;
    await cloud.startRoomGame();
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
    if (cloud) {
      await cloud.leaveRoom();
    }
    if (roomUnsub) { roomUnsub(); roomUnsub = null; }
    if (connUnsub) { connUnsub(); connUnsub = null; }
    cloud = null;
    monitorOverlay.classList.add('hidden');
    monitorOpen = false;
    syncCountdown.classList.add('hidden');
    qrModal.classList.add('hidden');
    qrOpen = false;
    networkBanner.className = 'network-banner hidden';
    if (onReturnSolo) onReturnSolo();
  }

  btnLobbyLeave.addEventListener('click', async () => {
    await leaveActiveRoom();
    showTab('teacher');
    setStatus('학급방에서 나왔습니다.', 'info');
  });

  btnMonLeave.addEventListener('click', async () => {
    await leaveActiveRoom();
    close();
  });

  tabTeacher.addEventListener('click', () => showTab('teacher'));
  tabStudent.addEventListener('click', () => showTab('student'));

  btnClose.addEventListener('click', close);

  function open(defaultTab = 'teacher') {
    refreshFirebaseBanner();
    populateQuizSets();
    initQuizUnits().then(() => {
      if (modalOpen) populateQuizSets();
    });
    modalOpen = true;
    modal.classList.remove('hidden');
    const snap = cloud?.getRoomSnapshot();
    if (snap?.roomCode && snap.meta?.status === 'lobby') {
      classTabsWrap.classList.add('hidden');
      panelTeacher.classList.add('hidden');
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
    open('student');
    joinCodeInput.value = String(code || '').toUpperCase().slice(0, 6);
    setStatus(`QR/링크로 코드 '${joinCodeInput.value}'가 자동 입력되었습니다. 닉네임 입력 후 방 찾기를 눌러주세요.`, 'info');
  }

  function close() {
    modalOpen = false;
    modal.classList.add('hidden');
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
    getActiveCloudStore() { return cloud; },
  };
}
