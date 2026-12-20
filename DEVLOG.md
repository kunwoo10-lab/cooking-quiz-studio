# DEVLOG — Cooking Quiz Studio (쿠킹 퀴즈 스튜디오)

## 2단계 완료 요약 (`feat/step-2`)

- **브랜치**: `feat/step-2` (`main` `86f6de2`에서 분기)
- **목표**: 1단계 1인 요리 게임 위에 선생님·사용자가 직접 문제를 제작·저장·공유할 수 있는 **범용 퀴즈 시스템**과 **세부 난이도 프리셋** 추가

### 1) 업데이트된 파일 구조

```text
cooking-quiz-studio/
├── index.html     # #questionOverlay 양손 엄지 2×2 퀴즈 창, #studioModal 에디터, 설정 탭/프리셋/슬라이더, #speed-buff-badge 추가
├── style.css      # #questionOverlay(col-gap 28px/row-gap 14px), 2단 #studioModal, 슬라이더·탭, 입력/스크롤 터치 허용 스타일
├── game.js        # studio.js 연동, 공유 URL(#quiz=/ ?quiz=) 자동 불러오기, 스튜디오 입력 시 게임 단축키 가드, 스피드 버프 HUD
├── store.js       # quizTrigger(order/serve/both), 오답 재도전, 첫 시도 +50점·7초 속도 버프(×1.35), 난이도 프리셋·슬라이더 반영
├── kitchen.js     # 단일 LAYOUT(14×9) 유지, 서빙 벨 퀴즈 모드 힌트('퀴즈 서빙!') 추가
├── quiz.js        # 기본 샘플 10문항(일반 상식/기초), localStorage 자동 저장 CRUD, 이미지 검증/리사이즈, JSON·URL 압축 공유
├── studio.js      # [신규] 문제 스튜디오 에디터 컨트롤러(세트/문제 CRUD, 이미지 URL/파일 업로드, JSON 백업, 공유 링크 복사)
├── render2d.js    # 스피드 업 버프 활성화 시 셰프 발밑 청록·골드 펄스 링 및 이동 스파클 트레일 추가
├── DEVLOG.md      # 1·2단계 기록 및 3단계(3D 주방) 준비 사항
└── README.md
```

### 2) 핵심 구현 내용

- **퀴즈 연동 규칙 (`store.js`, `index.html`, `style.css`)**:
  - 설정에서 퀴즈 출제 시점을 **`주문 받기` / `서빙 제출` / `둘 다`** 중 선택 가능 (`serve` 모드에서는 `주문 받기` 클릭 시 즉시 주문 접수, 서빙 벨 제출 시 퀴즈 해결 후 서빙 완료되며 접시 총량 4개 보존 불변식 유지).
  - 오답 시 해당 보기를 비활성화하고 피드백(`#quiz-retry-note`)을 띄워 **재도전** 허용.
  - **첫 시도 정답** 시 보너스 **+50점** 및 **7초 이동 속도 버프(×1.35)** 부여(주문 모드에서는 보너스 시간 +12초 및 `보너스` 주문 카드 표시).
  - `#questionOverlay` 4지선다 버튼은 갤럭시 탭 S6 Lite 가로(`1000×600`)에서 양손 엄지로 바로 누르기 편한 크기(**388×70px**, **열 간격 28px / 행 간격 14px**)로 배치.
- **문제 스튜디오 (`studio.js`, `quiz.js`)**:
  - 세트 제목 편집, 세트 추가/복제/삭제/기본 복원, 문제 추가/복제/삭제, 분류·질문·4지선다·정답 지정·해설·선택적 이미지(안전한 `http(s)` URL 검증 또는 캔버스 리사이즈 압축 업로드) 지원.
  - 기본 샘플 세트 **`기본 샘플 · 일반 상식 & 기초 퀴즈` 10문항** 내장(과학·지리·생활과학·수학·역사·자연·영양·안전·국어·감각).
  - `localStorage`(`cqs_quiz_sets_v2`, `cqs_active_quiz_set_v2`) 자동 저장.
  - XSS 방지를 위해 `javascript:` 및 `data:image/svg+xml` 등 위험 이미지 스킴 차단.
- **공유 및 백업 (`quiz.js`, `studio.js`, `game.js`)**:
  - **JSON 파일 내보내기/불러오기**(`cooking-quiz-studio/v2` 스키마 검증).
  - **`공유 링크 복사`**: `CompressionStream('deflate-raw')` + Base64URL(`#quiz=z1...`, 미지원 브라우저 `u1.` 폴백) 압축 공유. 용량 한도(6,000자) 초과 시 로컬 업로드 `data:` 이미지는 자동 제외하고 `https://` URL은 유지. 클립보드 실패 시 복사 입력창 폴백 제공.
  - 공유 URL(`#quiz=...` 또는 `?quiz=...`)로 접속 시 시작 화면에서 문제 세트 자동 가져오기 및 토스트 안내.
- **세부 난이도 프리셋 (`store.js`, `index.html`)**:
  - **`편안함`**(`3회 / 3.5초 / 9.5초 / 주문시간 ×1.25`), **`기본`**(`5회 / 4.5초 / 6.5초 / ×1.0`), **`도전`**(`8회 / 5.5초 / 4.0초 / ×0.85`).
  - 세부 슬라이더: **도마 손질 횟수(3~10회)**, **화덕 굽기 시간(2.0~8.0초)**, **타기 유예 시간(3.0~12.0초)** 개별 조절 가능(프리셋과 양방향 동기화).

### 3) 2단계 검증 결과

- **구문 검사**: `node --check kitchen.js quiz.js store.js render2d.js studio.js game.js` 오류 없이 통과.
- **Node ESM 회귀·기능 테스트**: `STEP2_ALL_CHECKS_PASSED { tokenLen: 2061, sampleQuestions: 10, boostRatio: 1.35, score: 470, plates: 4, quizStats: { asked: 5, correct: 5, firstTryCorrect: 4, wrongAttempts: 1 } }`
  - 기본 샘플 10문항, 안전 이미지 필터, JSON 내보내기/불러오기, `#quiz=z1...` 압축/해제 및 대용량 `data:` 이미지 자동 제외(2061자) 검증.
  - `order` / `serve` / `both` 출제 시점, 오답 재도전(보너스 미지급) → 첫 시도 정답(+50점, 실제 이동 거리 ×1.35 버프), `chopTaps` 3회/10회 및 `cookTime`/`burnGrace` 정확도, 반납대→싱크대 설거지 및 접시 총량 4개 보존, 러시타임·게임 오버 회귀 검증 완료.
- **브라우저 UI 검증 (`1000×600` 태블릿 가로 뷰포트)**:
  - 초기 로드 콘솔 오류 **0건**.
  - `#studioModal`: 10문항 로드, 문제 추가(11문항)·`WASD` 및 공백 타이핑 간섭 없음·복제(12)·삭제(11), `공유 링크 복사`로 `#quiz=z1...`(2,166자) 생성 확인.
  - 공유 링크 새 탭 접속 시 `공유된 문제 세트 ... (11문항)을 불러왔어요!` 토스트와 함께 자동 가져오기 및 시작 화면 세트명 반영 확인.
  - `#settings-modal`: 출제 시점(`주문 받기`/`서빙 제출`/`둘 다`), 프리셋 전환(`편안함` `3/3.5/9.5`, `도전` `8/5.5/4.0`, `기본` `5/4.5/6.5`), `레시피 가이드` 탭(6종) 정상.
  - `#questionOverlay`: 2×2 선택지(`388×70px`, **열 간격 28px / 행 간격 14px**), 오답 재도전 피드백·비활성화, 첫 시도 정답 시 `+50점`, 보너스 주문 카드, 셰프 발밑 스피드 링 및 `⚡ 스피드 업` 배지 확인.

---

## 3단계 (3D 주방) 준비 사항

1. **공용 좌표 계약 유지 (`kitchen.js` → `render3d.js`)**
   - `kitchen.js`의 `LAYOUT` 문자 배열(`14 × 9`), `TILE_UNIT = 1.0`, `gridToWorld(col, row, y)`(`{ x, y, z }`)를 그대로 Three.js / WebGL XZ 평면 좌표로 매핑합니다.
   - `store.js`의 상태 구조(`grid`, `stations`, `players`)는 2D/3D 렌더링과 무관하게 유지합니다.
2. **렌더러 교체 인터페이스 통일**
   - 신규 `render3d.js`는 `render2d.js`와 동일한 `{ resize(), pushEffect(evt), render(state, dt), destroy() }` 인터페이스를 구현하여 설정창에서 **`2D / 3D`** 렌더러 전환 토글로 안전하게 교체할 수 있게 합니다.
3. **갤럭시 탭 S6 Lite 성능 예산 (4GB RAM / 60Hz / 저전력 GPU)**
   - `antialias: false` 또는 저부하 설정 + `pixelRatio ≤ 1.5~2.0`, 정적 바닥/벽/조리대는 `InstancedMesh`로 드로우콜 최소화, 그림자는 단순 원형 접지 그림자 우선.
   - 외부 GLTF 대용량 에셋 대신 저폴리 절차적 기하(`BoxGeometry`, `CylinderGeometry` 조합)로 메모리와 초기 로딩 시간을 절약하고, WebGL 미지원·저프레임 기기에서는 자동으로 2D 렌더러(`render2d.js`)로 폴백.
4. **멀티플레이 확장(`firebaseStore`) 연계**
   - `store.js`의 `getActiveStore()` / `setActiveStore()` 훅에 맞춘 Firebase 어댑터 설계를 유지해, 3단계 이후 2~4인 협동 주방 + 실시간 공용 퀴즈 대결 모드로 확장합니다.

---

## 1단계 완료 기록 (요약)

- **브랜치**: `feat/step-1` → `main` 병합 완료 (`86f6de2`)
- **핵심 구현**: 14×9 `LAYOUT` 기반 재료 상자(`1`~`5`) → 도마(`C`)·믹서(`M`)·화덕(`O`, 굽기/탐) → 접시 플레이팅 → 서빙 벨(`V`) → 반납대(`R`) → 싱크대(`W`) 설거지 루프, 메뉴 6종, 3분 타이머 + 마지막 45초 러시타임(×1.5), 태블릿 터치/S펜 자동 감지·좌측 플로팅 조이스틱·우하단 2버튼(`주문 받기`·`사용하기`)·상단 분리 유틸(`설정`·`나가기`), PC 키보드 동시 지원.
- **1단계 검증**: `node --check`, Node ESM 시뮬레이션(`ALL_CHECKS_PASSED { score: 285, served: 1, washed: 1, plates: 4 }`), `1000×600` 브라우저 UI 검증(콘솔 오류 0건, 버튼 22px 간격).
