/**
 * Cooking Quiz Studio — Shared Kitchen Layout, Coordinate Mapping, Ingredients & Recipes.
 *
 * Pure ES module (no DOM dependency) so both the current 2D Canvas renderer and
 * a future 3D renderer (e.g. Three.js) can share the exact same LAYOUT and world coordinates.
 *
 * Coordinate convention:
 * - Grid indices: (col, row) where col in [0..WORLD_WIDTH-1], row in [0..WORLD_HEIGHT-1]
 * - World coordinates: (x, y, z) where 1 tile = TILE_UNIT (1.0), y is elevation (0 = floor).
 *   2D top-down view uses (x, z) as (horizontal, vertical).
 */

export const TILE_UNIT = 1.0;

/**
 * Single source of truth for the kitchen floor plan (14 columns × 9 rows).
 * Symbols:
 *   '.' floor (walkable)
 *   'P' player spawn (walkable floor)
 *   '#' wall (solid, non-interactive)
 *   '=' counter (solid, interactive)
 *   '1' tomato crate
 *   '2' lettuce crate
 *   '3' meat crate
 *   '4' bun crate
 *   '5' berry crate
 *   'C' chopping board (도마)
 *   'O' stove / oven (화덕)
 *   'M' mixer / blender (믹서)
 *   'V' serving bell (서빙 벨)
 *   'R' dirty plate return (접시 반납대)
 *   'W' sink (싱크대)
 *   'D' clean plate stack (깨끗한 접시 선반)
 *   'X' trash bin (쓰레기통)
 *   'F' fire extinguisher rack (소화기 거치대)
 */
export const LAYOUT = [
  '#=1=2=3=4=5=F#',
  'C............O',
  'C............O',
  '=............=',
  'M....====....V',
  'M.....P......R',
  '=............W',
  'X............D',
  '##==========##',
];

export const WORLD_WIDTH = LAYOUT[0].length;
export const WORLD_HEIGHT = LAYOUT.length;
export const TOTAL_PLATES = 4;

/**
 * Metadata map for each symbol in LAYOUT.
 */
export const TILE_TYPES = {
  '.': { type: 'floor', solid: false, interactive: false, label: '바닥' },
  P: { type: 'floor', solid: false, interactive: false, spawn: true, label: '출발 지점' },
  '#': { type: 'wall', solid: true, interactive: false, label: '벽' },
  '=': { type: 'counter', solid: true, interactive: true, label: '조리대' },
  1: { type: 'crate', solid: true, interactive: true, ingredientId: 'tomato', label: '토마토 상자', shortLabel: '🍅 토마토' },
  2: { type: 'crate', solid: true, interactive: true, ingredientId: 'lettuce', label: '양상추 상자', shortLabel: '🥬 양상추' },
  3: { type: 'crate', solid: true, interactive: true, ingredientId: 'meat', label: '소고기 상자', shortLabel: '🥩 소고기' },
  4: { type: 'crate', solid: true, interactive: true, ingredientId: 'bun', label: '버거 번 상자', shortLabel: '🍞 버거 번' },
  5: { type: 'crate', solid: true, interactive: true, ingredientId: 'berry', label: '딸기 상자', shortLabel: '🍓 딸기' },
  C: { type: 'chopping', solid: true, interactive: true, label: '도마', shortLabel: '🔪 도마' },
  O: { type: 'stove', solid: true, interactive: true, label: '화덕', shortLabel: '🔥 화덕' },
  M: { type: 'mixer', solid: true, interactive: true, label: '믹서', shortLabel: '🌀 믹서' },
  V: { type: 'serving', solid: true, interactive: true, label: '서빙 벨', shortLabel: '🔔 서빙' },
  R: { type: 'return', solid: true, interactive: true, label: '반납대', shortLabel: '📥 반납' },
  W: { type: 'sink', solid: true, interactive: true, label: '싱크대', shortLabel: '🧼 싱크대' },
  D: { type: 'plates', solid: true, interactive: true, label: '접시 선반', shortLabel: '🍽️ 접시' },
  X: { type: 'trash', solid: true, interactive: true, label: '쓰레기통', shortLabel: '🗑️ 버리기' },
  F: { type: 'extinguisher_rack', solid: true, interactive: true, label: '소화기 거치대', shortLabel: '🧯 소화기' },
};

/**
 * Ingredient metadata and per-state Korean labels & colors.
 */
export const INGREDIENTS = {
  tomato: {
    id: 'tomato',
    name: '토마토',
    color: '#E04B3E',
    accent: '#9A251D',
    states: {
      raw: '생 토마토',
      chopped: '썬 토마토',
      puree: '토마토 퓨레(간 토마토)',
      soup: '토마토 수프',
      burnt: '탄 토마토',
    },
  },
  lettuce: {
    id: 'lettuce',
    name: '양상추',
    color: '#5CB85C',
    accent: '#2F6F31',
    states: {
      raw: '양상추',
      chopped: '썬 양상추',
      burnt: '탄 양상추',
    },
  },
  meat: {
    id: 'meat',
    name: '소고기',
    color: '#C94B53',
    accent: '#7D272D',
    states: {
      raw: '생고기',
      chopped: '다진 패티',
      cooked: '구운 패티',
      burnt: '탄 패티',
    },
  },
  bun: {
    id: 'bun',
    name: '버거 번',
    color: '#E5A95C',
    accent: '#A96B29',
    states: {
      raw: '버거 번',
      burnt: '탄 번',
    },
  },
  berry: {
    id: 'berry',
    name: '딸기',
    color: '#D9436D',
    accent: '#8C1D40',
    states: {
      raw: '생 딸기',
      blended: '딸기 퓨레(간 딸기)',
      burnt: '탄 딸기',
    },
  },
};

export const PUREE_EXPLAIN_TEXT = '💡 퓨레(Purée)란? 토마토나 딸기를 🌀믹서에 넣고 곱게 갈아 걸쭉하게 만든 재료예요!';

/**
 * Station transformation rules.
 */
export const STATION_RULES = {
  chopping: {
    'lettuce:raw': { nextState: 'chopped' },
    'tomato:raw': { nextState: 'chopped' },
    'meat:raw': { nextState: 'chopped' },
  },
  mixer: {
    'berry:raw': { nextState: 'blended' },
    'tomato:raw': { nextState: 'puree' },
    'tomato:chopped': { nextState: 'puree' },
  },
  stove: {
    'meat:chopped': { nextState: 'cooked', cookTime: 4.5, burnTime: 6.5 },
    'tomato:puree': { nextState: 'soup', cookTime: 4.0, burnTime: 6.5 },
  },
};

/**
 * Ingredient+state keys allowed directly on a clean plate.
 */
export const PLATEABLE_KEYS = new Set([
  'bun:raw',
  'lettuce:chopped',
  'tomato:chopped',
  'meat:cooked',
  'tomato:soup',
  'berry:blended',
]);

/**
 * Recipe catalog (6 dishes).
 */
export const RECIPES = [
  {
    id: 'salad',
    name: '가든 샐러드',
    shortName: '샐러드',
    starter: true,
    baseScore: 100,
    timeLimit: 60,
    color: '#4CA95F',
    ingredients: [
      { id: 'lettuce', state: 'chopped', icon: '🥬', label: '썬 양상추' },
      { id: 'tomato', state: 'chopped', icon: '🍅', label: '썬 토마토' },
    ],
    steps: ['🥬 양상추 → 🔪 도마(썰기)', '🍅 토마토 → 🔪 도마(썰기)', '🍽️ 접시 담기 → 🔔 서빙'],
  },
  {
    id: 'berry_smoothie',
    name: '딸기 스무디',
    shortName: '스무디',
    starter: true,
    baseScore: 90,
    timeLimit: 50,
    color: '#DE4B74',
    ingredients: [
      { id: 'berry', state: 'blended', icon: '🍓', label: '딸기 퓨레(간 딸기)' },
    ],
    steps: ['🍓 딸기 → 🌀 믹서 → 딸기 퓨레(간 딸기)', '🍽️ 접시 담기 → 🔔 서빙'],
  },
  {
    id: 'berry_bun',
    name: '딸기잼 번',
    shortName: '딸기 번',
    starter: false,
    baseScore: 120,
    timeLimit: 60,
    color: '#D96A4C',
    ingredients: [
      { id: 'bun', state: 'raw', icon: '🍞', label: '버거 번' },
      { id: 'berry', state: 'blended', icon: '🍓', label: '딸기 퓨레(간 딸기)' },
    ],
    steps: ['🍞 버거 번(바로) → 🍽️ 접시', '🍓 딸기 → 🌀 믹서 → 딸기 퓨레(간 딸기)', '🍽️ 접시에 합치기 → 🔔 서빙'],
  },
  {
    id: 'tomato_soup',
    name: '토마토 수프',
    shortName: '수프',
    starter: false,
    baseScore: 135,
    timeLimit: 70,
    color: '#E1573E',
    ingredients: [
      { id: 'tomato', state: 'soup', icon: '🥣', label: '토마토 수프' },
    ],
    steps: ['🍅 토마토 → 🌀 믹서 → 토마토 퓨레(간 토마토)', '🔥 화덕에 끓이기(수프)', '🍽️ 접시 담기 → 🔔 서빙'],
  },
  {
    id: 'classic_burger',
    name: '클래식 버거',
    shortName: '클래식 버거',
    starter: false,
    baseScore: 165,
    timeLimit: 80,
    color: '#C77E39',
    ingredients: [
      { id: 'meat', state: 'cooked', icon: '🍖', label: '구운 패티' },
      { id: 'lettuce', state: 'chopped', icon: '🥬', label: '썬 양상추' },
      { id: 'bun', state: 'raw', icon: '🍞', label: '버거 번' },
    ],
    steps: ['🥩 소고기 → 🔪 도마(다지기) → 🔥 화덕(굽기)', '🥬 양상추 → 🔪 도마(썰기)', '🍞 버거 번(바로) + 재료 🍽️ 접시 합치기 → 🔔 서빙'],
  },
  {
    id: 'deluxe_burger',
    name: '디럭스 버거',
    shortName: '디럭스 버거',
    starter: false,
    baseScore: 215,
    timeLimit: 90,
    color: '#A9522F',
    ingredients: [
      { id: 'meat', state: 'cooked', icon: '🍖', label: '구운 패티' },
      { id: 'lettuce', state: 'chopped', icon: '🥬', label: '썬 양상추' },
      { id: 'tomato', state: 'chopped', icon: '🍅', label: '썬 토마토' },
      { id: 'bun', state: 'raw', icon: '🍞', label: '버거 번' },
    ],
    steps: ['🥩 소고기 → 🔪 도마(다지기) → 🔥 화덕(굽기)', '🥬 양상추·🍅 토마토 → 🔪 도마(썰기)', '🍞 버거 번(바로) + 재료 🍽️ 접시 합치기 → 🔔 서빙'],
  },
];

export const RECIPE_MAP = Object.fromEntries(RECIPES.map((r) => [r.id, r]));

export const INGREDIENT_GUIDES = {
  'lettuce:chopped': { icon: '🥬', name: '양상추', shortName: '양상추', method: '🔪도마' },
  'tomato:chopped': { icon: '🍅', name: '토마토', shortName: '토마토', method: '🔪도마' },
  'berry:blended': { icon: '🍓', name: '딸기', shortName: '딸기', method: '🌀믹서→퓨레' },
  'bun:raw': { icon: '🍞', name: '버거 번', shortName: '번', method: '바로' },
  'tomato:soup': { icon: '🍅', name: '토마토', shortName: '토마토', method: '🌀믹서→퓨레→🔥화덕', bookMethod: '🌀믹서→퓨레 → 🔥화덕' },
  'meat:cooked': { icon: '🥩', name: '소고기', shortName: '소고기', method: '🔪도마→🔥화덕' },
};

export function getIngredientGuideParts(ing, { compact = false, forBook = false } = {}) {
  const key = ingredientKey(ing?.id, ing?.state);
  const g = INGREDIENT_GUIDES[key];
  if (!g) {
    return {
      icon: ing?.icon || '🍽️',
      name: ing?.label || ing?.id || '',
      method: ing?.state === 'raw' ? '바로' : String(ing?.state || ''),
    };
  }
  return {
    icon: g.icon,
    name: compact ? g.shortName : g.name,
    method: forBook && g.bookMethod ? g.bookMethod : g.method,
  };
}

export function getIngredientOrderText(ing, opts = {}) {
  const p = getIngredientGuideParts(ing, opts);
  return `${p.icon} ${p.name}(${p.method})`;
}

export function getRecipeSummaryLine(recipe) {
  if (!recipe || !Array.isArray(recipe.ingredients)) return '';
  const compactBun = recipe.ingredients.length >= 3;
  const parts = recipe.ingredients.map((ing) => (
    getIngredientOrderText(ing, { compact: compactBun && ing.id === 'bun', forBook: true })
  ));
  return `${parts.join(' + ')} → 🍽️ 접시`;
}

export function stationKey(col, row) {
  return `${col},${row}`;
}

export function gridToWorld(col, row, elevation = 0) {
  return {
    x: (col + 0.5) * TILE_UNIT,
    y: elevation,
    z: (row + 0.5) * TILE_UNIT,
  };
}

export function worldToGrid(x, z) {
  return {
    col: Math.floor(x / TILE_UNIT),
    row: Math.floor(z / TILE_UNIT),
  };
}

export function ingredientKey(id, state) {
  return `${id}:${state}`;
}

export function canThrowItem(item) {
  if (!item || item.kind !== 'ingredient') return false;
  return item.state === 'raw' || item.state === 'chopped';
}

export function getItemDisplayName(item) {
  if (!item) return '빈 손';
  if (item.kind === 'extinguisher') return '🧯 소화기';
  if (item.kind === 'plate') {
    if (item.dirty) return '더러운 접시';
    if (!item.contents || item.contents.length === 0) return '빈 접시';
    const matched = matchPlateToRecipe(item.contents);
    if (matched) return `${matched.name} (완성)`;
    const names = item.contents.map((c) => getIngredientShortName(c.id, c.state));
    return `접시 (${names.join('+')})`;
  }
  const meta = INGREDIENTS[item.id];
  if (!meta) return item.id;
  return meta.states[item.state] || `${meta.name}`;
}

export function getIngredientShortName(id, state) {
  const meta = INGREDIENTS[id];
  if (!meta) return id;
  if (state === 'chopped') return `썬 ${meta.name}`;
  if (state === 'cooked') return `구운 ${meta.name}`;
  if (state === 'blended' || state === 'puree') return `${meta.name} 퓨레(간 ${meta.name})`;
  if (state === 'soup') return `${meta.name} 수프`;
  if (state === 'burnt') return `탄 ${meta.name}`;
  return meta.name;
}

export function getChopResult(item) {
  if (!item || item.kind !== 'ingredient') return null;
  const rule = STATION_RULES.chopping[ingredientKey(item.id, item.state)];
  return rule ? { ...rule } : null;
}

export function getMixResult(item) {
  if (!item || item.kind !== 'ingredient') return null;
  const rule = STATION_RULES.mixer[ingredientKey(item.id, item.state)];
  return rule ? { ...rule } : null;
}

export function getCookResult(item) {
  if (!item || item.kind !== 'ingredient') return null;
  const rule = STATION_RULES.stove[ingredientKey(item.id, item.state)];
  return rule ? { ...rule } : null;
}

export function isCookedOnStove(item) {
  if (!item || item.kind !== 'ingredient') return false;
  return item.state === 'cooked' || item.state === 'soup';
}

export function isPlateable(item) {
  if (!item || item.kind !== 'ingredient') return false;
  return PLATEABLE_KEYS.has(ingredientKey(item.id, item.state));
}

function toCountMap(list) {
  const map = new Map();
  for (const entry of list) {
    const k = ingredientKey(entry.id, entry.state);
    map.set(k, (map.get(k) || 0) + 1);
  }
  return map;
}

function isSubsetCountMap(sub, sup) {
  for (const [key, count] of sub.entries()) {
    if ((sup.get(key) || 0) < count) return false;
  }
  return true;
}

export function matchPlateToRecipe(contents) {
  if (!contents || contents.length === 0) return null;
  const target = toCountMap(contents);
  for (const recipe of RECIPES) {
    if (recipe.ingredients.length !== contents.length) continue;
    const req = toCountMap(recipe.ingredients);
    if (isSubsetCountMap(target, req) && isSubsetCountMap(req, target)) {
      return recipe;
    }
  }
  return null;
}

export function canAddToPlate(plate, item) {
  if (!plate || plate.kind !== 'plate') {
    return { ok: false, reason: '접시가 아니에요.' };
  }
  if (plate.dirty) {
    return { ok: false, reason: '더러운 접시는 싱크대에서 씻어야 해요!' };
  }
  if (!isPlateable(item)) {
    if (item?.state === 'burnt') {
      return { ok: false, reason: '탄 재료는 쓰레기통에 버려주세요!' };
    }
    if (item?.id === 'tomato' && item?.state === 'puree') {
      return { ok: false, reason: '🔥 토마토 퓨레는 화덕에 끓여 수프로 만든 뒤 접시에 담아주세요!' };
    }
    if (item?.id === 'meat' && item?.state === 'chopped') {
      return { ok: false, reason: '🔥 다진 패티는 화덕에 구운 뒤 접시에 담아주세요!' };
    }
    if (item?.id === 'tomato' && item?.state === 'raw') {
      return { ok: false, reason: '생 토마토는 🔪도마(썰기) 또는 🌀믹서→🔥화덕(수프) 후 담아주세요!' };
    }
    if (item?.id === 'berry' && item?.state === 'raw') {
      return { ok: false, reason: '생 딸기는 🌀믹서로 갈아 퓨레로 만든 뒤 담아주세요!' };
    }
    if (item?.id === 'lettuce' && item?.state === 'raw') {
      return { ok: false, reason: '양상추는 🔪도마에서 썬 뒤 담아주세요!' };
    }
    if (item?.id === 'meat' && item?.state === 'raw') {
      return { ok: false, reason: '생고기는 🔪도마(다지기) → 🔥화덕(굽기) 후 담아주세요!' };
    }
    return { ok: false, reason: '먼저 손질·조리한 재료를 담아주세요!' };
  }
  const candidate = [...plate.contents, { id: item.id, state: item.state }];
  const candidateMap = toCountMap(candidate);
  const fitsSomeRecipe = RECIPES.some((recipe) => {
    const reqMap = toCountMap(recipe.ingredients);
    return isSubsetCountMap(candidateMap, reqMap);
  });
  if (!fitsSomeRecipe) {
    return { ok: false, reason: '이 조합으로 만들 수 있는 메뉴가 없어요!' };
  }
  return { ok: true };
}

export function canMergePlates(plateA, plateB) {
  if (!plateA || !plateB || plateA.kind !== 'plate' || plateB.kind !== 'plate') return false;
  if (plateA.dirty || plateB.dirty) return false;
  if (plateA.contents.length === 0 || plateB.contents.length === 0) return false;
  const combined = [...plateA.contents, ...plateB.contents];
  const combinedMap = toCountMap(combined);
  return RECIPES.some((recipe) => isSubsetCountMap(combinedMap, toCountMap(recipe.ingredients)));
}

export function pickRandomRecipe(activeOrders = [], isFirstOrder = false) {
  if (isFirstOrder) {
    const starters = RECIPES.filter((r) => r.starter);
    return starters[Math.floor(Math.random() * starters.length)];
  }
  const activeIds = new Set(activeOrders.map((o) => o.recipeId));
  const pool = [];
  for (const recipe of RECIPES) {
    const weight = activeIds.has(recipe.id) ? 1 : 3;
    for (let i = 0; i < weight; i += 1) {
      pool.push(recipe);
    }
  }
  return pool[Math.floor(Math.random() * pool.length)];
}

/**
 * Waiting customer personas for impatience cues & visual feedback.
 */
export const CUSTOMER_PERSONAS = [
  {
    id: 'jimin',
    name: '지민',
    avatar: '👩‍🎓',
    shirtColor: '#4E82C4',
    calmLine: '맛있겠다~',
    warnLine: '배고파요!',
    angryLine: '얼른 주세요!!',
  },
  {
    id: 'boss',
    name: '부장님',
    avatar: '👨‍💼',
    shirtColor: '#5B626E',
    calmLine: '천천히 하세요',
    warnLine: '점심시간 끝나가!',
    angryLine: '지금 뭐 하는 거야!',
  },
  {
    id: 'grandma',
    name: '할머니',
    avatar: '👵',
    shirtColor: '#8B68A8',
    calmLine: '정성껏 부탁해요',
    warnLine: '아직 멀었나?',
    angryLine: '아이고 배고파!',
  },
  {
    id: 'minjun',
    name: '민준',
    avatar: '🧒',
    shirtColor: '#3BA16B',
    calmLine: '빨리 먹고 싶어!',
    warnLine: '아직이예요?',
    angryLine: '너무 늦어요!!',
  },
  {
    id: 'critic',
    name: '미식가',
    avatar: '👩‍🍳',
    shirtColor: '#C44D6D',
    calmLine: '기대됩니다',
    warnLine: '시간이 좀 걸리네요',
    angryLine: '별점 1점 드립니다!',
  },
  {
    id: 'astro',
    name: '우주인',
    avatar: '🧑‍🚀',
    shirtColor: '#E07F2B',
    calmLine: '지구의 맛집!',
    warnLine: '우주선 떠나요!',
    angryLine: '발사 직전이야!!',
  },
];

export function pickCustomerPersona(usedIds = []) {
  const used = new Set(usedIds);
  const avail = CUSTOMER_PERSONAS.filter((c) => !used.has(c.id));
  const pool = avail.length > 0 ? avail : CUSTOMER_PERSONAS;
  return { ...pool[Math.floor(Math.random() * pool.length)] };
}

/**
 * Parse LAYOUT into grid metadata, interactive stations dictionary, and spawn position.
 */
export function parseLayout(layout = LAYOUT) {
  const height = layout.length;
  const width = layout[0].length;
  const grid = [];
  const stations = {};
  let spawn = { x: (width / 2) * TILE_UNIT, y: (height / 2) * TILE_UNIT };

  for (let row = 0; row < height; row += 1) {
    const rowStr = layout[row];
    if (rowStr.length !== width) {
      throw new Error(`LAYOUT row ${row} length ${rowStr.length} != expected ${width}`);
    }
    const gridRow = [];
    for (let col = 0; col < width; col += 1) {
      const symbol = rowStr[col];
      const def = TILE_TYPES[symbol];
      if (!def) {
        throw new Error(`Unknown LAYOUT symbol '${symbol}' at (${col}, ${row})`);
      }
      const key = stationKey(col, row);
      const cell = {
        col,
        row,
        symbol,
        type: def.type,
        solid: def.solid,
        interactive: def.interactive,
        key,
      };
      gridRow.push(cell);

      if (def.spawn) {
        const w = gridToWorld(col, row);
        spawn = { x: w.x, y: w.z };
      }

      if (def.interactive) {
        stations[key] = {
          key,
          col,
          row,
          type: def.type,
          solid: def.solid,
          interactive: def.interactive,
          label: def.label,
          shortLabel: def.shortLabel || '',
          ingredientId: def.ingredientId || null,
          item: null,
          progress: 0,
          cookProgress: 0,
          burnProgress: 0,
          cookTime: 0,
          burnTime: 0,
          plateCount: def.type === 'plates' ? TOTAL_PLATES : 0,
          dirtyCount: 0,
          washProgress: 0,
          burntTimer: 0,
          onFire: false,
          extinguishProgress: 0,
          hasExtinguisher: def.type === 'extinguisher_rack',
          lastWorkedAt: 0,
        };
      }
    }
    grid.push(gridRow);
  }

  return { width, height, grid, stations, spawn };
}

/**
 * Contextual Korean button sub-label for the primary `사용하기` button.
 */
export function getActionHint(station, heldItem, orders = [], quizTrigger = 'order') {
  if (!station) return '사용하기';
  switch (station.type) {
    case 'crate':
      if (!heldItem) return `${INGREDIENTS[station.ingredientId]?.name || '재료'} 잡기`;
      if (heldItem.kind === 'plate' && !heldItem.dirty && station.ingredientId === 'bun') {
        const check = canAddToPlate(heldItem, { kind: 'ingredient', id: 'bun', state: 'raw' });
        if (check.ok) return '번 담기';
      }
      return '사용하기';
    case 'chopping':
      if (!heldItem && station.item) {
        return getChopResult(station.item) ? '손질하기' : '집기';
      }
      if (heldItem && !station.item && getChopResult(heldItem)) return '올리고 손질';
      if (heldItem && station.item) {
        if (heldItem.kind === 'plate' && canAddToPlate(heldItem, station.item).ok) return '접시 담기';
      }
      return '도마';
    case 'mixer':
      if (!heldItem && station.item) {
        return getMixResult(station.item) ? '🌀 갈기(퓨레)' : '집기';
      }
      if (heldItem && !station.item && getMixResult(heldItem)) return '🌀 믹서→퓨레';
      if (heldItem && station.item && heldItem.kind === 'plate' && canAddToPlate(heldItem, station.item).ok) {
        return '담기';
      }
      return '🌀 믹서(퓨레)';
    case 'stove':
      if (station.onFire) {
        return heldItem?.kind === 'extinguisher' ? '🧯 꾹 눌러 진화!' : '🔥 소화기 필요!';
      }
      if (heldItem?.kind === 'extinguisher') return '화덕';
      if (!heldItem && station.item) return '꺼내기';
      if (heldItem && !station.item && getCookResult(heldItem)) return '굽기';
      if (heldItem && station.item && heldItem.kind === 'plate' && canAddToPlate(heldItem, station.item).ok) {
        return '접시 담기';
      }
      return '화덕';
    case 'extinguisher_rack':
      if (!heldItem && station.hasExtinguisher) return '🧯 소화기 잡기';
      if (heldItem?.kind === 'extinguisher' && !station.hasExtinguisher) return '🧯 거치대 놓기';
      return '🧯 소화기';
    case 'serving':
      if (heldItem && heldItem.kind === 'plate' && !heldItem.dirty) {
        const match = matchPlateToRecipe(heldItem.contents);
        if (match && orders.some((o) => o.recipeId === match.id)) {
          return quizTrigger === 'order' ? '서빙하기!' : '퀴즈 서빙!';
        }
        return '서빙 벨';
      }
      return '서빙 벨';
    case 'plates':
      if (!heldItem && station.plateCount > 0) return '접시 들기';
      if (heldItem && heldItem.kind === 'plate' && !heldItem.dirty && heldItem.contents.length === 0) {
        return '접시 놓기';
      }
      if (heldItem && station.plateCount > 0 && isPlateable(heldItem)) return '접시 담기';
      return '접시 선반';
    case 'return':
      if (!heldItem && station.dirtyCount > 0) return '그릇 치우기';
      return '반납대';
    case 'sink':
      if (heldItem && heldItem.kind === 'plate' && heldItem.dirty) return '싱크대 넣기';
      if (!heldItem && station.dirtyCount > 0) return '설거지!';
      return '싱크대';
    case 'trash':
      if (heldItem) {
        if (heldItem.kind === 'extinguisher') return '버릴 수 없음';
        if (heldItem.kind === 'plate') {
          if (heldItem.dirty) return '설거지 필요';
          return heldItem.contents.length > 0 ? '내용물 비우기' : '쓰레기통';
        }
        return '버리기';
      }
      return '쓰레기통';
    case 'counter':
      if (heldItem && !station.item) return '내려놓기';
      if (!heldItem && station.item) return '집기';
      if (heldItem && station.item) {
        if (heldItem.kind === 'plate' && station.item.kind === 'ingredient' && canAddToPlate(heldItem, station.item).ok) {
          return '접시 담기';
        }
        if (station.item.kind === 'plate' && heldItem.kind === 'ingredient' && canAddToPlate(station.item, heldItem).ok) {
          return '접시 담기';
        }
        if (heldItem.kind === 'plate' && station.item.kind === 'plate' && canMergePlates(heldItem, station.item)) {
          return '접시 합치기';
        }
      }
      return '조리대';
    default:
      return '사용하기';
  }
}
