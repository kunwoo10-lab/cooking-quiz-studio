/**
 * Cooking Quiz Studio — Teacher Admin PIN Gate & Unit Selector Controller (`admin.js`).
 *
 * Manages:
 * - `#adminPinModal` (4-digit PIN gate, re-locks immediately on close)
 * - `#adminPanelModal` (unit selection presets + multi-select checklist, JSON unit import,
 *   Question Studio launch, PIN change, and Confirm & Save to localStorage/store `activeUnitIds`)
 *
 * Designed for Galaxy Tab S6 Lite touch & S-Pen ergonomics (all keys & unit buttons >= 48px).
 */

import {
  SOCIAL_UNIT_IDS,
  getAllQuizUnits,
  parseImportedUnitJson,
  addCustomUnits,
  removeCustomUnit,
  formatActiveUnitsBadge,
  getQuizSetForUnits,
  verifyAdminPin,
  saveAdminPin,
  loadSquadRoomAllowed,
  saveSquadRoomAllowed,
  sanitizeUnitIds,
  pruneMissingUnitIds,
} from './quiz.js';

export function createAdminController({
  getCurrentUnitIds,
  getCurrentQuizTrigger,
  onChangeQuizTrigger,
  onConfirmUnits,
  onSquadSettingChange,
  onOpenStudio,
  onOpenRanking,
  onClose,
  showNotice,
} = {}) {
  const pinModal = document.getElementById('adminPinModal');
  const panelModal = document.getElementById('adminPanelModal');

  if (!pinModal || !panelModal) {
    return {
      openPinGate() {},
      close() {},
      isOpen() { return false; },
      isUnlocked() { return false; },
      lock() {},
      handleKeydown() { return false; },
      refresh() {},
    };
  }

  // PIN gate DOM refs
  const pinDotsWrap = document.getElementById('admin-pin-dots');
  const pinDots = pinDotsWrap ? Array.from(pinDotsWrap.querySelectorAll('.pin-dot')) : [];
  const pinErrorEl = document.getElementById('admin-pin-error');
  const pinKeys = Array.from(pinModal.querySelectorAll('.pin-key'));
  const btnPinCancel = document.getElementById('btn-admin-pin-cancel');

  // Admin panel DOM refs
  const btnPanelClose = document.getElementById('btn-admin-panel-close');
  const presetBtns = Array.from(panelModal.querySelectorAll('.admin-preset-btn'));
  const unitGrid = document.getElementById('admin-unit-grid');
  const summaryEl = document.getElementById('admin-selected-summary');
  const jsonFileInput = document.getElementById('admin-json-file');
  const btnImportJson = document.getElementById('btn-admin-import-json');
  const btnOpenStudio = document.getElementById('btn-admin-open-studio');
  const btnOpenRanking = document.getElementById('btn-admin-open-ranking');
  const btnToggleSquad = document.getElementById('btn-admin-toggle-squad');
  const triggerBtns = Array.from(panelModal.querySelectorAll('.admin-trigger-opt'));
  const pinNewInput = document.getElementById('admin-pin-new');
  const pinConfirmInput = document.getElementById('admin-pin-confirm');
  const btnPinSave = document.getElementById('btn-admin-pin-save');
  const statusEl = document.getElementById('admin-status');
  const btnConfirm = document.getElementById('btn-admin-confirm');

  let pinModalOpen = false;
  let panelOpen = false;
  let unlocked = false;
  let pendingUnlockCallback = null;
  let enteredPin = '';
  let pinChecking = false;
  let pinResetTimer = null;
  let draftUnitIds = sanitizeUnitIds(getCurrentUnitIds ? getCurrentUnitIds() : SOCIAL_UNIT_IDS);

  function setStatus(text, tone = 'muted') {
    if (!statusEl) return;
    statusEl.textContent = text;
    statusEl.className = `admin-status tone-${tone}`;
  }

  function renderPinDots() {
    pinDots.forEach((dot, idx) => {
      dot.classList.toggle('filled', idx < enteredPin.length);
    });
  }

  function setPinError(msg) {
    if (!pinErrorEl) return;
    pinErrorEl.textContent = msg || '';
    pinErrorEl.classList.toggle('hidden', !msg);
  }

  function clearPinInput() {
    if (pinResetTimer) {
      clearTimeout(pinResetTimer);
      pinResetTimer = null;
    }
    enteredPin = '';
    pinChecking = false;
    renderPinDots();
  }

  function openPinGate(onUnlocked = null) {
    pendingUnlockCallback = typeof onUnlocked === 'function' ? onUnlocked : null;
    panelOpen = false;
    panelModal.classList.add('hidden');
    clearPinInput();
    setPinError('');
    pinModalOpen = true;
    pinModal.classList.remove('hidden');
  }

  function closePinGate({ notifyClose = true, clearUnlock = true } = {}) {
    clearPinInput();
    setPinError('');
    pendingUnlockCallback = null;
    pinModalOpen = false;
    pinModal.classList.add('hidden');
    if (clearUnlock) unlocked = false;
    if (notifyClose && onClose) onClose();
  }

  function openPanel() {
    pinModalOpen = false;
    pinModal.classList.add('hidden');
    clearPinInput();
    setPinError('');
    unlocked = true;
    draftUnitIds = pruneMissingUnitIds(getCurrentUnitIds ? getCurrentUnitIds() : SOCIAL_UNIT_IDS);
    panelOpen = true;
    panelModal.classList.remove('hidden');
    renderPanel();
    setStatus('출제할 단원을 선택한 뒤 [선택한 단원 확정 및 저장]을 눌러 주세요.', 'muted');
  }

  function close({ notifyClose = true, keepUnlocked = false } = {}) {
    const wasOpen = pinModalOpen || panelOpen;
    clearPinInput();
    setPinError('');
    pendingUnlockCallback = null;
    pinModalOpen = false;
    panelOpen = false;
    if (!keepUnlocked) unlocked = false;
    pinModal.classList.add('hidden');
    panelModal.classList.add('hidden');
    if (pinNewInput) pinNewInput.value = '';
    if (pinConfirmInput) pinConfirmInput.value = '';
    if (wasOpen && notifyClose && onClose) onClose();
  }

  function submitPinDigit(digit) {
    if (!pinModalOpen || pinChecking || enteredPin.length >= 4) return;
    enteredPin += digit;
    setPinError('');
    renderPinDots();

    if (enteredPin.length === 4) {
      pinChecking = true;
      if (verifyAdminPin(enteredPin)) {
        unlocked = true;
        const cb = pendingUnlockCallback;
        pendingUnlockCallback = null;
        if (cb) {
          closePinGate({ notifyClose: false, clearUnlock: false });
          cb();
        } else {
          openPanel();
        }
      } else {
        setPinError('PIN 번호가 일치하지 않습니다. 다시 입력해 주세요.');
        if (pinDotsWrap) {
          pinDotsWrap.classList.remove('shake');
          // Force reflow so repeat shake plays reliably
          void pinDotsWrap.offsetWidth;
          pinDotsWrap.classList.add('shake');
        }
        pinResetTimer = setTimeout(() => {
          clearPinInput();
        }, 420);
      }
    }
  }

  function matchesPreset(presetKey) {
    if (presetKey === 'all') {
      return draftUnitIds.length === SOCIAL_UNIT_IDS.length
        && SOCIAL_UNIT_IDS.every((id) => draftUnitIds.includes(id));
    }
    return draftUnitIds.length === 1 && draftUnitIds[0] === presetKey;
  }

  function renderPanel() {
    if (!unitGrid) return;
    const allUnits = getAllQuizUnits();

    for (const btn of presetBtns) {
      const key = btn.dataset.preset;
      const active = matchesPreset(key);
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    }

    unitGrid.innerHTML = '';
    for (const unit of allUnits) {
      const checked = draftUnitIds.includes(unit.id);

      const card = document.createElement('div');
      card.className = `admin-unit-card${checked ? ' selected' : ''}`;

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'admin-unit-toggle';
      toggleBtn.setAttribute('aria-pressed', String(checked));

      const checkBox = document.createElement('span');
      checkBox.className = 'admin-unit-check';
      checkBox.setAttribute('aria-hidden', 'true');
      checkBox.textContent = checked ? '✓' : '';

      const info = document.createElement('span');
      info.className = 'admin-unit-info';

      const head = document.createElement('span');
      head.className = 'admin-unit-head';
      const labelEl = document.createElement('strong');
      labelEl.textContent = unit.shortLabel;
      const countEl = document.createElement('span');
      countEl.className = 'admin-unit-count';
      countEl.textContent = `${unit.questions.length}문항`;
      head.append(labelEl, countEl);

      const subEl = document.createElement('span');
      subEl.className = 'admin-unit-title';
      subEl.textContent = unit.title;

      info.append(head, subEl);
      toggleBtn.append(checkBox, info);

      toggleBtn.addEventListener('click', () => {
        const idx = draftUnitIds.indexOf(unit.id);
        if (idx >= 0) {
          if (draftUnitIds.length <= 1) {
            setStatus('최소 1개 이상의 단원은 선택되어 있어야 합니다.', 'warn');
            return;
          }
          draftUnitIds.splice(idx, 1);
        } else {
          draftUnitIds.push(unit.id);
        }
        renderPanel();
      });

      card.appendChild(toggleBtn);

      if (unit.custom) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'admin-unit-del';
        delBtn.textContent = '삭제';
        delBtn.setAttribute('aria-label', `${unit.title} 삭제`);
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          const currentConfirmed = getCurrentUnitIds ? getCurrentUnitIds() : [];
          const remaining = draftUnitIds.filter((id) => id !== unit.id);
          removeCustomUnit(unit.id);
          draftUnitIds = pruneMissingUnitIds(remaining.length > 0 ? remaining : SOCIAL_UNIT_IDS);
          if (Array.isArray(currentConfirmed) && currentConfirmed.includes(unit.id) && onConfirmUnits) {
            onConfirmUnits(pruneMissingUnitIds(currentConfirmed.filter((id) => id !== unit.id)));
          }
          renderPanel();
          setStatus(`'${unit.shortLabel}' 추가 단원을 삭제했습니다.`, 'info');
        });
        card.appendChild(delBtn);
      }

      unitGrid.appendChild(card);
    }

    if (summaryEl) {
      const merged = getQuizSetForUnits(draftUnitIds);
      const badge = formatActiveUnitsBadge(draftUnitIds);
      summaryEl.textContent = `선택 중: ${badge} (${merged.questions.length}문항)`;
    }

    renderSquadToggle();
    renderQuizTrigger();
  }

  function renderSquadToggle() {
    if (!btnToggleSquad) return;
    const allowed = loadSquadRoomAllowed();
    btnToggleSquad.textContent = allowed ? '허용 (켜짐)' : '잠김 (꺼짐)';
    btnToggleSquad.classList.toggle('on', allowed);
    btnToggleSquad.setAttribute('aria-pressed', String(allowed));
  }

  function renderQuizTrigger() {
    if (triggerBtns.length === 0) return;
    const current = getCurrentQuizTrigger ? (getCurrentQuizTrigger() || 'serve') : 'serve';
    for (const btn of triggerBtns) {
      const active = btn.dataset.trigger === current;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
  }

  // Bind PIN keypad
  for (const keyBtn of pinKeys) {
    keyBtn.addEventListener('click', () => {
      const val = keyBtn.dataset.key;
      if (val === 'clear') {
        clearPinInput();
        setPinError('');
      } else if (val === 'back') {
        if (!pinChecking && enteredPin.length > 0) {
          enteredPin = enteredPin.slice(0, -1);
          setPinError('');
          renderPinDots();
        }
      } else if (/^\d$/.test(val)) {
        submitPinDigit(val);
      }
    });
  }

  if (btnPinCancel) {
    btnPinCancel.addEventListener('click', () => closePinGate({ notifyClose: true }));
  }

  if (btnPanelClose) {
    btnPanelClose.addEventListener('click', () => close({ notifyClose: true }));
  }

  // Quick preset buttons (1단원 / 2단원 / 3단원 / 1~3단원 전체(혼합))
  for (const btn of presetBtns) {
    btn.addEventListener('click', () => {
      const key = btn.dataset.preset;
      if (key === 'all') {
        draftUnitIds = [...SOCIAL_UNIT_IDS];
      } else {
        draftUnitIds = [key];
      }
      renderPanel();
      setStatus(`'${formatActiveUnitsBadge(draftUnitIds)}' 선택됨 — 확정 버튼을 눌러 저장하세요.`, 'info');
    });
  }

  // Import custom unit JSON file
  if (btnImportJson && jsonFileInput) {
    btnImportJson.addEventListener('click', () => {
      jsonFileInput.value = '';
      jsonFileInput.click();
    });

    jsonFileInput.addEventListener('change', async () => {
      const file = jsonFileInput.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = parseImportedUnitJson(text);
        if (!parsed.ok) {
          setStatus(parsed.error, 'danger');
          return;
        }
        const saved = addCustomUnits(parsed.units);
        if (!saved.ok) {
          setStatus(saved.error || '단원 저장에 실패했습니다.', 'danger');
          return;
        }
        for (const id of saved.addedIds) {
          if (!draftUnitIds.includes(id)) draftUnitIds.push(id);
        }
        renderPanel();
        setStatus(`새 단원 ${saved.addedIds.length}개를 추가하고 선택 목록에 포함했습니다!`, 'ok');
      } catch {
        setStatus('JSON 파일을 읽는 중 오류가 발생했습니다.', 'danger');
      }
    });
  }

  // Launch Question Studio (kept behind Admin PIN)
  if (btnOpenStudio) {
    btnOpenStudio.addEventListener('click', () => {
      close({ notifyClose: false });
      if (onOpenStudio) onOpenStudio();
    });
  }

  // Open Hall of Fame with admin unlock retained (delete / clear-all visible)
  if (btnOpenRanking) {
    btnOpenRanking.addEventListener('click', () => {
      close({ notifyClose: false, keepUnlocked: true });
      if (onOpenRanking) onOpenRanking();
    });
  }

  // Toggle student-created 2~4 player squad rooms (persisted locally)
  if (btnToggleSquad) {
    btnToggleSquad.addEventListener('click', () => {
      const nextAllowed = !loadSquadRoomAllowed();
      const res = saveSquadRoomAllowed(nextAllowed);
      if (!res.ok) {
        setStatus(res.error || '소규모 모둠방 설정 저장에 실패했습니다.', 'danger');
        return;
      }
      renderSquadToggle();
      if (onSquadSettingChange) onSquadSettingChange(nextAllowed);
      const msg = nextAllowed
        ? '학생 소규모 모둠방 만들기를 허용했습니다.'
        : '학생 소규모 모둠방 만들기를 잠갔습니다.';
      setStatus(msg, nextAllowed ? 'ok' : 'warn');
      if (showNotice) showNotice(msg, nextAllowed ? 'success' : 'warn');
    });
  }

  // Admin-locked quiz trigger selector ('serve' | 'order' | 'both')
  const triggerLabels = { serve: '서빙 제출', order: '주문 받기', both: '둘 다' };
  for (const btn of triggerBtns) {
    btn.addEventListener('click', () => {
      const nextTrigger = btn.dataset.trigger;
      if (!['serve', 'order', 'both'].includes(nextTrigger)) return;
      if (onChangeQuizTrigger) onChangeQuizTrigger(nextTrigger);
      renderQuizTrigger();
      const label = triggerLabels[nextTrigger] || nextTrigger;
      const msg = `퀴즈 출제 시점을 '${label}'로 변경했습니다.`;
      setStatus(msg, 'ok');
      if (showNotice) showNotice(msg, 'success');
    });
  }

  // Change Admin PIN
  if (btnPinSave && pinNewInput && pinConfirmInput) {
    for (const inputEl of [pinNewInput, pinConfirmInput]) {
      inputEl.addEventListener('input', () => {
        inputEl.value = inputEl.value.replace(/\D/g, '').slice(0, 4);
      });
    }
    pinConfirmInput.addEventListener('keydown', (e) => {
      if (e.code === 'Enter') {
        e.preventDefault();
        btnPinSave.click();
      }
    });

    btnPinSave.addEventListener('click', () => {
      const nextPin = pinNewInput.value.trim();
      const confirmPin = pinConfirmInput.value.trim();
      if (!/^\d{4}$/.test(nextPin)) {
        setStatus('새 PIN 번호는 숫자 4자리로 입력해 주세요.', 'warn');
        return;
      }
      if (nextPin !== confirmPin) {
        setStatus('새 PIN 번호와 확인 번호가 서로 다릅니다.', 'danger');
        return;
      }
      const res = saveAdminPin(nextPin);
      if (!res.ok) {
        setStatus(res.error || 'PIN 저장에 실패했습니다.', 'danger');
        return;
      }
      pinNewInput.value = '';
      pinConfirmInput.value = '';
      setStatus('관리자 PIN 번호가 변경되었습니다. 다음 인증부터 적용됩니다.', 'ok');
      if (showNotice) showNotice('관리자 PIN 번호가 변경되었습니다.', 'success');
    });
  }

  // Confirm & Save selected units (closes & re-locks immediately)
  if (btnConfirm) {
    btnConfirm.addEventListener('click', () => {
      const confirmed = sanitizeUnitIds(draftUnitIds);
      const badge = formatActiveUnitsBadge(confirmed);
      const count = getQuizSetForUnits(confirmed).questions.length;
      if (onConfirmUnits) onConfirmUnits(confirmed);
      close({ notifyClose: true });
      if (showNotice) {
        showNotice(`출제 단원 확정: ${badge} (${count}문항)`, 'success');
      }
    });
  }

  function handleKeydown(e) {
    if (!pinModalOpen && !panelOpen) return false;
    if (e.code === 'Escape') {
      e.preventDefault();
      close({ notifyClose: true });
      return true;
    }
    if (pinModalOpen) {
      if (e.code.startsWith('Digit') || e.code.startsWith('Numpad')) {
        const ch = e.key;
        if (/^\d$/.test(ch)) {
          e.preventDefault();
          submitPinDigit(ch);
          return true;
        }
      }
      if (e.code === 'Backspace') {
        e.preventDefault();
        if (!pinChecking && enteredPin.length > 0) {
          enteredPin = enteredPin.slice(0, -1);
          setPinError('');
          renderPinDots();
        }
        return true;
      }
    }
    return false;
  }

  return {
    openPinGate,
    close,
    isOpen() { return pinModalOpen || panelOpen; },
    isUnlocked() { return unlocked; },
    lock() { unlocked = false; },
    handleKeydown,
    refresh() {
      if (panelOpen) renderPanel();
    },
  };
}
