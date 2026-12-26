/**
 * Cooking Quiz Studio — Question Studio Modal Controller (`#studioModal`).
 *
 * Manages custom quiz sets, live localStorage auto-save, optional image upload/URL,
 * JSON export/import, and compressed URL hash/query sharing.
 */

import {
  SAMPLE_SET_ID,
  loadQuizLibrary,
  saveQuizLibrary,
  getActiveQuizSet,
  createEmptyQuestion,
  createCustomSet,
  duplicateQuizSet,
  resetSampleSet,
  isSafeImageSrc,
  serializeQuizSetToJson,
  parseImportedQuizJson,
  encodeQuizSetToToken,
  decodeQuizSetFromToken,
  buildShareUrl,
  resizeImageFileToDataUrl,
} from './quiz.js';

export function createQuizStudio({ onLibraryChange, onClose, showNotice } = {}) {
  const modal = document.getElementById('studioModal');
  if (!modal) {
    return {
      open() {},
      close() {},
      isOpen() { return false; },
      refresh() {},
      async importSharedToken() { return { ok: false }; },
    };
  }

  // DOM refs
  const setSelect = document.getElementById('studio-set-select');
  const setTitleInput = document.getElementById('studio-set-title');
  const countBadge = document.getElementById('studio-count-badge');
  const questionListEl = document.getElementById('studio-question-list');
  const statusEl = document.getElementById('studio-status');
  const shareFallbackWrap = document.getElementById('studio-share-fallback');
  const shareFallbackInput = document.getElementById('studio-share-url-input');
  const btnCopyFallback = document.getElementById('btn-studio-copy-fallback');

  const btnClose = document.getElementById('btn-studio-close');
  const btnNewSet = document.getElementById('btn-studio-new-set');
  const btnDupSet = document.getElementById('btn-studio-dup-set');
  const btnDelSet = document.getElementById('btn-studio-del-set');
  const btnResetSample = document.getElementById('btn-studio-reset-sample');

  const btnAddQ = document.getElementById('btn-studio-add-q');
  const btnDupQ = document.getElementById('btn-studio-dup-q');
  const btnDelQ = document.getElementById('btn-studio-del-q');

  const btnExportJson = document.getElementById('btn-studio-export-json');
  const btnImportJson = document.getElementById('btn-studio-import-json');
  const jsonFileInput = document.getElementById('studio-json-file');
  const btnCopyLink = document.getElementById('btn-studio-copy-link');

  const qCategoryInput = document.getElementById('studio-q-category');
  const qTextInput = document.getElementById('studio-q-text');
  const choiceInputs = [0, 1, 2, 3].map((i) => document.getElementById(`studio-choice-${i}`));
  const answerBtns = [0, 1, 2, 3].map((i) => document.getElementById(`studio-answer-${i}`));
  const qExplanationInput = document.getElementById('studio-q-explanation');
  const qImageUrlInput = document.getElementById('studio-q-image-url');
  const qImageFileInput = document.getElementById('studio-q-image-file');
  const btnClearImg = document.getElementById('btn-studio-clear-img');
  const imgPreviewWrap = document.getElementById('studio-img-preview-wrap');
  const imgPreview = document.getElementById('studio-img-preview');

  let library = loadQuizLibrary();
  let selectedQuestionIdx = 0;
  let openState = false;
  let statusTimer = null;

  function setStatus(msg, tone = 'info') {
    if (!statusEl) return;
    statusEl.textContent = msg;
    statusEl.className = `studio-status tone-${tone}`;
    if (statusTimer) clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
      if (statusEl.textContent === msg) {
        statusEl.textContent = '변경 사항은 기기에 자동 저장됩니다.';
        statusEl.className = 'studio-status tone-muted';
      }
    }, 3800);
  }

  function persist(silent = false) {
    const active = getActiveQuizSet(library);
    active.updatedAt = new Date().toISOString();
    const res = saveQuizLibrary(library);
    if (!res.ok) {
      setStatus(`자동 저장 실패: ${res.error}`, 'danger');
    } else if (!silent) {
      setStatus('저장됨 (localStorage 자동 저장)', 'ok');
    }
    if (onLibraryChange) onLibraryChange(library, active);
  }

  function renderSetControls() {
    setSelect.innerHTML = '';
    for (const set of library.sets) {
      const opt = document.createElement('option');
      opt.value = set.id;
      opt.textContent = `${set.title} (${set.questions.length}문항)`;
      if (set.id === library.activeSetId) opt.selected = true;
      setSelect.appendChild(opt);
    }

    const active = getActiveQuizSet(library);
    if (document.activeElement !== setTitleInput) {
      setTitleInput.value = active.title;
    }
    countBadge.textContent = `${active.questions.length}문항`;
    btnDelSet.disabled = library.sets.length <= 1 || active.id === SAMPLE_SET_ID;
    btnResetSample.classList.toggle('hidden', active.id !== SAMPLE_SET_ID);
  }

  function renderQuestionList() {
    const active = getActiveQuizSet(library);
    if (selectedQuestionIdx >= active.questions.length) {
      selectedQuestionIdx = Math.max(0, active.questions.length - 1);
    }

    questionListEl.innerHTML = '';
    active.questions.forEach((q, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `studio-q-item${idx === selectedQuestionIdx ? ' active' : ''}`;

      const num = document.createElement('span');
      num.className = 'studio-q-num';
      num.textContent = `${idx + 1}`;

      const body = document.createElement('span');
      body.className = 'studio-q-summary';

      const cat = document.createElement('small');
      cat.textContent = q.category || '일반';

      const title = document.createElement('span');
      title.className = 'studio-q-snippet';
      title.textContent = q.question || '(빈 질문)';

      body.append(cat, title);
      btn.append(num, body);

      if (q.image) {
        const imgTag = document.createElement('span');
        imgTag.className = 'studio-q-img-tag';
        imgTag.textContent = '🖼';
        imgTag.title = '이미지 포함';
        btn.appendChild(imgTag);
      }

      btn.addEventListener('click', () => {
        selectedQuestionIdx = idx;
        renderQuestionList();
        renderEditorFields();
      });

      questionListEl.appendChild(btn);
    });

    btnDelQ.disabled = active.questions.length <= 1;
  }

  function renderImagePreview(src) {
    if (src && isSafeImageSrc(src)) {
      imgPreview.src = src;
      imgPreviewWrap.classList.remove('hidden');
      btnClearImg.disabled = false;
    } else {
      imgPreview.removeAttribute('src');
      imgPreviewWrap.classList.add('hidden');
      btnClearImg.disabled = true;
    }
  }

  function renderEditorFields() {
    const active = getActiveQuizSet(library);
    const q = active.questions[selectedQuestionIdx];
    if (!q) return;

    if (document.activeElement !== qCategoryInput) {
      qCategoryInput.value = q.category || '';
    }
    if (document.activeElement !== qTextInput) {
      qTextInput.value = q.question || '';
    }
    choiceInputs.forEach((input, idx) => {
      if (document.activeElement !== input) {
        input.value = q.choices[idx] || '';
      }
    });
    answerBtns.forEach((btn, idx) => {
      const isAns = idx === q.answerIndex;
      btn.classList.toggle('selected', isAns);
      btn.setAttribute('aria-pressed', String(isAns));
      btn.textContent = isAns ? '정답 ✓' : '정답 지정';
    });
    if (document.activeElement !== qExplanationInput) {
      qExplanationInput.value = q.explanation || '';
    }
    if (document.activeElement !== qImageUrlInput) {
      qImageUrlInput.value = q.image && !q.image.startsWith('data:') ? q.image : '';
    }
    renderImagePreview(q.image);
  }

  function renderAll() {
    renderSetControls();
    renderQuestionList();
    renderEditorFields();
  }

  function hideShareFallback() {
    shareFallbackWrap.classList.add('hidden');
  }

  // Set management listeners
  setSelect.addEventListener('change', () => {
    library.activeSetId = setSelect.value;
    selectedQuestionIdx = 0;
    hideShareFallback();
    persist(false);
    renderAll();
  });

  setTitleInput.addEventListener('input', () => {
    const active = getActiveQuizSet(library);
    active.title = setTitleInput.value.slice(0, 60) || '제목 없는 문제 세트';
    persist(false);
    renderSetControls();
  });

  btnNewSet.addEventListener('click', () => {
    const newSet = createCustomSet(`새 문제 세트 ${library.sets.length + 1}`);
    library.sets.push(newSet);
    library.activeSetId = newSet.id;
    selectedQuestionIdx = 0;
    hideShareFallback();
    persist(false);
    renderAll();
    setTitleInput.focus();
    setTitleInput.select();
    setStatus('새 문제 세트를 만들었습니다.', 'ok');
  });

  btnDupSet.addEventListener('click', () => {
    const active = getActiveQuizSet(library);
    const cloned = duplicateQuizSet(active);
    library.sets.push(cloned);
    library.activeSetId = cloned.id;
    selectedQuestionIdx = 0;
    hideShareFallback();
    persist(false);
    renderAll();
    setStatus(`'${cloned.title}' 세트로 복제했습니다.`, 'ok');
  });

  btnDelSet.addEventListener('click', () => {
    const active = getActiveQuizSet(library);
    if (library.sets.length <= 1 || active.id === SAMPLE_SET_ID) {
      setStatus('기본 샘플 세트는 삭제할 수 없습니다.', 'warn');
      return;
    }
    if (typeof window !== 'undefined' && !window.confirm(`'${active.title}' 세트를 삭제할까요?`)) {
      return;
    }
    library.sets = library.sets.filter((s) => s.id !== active.id);
    library.activeSetId = library.sets[0].id;
    selectedQuestionIdx = 0;
    hideShareFallback();
    persist(false);
    renderAll();
    setStatus('세트를 삭제했습니다.', 'info');
  });

  btnResetSample.addEventListener('click', () => {
    if (typeof window !== 'undefined' && !window.confirm('요리 상식 기본 24문항을 원래 내용으로 복원할까요?')) {
      return;
    }
    library = resetSampleSet(library);
    selectedQuestionIdx = 0;
    persist(false);
    renderAll();
    setStatus('요리 상식 기본 24문항을 복원했습니다.', 'ok');
  });

  // Question CRUD listeners
  btnAddQ.addEventListener('click', () => {
    const active = getActiveQuizSet(library);
    const nextQ = createEmptyQuestion(active.questions.length + 1);
    active.questions.push(nextQ);
    selectedQuestionIdx = active.questions.length - 1;
    persist(false);
    renderAll();
    qTextInput.focus();
    qTextInput.select();
    setStatus('새 문제를 추가했습니다.', 'ok');
  });

  btnDupQ.addEventListener('click', () => {
    const active = getActiveQuizSet(library);
    const cur = active.questions[selectedQuestionIdx];
    if (!cur) return;
    const copy = {
      ...cur,
      id: `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      choices: [...cur.choices],
    };
    active.questions.splice(selectedQuestionIdx + 1, 0, copy);
    selectedQuestionIdx += 1;
    persist(false);
    renderAll();
    setStatus('현재 문제를 복제했습니다.', 'ok');
  });

  btnDelQ.addEventListener('click', () => {
    const active = getActiveQuizSet(library);
    if (active.questions.length <= 1) {
      setStatus('최소 1개의 문제는 남아 있어야 합니다.', 'warn');
      return;
    }
    active.questions.splice(selectedQuestionIdx, 1);
    selectedQuestionIdx = Math.max(0, selectedQuestionIdx - 1);
    persist(false);
    renderAll();
    setStatus('문제를 삭제했습니다.', 'info');
  });

  // Editor field listeners
  qCategoryInput.addEventListener('input', () => {
    const q = getActiveQuizSet(library).questions[selectedQuestionIdx];
    if (!q) return;
    q.category = qCategoryInput.value.slice(0, 20);
    persist(true);
    renderQuestionList();
  });

  qTextInput.addEventListener('input', () => {
    const q = getActiveQuizSet(library).questions[selectedQuestionIdx];
    if (!q) return;
    q.question = qTextInput.value.slice(0, 240);
    persist(true);
    renderQuestionList();
  });

  choiceInputs.forEach((input, idx) => {
    input.addEventListener('input', () => {
      const q = getActiveQuizSet(library).questions[selectedQuestionIdx];
      if (!q) return;
      q.choices[idx] = input.value.slice(0, 100);
      persist(true);
    });
  });

  answerBtns.forEach((btn, idx) => {
    btn.addEventListener('click', () => {
      const q = getActiveQuizSet(library).questions[selectedQuestionIdx];
      if (!q) return;
      q.answerIndex = idx;
      persist(false);
      renderEditorFields();
    });
  });

  qExplanationInput.addEventListener('input', () => {
    const q = getActiveQuizSet(library).questions[selectedQuestionIdx];
    if (!q) return;
    q.explanation = qExplanationInput.value.slice(0, 320);
    persist(true);
  });

  qImageUrlInput.addEventListener('input', () => {
    const q = getActiveQuizSet(library).questions[selectedQuestionIdx];
    if (!q) return;
    const val = qImageUrlInput.value.trim();
    if (!val) {
      if (!String(q.image || '').startsWith('data:')) {
        q.image = '';
        persist(true);
        renderImagePreview('');
        renderQuestionList();
      }
      return;
    }
    if (!isSafeImageSrc(val)) {
      setStatus('http:// 또는 https:// 이미지 주소만 사용할 수 있습니다.', 'warn');
      return;
    }
    q.image = val;
    persist(false);
    renderImagePreview(val);
    renderQuestionList();
  });

  qImageFileInput.addEventListener('change', async () => {
    const file = qImageFileInput.files?.[0];
    qImageFileInput.value = '';
    if (!file) return;
    const targetSetId = library.activeSetId;
    const targetIdx = selectedQuestionIdx;
    const startSet = getActiveQuizSet(library);
    if (!startSet?.questions?.[targetIdx]) return;
    try {
      setStatus('이미지 최적화 중...', 'info');
      const dataUrl = await resizeImageFileToDataUrl(file, 480, 320, 0.72);
      const targetSet = library.sets.find((s) => s.id === targetSetId);
      const targetQ = targetSet?.questions?.[targetIdx];
      if (!targetQ) return;
      targetQ.image = dataUrl;
      persist(false);
      if (library.activeSetId === targetSetId && selectedQuestionIdx === targetIdx) {
        qImageUrlInput.value = '';
        renderImagePreview(dataUrl);
      }
      renderQuestionList();
      setStatus('이미지가 압축되어 추가되었습니다.', 'ok');
    } catch (err) {
      setStatus(err?.message || '이미지 업로드에 실패했습니다.', 'danger');
    }
  });

  btnClearImg.addEventListener('click', () => {
    const q = getActiveQuizSet(library).questions[selectedQuestionIdx];
    if (!q) return;
    q.image = '';
    qImageUrlInput.value = '';
    persist(false);
    renderImagePreview('');
    renderQuestionList();
    setStatus('이미지를 제거했습니다.', 'info');
  });

  // JSON export / import
  btnExportJson.addEventListener('click', () => {
    const active = getActiveQuizSet(library);
    const json = serializeQuizSetToJson(active);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const safeName = active.title.replace(/[^\w가-힣-]+/g, '_').slice(0, 40) || 'quiz-set';
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus('JSON 파일을 내려받았습니다.', 'ok');
  });

  btnImportJson.addEventListener('click', () => {
    jsonFileInput.click();
  });

  jsonFileInput.addEventListener('change', async () => {
    const file = jsonFileInput.files?.[0];
    jsonFileInput.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const res = parseImportedQuizJson(text);
      if (!res.ok) {
        setStatus(res.error, 'danger');
        return;
      }
      library.sets.push(res.set);
      library.activeSetId = res.set.id;
      selectedQuestionIdx = 0;
      persist(false);
      renderAll();
      setStatus(`'${res.set.title}' (${res.set.questions.length}문항) 불러오기 완료!`, 'ok');
    } catch {
      setStatus('파일을 읽는 중 오류가 발생했습니다.', 'danger');
    }
  });

  // Compressed URL sharing
  btnCopyLink.addEventListener('click', async () => {
    const active = getActiveQuizSet(library);
    try {
      const { token, strippedLocalImages } = await encodeQuizSetToToken(active, { maxTokenLength: 6000 });
      const shareUrl = buildShareUrl(window.location.href, token);
      shareFallbackInput.value = shareUrl;
      shareFallbackWrap.classList.remove('hidden');

      let copied = false;
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(shareUrl);
          copied = true;
        } catch {
          copied = false;
        }
      }

      if (strippedLocalImages) {
        setStatus(
          copied
            ? '공유 링크 복사됨 (용량 보호로 업로드 이미지는 제외됨)'
            : '링크가 아래에 생성됨 (업로드 이미지 제외됨)',
          'warn',
        );
      } else {
        setStatus(
          copied
            ? `공유 링크 복사 완료! (${shareUrl.length}자)`
            : '아래 링크를 복사해 학생들에게 공유하세요.',
          copied ? 'ok' : 'info',
        );
      }
    } catch {
      setStatus('공유 링크 생성에 실패했습니다.', 'danger');
    }
  });

  btnCopyFallback.addEventListener('click', async () => {
    shareFallbackInput.select();
    let copied = false;
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(shareFallbackInput.value);
        copied = true;
      } catch {
        copied = false;
      }
    }
    if (!copied && document.execCommand) {
      try {
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      }
    }
    setStatus(copied ? '링크를 클립보드에 복사했습니다.' : '직접 선택해 복사해 주세요.', copied ? 'ok' : 'info');
  });

  btnClose.addEventListener('click', () => {
    close();
    if (onClose) onClose();
  });

  function open() {
    library = loadQuizLibrary();
    openState = true;
    hideShareFallback();
    modal.classList.remove('hidden');
    renderAll();
    setStatus('변경 사항은 기기에 자동 저장됩니다.', 'muted');
  }

  function close() {
    openState = false;
    modal.classList.add('hidden');
  }

  function refresh() {
    library = loadQuizLibrary();
    if (openState) renderAll();
    if (onLibraryChange) onLibraryChange(library, getActiveQuizSet(library));
  }

  async function importSharedToken(token) {
    const res = await decodeQuizSetFromToken(token);
    if (!res.ok) {
      if (showNotice) showNotice(res.error, 'danger');
      return res;
    }
    library = loadQuizLibrary();
    library.sets.push(res.set);
    library.activeSetId = res.set.id;
    selectedQuestionIdx = 0;
    persist(true);
    if (openState) renderAll();
    if (showNotice) {
      showNotice(`공유된 문제 세트 '${res.set.title}' (${res.set.questions.length}문항)을 불러왔어요!`, 'success');
    }
    return res;
  }

  // Push initial active set info to listener
  if (onLibraryChange) onLibraryChange(library, getActiveQuizSet(library));

  return {
    open,
    close,
    isOpen() { return openState; },
    refresh,
    importSharedToken,
  };
}
