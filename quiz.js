/**
 * Cooking Quiz Studio — Universal Quiz Library, Sample Set, Storage & Sharing.
 *
 * Pure ES module (browser + Node compatible; DOM-only image resize guards typeof document).
 * Features:
 * - Built-in default 10-question general-knowledge / foundational sample set
 * - Safe image URL validation & client-side image resize/compression helper
 * - CRUD helpers + localStorage auto-save
 * - JSON export / import
 * - Compressed URL hash/query sharing via CompressionStream('deflate-raw') + Base64URL
 */

export const QUIZ_BONUS_SCORE = 50;
export const QUIZ_BONUS_TIME = 12;
export const QUIZ_SPEED_BUFF_DURATION = 7.0;
export const QUIZ_SPEED_BUFF_MULTIPLIER = 1.35;

export const QUIZ_SETS_STORAGE_KEY = 'cqs_quiz_sets_v2';
export const ACTIVE_SET_STORAGE_KEY = 'cqs_active_quiz_set_v2';
export const SAMPLE_SET_ID = 'sample-general-10';
export const QUIZ_SCHEMA_VERSION = 'cooking-quiz-studio/v2';

export const ACTIVE_UNITS_STORAGE_KEY = 'cqs_active_unit_ids_v1';
export const CUSTOM_UNITS_STORAGE_KEY = 'cqs_custom_units_v1';
export const ADMIN_PIN_STORAGE_KEY = 'cqs_admin_pin_v1';
export const DEFAULT_ADMIN_PIN = '1234';
export const SQUAD_ROOM_ALLOWED_KEY = 'cqs_allow_squad_room_v1';

export const BUILTIN_UNIT_MANIFEST = [
  { id: 'social_5_2_unit1', shortLabel: '1단원', unitNumber: 1, path: './data/quizzes/social_5_2_unit1.json' },
  { id: 'social_5_2_unit2', shortLabel: '2단원', unitNumber: 2, path: './data/quizzes/social_5_2_unit2.json' },
  { id: 'social_5_2_unit3', shortLabel: '3단원', unitNumber: 3, path: './data/quizzes/social_5_2_unit3.json' },
];
export const SOCIAL_UNIT_IDS = BUILTIN_UNIT_MANIFEST.map((u) => u.id);
export const DEFAULT_ACTIVE_UNIT_IDS = [...SOCIAL_UNIT_IDS];

const SAMPLE_QUESTIONS = [
  {
    id: 's01',
    category: '과학',
    question: '지구에서 태양빛이 표면까지 도달하는 데 걸리는 시간은 대략 얼마일까요?',
    choices: ['약 8분', '약 8초', '약 1시간', '약 24시간'],
    answerIndex: 0,
    explanation: '태양과 지구 사이 거리는 약 1억 5천만 km이고, 빛의 속도로 달리면 약 8분 20초가 걸립니다.',
    image: '',
  },
  {
    id: 's02',
    category: '지리',
    question: '대한민국에서 면적이 가장 넓은 섬은 어디일까요?',
    choices: ['거제도', '진도', '제주도', '강화도'],
    answerIndex: 2,
    explanation: '제주도는 면적 약 1,850km²로 우리나라에서 가장 큰 섬이며 화산 활동으로 만들어졌습니다.',
    image: '',
  },
  {
    id: 's03',
    category: '생활과학',
    question: '날고기를 썬 도마와 칼로 바로 생채소를 썰면 생기기 쉬운 위생 위험은?',
    choices: ['갈변 현상', '교차 오염', '수분 증발', '열전도'],
    answerIndex: 1,
    explanation: '식중독균이 다른 식재료로 옮겨가는 교차 오염을 막으려면 용도별로 도마를 분리하거나 세척해야 합니다.',
    image: '',
  },
  {
    id: 's04',
    category: '수학',
    question: '정삼각형의 한 내각의 크기는 몇 도일까요?',
    choices: ['45°', '60°', '90°', '120°'],
    answerIndex: 1,
    explanation: '삼각형 내각의 합은 180°이고, 정삼각형은 세 각이 모두 같으므로 180° ÷ 3 = 60°입니다.',
    image: '',
  },
  {
    id: 's05',
    category: '역사',
    question: '훈민정음을 창제하고 반포한 조선의 임금은 누구일까요?',
    choices: ['태조', '세종대왕', '정조', '영조'],
    answerIndex: 1,
    explanation: '세종대왕은 백성들이 글을 쉽게 익히고 쓸 수 있도록 1443년에 훈민정음을 창제했습니다.',
    image: '',
  },
  {
    id: 's06',
    category: '자연',
    question: '식물이 햇빛을 이용해 이산화탄소와 물로 양분과 산소를 만드는 작용은?',
    choices: ['광합성', '호흡', '증발', '응결'],
    answerIndex: 0,
    explanation: '잎의 엽록체에서 일어나는 광합성 덕분에 산소가 만들어지고 식물이 스스로 에너지를 얻습니다.',
    image: '',
  },
  {
    id: 's07',
    category: '영양',
    question: '인체가 에너지를 낼 때 사용하는 3대 영양소에 포함되지 않는 것은?',
    choices: ['탄수화물', '단백질', '지방', '나트륨'],
    answerIndex: 3,
    explanation: '3대 영양소는 탄수화물·단백질·지방이며, 나트륨은 체액 균형에 필요한 무기질입니다.',
    image: '',
  },
  {
    id: 's08',
    category: '안전',
    question: '프라이팬의 기름에 불이 붙었을 때 절대 하면 안 되는 행동은?',
    choices: ['불을 끄고 뚜껑을 덮는다', '전용 소화기를 쓴다', '물을 붓는다', '젖은 큰 수건으로 덮는다'],
    answerIndex: 2,
    explanation: '물이 뜨거운 기름 아래에서 순식간에 기화하면서 불붙은 기름을 사방으로 튀게 만듭니다.',
    image: '',
  },
  {
    id: 's09',
    category: '국어',
    question: '다음 중 "가는 말이 고와야 오는 말이 곱다"와 뜻이 가장 가까운 말은?',
    choices: [
      '먼저 배려하면 좋은 답이 돌아온다',
      '시간은 금처럼 아껴 써야 한다',
      '작은 일도 꾸준히 하면 이뤄진다',
      '서두르면 실수가 생기기 쉽다',
    ],
    answerIndex: 0,
    explanation: '내가 남에게 좋게 말하고 행동해야 상대방도 나에게 좋게 대한다는 뜻의 속담입니다.',
    image: '',
  },
  {
    id: 's10',
    category: '감각·과학',
    question: '혀와 뇌가 느끼는 5가지 기본 맛에 포함되지 않는 것은?',
    choices: ['단맛', '감칠맛(우마미)', '신맛', '매운맛'],
    answerIndex: 3,
    explanation: '매운맛은 미각이 아니라 혀의 통증 수용체가 자극받아 느끼는 통각입니다.',
    image: '',
  },
];

export const DEFAULT_SAMPLE_SET = {
  id: SAMPLE_SET_ID,
  title: '기본 샘플 · 일반 상식 & 기초 퀴즈',
  builtIn: true,
  updatedAt: '2026-12-20T00:00:00.000Z',
  questions: SAMPLE_QUESTIONS,
};

// Backward-compatible export for Step 1 consumers
export const QUIZ_BANK = DEFAULT_SAMPLE_SET.questions;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function generateId(prefix = 'q') {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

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
    if (typeof localStorage === 'undefined') return { ok: true };
    localStorage.setItem(key, JSON.stringify(value));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || '저장 공간이 부족합니다.' };
  }
}

/**
 * Only allow empty string, http(s) URLs, or base64 raster data URLs.
 * Blocks javascript:, data:text/html, data:image/svg+xml, etc.
 */
export function isSafeImageSrc(src) {
  if (typeof src !== 'string') return false;
  const trimmed = src.trim();
  if (!trimmed) return true;
  if (/^https?:\/\//i.test(trimmed)) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) return true;
  return false;
}

export function createEmptyQuestion(index = 1) {
  return {
    id: generateId('q'),
    category: '일반',
    question: `새 질문 ${index}을(를) 입력해 주세요.`,
    choices: ['보기 1', '보기 2', '보기 3', '보기 4'],
    answerIndex: 0,
    explanation: '',
    image: '',
  };
}

export function sanitizeQuestion(raw, fallbackIdx = 0) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const id = typeof src.id === 'string' && src.id.trim() ? src.id.trim() : generateId(`q${fallbackIdx + 1}`);
  const category = typeof src.category === 'string' && src.category.trim() ? src.category.trim().slice(0, 30) : '일반';
  const question = typeof src.question === 'string' ? src.question.trim().slice(0, 240) : '';
  const rawChoices = Array.isArray(src.choices) ? src.choices : [];
  const choices = [0, 1, 2, 3].map((i) => {
    const val = typeof rawChoices[i] === 'string' ? rawChoices[i].trim() : '';
    return val ? val.slice(0, 100) : `보기 ${i + 1}`;
  });
  const answerNum = Number(src.answerIndex);
  const answerIndex = Number.isInteger(answerNum) ? clamp(answerNum, 0, 3) : 0;
  const explanation = typeof src.explanation === 'string' ? src.explanation.trim().slice(0, 320) : '';
  const rawImg = typeof src.image === 'string' ? src.image.trim() : '';
  const image = isSafeImageSrc(rawImg) ? rawImg : '';

  return {
    id,
    category,
    question: question || `질문 ${fallbackIdx + 1}`,
    choices,
    answerIndex,
    explanation,
    image,
  };
}

export function cloneSampleSet() {
  return {
    id: DEFAULT_SAMPLE_SET.id,
    title: DEFAULT_SAMPLE_SET.title,
    builtIn: true,
    updatedAt: DEFAULT_SAMPLE_SET.updatedAt,
    questions: DEFAULT_SAMPLE_SET.questions.map((q) => ({
      ...q,
      choices: [...q.choices],
    })),
  };
}

export function normalizeQuizSet(raw, opts = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const id = typeof src.id === 'string' && src.id.trim() ? src.id.trim() : generateId('set');
  const title = typeof src.title === 'string' && src.title.trim() ? src.title.trim().slice(0, 60) : '제목 없는 문제 세트';
  const builtIn = typeof opts.builtIn === 'boolean' ? opts.builtIn : Boolean(src.builtIn);
  const rawQuestions = Array.isArray(src.questions) ? src.questions : [];
  const questions = rawQuestions
    .filter((q) => q && typeof q === 'object')
    .map((q, idx) => sanitizeQuestion(q, idx));

  if (questions.length === 0) {
    questions.push(createEmptyQuestion(1));
  }

  return {
    id,
    title,
    builtIn,
    updatedAt: typeof src.updatedAt === 'string' ? src.updatedAt : new Date().toISOString(),
    questions,
  };
}

export function createCustomSet(title = '새 문제 세트') {
  return normalizeQuizSet({
    id: generateId('set'),
    title,
    builtIn: false,
    updatedAt: new Date().toISOString(),
    questions: [createEmptyQuestion(1)],
  });
}

export function duplicateQuizSet(sourceSet) {
  const baseTitle = (sourceSet?.title || '문제 세트').replace(/\s*\(복사\)$/, '');
  return normalizeQuizSet({
    id: generateId('set'),
    title: `${baseTitle} (복사)`.slice(0, 60),
    builtIn: false,
    updatedAt: new Date().toISOString(),
    questions: (sourceSet?.questions || []).map((q, idx) => ({
      ...q,
      id: generateId(`q${idx + 1}`),
      choices: [...(q.choices || [])],
    })),
  });
}

export function resetSampleSet(library) {
  const freshSample = cloneSampleSet();
  const others = (library?.sets || []).filter((s) => s.id !== SAMPLE_SET_ID);
  return {
    sets: [freshSample, ...others],
    activeSetId: library?.activeSetId === SAMPLE_SET_ID || !others.length ? SAMPLE_SET_ID : library.activeSetId,
  };
}

export function loadQuizLibrary() {
  const rawSets = safeReadStorage(QUIZ_SETS_STORAGE_KEY, null);
  let sets = [];
  if (Array.isArray(rawSets)) {
    sets = rawSets
      .filter((s) => s && typeof s === 'object' && Array.isArray(s.questions) && s.questions.length > 0)
      .map((s) => normalizeQuizSet(s));
  }
  if (!sets.some((s) => s.id === SAMPLE_SET_ID)) {
    sets.unshift(cloneSampleSet());
  }
  const savedActiveId = safeReadStorage(ACTIVE_SET_STORAGE_KEY, SAMPLE_SET_ID);
  const activeSetId = sets.some((s) => s.id === savedActiveId) ? savedActiveId : sets[0].id;
  return { sets, activeSetId };
}

export function saveQuizLibrary(library) {
  const r1 = safeWriteStorage(QUIZ_SETS_STORAGE_KEY, library.sets);
  if (!r1.ok) return r1;
  const r2 = safeWriteStorage(ACTIVE_SET_STORAGE_KEY, library.activeSetId);
  return r2;
}

export function getActiveQuizSet(library = null) {
  const lib = library || loadQuizLibrary();
  return lib.sets.find((s) => s.id === lib.activeSetId) || lib.sets[0] || cloneSampleSet();
}

/**
 * Draw a random quiz question from quizSet (defaults to active set in localStorage).
 */
export function drawQuiz(usedIds = [], quizSet = null) {
  const activeSet = quizSet || getActiveQuizSet();
  const poolSource = Array.isArray(activeSet?.questions) && activeSet.questions.length > 0
    ? activeSet.questions
    : DEFAULT_SAMPLE_SET.questions;

  const usedSet = new Set(usedIds);
  let candidates = poolSource.filter((q) => !usedSet.has(q.id));
  if (candidates.length === 0) {
    candidates = poolSource;
  }
  const picked = candidates[Math.floor(Math.random() * candidates.length)];
  return {
    ...sanitizeQuestion(picked, 0),
    choices: [...picked.choices],
    setTitle: activeSet?.title || DEFAULT_SAMPLE_SET.title,
    setId: activeSet?.id || SAMPLE_SET_ID,
  };
}

/**
 * Evaluate a user's selected choice index for a quiz.
 */
export function evaluateQuiz(quiz, choiceIndex) {
  const correct = Number(choiceIndex) === quiz.answerIndex;
  return {
    correct,
    choiceIndex: Number(choiceIndex),
    correctIndex: quiz.answerIndex,
    explanation: quiz.explanation || '',
    bonusScore: correct ? QUIZ_BONUS_SCORE : 0,
    bonusTime: correct ? QUIZ_BONUS_TIME : 0,
    speedBuffDuration: correct ? QUIZ_SPEED_BUFF_DURATION : 0,
  };
}

/**
 * JSON Export / Import helpers.
 */
export function serializeQuizSetToJson(quizSet) {
  const normalized = normalizeQuizSet(quizSet);
  return JSON.stringify(
    {
      schema: QUIZ_SCHEMA_VERSION,
      title: normalized.title,
      exportedAt: new Date().toISOString(),
      questions: normalized.questions.map((q) => ({
        id: q.id,
        category: q.category,
        question: q.question,
        choices: q.choices,
        answerIndex: q.answerIndex,
        explanation: q.explanation,
        image: q.image,
      })),
    },
    null,
    2,
  );
}

export function parseImportedQuizJson(jsonText) {
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: '올바른 JSON 파일 형식이 아닙니다.' };
  }

  if (Array.isArray(parsed)) {
    const valid = parsed.filter((q) => q && typeof q === 'object' && typeof q.question === 'string' && q.question.trim());
    if (valid.length === 0) {
      return { ok: false, error: '가져올 수 있는 문제가 없습니다.' };
    }
    return {
      ok: true,
      set: normalizeQuizSet({
        id: generateId('imp'),
        title: '가져온 문제 세트',
        builtIn: false,
        questions: valid,
      }),
    };
  }

  if (parsed && typeof parsed === 'object' && Array.isArray(parsed.questions)) {
    const valid = parsed.questions.filter((q) => q && typeof q === 'object' && typeof q.question === 'string' && q.question.trim());
    if (valid.length === 0) {
      return { ok: false, error: 'JSON 파일 안에 유효한 문제가 없습니다.' };
    }
    return {
      ok: true,
      set: normalizeQuizSet({
        id: generateId('imp'),
        title: parsed.title || '가져온 문제 세트',
        builtIn: false,
        questions: valid,
      }),
    };
  }

  if (parsed && typeof parsed === 'object' && Array.isArray(parsed.units)) {
    const mergedQuestions = [];
    for (const unit of parsed.units) {
      if (unit && typeof unit === 'object' && Array.isArray(unit.questions)) {
        for (const q of unit.questions) {
          if (q && typeof q === 'object' && typeof q.question === 'string' && q.question.trim()) {
            mergedQuestions.push(q);
          }
        }
      }
    }
    if (mergedQuestions.length === 0) {
      return { ok: false, error: '단원 팩 JSON 파일 안에 유효한 문제가 없습니다.' };
    }
    return {
      ok: true,
      set: normalizeQuizSet({
        id: generateId('imp'),
        title: parsed.title || parsed.grade || '가져온 단원 통합 세트',
        builtIn: false,
        questions: mergedQuestions,
      }),
    };
  }

  return { ok: false, error: '지원하지 않는 JSON 구조입니다. ({ title, questions } 형식 필요)' };
}

/**
 * URL Hash / Query compressed sharing (Web CompressionStream + Base64URL fallback).
 */
function bytesToBase64Url(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  const b64 = typeof btoa === 'function'
    ? btoa(binary)
    : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(b64url) {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4);
  if (typeof atob === 'function') {
    const bin = atob(padded);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }
  return new Uint8Array(Buffer.from(padded, 'base64'));
}

async function compressDeflateRaw(utf8Bytes) {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const stream = new Blob([utf8Bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    const buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

async function decompressDeflateRaw(bytes) {
  if (typeof DecompressionStream === 'undefined') return null;
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

function toCompactPayload(quizSet, stripLocalImages = false) {
  const norm = normalizeQuizSet(quizSet);
  const questions = norm.questions.map((q) => {
    let img = q.image || '';
    if (stripLocalImages && img.startsWith('data:')) {
      img = '';
    }
    return [q.question, q.choices, q.answerIndex, q.explanation, q.category, img];
  });
  return [2, norm.title, questions];
}

function fromCompactPayload(tuple) {
  if (!Array.isArray(tuple) || tuple[0] !== 2 || !Array.isArray(tuple[2])) {
    return null;
  }
  const title = typeof tuple[1] === 'string' && tuple[1].trim() ? tuple[1].trim() : '공유된 문제 세트';
  const questions = tuple[2]
    .filter((item) => Array.isArray(item) && item.length >= 3)
    .map((item, idx) => sanitizeQuestion({
      id: generateId(`sh${idx + 1}`),
      question: item[0],
      choices: item[1],
      answerIndex: item[2],
      explanation: item[3] || '',
      category: item[4] || '일반',
      image: item[5] || '',
    }, idx));
  if (questions.length === 0) return null;
  return normalizeQuizSet({
    id: generateId('shared'),
    title,
    builtIn: false,
    questions,
  });
}

export async function encodeQuizSetToToken(quizSet, opts = {}) {
  const maxTokenLength = opts.maxTokenLength || 6000;
  const encoder = new TextEncoder();

  async function encodeOnce(stripLocalImages) {
    const json = JSON.stringify(toCompactPayload(quizSet, stripLocalImages));
    const utf8 = encoder.encode(json);
    const compressed = await compressDeflateRaw(utf8);
    if (compressed) {
      return `z1.${bytesToBase64Url(compressed)}`;
    }
    return `u1.${bytesToBase64Url(utf8)}`;
  }

  let token = await encodeOnce(false);
  let strippedLocalImages = false;
  const hasLocalImages = (quizSet?.questions || []).some((q) => typeof q.image === 'string' && q.image.startsWith('data:'));

  if (token.length > maxTokenLength && hasLocalImages) {
    token = await encodeOnce(true);
    strippedLocalImages = true;
  }

  return { token, strippedLocalImages };
}

export async function decodeQuizSetFromToken(token) {
  if (typeof token !== 'string' || token.length < 4) {
    return { ok: false, error: '공유 링크 데이터가 비어 있거나 잘못되었습니다.' };
  }
  const clean = token.trim();
  const decoder = new TextDecoder();

  try {
    let jsonBytes = null;
    if (clean.startsWith('z1.')) {
      const compressed = base64UrlToBytes(clean.slice(3));
      jsonBytes = await decompressDeflateRaw(compressed);
      if (!jsonBytes) {
        return { ok: false, error: '이 브라우저에서는 압축 공유 링크 해제를 지원하지 않습니다.' };
      }
    } else if (clean.startsWith('u1.')) {
      jsonBytes = base64UrlToBytes(clean.slice(3));
    } else {
      return { ok: false, error: '알 수 없는 공유 링크 형식입니다.' };
    }

    const parsed = JSON.parse(decoder.decode(jsonBytes));
    const set = fromCompactPayload(parsed);
    if (!set) {
      return { ok: false, error: '공유된 문제 세트 형식이 올바르지 않습니다.' };
    }
    return { ok: true, set };
  } catch {
    return { ok: false, error: '공유 링크를 읽는 중 오류가 발생했습니다.' };
  }
}

export function buildShareUrl(baseHref, token) {
  try {
    const url = new URL(baseHref);
    url.hash = `quiz=${token}`;
    return url.toString();
  } catch {
    const cleanBase = String(baseHref || '').split('#')[0];
    return `${cleanBase}#quiz=${token}`;
  }
}

export function extractQuizTokenFromLocation(loc) {
  const target = loc || (typeof window !== 'undefined' ? window.location : null);
  if (!target) return null;

  const hash = target.hash || '';
  if (hash.startsWith('#')) {
    const hashParams = new URLSearchParams(hash.slice(1));
    const hashToken = hashParams.get('quiz');
    if (hashToken) return hashToken;
  }

  const search = target.search || '';
  if (search.startsWith('?')) {
    const searchParams = new URLSearchParams(search.slice(1));
    const searchToken = searchParams.get('quiz');
    if (searchToken) return searchToken;
  }

  return null;
}

/**
 * Browser-only helper: resize & compress an uploaded image file so localStorage stays lightweight.
 */
export async function resizeImageFileToDataUrl(file, maxW = 480, maxH = 320, quality = 0.72) {
  if (typeof document === 'undefined' || !file) {
    throw new Error('이미지 처리는 브라우저 환경에서만 지원됩니다.');
  }
  if (!file.type || !file.type.startsWith('image/')) {
    throw new Error('이미지 파일(PNG, JPG, WebP, GIF)만 업로드할 수 있습니다.');
  }

  const rawDataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('이미지 파일을 읽지 못했습니다.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('이미지를 불러오지 못했습니다.'));
    el.src = rawDataUrl;
  });

  const ratio = Math.min(1, maxW / (img.naturalWidth || 1), maxH / (img.naturalHeight || 1));
  const targetW = Math.max(1, Math.round((img.naturalWidth || 1) * ratio));
  const targetH = Math.max(1, Math.round((img.naturalHeight || 1) * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  let dataUrl = canvas.toDataURL('image/webp', quality);
  if (!dataUrl.startsWith('data:image/webp')) {
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }
  return dataUrl;
}

// =============================================================================
// Unit-Based Quiz Registry (5-2 Social Studies JSON Loader) & Admin PIN Lock
// =============================================================================

const builtinUnitsMap = new Map();
let builtinLoadPromise = null;

function inferShortLabel(raw, meta = {}) {
  if (typeof meta.shortLabel === 'string' && meta.shortLabel.trim()) return meta.shortLabel.trim();
  if (typeof raw?.shortLabel === 'string' && raw.shortLabel.trim()) return raw.shortLabel.trim();
  if (Number.isInteger(Number(raw?.unitNumber)) && Number(raw.unitNumber) > 0) {
    return `${Number(raw.unitNumber)}단원`;
  }
  const title = typeof raw?.title === 'string' ? raw.title.trim() : '';
  const unitMatch = title.match(/^(\d+\s*단원)/);
  if (unitMatch) return unitMatch[1].replace(/\s+/g, '');
  return title ? title.slice(0, 14) : '단원';
}

export function normalizeUnit(raw, meta = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const id = String(meta.id || src.unitId || src.id || generateId('unit')).trim();
  const unitNumber = Number.isInteger(Number(meta.unitNumber ?? src.unitNumber))
    ? Number(meta.unitNumber ?? src.unitNumber)
    : null;
  const title = typeof src.title === 'string' && src.title.trim()
    ? src.title.trim().slice(0, 80)
    : (unitNumber ? `${unitNumber}단원` : '추가 단원');
  const shortLabel = inferShortLabel(src, meta);
  const rawQuestions = Array.isArray(src.questions) ? src.questions : [];
  const questions = rawQuestions
    .filter((q) => q && typeof q === 'object' && typeof q.question === 'string' && q.question.trim())
    .map((q, idx) => sanitizeQuestion(q, idx));

  return {
    id,
    shortLabel,
    title,
    subject: typeof src.subject === 'string' ? src.subject.trim() : '일반',
    grade: typeof src.grade === 'string' ? src.grade.trim() : '',
    unitNumber,
    builtIn: Boolean(meta.builtIn ?? src.builtIn),
    custom: Boolean(meta.custom ?? src.custom),
    questions,
  };
}

/**
 * Load built-in unit JSON files from `./data/quizzes/`.
 * Works in both browsers (fetch) and Node ESM (fs/promises) for tests.
 */
export function initQuizUnits({ force = false } = {}) {
  if (builtinLoadPromise && !force) {
    return builtinLoadPromise;
  }

  builtinLoadPromise = (async () => {
    const isBrowserFetch = typeof window !== 'undefined' && typeof fetch === 'function';
    let nodeFs = null;
    if (!isBrowserFetch && typeof process !== 'undefined' && process.versions?.node) {
      nodeFs = await import('node:fs/promises');
    }

    const results = await Promise.all(
      BUILTIN_UNIT_MANIFEST.map(async (item) => {
        try {
          const url = new URL(item.path, import.meta.url);
          let rawJson = null;
          if (isBrowserFetch) {
            const res = await fetch(url, { cache: 'no-cache' });
            if (res.ok) rawJson = await res.json();
          } else if (nodeFs) {
            const text = await nodeFs.readFile(url, 'utf8');
            rawJson = JSON.parse(text);
          }
          if (rawJson && Array.isArray(rawJson.questions) && rawJson.questions.length > 0) {
            const unit = normalizeUnit(rawJson, {
              id: item.id,
              shortLabel: item.shortLabel,
              unitNumber: item.unitNumber,
              builtIn: true,
              custom: false,
            });
            if (unit.questions.length > 0) return unit;
          }
        } catch {
          // Keep app running gracefully if an optional static unit JSON fails to fetch
        }
        return null;
      }),
    );

    const loaded = [];
    for (const unit of results) {
      if (!unit) continue;
      builtinUnitsMap.set(unit.id, unit);
      loaded.push(unit);
    }
    return loaded;
  })();

  return builtinLoadPromise;
}

export function loadCustomUnits() {
  const raw = safeReadStorage(CUSTOM_UNITS_STORAGE_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((u) => u && typeof u === 'object' && Array.isArray(u.questions) && u.questions.length > 0)
    .map((u) => normalizeUnit(u, { builtIn: false, custom: true }))
    .filter((u) => u.questions.length > 0);
}

export function saveCustomUnits(units) {
  const sanitized = (Array.isArray(units) ? units : [])
    .map((u) => normalizeUnit(u, { builtIn: false, custom: true }))
    .filter((u) => u.questions.length > 0);
  return safeWriteStorage(CUSTOM_UNITS_STORAGE_KEY, sanitized);
}

export function addCustomUnits(newUnits) {
  const incoming = (Array.isArray(newUnits) ? newUnits : [])
    .map((u) => normalizeUnit(u, { builtIn: false, custom: true }))
    .filter((u) => u.questions.length > 0);
  if (incoming.length === 0) {
    return { ok: false, error: '추가할 유효한 단원 문제가 없습니다.', units: loadCustomUnits(), addedIds: [] };
  }

  const current = loadCustomUnits();
  const byId = new Map(current.map((u) => [u.id, u]));
  const addedIds = [];
  for (const unit of incoming) {
    // Avoid colliding with built-in manifest IDs
    const finalId = builtinUnitsMap.has(unit.id) || unit.id === SAMPLE_SET_ID
      ? generateId('custom-unit')
      : unit.id;
    const savedUnit = { ...unit, id: finalId, builtIn: false, custom: true };
    byId.set(finalId, savedUnit);
    addedIds.push(finalId);
  }
  const merged = Array.from(byId.values());
  const writeRes = saveCustomUnits(merged);
  if (!writeRes.ok) {
    return { ok: false, error: writeRes.error, units: current, addedIds: [] };
  }
  return { ok: true, units: merged, addedIds };
}

export function removeCustomUnit(unitId) {
  const filtered = loadCustomUnits().filter((u) => u.id !== unitId);
  const writeRes = saveCustomUnits(filtered);
  return { ok: writeRes.ok, error: writeRes.error, units: filtered };
}

/**
 * Parse a JSON file imported from the Teacher Admin Panel.
 * Supports:
 * - Multi-unit pack: { units: [ { unitId, title, questions }, ... ] }
 * - Single unit: { unitId, title, questions }
 * - Studio set: { title, questions }
 * - Raw question array: [ { question, choices, answerIndex, ... }, ... ]
 */
export function parseImportedUnitJson(jsonText) {
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, units: [], error: '올바른 JSON 파일 형식이 아닙니다.' };
  }

  if (parsed && typeof parsed === 'object' && Array.isArray(parsed.units)) {
    const units = parsed.units
      .filter((u) => u && typeof u === 'object' && Array.isArray(u.questions))
      .map((u) => normalizeUnit(u, { builtIn: false, custom: true }))
      .filter((u) => u.questions.length > 0);
    if (units.length === 0) {
      return { ok: false, units: [], error: '단원 팩 안에 유효한 문제가 없습니다.' };
    }
    return { ok: true, units };
  }

  if (parsed && typeof parsed === 'object' && Array.isArray(parsed.questions)) {
    const unit = normalizeUnit(parsed, { builtIn: false, custom: true });
    if (unit.questions.length === 0) {
      return { ok: false, units: [], error: 'JSON 파일 안에 유효한 문제가 없습니다.' };
    }
    return { ok: true, units: [unit] };
  }

  if (Array.isArray(parsed)) {
    const unit = normalizeUnit({
      id: generateId('custom-unit'),
      title: '추가된 단원 퀴즈',
      shortLabel: '추가 단원',
      questions: parsed,
    }, { builtIn: false, custom: true });
    if (unit.questions.length === 0) {
      return { ok: false, units: [], error: '가져올 수 있는 유효한 문제가 없습니다.' };
    }
    return { ok: true, units: [unit] };
  }

  return { ok: false, units: [], error: '지원하지 않는 JSON 형식입니다. ({ unitId, title, questions } 또는 { units } 형식 필요)' };
}

/**
 * Returns the full catalog of selectable units:
 * 1) Built-in 5-2 Social Studies units (1~3단원)
 * 2) Built-in legacy general/cooking sample quiz
 * 3) Custom imported unit JSON files
 * 4) Custom sets created inside Question Studio
 */
export function getAllQuizUnits() {
  const list = [];

  for (const item of BUILTIN_UNIT_MANIFEST) {
    const loaded = builtinUnitsMap.get(item.id);
    if (loaded) list.push(loaded);
  }

  const lib = loadQuizLibrary();
  const sampleSet = lib.sets.find((s) => s.id === SAMPLE_SET_ID) || cloneSampleSet();
  list.push({
    id: SAMPLE_SET_ID,
    shortLabel: '기존 퀴즈(요리·상식)',
    title: sampleSet.title || '기존 샘플 · 일반 상식 & 기초 퀴즈',
    subject: '기초·요리',
    grade: '',
    unitNumber: null,
    builtIn: true,
    custom: false,
    questions: sampleSet.questions.map((q, idx) => sanitizeQuestion(q, idx)),
  });

  for (const cu of loadCustomUnits()) {
    if (!list.some((u) => u.id === cu.id)) {
      list.push(cu);
    }
  }

  for (const s of lib.sets) {
    if (s.id === SAMPLE_SET_ID || list.some((u) => u.id === s.id)) continue;
    list.push({
      id: s.id,
      shortLabel: (s.title || '스튜디오 세트').slice(0, 14),
      title: s.title || '스튜디오 문제 세트',
      subject: '스튜디오',
      grade: '',
      unitNumber: null,
      builtIn: false,
      custom: false,
      fromStudio: true,
      questions: s.questions.map((q, idx) => sanitizeQuestion(q, idx)),
    });
  }

  return list;
}

export function sanitizeUnitIds(unitIds) {
  if (!Array.isArray(unitIds)) return [...DEFAULT_ACTIVE_UNIT_IDS];
  const unique = [];
  for (const id of unitIds) {
    if (typeof id !== 'string') continue;
    const clean = id.trim();
    if (clean && !unique.includes(clean)) unique.push(clean);
  }
  return unique.length > 0 ? unique : [...DEFAULT_ACTIVE_UNIT_IDS];
}

export function pruneMissingUnitIds(unitIds) {
  const clean = sanitizeUnitIds(unitIds);
  if (builtinUnitsMap.size === 0) return clean;
  const availableIds = new Set(getAllQuizUnits().map((u) => u.id));
  const kept = clean.filter((id) => availableIds.has(id));
  return kept.length > 0 ? kept : [...DEFAULT_ACTIVE_UNIT_IDS];
}

export function loadActiveUnitIds() {
  const saved = safeReadStorage(ACTIVE_UNITS_STORAGE_KEY, null);
  return sanitizeUnitIds(saved);
}

export function saveActiveUnitIds(unitIds) {
  const clean = sanitizeUnitIds(unitIds);
  const res = safeWriteStorage(ACTIVE_UNITS_STORAGE_KEY, clean);
  return { ...res, unitIds: clean };
}

export function formatActiveUnitsBadge(unitIds) {
  const ids = sanitizeUnitIds(unitIds);
  const socialSelected = SOCIAL_UNIT_IDS.filter((sid) => ids.includes(sid));
  if (socialSelected.length === SOCIAL_UNIT_IDS.length && ids.length === SOCIAL_UNIT_IDS.length) {
    return '1~3단원 전체(혼합)';
  }
  if (socialSelected.length === ids.length && socialSelected.length > 0) {
    if (socialSelected.length === 1) {
      const m = BUILTIN_UNIT_MANIFEST.find((item) => item.id === socialSelected[0]);
      return m ? m.shortLabel : socialSelected[0];
    }
    const nums = socialSelected
      .map((sid) => BUILTIN_UNIT_MANIFEST.find((item) => item.id === sid)?.unitNumber)
      .filter(Boolean)
      .sort((a, b) => a - b);
    return `${nums.join('·')}단원`;
  }

  const allUnits = getAllQuizUnits();
  const unitMap = new Map(allUnits.map((u) => [u.id, u]));
  const labels = ids.map((id) => {
    const found = unitMap.get(id);
    if (found) return found.shortLabel;
    const m = BUILTIN_UNIT_MANIFEST.find((item) => item.id === id);
    if (m) return m.shortLabel;
    if (id === SAMPLE_SET_ID) return '기존 퀴즈(요리·상식)';
    return id;
  });
  return labels.join(' · ');
}

export function getQuizSetForUnits(unitIds) {
  const ids = sanitizeUnitIds(unitIds);
  const allUnits = getAllQuizUnits();
  const unitMap = new Map(allUnits.map((u) => [u.id, u]));

  const seenQuestionIds = new Set();
  const mergedQuestions = [];
  for (const id of ids) {
    const unit = unitMap.get(id);
    if (!unit || !Array.isArray(unit.questions)) continue;
    for (const q of unit.questions) {
      if (!q || seenQuestionIds.has(q.id)) continue;
      seenQuestionIds.add(q.id);
      mergedQuestions.push(sanitizeQuestion(q, mergedQuestions.length));
    }
  }

  const shortBadge = formatActiveUnitsBadge(ids);
  if (mergedQuestions.length === 0) {
    const fallback = getActiveQuizSet();
    return {
      id: fallback.id,
      unitIds: ids,
      title: fallback.title,
      shortBadge,
      questions: fallback.questions,
    };
  }

  return {
    id: `units:${ids.join(',')}`,
    unitIds: ids,
    title: shortBadge,
    shortBadge,
    questions: mergedQuestions,
  };
}

// Admin 4-digit PIN Lock helpers (client-side classroom guard against accidental student changes)
export function getAdminPin() {
  const stored = safeReadStorage(ADMIN_PIN_STORAGE_KEY, null);
  if (typeof stored === 'string' && /^\d{4}$/.test(stored)) {
    return stored;
  }
  return DEFAULT_ADMIN_PIN;
}

export function saveAdminPin(pin) {
  const clean = String(pin ?? '').trim();
  if (!/^\d{4}$/.test(clean)) {
    return { ok: false, error: 'PIN 번호는 숫자 4자리로 입력해 주세요.' };
  }
  const res = safeWriteStorage(ADMIN_PIN_STORAGE_KEY, clean);
  return res.ok ? { ok: true } : { ok: false, error: res.error };
}

export function verifyAdminPin(pin) {
  return String(pin ?? '').trim() === getAdminPin();
}

export function loadSquadRoomAllowed() {
  return safeReadStorage(SQUAD_ROOM_ALLOWED_KEY, true) !== false;
}

export function saveSquadRoomAllowed(allowed) {
  const next = Boolean(allowed);
  const res = safeWriteStorage(SQUAD_ROOM_ALLOWED_KEY, next);
  return res.ok ? { ok: true, allowed: next } : { ok: false, error: res.error };
}
