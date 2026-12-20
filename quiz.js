/**
 * Cooking Quiz Studio — Culinary Quiz Bank & Helpers.
 * Pure ES module with 24 curated Korean cooking, food-science, nutrition, and hygiene questions.
 */

export const QUIZ_BONUS_SCORE = 50;
export const QUIZ_BONUS_TIME = 12;

export const QUIZ_BANK = [
  {
    id: 'q01',
    category: '조리과학',
    question: '스테이크나 패티를 높은 온도로 구울 때 갈색빛과 고소한 풍미가 생기는 반응은?',
    choices: ['마이야르 반응', '삼투압 반응', '유화 반응', '젤라틴화'],
    answerIndex: 0,
    explanation: '단백질(아미노산)과 당이 열을 받아 반응하는 마이야르 반응 덕분에 겉면의 고소한 맛과 향이 살아납니다.',
  },
  {
    id: 'q02',
    category: '위생·안전',
    question: '날고기를 썬 도마와 칼로 바로 생채소를 썰면 생기기 쉬운 위험은?',
    choices: ['갈변 현상', '교차 오염', '수분 증발', '비타민 산화'],
    answerIndex: 1,
    explanation: '식중독균이 다른 식재료로 옮겨가는 교차 오염을 막으려면 육류용과 채소용 도마를 분리하거나 깨끗이 세척해야 합니다.',
  },
  {
    id: 'q03',
    category: '식재료 손질',
    question: '생양상추나 시금치를 아삭하게 보관하기 위해 씻은 뒤 가장 중요한 단계는?',
    choices: ['소금에 1시간 절이기', '물기를 충분히 제거하기', '뜨거운 물에 담그기', '햇볕에 말리기'],
    answerIndex: 1,
    explanation: '잎에 물기가 남아 있으면 쉽게 무르거나 상하므로 키친타월·채소 탈수기로 물기를 뺀 뒤 밀폐 보관합니다.',
  },
  {
    id: 'q04',
    category: '조리과학',
    question: '파스타 면을 삶을 때 끓는 물에 소금을 넣는 가장 대표적인 이유는?',
    choices: ['면이 서로 안 붙게 하려고', '면 속에 은은한 간을 배게 하려고', '물을 더 빨리 식히려고', '냄비 탄 자국을 막으려고'],
    answerIndex: 1,
    explanation: '면이 익으면서 수분과 함께 소금을 흡수해 속까지 간이 골고루 배어 소스와 잘 어우러집니다.',
  },
  {
    id: 'q05',
    category: '영양',
    question: '토마토의 붉은 색소이자 열을 가해 기름과 함께 조리하면 흡수율이 높아지는 성분은?',
    choices: ['리코펜(라이코펜)', '카페인', '글루텐', '카제인'],
    answerIndex: 0,
    explanation: '지용성 항산화 성분인 리코펜은 생으로 먹을 때보다 익혀서 올리브오일 등과 먹으면 체내 흡수율이 높아집니다.',
  },
  {
    id: 'q06',
    category: '위생·안전',
    question: '프라이팬의 기름에 불이 붙었을 때 절대 하면 안 되는 행동은?',
    choices: ['불을 끄고 뚜껑을 덮는다', '전용 소화기를 사용한다', '물을 붓는다', '젖은 큰 수건을 펴 덮는다'],
    answerIndex: 2,
    explanation: '기름보다 무거운 물이 바닥에서 순식간에 기화하면서 불붙은 기름을 사방으로 튀게 만듭니다.',
  },
  {
    id: 'q07',
    category: '조리법',
    question: '물과 기름처럼 원래 섞이지 않는 액체를 곱게 섞어 마요네즈 등을 만드는 원리는?',
    choices: ['유화(Emulsion)', '승화(Sublimation)', '발효(Fermentation)', '건조(Drying)'],
    answerIndex: 0,
    explanation: '달걀노른자의 레시틴 같은 유화제가 물과 기름 사이에서 다리 역할을 해 부드럽게 섞이도록 도와줍니다.',
  },
  {
    id: 'q08',
    category: '제빵·베이킹',
    question: '빵 반죽이 부풀어 폭신해지도록 이산화탄소 가스를 만들어내는 재료는?',
    choices: ['후추', '이스트(효모)', '전분', '올리브유'],
    answerIndex: 1,
    explanation: '이스트가 반죽 속 당을 먹어 발효하면서 이산화탄소를 배출해 빵 속 기공을 만듭니다.',
  },
  {
    id: 'q09',
    category: '위생·안전',
    question: '냉동된 고기를 식중독 위험이 가장 적게 해동하는 방법은?',
    choices: ['따뜻한 방에 하루 종일 두기', '냉장실로 옮겨 천천히 해동하기', '뜨거운 수돗물에 담가두기', '햇볕 아래 두기'],
    answerIndex: 1,
    explanation: '세균이 빠르게 번식하는 위험 온도대(5~60℃)를 피하려면 냉장 해동이 가장 안전합니다.',
  },
  {
    id: 'q10',
    category: '식재료 지식',
    question: '썰어 둔 사과나 바나나가 갈색으로 변하는 것을 늦추려면 어떤 즙을 살짝 뿌리면 좋을까요?',
    choices: ['소금물만 가득', '레몬즙', '참기름', '간장'],
    answerIndex: 1,
    explanation: '레몬즙의 산성 성분과 비타민 C가 산화 효소의 활동을 억제해 갈변을 늦춰 줍니다.',
  },
  {
    id: 'q11',
    category: '조리과학',
    question: '달걀을 너무 오래 삶았을 때 노른자 겉이 회록색으로 변하는 이유는?',
    choices: ['철분과 황화수소가 반응해서', '소금이 부족해서', '노른자가 얼어서', '설탕이 녹아서'],
    answerIndex: 0,
    explanation: '과도한 가열로 노른자의 철분과 흰자의 황 성분이 만나 황화철이 생기며, 익힌 뒤 찬물에 식히면 줄어듭니다.',
  },
  {
    id: 'q12',
    category: '주방 도구',
    question: '칼질을 할 때 재료를 잡는 왼손(보조손)의 가장 안전한 자세는?',
    choices: ['손가락을 쭉 편다', '손가락 끝을 안쪽으로 말아 고양이 발처럼 한다', '엄지손가락만 앞으로 뺀다', '손바닥으로 칼등을 누른다'],
    answerIndex: 1,
    explanation: '손가락 마디를 칼날 쪽으로 대고 끝을 안으로 말아 쥐어야 칼이 미끄러져도 손끝을 보호할 수 있습니다.',
  },
  {
    id: 'q13',
    category: '식재료 지식',
    question: '딸기의 붉은 부분 겉면에 박혀 있는 깨 같은 작은 알갱이들은 실제로 무엇일까요?',
    choices: ['잎자루', '진짜 열매(수과)', '곰팡이', '꿀샘'],
    answerIndex: 1,
    explanation: '우리가 먹는 붉고 달콤한 부분은 꽃받기가 부푼 헛열매이며, 겉의 작은 알갱이 하나하나가 씨를 품은 열매입니다.',
  },
  {
    id: 'q14',
    category: '조리법',
    question: '양파를 약한 불에 오래 볶으면 투명하고 갈색빛을 띠며 단맛이 강해지는 현상은?',
    choices: ['캐러멜라이징', '디글레이징', '블랜칭', '마리네이드'],
    answerIndex: 0,
    explanation: '양파 속 당분이 천천히 열을 받아 갈변하며 깊고 달콤한 풍미를 만들어 냅니다.',
  },
  {
    id: 'q15',
    category: '조리법',
    question: '버거 패티를 다 구운 뒤 바로 자르지 않고 1~2분 정도 두는(레스팅) 이유는?',
    choices: ['소금을 말리기 위해', '육즙이 고기 전체에 고루 퍼지게 하려고', '치즈가 녹지 않게 하려고', '패티를 딱딱하게 하려고'],
    answerIndex: 1,
    explanation: '열로 중앙에 몰렸던 육즙이 안정되어 자를 때 밖으로 쏟아지지 않고 촉촉함이 유지됩니다.',
  },
  {
    id: 'q16',
    category: '영양',
    question: '인체가 에너지를 낼 때 쓰는 3대 영양소에 해당하지 않는 것은?',
    choices: ['탄수화물', '단백질', '지방', '나트륨'],
    answerIndex: 3,
    explanation: '3대 영양소는 탄수화물, 단백질, 지방이며 나트륨은 체액 균형에 필요한 무기질입니다.',
  },
  {
    id: 'q17',
    category: '위생·안전',
    question: '식중독 예방 3대 원칙으로 올바른 짝은?',
    choices: ['손 씻기 · 익혀 먹기 · 끓여 먹기', '냉동 · 튀기기 · 밀봉', '절이기 · 햇볕 말리기 · 식초', '칼갈기 · 행주 삶기 · 얼음'],
    answerIndex: 0,
    explanation: '식품의약품안전처가 강조하는 식중독 예방의 기본은 손 씻기, 익혀 먹기, 끓여 먹기입니다.',
  },
  {
    id: 'q18',
    category: '주방 상식',
    question: '설거지할 때 세균 번식을 줄이는 데 가장 좋은 수세미 관리법은?',
    choices: ['거품을 낸 채 싱크대에 둔다', '물로 깨끗이 헹구고 물기를 꼭 짜서 건조한다', '뜨거운 물통에 계속 담근다', '냉장고 안에 넣는다'],
    answerIndex: 1,
    explanation: '수세미는 음식 찌꺼기와 수분이 남으면 세균이 번식하기 쉬워 헹군 뒤 통풍이 잘되는 곳에서 말려야 합니다.',
  },
  {
    id: 'q19',
    category: '조리과학',
    question: '감자나 당근을 조리할 때 소금을 미리 많이 넣지 않고 겉이 무른 뒤 간을 맞추는 이유는?',
    choices: ['삼투압으로 수분이 빠져 단단해질 수 있어서', '색깔이 파래져서', '전분이 설탕으로 바뀌어서', '냄비가 녹아서'],
    answerIndex: 0,
    explanation: '채소를 먼저 익힌 뒤 간을 해야 부드러운 식감과 속까지 균형 잡힌 맛을 살리기 쉽습니다.',
  },
  {
    id: 'q20',
    category: '조리법',
    question: '채소를 끓는 물에 잠깐 데친 뒤 곧바로 찬물에 헹구는 조리법(블랜칭)의 장점은?',
    choices: ['선명한 색감과 아삭한 식감 유지', '영양소 완전 제거', '채소를 까맣게 변색시킴', '기름기 증가'],
    answerIndex: 0,
    explanation: '효소 작용을 멈추고 찬물로 잔열을 빼주면 초록빛과 아삭함을 오래 지킬 수 있습니다.',
  },
  {
    id: 'q21',
    category: '맛과 감각',
    question: '혀와 뇌가 느끼는 5가지 기본 맛에 포함되지 않는 것은?',
    choices: ['단맛', '감칠맛(우마미)', '신맛', '매운맛'],
    answerIndex: 3,
    explanation: '매운맛은 미각이 아니라 혀의 통증 수용체가 자극받아 느끼는 통각입니다.',
  },
  {
    id: 'q22',
    category: '제빵·베이킹',
    question: '밀가루에 물을 넣고 치댈수록 반죽에 쫄깃한 탄력이 생기는 이유는 어떤 성분 때문일까요?',
    choices: ['글루텐', '카로틴', '타닌', '펙틴'],
    answerIndex: 0,
    explanation: '밀가루 속 글리아딘과 글루테닌 단백질이 물과 물리적 힘을 만나 그물 구조의 글루텐을 형성합니다.',
  },
  {
    id: 'q23',
    category: '식재료 지식',
    question: '딸기와 블루베리처럼 여린 베리류 과일을 가장 신선하게 씻는 타이밍은?',
    choices: ['사 온 직후 씻어서 물째 보관', '먹기 직전에 가볍게 헹궈 씻기', '소금물에 하룻밤 담그기', '냉동실에 넣었다 꺼내 씻기'],
    answerIndex: 1,
    explanation: '미리 씻어두면 수분 때문에 쉽게 무르고 곰팡이가 생기기 쉬워 먹기 직전에 씻는 것이 좋습니다.',
  },
  {
    id: 'q24',
    category: '조리과학',
    question: '스테인리스 팬에 고기를 눌어붙지 않게 굽는 가장 알맞은 시점은?',
    choices: ['찬 팬에 바로 기름과 고기를 넣는다', '팬을 충분히 예열해 물방울이 구슬처럼 굴러갈 때', '물이 끓기 전 미지근할 때', '불을 끄고 10분 지난 뒤'],
    answerIndex: 1,
    explanation: '충분히 예열된 팬에 기름을 둘러야 라이덴프로스트 효과처럼 막이 형성되어 고기가 덜 눌어붙습니다.',
  },
];

/**
 * Draw a random quiz question avoiding recently used IDs when possible.
 * Returns a cloned quiz entry so callers cannot mutate the source bank.
 */
export function drawQuiz(usedIds = []) {
  const usedSet = new Set(usedIds);
  let candidates = QUIZ_BANK.filter((q) => !usedSet.has(q.id));
  if (candidates.length === 0) {
    candidates = QUIZ_BANK;
  }
  const picked = candidates[Math.floor(Math.random() * candidates.length)];
  return {
    ...picked,
    choices: [...picked.choices],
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
    explanation: quiz.explanation,
    bonusScore: correct ? QUIZ_BONUS_SCORE : 0,
    bonusTime: correct ? QUIZ_BONUS_TIME : 0,
  };
}
