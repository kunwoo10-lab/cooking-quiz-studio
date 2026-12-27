# DEVLOG — 분노의 키친 (cooking-quiz-studio)

## v4.9.9 업데이트 — 멀티플레이 끊김 제거, 60fps 홀드/화덕 보간 & 조리·접시 담기 안내 개선 (`main`)

- **멀티플레이 끊김 제거 및 리더 승계(B4) 회귀 방지 (`store.js`, `game.js`)**:
  - `buildNonPositionGroupSig()`에서 `lastTickAt`을 제외하고 평시 유휴 리더 하트비트(`IDLE_HEARTBEAT_MS`)를 **1.5초**로 완화(화덕·반납 접시·주문 이벤트 존재 시 0.45초 유지)해, 팀원 측의 주기적 `notify()`와 불필요한 리렌더를 제거.
  - B4 리더 자동 승계 보존: `attachStudentSubscriptions()`에서 `worldSig === lastWorldSig` 조기 반환 **직전**에 최신 `grp.lastTickAt`을 직접 비교해 상위 리더 복귀 시 즉시 `actingLeaderUntil = 0`으로 양보하고, `pendingRoundSpawnSnap` 중에는 조기 반환을 건너뛰도록 보호. Wi-Fi 지터 오탐 방지를 위해 승계 대기 시간을 **`3600 + myIdx * 1400`ms**(1순위 대기자 5.0초 / fallback 5.0초)로 상향.
  - `CACHED_BASE_LAYOUT = parseLayout(LAYOUT)` 캐시 및 `deepClone`을 제거한 경량 `normalizeGroupForTx()` 적용(`lastEvent.item` 보존 및 `undefined` 키 미생성), `syncSettingsModal()`이 닫혀 있을 때 조기 반환하도록 최적화(`title` 화면 라벨 갱신 유지).
- **원격 이동 보간·60fps 홀드 애니메이션/화덕 진행바 & `render3d.js` DOM 캐시 (`store.js`, `render3d.js`)**:
  - 송신 측 `pos` 속도를 `sendDt` 구간 평균으로 평활화하고, 수신 측 데드레커닝(`effAge`)과 감쇠 계수(`1 - Math.exp(-10.5 * dt)`)를 완화해 순간 튐(러버밴딩) 제거.
  - 도마·믹서·싱크대·소화 길게 누르기 시 `workingStationKey`·`workPulse = 1.0`·스스로 제한된 로컬 진행바(`< 0.96`)·스로틀 로컬 효과음/이펙트(`localHoldFxAccum >= 0.24`, 라운드 전환/`gameover`/`leaveRoom` 시 초기화)를 60fps로 보간하고, 화덕 `cookProgress`/`burnProgress`도 로컬 60fps 보간(`< 0.98`, 상태 전환은 리더 `st.lastWorkedAt` 기반 원자 트랜잭션 유지).
  - `render3d.js`에 `itemSignature`/`lastItemSig` 캐시와 오버레이 DOM 쓰기 캐시 헬퍼(`setElHidden`, `setElText`, `setElBg`, `setElBorder`, `setElClass`)를 추가해 매 프레임 중복 스타일·텍스트 변경을 제거.
- **조리·접시 담기 안내 개선 & 3D 토마토 수프 시각 구분 (`kitchen.js`, `store.js`, `render3d.js`)**:
  - `canAddToPlate()`에서 `tomato:puree`(`화덕에 끓여 수프로 만든 뒤`), `meat:chopped`(`화덕에 구운 뒤`), 생재료별 맞춤 안내 문구를 반환하도록 개선.
  - `cloudStore` `applyGroupInteraction()`의 거절 케이스(`counter`, `chopping`, `mixer`, `stove`, `plates`, `return`, `sink`) 전반과 `localStore` `plates` 케이스에 안내 토스트(`outcome.toast`)를 보완하고, `mixer` 투입 시 퓨레 안내 힌트를 표시(`handleInteractPressCloud` 트랜잭션 구조는 현행 유지).
  - 3D에서 `tomato:soup`와 `tomato:puree`를 한눈에 구분하도록 공유 지오메트리 풀링 기반 `soupCream`(토러스) + `soupBasil`(박스) 장식과 큰 그릇 스케일(`1.04` vs `0.86`)을 추가(동적 `PointLight`·프레임당 객체 할당 0건).
- **검증 결과**:
  - `node --check *.js`: `SYNTAX_OK`.
  - 신규 검증(`verify_v499_smooth_cooking_test.mjs`): **`ALL_V499_SMOOTH_COOKING_TESTS_PASSED (8 suites)`** (`canAddToPlate` 문구, 전 스테이션 거절 토스트·무변경, 6종 레시피 `cloudStore` 완주, 유휴 `lastTickAt` 팀원 `notify()` 0건, 4.0초 무승계/5.5초 승계·즉시 양보, 홀드 애니메이션·`<0.96`·화덕 `<=0.98`, 원격 `pos` 보간, 정적 감사).
  - `verify_v498_fixes_test.mjs` (B1a 1.5초·B4a 5.0초 기준 반영 및 B8 `payload: { active }`·`plateTxTried` 검증 강화): **`ALL_V498_FIX_TESTS_PASSED (14 suites)`**.
  - 기존 회귀 단위 테스트 8종: `patch_a` **8/8**, `patch_b` **7/7**, `qa_v461` **4/4**, `squad_v470` **4/4**, `bugfix_v471` **6/6**, `chef_colors_v473`, `quiz_rules_v480`, `solo_recipe_v490` — **8/8 전원 통과**.
  - 3탭 Chrome 멀티플레이 검증(`verify_v499_multitab_chrome.mjs`): **`VERIFY_V499_MULTITAB_CHROME_OK`** (토마토 퓨레→접시 `#toast-banner` 표시, 유휴 `lastTickAt` 갱신 시 T2 `notify()` 0건, 3D 모드 전환·`tomato:soup` 렌더링 정상, `posWritesDelta=11`, 교사 `pos` 구독 0건/누수 0건, 멀티터치 정상, `1000×600@2x`·`2000×1200` HUD 충돌 0건, 2라운드 리셋 정상, 콘솔/페이지/미처리/`undefined` 오류 0건).

---

## v4.9.8 업데이트 — 멀티플레이 동시성·리더 승계·동기화 안정화 종합 패치 (B1~B11) (`main`)

- **리더 유지보수 경합 해소 & Spark 경량화 유지 (B1, `store.js`)**:
  - 주문 객체에 선택적 `syncedAt` 타임스탬프와 `getOrderElapsedSec()` 보정 헬퍼를 추가(`localStore` 무변경)해, 평소 0.45초 리더 틱에서는 `lastTickAt`(및 화덕 이벤트 시 `lastEvent`)만 경량 `backend.update()`로 기록하고 `orders` 덮어쓰기를 제거.
  - 주문 단계 전환(`impatienceStage`), 만료, 신규 주문 생성(또는 레거시 `syncedAt` 미보유 주문) 같은 실제 변경이 발생했을 때만 `groups/{gid}` 원자 트랜잭션을 실행해 서빙된 주문 부활·`+30초` 시간 연장 증발·동시 추가 주문 삭제를 차단.
  - v4.9.7의 화덕 개별 스테이션 트랜잭션(`groups/{gid}/stations/{key}`)을 그대로 유지하고, 탄 음식 `burntCount` 증가와 반납 접시(`pendingDirtyPlates` → `stations/{ret}/dirtyCount`)도 원자 서브 트랜잭션으로 분리.
- **실시간 `pos` 채널 정확도 및 교사 모니터 분리 (B2·B3, `store.js`)**:
  - `remotePosCache`를 도입해 `commitThrowItemCloud()`가 `pos` 채널의 최신 팀원 좌표로 패스 캐치를 판정하고, `commitDashCollision()`도 관측된 라이브 좌표(`targetLivePos`) 기준으로 넉백 계산 및 즉시 정지 좌표(`flushStoppedPos()`) 전송.
  - 교사 `createRoom()` 구독을 `meta`·`quizSet`·`members`·`groups` 4개 경로로 분리해 고빈도 `rooms/{code}/pos` 트래픽 수신을 완전히 제외.
- **리더 자동 승계·재접속 복구 & 2라운드 재시작 안정화 (B4·B5·B6·B7, `store.js`)**:
  - 기존 리더 하트비트가 멈춘 경우 후순위 온라인 팀원이 시차(`2200 + myIdx * 1200`ms) 후 자동 승계하고, 상위 리더가 복귀하면 즉시 양보하도록 구현.
  - 네트워크 재연결 시 `onDisconnect`를 재등록하고 `members/$uid` 및 `groups/$gid/players/$uid`의 `online: true`를 자동 복구.
  - 시간 연장 퀴즈 `lastEvent`와 소화 거품 이벤트 좌표에 `getSafeActorCoords()`를 적용해 `undefined` 쓰기를 원천 차단하고, `applyGroupInteraction('serving')`·`commitGroupOrder`·`commitGroupServeWithQuiz`의 러시 `×1.5` 판정에 `groupTimeOffsetSec`를 반영.
  - `playing → playing` 새 라운드(`startAt` 변경) 및 `meta`가 `groups/{gid}`보다 먼저 도착하는 경우에도 모든 인플라이트 플래그를 초기화하고 `pendingRoundSpawnSnap`으로 2라운드 스폰 좌표에 정확히 맞춤.
- **상호작용 교차 잠금·리소스 해제·소화기/서빙 안전화 & 문서 동기화 (B8~B11, `store.js`, `classroom.js`, `game.js`, `studio.js`, `index.html`, `FIREBASE_SETUP.md`)**:
  - `handleInteractPressCloud`·`handleHoldWorkPulse`·`tick()` 홀드 펄스·`commitThrowItemCloud` 간 교차 잠금을 추가하고, 설거지 `washedCount` 원자 증가 및 `plateCount` 트랜잭션 2회 재시도/실패 시 `sink.dirtyCount` 롤백으로 접시 유실 방지.
  - `cloudStore.dispose()` 추가 및 `reconnectBannerTimer`·`connUnsub` 해제로 리스너 누수 차단, 플레이 중 학생의 `members` 갱신 시 불필요한 `notifyRoom()` 생략.
  - 오프라인 유저가 들고 있던 소화기 자동 회수(중복 생성 방지), 퀴즈 팝업 열기 시 `flushStoppedPos()` 즉시 정지 전송, 서빙 퀴즈 중 `orderUid` 선점 시 동일 레시피 대체 주문 자동 매칭 및 실패 피드백 문구 정합화.
  - `FIREBASE_SETUP.md`에 배포된 `pos/$groupId/$uid` 보안 규칙 반영, `studio.js`·`index.html`의 `10문항` 표기를 `24문항`으로 수정, 누락된 `.catch()` / `try-catch` 예외 처리 보강(`ranking.js` `sample-general-10` → `mixed` 분류는 현행 유지).
- **검증 결과**:
  - `node --check *.js`: `SYNTAX_OK`.
  - 신규 동시성·회귀 검증(`verify_v498_fixes_test.mjs`): **`ALL_V498_FIX_TESTS_PASSED (14 suites)`** (B1a~B11 전 항목 통과, `undefined` 쓰기 0건, 규칙 위반 0건).
  - 기존 회귀 단위 테스트 8종(`FIREBASE_SETUP.md` `pos` 규칙 검증 반영): `patch_a` **8/8**, `patch_b` **7/7**, `qa_v461` **4/4**, `squad_v470` **4/4**, `bugfix_v471` **6/6**, `chef_colors_v473`, `quiz_rules_v480`, `solo_recipe_v490` — **8/8 전원 통과**.
  - 3탭 Chrome 멀티플레이 검증(`verify_v498_multitab_chrome.mjs`): **`VERIFY_V498_MULTITAB_CHROME_OK`** (`posWritesDelta=11` 실시간 SSE 동기화, 교사 `pos` 구독 0건/업데이트 0건, `connWatchers` 누수 0건, 멀티터치 정상, `1000×600@2x`·`2000×1200` HUD 충돌 0건, `#class-squad-quiz-group` `191×48px`, 2라운드 리셋 정상, 콘솔/페이지/미처리 오류 0건).

---

## v4.9.0 업데이트 — 1인 모드 초반 시간 완화, 기구별 레시피 안내·도감 모달 & 퓨레 용어 설명 (`main`)

- **1인 모드(`localStore`) 초반 손님 제한시간·주문 간격·보채기 임계치 완화 (`store.js`, `game.js`)**:
  - `SOLO_DIFFICULTY_TUNING` 및 `getSoloDifficultySpec()`을 추가해 1인 모드 전용으로 주문 제한시간 배율을 **Lv.1 ×1.8** (`스무디 90초`, `샐러드 108초`, `딸기잼 번 108초`, `수프 126초`, `클래식 버거 144초`, `디럭스 버거 162초`), **Lv.2 ×1.5**, **Lv.3 ×1.25**, **Lv.4 ×1.05**로 조정.
  - 1인 모드 자동 주문 간격을 `32 / 24 / 18 / 14초`로 완화하고, 손님 보채기 임계 비율(`warnRatio`/`angryRatio`)을 Lv.1 `0.38 / 0.16` → Lv.2 `0.44 / 0.20` → Lv.3 `0.50 / 0.23` → Lv.4 `0.55 / 0.25`로 완화. (`cloudStore` 협동 멀티플레이 속도·페이로드 무변경)
- **정확한 기구별 레시피 안내 & `📖 레시피` 도감 모달 (`kitchen.js`, `index.html`, `game.js`, `style.css`)**:
  - `INGREDIENT_GUIDES`, `getIngredientGuideParts()`, `getIngredientOrderText()`, `getRecipeSummaryLine()`을 추가해 주문 카드와 레시피 도감에서 재료별 조리 기구 경로(`🔪도마`, `🌀믹서→퓨레`, `🔥화덕`, `바로`)와 `→ 🍽️ 접시` 표시를 한눈에 확인하도록 개선.
  - 상단 HUD(`#btn-recipe-hud`, 단축키 `B`), 타이틀 화면(`#btn-recipe-title`), `#recipeBookModal`을 추가하고 1인 모드에서 도감이 열린 동안 타이머를 일시정지(`PAUSE_GAME` / `RESUME_GAME`)하며 멀티플레이는 중단 없이 유지.
- **초등학생 눈높이 '퓨레(Purée)' 용어 설명 추가 (`kitchen.js`, `store.js`, `index.html`, `game.js`)**:
  - `PUREE_EXPLAIN_TEXT` 안내 박스를 `#recipeBookModal`, 설정 모달 레시피 탭, 믹서 인접 안내 배너(`#mixer-guide-banner`)에 추가하고, 표시 이름을 `토마토 퓨레(간 토마토)`, `딸기 퓨레(간 딸기)`로 개선(내부 상태키 `puree`, `blended` 및 판정 로직 유지).
  - `getActionHint`의 믹서 안내 문구와 `store.js` 믹서/화덕 토스트에도 퓨레 설명을 반영.
- **검증 결과**:
  - `node --check *.js`: `SYNTAX_OK`.
  - 신규 단위 테스트(`solo_recipe_v490_test.mjs`): **`SOLO_RECIPE_V490_TESTS_PASSED`** (1인 Lv.1~4 배율·`32초` 간격·보채기 임계치·일시정지/재개, 멀티플레이 `1.0x` 유지, 퓨레 표시명·내부키·6종 요약식·믹서 힌트, 정적 감사 `backdrop-filter` 무증가·`PointLight=1`·`FIREBASE_SETUP.md` 무수정).
  - 회귀 단위 테스트: `patch_a` **8/8**, `patch_b` **7/7**, `qa_v461` **4/4**, `squad_v470` **4/4**, `bugfix_v471` **6/6**, `chef_colors_v473`, `quiz_rules_v480` 모두 통과.
  - 헤드리스 Chrome(`1000×600`, 터치): **`CHROME_SOLO_RECIPE_V490_OK`** (타이틀·HUD `📖 레시피` `48px` 비중첩, 3개 최대 복잡도 주문 카드 잘림 0건, `ordersR=372 / center=378..622 / utilL=628`, 도감 열림 중 타이머 일시정지·복귀, 믹서 퓨레 배너 확인, 콘솔/페이지 에러 0건), `CHROME_SQUAD_V470_OK`, `CHROME_BUGFIX_V471_OK`, `CHROME_CHEF_COLORS_V473_OK`, `CHROME_QUIZ_RULES_V480_OK`.

---

## v4.8.0 업데이트 — 기본 '서빙 제출' 퀴즈 잠금 & 시간 연장 퀴즈(`+30초 / -10초`) 개편 (`main`)

- **기본 퀴즈 출제 시점 '서빙 제출(`serve`)' 전환 및 교사 잠금 (`store.js`, `classroom.js`, `admin.js`, `game.js`, `index.html`, `style.css`)**:
  - 1인 모드(`DEFAULT_SETTINGS`), 교사 학급방(`createRoom`, `#class-quiz-trigger`), 학생 소규모 모둠방(`createSquadRoom`) 모두 기본값을 `serve`(`서빙 제출`)로 변경.
  - 1회성 `localStorage` 마이그레이션(`cqs_quiz_trigger_serve_v1`)을 추가해 기존 기기에 저장된 `order` 설정도 자동으로 `serve`로 전환(기타 개인 설정 유지).
  - 일반 설정 모달(`#settings-modal`)의 출제 시점 선택 버튼을 읽기 전용 배지(`#settings-quiz-trigger-badge`)로 잠그고, `UPDATE_SETTINGS`에서 `adminAuthorized === true`일 때만 `quizTrigger` 변경을 허용.
  - 관리자 패널(`#adminPanelModal`)에 48px 터치 규격의 퀴즈 출제 시점 선택 영역(`.admin-trigger-box`)을 추가.
- **시간 연장 퀴즈 개편 (`⏱️ 퀴즈 +30초`, `store.js`, `audio.js`, `render3d.js`, `render2d.js`, `game.js`, `index.html`, `style.css`)**:
  - 1회 기회 즉시 판정: 정답 시 `+30초` 연장(멀티플레이는 모둠 라운드 남은 시간 및 진행 중인 주문 시간 모두 반영) + 스피드 업 `7초`, 오답 시 `-10초` 패널티(남은 시간 최소 `5초` 하한 유지, 즉시 게임오버 방지) + 빨간 플로팅 텍스트(`#time-float-fx` 및 3D/2D 월드 팝업 `-10초`) + 하강 오답 효과음(`time_penalty`).
  - 개인별 쿨타임 `120초`(버튼에 `M:SS` 표시) 및 한 판당 모둠/1인 전체 최대 `3회` 제한(옆에 `3/3` 남은 횟수 배지 표시).
  - 멀티플레이(`cloudStore`)는 기존 `rooms/$roomCode/groups/$groupId` 경로(`timeQuizUsed`, `groupTimeOffsetSec`, `lastEvent`) 안에서만 트랜잭션 동기화해 Firebase 보안 규칙 무수정 호환.
- **검증 결과**:
  - `node --check *.js`: `SYNTAX_OK`.
  - 신규 검증(`quiz_rules_v480_test.mjs`): **`QUIZ_RULES_V480_TESTS_PASSED`** (마이그레이션, 미인증 변경 차단, 관리자 변경 영속화, 1인/멀티플레이 `+30초`/`-10초`·1회 판정·`120초` 개인 쿨타임·`5초` 하한·최대 `3회` 제한, Firebase 보안 규칙 위반 **0건**, `backdrop-filter=4` · `PointLight=1` · `FIREBASE_SETUP.md` 무수정).
  - 회귀 단위 테스트: `patch_a` **8/8**, `patch_b` **7/7**, `qa_v461` **4/4**, `squad_v470` **4/4**, `bugfix_v471` **6/6**, `chef_colors_v473` 통과.
  - 헤드리스 Chrome(`1000×600`, 터치): `CHROME_QUIZ_RULES_V480_OK` (`#center-sub-row` `378..622` 비중첩, 관리자 3버튼 `>=48px`, 즉시 오답·`-10초` FX·`2/3`·`2:00` 쿨타임 확인, 콘솔/페이지 에러 0건), `CHROME_SQUAD_V470_OK`, `CHROME_BUGFIX_V471_OK`, `CHROME_CHEF_COLORS_V473_OK`.

---

## v4.7.3 업데이트 — 멀티플레이 요리사별 고유 색상 보장 및 3D·2D 색상 시인성 강화 (`main`)

- **색상 중복 방지 및 동기화 (`store.js`)**:
  - `pickDistinctChefColor()` 및 `normalizeChefColor()` 헬퍼를 추가해 대기실 퇴장 후 재입장(`leaveRoom`→`joinRoom`), 모둠 이동(`switchGroup`), 라운드 시작(`startRoomGame`) 시 같은 모둠 안에서 셰프 색상(`#D95B38`, `#2D88C4`, `#3B9A62`, `#E59A24`, `#B84B84`)이 겹치지 않도록 보장.
  - `syncLocalWorldFromGroup()`에서 색상이 비어 있는 신규 참가자를 첫 번째 색상(`#D95B38`)으로 고정하지 않고 미사용 색상을 배정하도록 수정.
  - `startRoomGame()`에서 중복 제거된 최종 색상을 `room.members[uid].color`에도 반영해 대기실·교사 모니터·MVP 카드·인게임 색상이 일치하도록 정리.
- **3D·2D 요리사 색상 시인성 강화 (`render3d.js`, `render2d.js`, `style.css`)**:
  - `render3d.js`: 기존 작은 목걸이(칼라) 외에 풀링된 **앞치마(`chefApron`)**, **모자 띠(`chefHatBand`)**, **발밑 팀 컬러 링(`playerRing`)**을 추가하고 칼라를 확대(`0.195, 0.055`), `playerRingMaterials`를 초기화 시점에 일괄 생성(동적 `PointLight`·프레임당 할당 0건). 내 셰프 이름표에는 `★` 접두사와 `.is-local` 강조 테두리 적용(`backdrop-filter` 추가 없음).
  - `render2d.js`: `drawPlayer(player, showName, isLocal)`로 시그니처를 정리해 `player._showName` 변이를 제거하고, 멀티플레이 발밑 컬러 링(내 캐릭터 연한 채움+굵은 테두리), 모자 띠, 이름표 컬러 테두리 및 `★` 내 캐릭터 표시 추가.
- **검증 결과**:
  - `node --check *.js`: `SYNTAX_OK`.
  - 신규 검증(`chef_colors_v473_test.mjs`): **`CHEF_COLORS_V473_TESTS_PASSED`** (5색 고유 배정, 퇴장·재입장 중복 방지, 모둠 이동 충돌 해소, `startRoomGame` 중복 제거·멤버 동기화, `backdrop-filter=4` · `PointLight=1` · `FIREBASE_SETUP.md` 무수정).
  - 회귀 단위 테스트: `patch_a` **8/8**, `patch_b` **7/7**, `qa_v461` **4/4**, `squad_v470` **4/4**, `bugfix_v471` **6/6 통과**.
  - 헤드리스 Chrome(`1000×600`, 터치): `verify_chef_colors_chrome.mjs` **`CHROME_CHEF_COLORS_V473_OK`** (3D/2D 5인 셰프 고유 색상·`★ 민수` 강조·`render2d` 무변이·콘솔/페이지 에러 0건), `verify_squad_v470_chrome.mjs` **`CHROME_SQUAD_V470_OK`**, `verify_bugfix_v471_chrome.mjs` **`CHROME_BUGFIX_V471_OK`**.

---

## v4.7.2 업데이트 — 관리자 PIN 변경 및 힌트·안내 문구 제거 (`main`)

- **관리자 PIN 기본값 변경 및 저장 키 갱신 (`quiz.js`)**:
  - `ADMIN_PIN_STORAGE_KEY`를 `cqs_admin_pin_v2`로 올려 기존 기기에 저장된 구버전 기본값 대신 새 관리자 PIN이 즉시 적용되도록 변경.
- **힌트 및 안내 문구 제거 (`index.html`, `style.css`, `admin.js`)**:
  - `#adminPinModal` 내부 `.pin-desc` 안내·기본값 문구 삭제 및 미사용 `.pin-desc` CSS 규칙 제거.
  - `#adminPanelModal`의 PIN 변경 영역(`.admin-pin-box`)에서 기본값 안내 문구 제거(`숫자 4자리`만 유지).
  - `admin.js` 상단 주석에서 구 기본값 표기 제거.
- **검증 결과**:
  - `node --check *.js`: `SYNTAX_OK`, `rg` 잔여 힌트 검사: `RG_CLEAN`, PIN 단위 검사(`v2` 키·구 PIN 거부·새 PIN 통과·변경 저장): `PIN_UNIT_OK`.
  - 회귀 단위 테스트: `patch_a_test.mjs` **8/8**, `patch_b_test.mjs` **7/7**, `qa_v461_test.mjs` **4/4**, `squad_v470_test.mjs` **4/4**, `bugfix_v471_test.mjs` **6/6 통과**.
  - 헤드리스 Chrome(`1000×600`, 터치): `verify_squad_v470_chrome.mjs` **`CHROME_SQUAD_V470_OK`** (힌트/안내 부재·구 PIN 거부·새 PIN 해제 확인), `verify_bugfix_v471_chrome.mjs` **`CHROME_BUGFIX_V471_OK`**.

---

## v4.7.1 업데이트 — 전반적 버그 정밀 점검 및 안정화 수정 (`main`)

- **치명(Critical) 버그 수정 (`store.js`, `game.js`)**:
  - `commitGroupServeWithQuiz`: 서빙 퀴즈 제출 트랜잭션에서 접시 오염(`dirty`) 및 레시피 불일치(`matchPlateToRecipe`)를 재검증하도록 보강하고, 마지막 주문을 완료했을 때 `autoOrderAt`을 즉시 앞당겨 주문 공백을 방지.
  - `flushMemberStats`: 일시적 Wi-Fi 단절 등으로 통계 트랜잭션이 실패하면 `snapshotPatch`를 `pendingStatsPatch`에 원복해 학생 활동/MVP 집계가 유실되지 않도록 수정.
  - `game.js` (`btnStart`): 대기실을 닫은 뒤 1인 게임 시작을 눌렀을 때 활성 `cloudStore`가 남아 있으면 `await classroom.leaveActiveRoom()`으로 구독·타이머를 완전히 정리하고 중복 클릭 가드(`soloStartBusy`)를 추가.
- **보통(Medium) 버그 수정 (`store.js`, `classroom.js`, `game.js`, `audio.js`, `studio.js`)**:
  - `store.js` (`cloudStore`): `UPDATE_SETTINGS`가 방 설정(`quizTrigger`, `difficultyPreset`, `chopTaps`, `cookTime`, `burnGrace`)을 덮어쓰지 않고 기기 개인 설정만 변경하도록 제한; `SET_ACTIVE_UNITS` 시 `saveActiveUnitIds` 호출 추가; `handleInteractPressCloud`에서 가장 급한(`timeLeft` 최소) 일치 주문을 선택하고 `null` 퀴즈 가드 추가(`OPEN_TIME_QUIZ`/`OPEN_ORDER_QUIZ` 포함); 재접속 시 `_lastEventId` 선시딩 및 4초 초과 오래된 `lastEvent` 무시; 새 라운드 시작 시 `'start'` 이벤트 방출로 3D/2D 잔여 이펙트 초기화.
  - `store.js` (`localStore`): `freezeAllPlayers()`/`finishGame()`에서 `workingStationKey`·`stunTimer`·`isRushTime`·`isFever`·`rushBannerTimer`·`thrownItems` 초기화; 기절 중 `DASH` 차단.
  - `game.js`: 협동/모둠방 진행 중 `#settings-modal`의 방 공통 설정 버튼·슬라이더 비활성화 및 안내 문구 표시; `onReturnSolo()`에서 `#exit-modal` 자동 닫기; `checkSharedQuizUrl()`에서 URL 쿼리/해시의 `quiz=`만 제거해 새로고침 시 중복 임포트 방지.
  - `classroom.js`: `lookupBusy` 중복 클릭 가드 및 `cleanupIdleCloud()` 헬퍼를 추가해 방 생성 실패·조회 실패·정원 초과·모달 닫기 시 유휴 150ms 타이머 및 구독 누수 차단.
  - `audio.js`: `clearCustomBgm()`에서 `removeAttribute('src')`/`load()` 호출을 제거해 기본 MP3 BGM이 가짜 오류(`fileBgmFailed`)로 꺼지지 않도록 수정.
  - `studio.js`: `q.image` null 가드 및 이미지 압축(`resizeImageFileToDataUrl`) 대기 중 문항/세트를 전환해도 원래 문항에만 저장되는 비동기 경합 수정.
- **경미(Minor) 버그 수정 (`kitchen.js`, `store.js`)**:
  - `getActionHint`: 조리대 접시 합치기 힌트가 실제 `canMergePlates()` 가능할 때만 뜨도록 수정.
  - `rushBannerTimer` 만료(0초) 알림(`localStore`/`cloudStore`), `cloudStore` `speedBuffTimer` 0.1초 갱신·만료 알림 및 `workPulse` 감쇠 추가.
- **검증 결과**:
  - `node --check *.js`: `SYNTAX_OK`.
  - 회귀 단위 테스트: `patch_a_test.mjs` **8/8**, `patch_b_test.mjs` **7/7**, `qa_v461_test.mjs` **4/4**, `squad_v470_test.mjs` **4/4 통과**.
  - 신규 검증(`bugfix_v471_test.mjs`): **6/6 통과** (접시 합치기 힌트, `localStore` 종료/기절 대시/배너 알림, `cloudStore` 설정 잠금·서빙 퀴즈 재검증·통계 원복·오래된 이벤트 차단·2라운드 `start` 방출·HUD 타이머, 중도 재접속 이벤트 미재생, `clearCustomBgm` 기본 MP3 유지, 정적 감사 `backdrop-filter <= 4` · `PointLight <= 1` · `FIREBASE_SETUP.md` 무수정).
  - 헤드리스 Chrome(`1000×600`, 터치): `verify_squad_v470_chrome.mjs` **`CHROME_SQUAD_V470_OK`**, `verify_bugfix_v471_chrome.mjs` **`CHROME_BUGFIX_V471_OK`** (`?quiz=` 정리, 대기실 닫기 후 1인 시작 시 `localStore` 전환·카운트다운 숨김, 협동 중 설정 잠금·음성/이름표 유지, **콘솔/페이지 에러 0건**).

---

## v4.7.0 업데이트 — 학생 주도 '소규모 모둠방 (2~4명)' & 방장 동시 플레이 (`main`)

- **소규모 모둠방 생성·입장·동시 플레이 (`index.html`, `style.css`, `classroom.js`, `store.js`, `game.js`)**:
  - 학급방 모달(`#classroomModal`)에 **`모둠방 만들기 (2~4명)`** 탭(`#tab-class-squad`)을 추가하고, 기존 `교사 · 방 만들기` / `학생 · 코드 입장` 탭과 함께 3열 탭 바(모든 버튼·탭·입력 `>= 48px`)로 개편.
  - 학생용 간편 생성 폼: **내 닉네임(최대 12자)**, **모둠 이름(기본 `1모둠`, 최대 16자)**, **최대 인원(`2명`/`3명`/`4명`, 기본 `4명`)**, 교사가 설정한 `activeUnitIds` **읽기 전용 출제 단원 배지**(`#class-squad-unit-badge`).
  - 생성 시 6자리 방 코드와 **인라인 QR 코드 카드**(`#lobby-squad-qr-card`, 눌러서 확대)가 즉시 표시되며, 방장 학생도 `g1` 플레이어(셰프, `👑 방장` 배지)로 자동 입장.
  - 친구들은 `학생 · 코드 입장`에서 6자리 코드 입력 또는 QR 스캔 시 **모둠 선택 단계를 건너뛰고** 바로 모둠 대기실로 입장(정원 초과 차단, 대기실 퇴장 시 자리 즉시 반환 및 `groupId` 해제).
  - 방장(`isHost`)은 1명 이상 모이면 **`🍳 게임 시작`**으로 교사 모니터 없이 같은 주방에서 즉시 협동 플레이(던지기·콤보·피버·화재·진화·MVP 포함)하며, 라운드 종료 시 **`🍳 다시 하기`** 및 **팀 랭킹 등록**(`quizTotal >= quizCorrect` 보정) 가능.
- **Firebase 기존 보안 규칙 100% 호환 & 안전 정리 (`store.js`, `classroom.js`, `game.js`)**:
  - 기존 `rooms/$roomCode` 구조(`meta.roomType = 'squad'`, 단일 모둠 `g1`, `meta.hostUid === auth.uid`)를 그대로 재사용하여 **`FIREBASE_SETUP.md` 보안 규칙 수정 없이** 생성·입장·시작·종료·플레이·랭킹 등록 통과.
  - 방장이 대기실·경기·종료 화면에서 나가면 `meta.status = 'closed'`, `closedReason = 'host_left'`로 정리하고 동료를 안내 메시지와 함께 처음 화면으로 안전 복귀(종료된 코드 재조회·재입장 차단). 나가기 확인 모달에도 방장 종료 경고 문구 표시.
- **교사 관리자 제어 토글 (`quiz.js`, `admin.js`, `index.html`, `style.css`)**:
  - `#adminPanelModal`에 **`학생 소규모 방 만들기 허용`** 토글(`#btn-admin-toggle-squad`, 기본값: 켜짐, `localStorage` 영속 저장)을 추가하여 잠금 시 `🔒 모둠방 만들기` 탭 및 잠금 안내 문구 표시.
- **검증 결과**:
  - `node --check *.js`: `SYNTAX_OK`.
  - 회귀 단위 테스트: `patch_a_test.mjs` **8/8**, `patch_b_test.mjs` **7/7**, `qa_v461_test.mjs` **4/4 통과**.
  - 소규모 모둠방 테스트(`squad_v470_test.mjs`): **4/4 통과** (토글 영속 저장, 생성·직접 입장·정원 제한·대기실 자리 반환, 방장 동시 플레이·던지기/콤보/피버/화재/진화·MVP·랭킹·2라운드 재시작, 대기실/중도 퇴장 방 종료, `FIREBASE_SETUP.md` 엄격 보안 규칙·재귀 `undefined` 위반 0건, `style.css` `backdrop-filter <= 4` · `render3d.js` `PointLight <= 1` · `FIREBASE_SETUP.md` 무수정).
  - 헤드리스 Chrome(`1000×600`, 터치, `verify_squad_v470_chrome.mjs`): **`CHROME_SQUAD_V470_OK`** (3탭·닫기·폼·정원 버튼·로비 버튼·관리자 토글 모두 `>= 48px`, 인라인 QR SVG & `👑 방장` 배지 확인, 방장 시작 시 모니터 숨김·나가기 경고 확인, 관리자 잠금 반영 확인, **콘솔/페이지 에러 0건, 겹침 0건**).

---

## v4.6.1 업데이트 — 초등 교실 투입 전 최종 QA 버그 수정 (패치 A·B 통합 안정화) (`main`)

- **치명(Critical) 버그 수정 (`store.js`)**:
  - `resolveThrowTrajectory`: 비행 경로 판정 시 빈손 동료 캐치 검사보다 고체 타일(`isSolidTile`) 검사를 먼저 수행하도록 수정해, 카운터·벽 모서리 뒤에 서 있는 동료에게 재료가 벽을 뚫고 캐치되는 현상을 원천 차단.
  - `commitThrowItemCloud`: `throwInFlight` 중복 전송 방지 가드를 추가해 연타·대시 충돌 시 이중 트랜잭션을 차단하고, 캐치·안착 실패로 바닥(`floorItems`)에 떨어지는 폴백 상황에서 고체 스테이션 중심이 아닌 마지막 안전 바닥 좌표(`safeX`, `safeY`)와 실제 `landingType`/`toX`/`toY`를 `lastEvent`에 기록하도록 수정.
- **보통(Medium) 버그 수정 (`store.js`, `audio.js`, `render3d.js`, `render2d.js`, `game.js`)**:
  - `store.js`: `applyExtinguishWork` 및 `handleHoldWorkPulse` 진화 완료 시 `cookTime`/`burnTime` 초기화 추가; `localStore`의 `RETURN_TO_TITLE`에서 `rushAnnounced` 초기화, `THROW_ITEM` 기절 차단, 비행 중 수신자 기절/오프라인 전환 시 안전 바닥 착지 처리 추가; `cloudStore`의 `syncPhaseFromMeta`(`finished`/`lobby`)·라운드 만료(`tick`)·`leaveRoom`에서 `throwInFlight`/`dashCollisionInFlight`/`isRushTime`/`isFever`/`rushBannerTimer`/`floorItems`/`thrownItems` 및 `clearCatchTimers()` 완전 정리.
  - `audio.js` / `game.js`: `syncAudioState`의 `rush` 플래그를 `phase === 'playing'`으로 제한하고, `tickProceduralBgm`의 피버·러시 음정 가속 및 추가 효과음을 `playing && !quizOpen`일 때만 동작하도록 수정해 퀴즈 덕킹·게임 종료·재시작 시 절차적 폴백 BGM도 평온한 기본 상태로 복귀.
  - `render3d.js` / `render2d.js`: `clearTransientEffects()`를 추가해 `start` 이벤트 및 타이틀/플레이 재진입 전환 시 잔여 비행 아이템·거품 타이머·파티클·충격파·팝업을 완전히 초기화. (`render()` 내부 `new THREE.` / `document.createElement` 0건, `PointLight` 1개 유지 확인).
  - `game.js`: 우하단 `btnUse`에 `usePointerId !== null` 가드를 추가해 멀티터치 중 두 번째 손가락이 홀드를 가로채거나 누수시키지 않도록 보강하고, 전 터치 버튼·조이스틱에 마우스 보조 버튼(`e.button !== 0`) 차단 및 던지기·대시·주문 버튼의 짧은 `.pressed` 시각 피드백(`flashPressed`)을 추가.
- **경미(Minor) 버그 수정 (`store.js`, `classroom.js`)**:
  - `toNonNegInt` / `safeInt` 헬퍼를 `MVP_TITLE_SPECS`, `normalizeActionStatsInput`, `buildClassroomMvpEntries`, `classroom.js` 학생 표·랭킹 집계에 일괄 적용해 `NaN`/`Infinity`/음수·비정상 값에 의한 오수여·표시 깨짐 방지.
- **검증 결과**:
  - `node --check`(전체 `.js` 모듈): `SYNTAX_OK`.
  - 회귀 단위 테스트: `patch_a_test.mjs` **8/8 통과**, `patch_b_test.mjs` **7/7 통과**.
  - 최종 QA 테스트(`qa_v461_test.mjs`): **4/4 통과** (던지기+대시+기절 보존·벽 모서리 차단·손 찬 친구 건너뛰기, 화재→진화→재시작 초기화 및 `render3d.js` 정적 60fps 감사, 피버+러시 BGM 배속 상한 및 절차적 폴백 복귀, `NaN`/`Infinity`/0회 MVP 방어 및 `FIREBASE_SETUP.md` 엄격 보안 규칙·재귀 `undefined` 필드 검사 0건 위반).
  - 헤드리스 Chrome(`1000×600`, 터치 에뮬레이션, `verify_qa_v461_chrome.mjs`): **콘솔/페이지 에러 0건, HUD 겹침 0건**, S펜 호버 무시·실터치 반응, 조이스틱+던지기/대시/사용 동시 멀티터치 및 보조 손가락 `pointerup` 방어, `🧯 소화기` 이름표, 3D↔2D 전환·타이틀 복귀·재시작 시 피버/콤보 배지 숨김 확인.

---

## v4.6.0 업데이트 — 재료 던지기(패스) & 냄비 화재·소화기 미니 이벤트 (`main`)

- **재료 던지기(패스) 기믹 (`kitchen.js`, `store.js`, `render3d.js`, `render2d.js`, `game.js`, `audio.js`, `index.html`, `style.css`)**:
  - `canThrowItem`으로 생재료·손질된 재료(`raw` / `chopped`)만 던지기 허용(접시·조리 완료 요리·탄 음식·소화기 던지기 차단, 접시 보존 불변식 유지).
  - `resolveThrowTrajectory`로 바라보는 방향 약 2.5~3칸(`THROW_MAX_DISTANCE = 2.85`) 포물선 비행 및 착지 규칙 구현: 비행 경로에 빈손·온라인·비기절 같은 모둠 친구가 있으면 즉시 손으로 패스 캐치, 빈 조리대(`counter`)·도마(`chopping`) 위에 안착, 벽·장애물·최대 거리 도달 시 마지막 안전한 빈 바닥 칸(`floorItems`, 최대 16개)에 안전 착지(벽 뚫림·아이템 소실 방지, `사용하기`로 회수 가능).
  - 태블릿 우측 조작부(`#action-cluster`)를 겹침 없는 **2×2 CSS 그리드**로 개편하여 `🥏 던지기` 버튼(`#btn-throw`, 태블릿 `68×68px` / 데스크톱 `74×74px`, 던질 수 있는 재료를 들었을 때만 강조)을 추가하고, PC 단축키 `Q`를 던지기(`R`은 주문 받기)에 연결.
  - Web Audio 효과음 `'throw'`('휙!'), `'catch'`('탁!') 추가(기존 언락·음소거 준수).
- **냄비 화재 + 소화기 미니 이벤트 (`kitchen.js`, `store.js`, `render3d.js`, `render2d.js`, `audio.js`)**:
  - 화구에서 음식이 탄(`burnt`) 상태로 `6.0초`(`BURNT_FIRE_DELAY`) 이상 방치되면 해당 화구에만 화재(`onFire: true`, 옆 타일 번짐 없음)가 발생해 진화 전까지 사용 불가 상태가 되도록 구현(6초 전 제거 시 화재 예방).
  - 주방 상단 우측 구석 `(12,0)`에 `F` 타일(`extinguisher_rack`, 이름표 `🧯 소화기`) 거치대 1곳을 배치하고, 소화기를 집어 불난 화구 앞에서 `사용하기`를 `1.0초`(`EXTINGUISH_DURATION`) 홀드하면 거품 스프레이 연출과 함께 진화(`🔥 불 껐다!` 알림 + 효과음 `'fire_start'`/`'extinguish_spray'`/`'fire_extinguished'`). 쓰레기통 폐기 차단 및 퇴장 시 거치대 자동 반납·자체 복구 로직 포함.
- **갤럭시 탭 S6 Lite 60fps 최적화 & Firebase 호환**:
  - `render3d.js`: 동적 `PointLight` 및 화재·거품 대량 파티클 생성 없이, 사전 할당된 저폴리 메시(`fireGroup` 불꽃 3개, `foamGroup` 거품 4개, `rackExt`, `floorSlotPool` 16개, `throwSlotPool` 6개)만 가시성·스케일 애니메이션으로 재사용. (`PointLight` 기존 1개 유지, `style.css` 신규 `backdrop-filter` 0건).
  - 모둠 협동(`cloudStore`) 동기화는 별도 보안 규칙 수정 없이 기존 `rooms/$roomCode/groups/$groupId` 경로(`stations`, `players`, `floorItems`, `lastEvent`) 안에서만 처리.
- **검증 결과**:
  - `node --check`(전체 `.js` 모듈): `SYNTAX_OK`.
  - 회귀 단위 테스트(`patch_a_test.mjs`): **8/8 통과**.
  - 패치 B 단위 테스트(`patch_b_test.mjs`): **7/7 통과** (`canThrowItem`, 1인 던지기·도마/조리대 안착·바닥 안전 착지 및 회수, 친구 직캐치·비허용 아이템 차단·접시 보존, 6초 화재 발생·비확산·1초 진화·쓰레기통 차단·반납, 모둠 협동 2인+교사 동기화·퇴장 반납·Firebase 쓰기 경로 보안 규칙 위반 0건, Web Audio SFX 5종 언락/음소거 연동, 정적 감사 `🧯 소화기`·`PointLight ≤ 1`·`backdrop-filter ≤ 4`).
  - 헤드리스 Chrome(`1000×600`, 터치 에뮬레이션): `verify_patch_b_chrome.mjs` 통과 (**콘솔/페이지 에러 0건, 버튼/HUD 겹침 0건**, `#btn-throw 68×68` / `#btn-dash 68×68` / `#btn-order 74×74` / `#btn-use 92×92`, `🧯 소화기` 이름표 노출, `Q 던지기 · R 주문` 안내 및 2D 전환 정상).

---

## v4.5.0 업데이트 — 연속 서빙 콤보·피버 타임 & 학생별 재미 칭호(MVP) 카드 (`main`)

- **연속 서빙 콤보 & 피버 타임 (`store.js`, `audio.js`, `game.js`, `index.html`, `style.css`)**:
  - `FEVER_COMBO_THRESHOLD = 3`, `getComboMultiplier(combo)`, `isFeverCombo(combo)` 추가: 2콤보 `×1.2`, 3~4콤보 `×1.5`, 5콤보 이상 `×2.0` 배수를 1인(`localStore`)과 모둠 협동(`cloudStore`) 서빙 점수 계산에 공통 적용(러시타임 `×1.5`와 중첩 가능).
  - 주문 만료 또는 잘못된 음식(레시피 불일치·현재 주문에 없는 요리) 제출 시 접시는 보존한 채 콤보·피버를 즉시 `0`/`false`로 초기화하고 `wrong_serve` 이벤트·효과음 발생(빈 손·빈 접시는 미초기화).
  - 3콤보 이상 피버 발동 시 HUD 상단에 `🔥 N콤보 FEVER! ×M` 배지와 화면 가장자리 황금빛 CSS 테두리 펄스(`#fever-edge-glow`) 표시. 갤럭시 탭 S6 Lite 성능 보호를 위해 신규 CSS에 `backdrop-filter`를 사용하지 않음(`prefers-reduced-motion` 대응).
  - Web Audio 기반 상승 효과음(`playComboRiseSfx`, `serve` 2콤보 이상·`combo`·`fever`·`wrong_serve`, 기존 언락·음소거 준수) 및 `computeBgmPlaybackRate` 상한 처리(`BGM_RATE_MAX = 1.22`, 러시타임과 충돌 없이 피버 중 소폭 가속 후 종료·퀴즈 시 복구).
- **학생별 재미 칭호(MVP) 카드 (`store.js`, `classroom.js`, `game.js`, `index.html`, `style.css`)**:
  - 셰프별 행동 카운트 6종(손질·설거지·서빙·대시·퀴즈 정답·대시 '꽈당' 충돌 수)을 라운드 단위로 누적·초기화하고, `cloudStore`에서는 기존 `rooms/$roomCode/groups/$groupId`(`players/$uid/bonkCount`)와 `rooms/$roomCode/members/$uid`(`stats`) 경로 안에서만 동기화(별도 Firebase 보안 규칙 수정 없음, 중도 재접속 중복 집계 방지).
  - `computeMvpAwards`·`buildClassroomMvpEntries`로 `#gameover-modal` 및 교사 모니터 종료 화면에 5종 칭호(`🔪 칼질 장인`, `🧠 사회 박사`, `🫧 설거지 요정`, `🏃‍♂️ 번개 셰프`, `💥 오늘의 꽈당왕`) 중 **1회 이상 기록된 항목만** 자동 수여(1인 모드는 꽈당왕 제외 대표 칭호 1~2개 표시). 교사 학생표 기여 내역에도 손질·서빙·설거지·대시·꽈당 수 반영.
- **검증 결과**:
  - `node --check`(전체 `.js` 모듈): `SYNTAX_OK`.
  - 단위 테스트(`patch_a_test.mjs`, 스크래치 실행): **8/8 스위트 통과** (`getComboMultiplier`/`isFeverCombo`, 1인 5콤보 배수·피버·접시 보존, 오답 서빙·만료 초기화, 1인 행동 카운트·대표 칭호 1~2개·라운드 리셋, 모둠 협동 2인+교사 통합 및 쓰기 경로 보안 규칙 감사·5종 MVP·재접속 중복 방지·리더 만료 초기화, `audio.js` 배속 상한·복구 및 SFX 안전성, HTML ID·신규 `backdrop-filter` 0건 검증).

---

## v4.4.0 업데이트 — 모둠 협동 대시 충돌 '💥 꽈당!' 연출·효과음·1초 기절 동기화 (`main`)

- **충돌 판정·기절·동기화 (`store.js`)**:
  - 모둠 협동 멀티플레이(`cloudStore`) 전용 대시(`DASH`) 중 같은 모둠 온라인 요리사와 충돌(`CHEF_COLLIDE_RADIUS = PLAYER_RADIUS * 2.05`) 시 양쪽 모두 반대 방향 짧은 넉백(`COLLIDE_KNOCKBACK_DIST = 0.42`, 기존 0.14타일 서브스텝 `moveWithCollision` 재사용으로 벽·카운터 뚫림/끼임 원천 차단) + `1.0초` 기절(`STUN_DURATION`, 이동·대시·상호작용 불가) + 스턴 해제 후 `0.6초` 재충돌 무적(`STUN_IMMUNITY_DURATION`)을 적용. 1인 모드(`localStore`)는 전혀 영향 없음.
  - 수업 스트레스 완화를 위해 들고 있던 재료·접시(`heldItem`)를 절대 떨어뜨리지 않고 유지하며, 스턴 중에도 조이스틱·홀드 입력(`moveX`/`moveY`/`holdingInteract`)을 초기화하지 않아 1초 종료 직후 자연스럽게 조작 복구.
  - 별도 Firebase 보안 규칙 변경 없이 기존 `rooms/$roomCode/groups/$groupId` 노드(`players/$uid`의 `stunUntil`·`stunImmuneUntil`·`knockbackX/Y`·`knockbackSeq`, `lastEvent`의 `bonk`) 트랜잭션으로 동기화하고, 동시 정면 대시 시 중복 `bonk` 및 이중 넉백을 방지.
  - 라운드 전환/종료/대기실 복귀 시 `dashCollisionInFlight`와 기절 상태를 초기화하고, `joinGroup`·`buildInitialGroupState`·`normalizeGroupForTx`에서 필드를 정규화.
- **시각 이펙트·효과음·HUD (`render3d.js`, `render2d.js`, `style.css`, `audio.js`, `game.js`, `version.json`)**:
  - `render3d.js`: 초기 1회 생성·풀링 재사용 기반 `stunHalo`(3개 회전 별)·`shockwaveMesh`(충격파 링)·`stunPool`(`💫`, 이름표 표시 시 상단 높이 분리)·14개 방사형 파티클·만화풍 `💥 꽈당!` 팝업(`.world-fx-popup.comic-bonk`, `2.28` 높이 배치)·비틀거림 연출 추가.
  - `render2d.js`: 확장 충격파 링(`shockwaves`), 바운스 애니메이션이 포함된 만화풍 `💥 꽈당!` 팝업, 비틀거림 회전 + 머리 위 공전 별 + `💫` 연출 추가.
  - `audio.js`: Web Audio API 기반 코믹 `'bonk'` 효과음(둔탁한 쿵 + 노이즈 + `'띠용~'` 피치 벤드 + 별 반짝임 5음 + 1노이즈) 추가, 기존 `unlocked`·음소거 설정과 연동.
  - `game.js`: 스턴 중 우하단 `대시`/`사용하기` 보조 라벨에 `💫 0.Xs` / `💫 기절 0.Xs` 카운트다운 표시(입력 미초기화).
- **검증 결과**:
  - `node --check`(JS 모듈 12개): `SYNTAX_OK`.
  - 회귀: `rank_test.mjs` **39/39**, `dom_test.mjs` 전 항목 통과(`ERRORS: none`), `v43_test.mjs` **35/35**, `qa_v431_test.mjs` **45/45**.
  - 대시 충돌 단위 테스트(`bonk_test.mjs`): **22/22 통과** (단일 `bonk` 이벤트, 1초 스턴, 반대 넉백, `heldItem` 보존, 스턴 중 입력 차단 및 해제 후 자동 복구, 0.6초 무적 유예/만료 후 재충돌, 벽 인접 넉백 클램프, 동시 정면 대시 중복 방지, 1인 모드 미영향, `bonk` SFX 언락·음소거 연동).
  - 헤드리스 Chrome 태블릿 시나리오(`1000×600`, `has_touch=True`): `verify_bonk_chrome.py` **9/9 통과**, `verify_qa_v431.py` **20/20 통과** (`PAGE_ERRORS: 0`, `CONSOLE_ERRORS: 0`, `NotAllowedError: 0`, `bonk_3d.png`/`bonk_2d.png` 육안 검증 완료).

---

## v4.3.1 업데이트 — 초등 교실 수업 기준 전수 QA 및 버그 수정 (`main`)

- **치명(Critical) 버그 수정**:
  - `store.js`: `localStore`의 `UPDATE_SETTINGS`가 `bgmEnabled`, `bgmVolume`, `showLabels`를 복사하지 않고 버려 설정창의 BGM 끄기·볼륨 조절·이름표 토글이 저장/적용되지 않던 문제를 수정. `cloudStore`에서도 해당 기기 설정을 기존 `localStorage`와 병합 저장하도록 보완.
  - `store.js`: 대시(`DASH`)의 고속 이동(`dt = 0.05`에서 `~0.63타일/프레임`)이 1타일 카운터나 벽을 관통할 위험이 있던 충돌 검사를 `moveWithCollision`(0.14타일 서브스텝)으로 교체해 `localStore`·`cloudStore` 양쪽에서 터널링을 차단.
  - `FIREBASE_SETUP.md`: `rankings/$entryId/.validate` 보안 규칙에 `dishes`, `quizCorrect`, `quizTotal >= quizCorrect`, `unitLabel(1~40자)`, `createdAt > 0`, `score <= 1000000` 검증을 추가해 `ranking.js`와 100% 정합성 확보.
- **보통(Medium) 버그 수정**:
  - `audio.js`: `el.play()` 비동기 해결 시점에 이미 음소거/탭 숨김/재시작된 경우 BGM이 늦게 재생되거나 절차적 BGM과 겹치던 레이스를 `playGen` 세대 토큰 + `shouldBgmPlay()`로 차단, 첫 제스처 전 `playSfx` 차단(`unlocked` 게이트).
  - `store.js` & `classroom.js`: `finishGame()` 중복 진입 가드, `PAUSE_GAME` 및 퀴즈 오픈 시 `dashTimer`·`moveX/Y`·`holdingInteract` 초기화, 비플레이/일시정지/퀴즈 중 이동·홀드 입력 차단, 솔로 시간 연장 퀴즈의 `earnedBonusScore = 0` 정리, `cloudStore`의 비동기 호출 `.catch(() => {})` 및 종료 시 통계 즉시 플러시·이동 정지, 학생 중도 이탈 시 들고 있던 접시 보존(`leaveRoom` 트랜잭션) 및 진행 중(`status === 'playing'`) 기존 학생 재접속 지원(`lookupRoom`/`joinRoom`, 보안 규칙 준수), `buildInitialGroupState` 시작 손님 중복 방지, `normalizeGroupForTx` 주문 재료 배열 정규화, 2라운드 시작 시 대시/스피드 버프 초기화, `classroom.js`의 `await initQuizUnits()` 및 생성/입장/시작/종료/재시작 더블탭 가드.
  - `game.js`: 멀티터치 중 `주문 받기`/`시간 연장 퀴즈` 버튼이 쿨타임·만석으로 거절될 때 활성 조이스틱이 끊기던 조기 `resetAllInputs()` 제거(`syncQuizOverlay`·페이즈 전환 시에만 초기화), 전역 `window` `pointerup`/`pointercancel` 안전망 및 안전한 `setPointerCapture`/`releasePointerCapture`, S펜 탭 허용 조건 완화(`button < 0 && buttons === 0`), 모든 모달(`settingsOpen`/`exitOpen` 포함) 오픈 중 키보드·터치 입력 차단.
- **경미(Minor) 버그 수정**:
  - `render3d.js`: `resize()`에서 `camera.updateProjectionMatrix()` 직후 `camera.updateMatrixWorld(true)`를 호출해 리사이즈·회전 시 3D 이름표 투영 어긋남을 방지하고, `destroy()`에서 `customerShirtCache`/`chefRigs`/풀 배열을 완전히 정리.
  - `game.js`: `window.visualViewport` 리사이즈 리스너 추가.
  - `ranking.js`: 개별 삭제·전체 초기화 클릭 핸들러에 `isAdminUnlocked()` 방어 체크 추가.
- **검증 결과**:
  - `node --check`(JS 모듈 12개) + `version.json`/`data/quizzes/*.json`/`FIREBASE_SETUP.md` JSON 규칙 파싱 통과.
  - 회귀: `rank_test.mjs` **39/39**, `dom_test.mjs` 전 항목 통과(`ERRORS: none`), `v43_test.mjs` **35/35**.
  - 전수 QA 단위 테스트(`qa_v431_test.mjs`): **45/45 통과** (대시 서브스텝 충돌·쿨타임 연타, 퀴즈 입력 차단, 만료 시 타이머 `0` 클램프·단일 `gameover`, 접시 보존, 설정 저장, BGM/볼륨 0/마스터 음소거, 1~3단원 격리, Firebase 규칙 전 항목 대조, 중도 이탈 접시 반납·진행 중 재접속·2라운드 초기화).
  - 헤드리스 Chrome 태블릿 시나리오(`1000×600`, `has_touch=True`, `verify_qa_v431.py`): **20/20 통과** (`PAGE_ERRORS: 0`, `CONSOLE_ERRORS: 0`, `NotAllowedError: 0`, 멀티터치 격리, S펜 탭/해제, 퀴즈 조이스틱 초기화/재연결, BGM/볼륨 0/이름표 토글, `3D→2D→3D` 및 `800×600 ↔ 1000×600` 리사이즈 시 16개 라벨 좌표 일치·DOM 누수 0건).

---

## v4.3.0 업데이트 — BGM(`bgm-8bit-original.mp3`)·행동 효과음·이름표·손님 보챔·시간 보너스/패널티·대시·시간 연장 퀴즈·점진적 난이도 (`main`)

- **추가/변경 파일**:
  - `assets/audio/bgm-8bit-original.mp3`: 저장소 루트에 업로드된 BGM 파일을 `assets/audio/` 폴더로 이동(`git mv`).
  - `audio.js` (신규): `BGM_ASSET_PATH = './assets/audio/bgm-8bit-original.mp3'` 연동, 첫 터치/키 입력 전 `play()`를 절대 호출하지 않는 엄격한 `unlocked` 게이트(태블릿 자동재생 정책 대응), `NotAllowedError`·중복 `play()` 재시도 가드(`playPending`, `playBlockedUntilGesture`), 설정 `소리 (전체)`(`soundEnabled`) 및 `배경음악 (BGM)`(`bgmEnabled`)·볼륨·사용자 파일 업로드 연동, 퀴즈 중 볼륨 덕킹(`0.32×`)·러시타임 가속(`1.12×`), 단일 캐시 노이즈 버퍼 기반 행동 효과음 22종+(`pickup`, `drop`, `plate`, `chop`, `mix`, `cook_start`, `cook_done`, `burn`, `wash`, `serve`, `dash`, `dash_cd`, `new_order`, `customer_impatient`, `expire`, `time_bonus`, `difficulty_up`, `rush`, `quiz_ok`, `quiz_fail`, `trash`, `hint`, `gameover`) 및 오디오 파일 실패 시 절차적 멜로디 폴백.
  - `kitchen.js`: 비카운터 기능 타일 13종(맵 배치 16개소) `shortLabel` 추가 및 손님 페르소나 6종(`CUSTOMER_PERSONAS`, `pickCustomerPersona`) 정의.
  - `store.js`: `localStore`·`cloudStore` 공통으로 대시(`DASH`, `0.18s`, `2.85×`, 쿨타임 `3.5s`, 벽 충돌 안전), 시간 연장 퀴즈(`OPEN_TIME_QUIZ`, 1인 첫 시도 `+20s`/재도전 `+12s`/쿨타임 `20s`, 협동 주문 시간 `+15s/+10s` 및 `+30/+15점`), 60초 이하 일반/서빙 퀴즈 첫 시도 `+5s`, 빠른 서빙 시간 보너스(`getServingTimeBonus`: `+10/+6/+3/0s`), 주문 실패 패널티(점수·시간 차감), 손님 보챔 단계(`calm` → `55% warn` → `25% angry`), 점진적 난이도(`Lv.1` → `Lv.4`) 및 설정(`bgmEnabled`, `bgmVolume`, `showLabels`) 추가.
  - `render2d.js` / `render3d.js`: 모든 재료 상자·조리 기구 위 이름표(`shortLabel`, 설정에서 표시/숨김 토글 가능, 2D 중복 기본 텍스트 제거, 3D는 `resize()` 시 1회 투영으로 60fps 보호), 대기 손님 아바타 3명과 감정 말풍선(`😊`/`😟💦`/`😡💢`), 대시 시안 잔상·스피드링·버스트 파티클 추가.
  - `index.html`, `style.css`, `game.js`, `version.json` (`4.3.0`): 상단 난이도 배지(`#difficulty-pill`)·`⏱️ 퀴즈 +20초`(`#btn-time-quiz`, 단축키 `T`), 타이머 보너스/패널티 플래시, 주문 카드 손님·말풍선 줄바꿈/흔들림 애니메이션, 태블릿 우하단 3버튼 엄지 아크(`주문 받기`·`⚡ 대시`·`사용하기`, 단축키 `Shift`/`K`), 조이스틱 안내 줄바꿈 정비, `contextmenu` 방지, 설정창 `소리 (전체)`·`배경음악 (BGM)`·볼륨·파일 선택·`재료·기구 이름표` 토글 추가, `window.__cqsDebug.getRenderInfo().audio` 상태 노출.
- **검증 결과**:
  - `node --check`: JS 모듈 12개 구문 검사 통과(`SYNTAX_OK`).
  - `rank_test.mjs`: 39/39 통과, `dom_test.mjs`: 전 항목 통과(`ERRORS: none`).
  - `v43_test.mjs`: 35/35 통과(`shortLabel` 16개, 난이도 Lv.1→4, 서빙 시간 보너스, 오디오 자동재생 잠금/음소거 연동, 대시 가속·벽 충돌·쿨타임, 시간 연장 퀴즈 첫 시도/재도전/쿨타임, 손님 보챔 1·2단계 및 주문 만료 점수·시간 패널티).
  - 헤드리스 Chrome(`1000×600`, `has_touch=True`, `verify_v43.py`): 27/27 통과(`assets/audio/bgm-8bit-original.mp3` HTTP 200, 첫 터치 전 `unlocked: false`/`playing: false` → 탭 후 `unlocked: true`/`playing: true`, `PAGE_ERRORS: 0`, `CONSOLE_ERRORS: 0`, `NotAllowedError: 0`, HUD 겹침 0건, 3D/2D 전환·스크린샷 육안 검증 완료).

---

## v4.2.1 업데이트 — 전체 코드 버그·동시성·UX 점검 및 수정 (`main`)

- **수정 내용**:
  - `ranking.js`: `withTimeout` 타임아웃 이후 늦은 reject가 `unhandledrejection`으로 새지 않도록 명시적 `Promise` 래퍼로 교체, 기본 타임아웃 `3500ms → 5000ms` 상향(교내 Wi-Fi 콜드 로드 대비), 수동 `새로고침` 클릭 시 `forceRetry: true`로 20초 쿨다운 우회, 삭제/전체 초기화 더블탭 방지(`actionBusy`) 및 오프라인 폴백 안내 문구 구분, 닫힌 모달을 다시 닫을 때 관리자 잠금 상태가 불필요하게 해제되지 않도록 `wasOpen` 가드 추가.
  - `classroom.js`: 교사 모니터 개별 등록/일괄 등록 경합 방지(`inFlightGroupKeys` Set + `try/finally`), 라운드 전환 중 비동기 저장 완료 시 UI 오염 차단(`activeRoundKey` 검증), 등록 직전 최신 스냅샷(`lastRankSnap`) 통계 재조회 및 기존 행 `.mon-rank-stats` 제자리 갱신(교사 입력 드래프트 유지), 퇴장 시 `inFlightGroupKeys`/`rankBatchBusy` 초기화.
  - `store.js`: `getRoomSnapshot()`에서 라운드 종료(`status === 'finished'`) 시 `timeLeftSec`을 `0`으로 반환해 `조기 종료` 후 모니터 타이머가 `03:00`으로 튀던 버그 수정, 학생 기기 새 라운드 진입 시 `quizStats`/`usedQuizIds`/`washedCount`/`pendingStatsPatch` 초기화 및 종료 시 `flushMemberStats()` 즉시 호출.
  - `game.js`: `showNotice()`가 모든 화면에서 모달 위 최상단 플로팅 토스트(`z-index: 80`)로 표시되도록 개선, `submitGameOverRanking()` 시퀀스 가드(`gameoverSubmitSeq`)로 늦은 응답의 상태 덮어쓰기 차단, `openAdminFromUi`/`btnRestart`/`btnToTitle`에 `rankingModal?.close?.()` 방어 호출 추가.
  - `style.css`: `.gameover-card .summary-item strong`에 `font-size: 16px; white-space: nowrap;` 적용해 `0문항 (0회 첫시도)` 줄바꿈(`도)`) 해결.
  - `FIREBASE_SETUP.md`: `rankings/$entryId/.validate` 보안 규칙에 `teamName` 비어있지 않음(`length > 0`) 및 선택 필드 `members` 타입·길이(`<= 40`) 검증 추가.
  - `version.json`: `4.2.1`로 갱신.
- **검증 결과**:
  - `node --check`(JS 모듈 12개) + `FIREBASE_SETUP.md` JSON 규칙 + `version.json` 유효성 통과.
  - `rank_test.mjs`: 39/39 통과 (`withTimeout` 늦은 reject `unhandledRejection` 0건, `forceRetry`, `cloudStore` 종료 시 `timeLeftSec === 0` 및 2라운드 학생 `quizStats`/`usedQuizIds` 초기화 포함).
  - `dom_test.mjs`: 전 항목 통과 (`ERRORS: none`).
  - 헤드리스 Chrome(`1000×600`, `verify_chrome.py`): `FAILED_CHECKS: 0`, `PAGE_ERRORS: 0`, `CONSOLE_ERRORS: 0`, 실제 **Firebase 실시간** 저장·조회·삭제 연동 확인(임시 데모 3건 삭제 완료, `COUNT: 0`), `#mon-timer: 00:00`, `#stat-quiz` 한 줄(`16.0px`), `.gameover-card` 무스크롤(`720×507`).

---

## v4.2.0 업데이트 — 팀별 랭킹 등록 & 명예의 전당 (`main`)

- **목표**: 게임 종료 화면(`#gameover-modal`) 및 학급방 교사 모니터 종료 화면에서 팀 랭킹을 등록하고, 단원별 필터·메달 배지·관리자 PIN 잠금 관리 기능을 갖춘 명예의 전당(`#rankingModal`) 추가
- **추가/변경 파일**:
  - `ranking.js` (신규): Firebase Realtime Database `rankings/{entryId}` 저장·조회(미로그인 시 익명 로그인 자동 수행) 및 미설정·오프라인·타임아웃 시 `localStorage`(`cqs_rankings_v1`) 자동 폴백, 단원별 필터(`전체`/`1단원`/`2단원`/`3단원`/`혼합`), 총점 내림차순 → 퀴즈 정답률 → 완성 요리 수 순 정렬 및 상위 30팀 표시, 1~3위 금·은·동 메달 배지(`🥇🥈🥉`), `admin.js` PIN 인증 해제 상태에서만 개별 삭제·전체 초기화 버튼 노출.
  - `index.html`, `style.css`: 타이틀 화면 `🏆 팀 랭킹` 버튼, `#gameover-modal` 랭킹 등록 영역(팀명 필수 20자·팀원 선택 40자·중복 등록 잠금), `#teacherMonitorOverlay` 종료 시 개별/일괄 등록 영역(`#mon-ranking-section`, 5열 한 줄 배치), `#adminPanelModal` 랭킹 관리 바로가기, `#rankingModal` UI 추가. 갤럭시 탭 S6 Lite(`1000×600`) 기준 모든 터치 요소 최소 높이 `48px` 이상 확보 및 `.gameover-card` 4열 요약 그리드·무스크롤 레이아웃 최적화(좁은 화면 2열 반응형).
  - `game.js`: `#gameover-modal` 랭킹 등록·자동 채움(학급방 모둠명/모둠원)·중복 방지(`soloRoundSeq`, `submittedGameOverKeys`), `#rankingModal` 모달 가드 및 `Escape` 닫기 연동.
  - `classroom.js`: 교사 모니터 라운드 종료 시 모둠별 등록 및 `전체 모둠 일괄 랭킹 등록` 구현, 재시작 시 안내 문구 초기화, 퇴장(`leaveActiveRoom`) 시 리스너 선제 해제로 모니터 오버레이 재표시 방지.
  - `admin.js`: `isUnlocked()`, `lock()` 및 PIN 인증 콜백 지원으로 `#rankingModal` 삭제/초기화 권한 연동(모달 닫기 시 자동 재잠금).
  - `FIREBASE_SETUP.md`, `version.json` (`4.2.0`): `rankings` 노드 보안 규칙 예시(`.read`/`.write`, `.indexOn: ["unitKey", "score"]`, `$entryId` `.validate`) 반영.
- **검증 결과**:
  - `node --check`: JS 모듈 12개 구문 검사 통과(`SYNTAX_OK`).
  - `rank_test.mjs`: 단위 테스트 26/26 통과(단원 매핑, 입력 제한/정제, 동점 정렬, 상위 30 제한, 필터, 메모리 백엔드 자동 로그인/병합/삭제/초기화, 오프라인 폴백, `quiz.js`/`store.js` 회귀).
  - `dom_test.mjs`: jsdom 통합 테스트 전 항목 통과(`ERRORS: none` — 데모 학급방 일괄 등록·중복 방지·드래프트 유지·PIN 해제/재잠금·퇴장 초기화·솔로 종료 등록·XSS 이스케이프·새 라운드 잠금 해제).
  - 헤드리스 Chrome(`1000×600`, `verify_chrome.py`): `FAILED_CHECKS: 0`, `PAGE_ERRORS: 0`, 모든 버튼/입력 높이 `>= 48.0px`, `.mon-rank-row` 한 줄(`62.0px`), `.gameover-card` 무스크롤(`scrollHeight=531, clientHeight=531`), 스크린샷 육안 확인 완료. (콘솔 HTTP 400 1건은 Firebase 콘솔에서 익명 로그인 활성화 전 오프라인 폴백 테스트 중 발생한 응답으로, 앱 오류 없이 로컬 폴백으로 정상 저장됨.)

---

## v4.1.0 업데이트 — 5학년 2학기 사회 단원별 퀴즈 & 교사 관리자 PIN 잠금 (`main`)

- **목표**: 첨부된 2022 개정 초등 5학년 2학기 사회 1~3단원 문제를 `data/quizzes/` JSON으로 분리 연동하고, 교사만 4자리 PIN으로 단원을 선택·확정·잠금할 수 있는 관리자 패널 추가 (기존 요리·상식 퀴즈도 선택 옵션으로 유지)
- **추가/변경 파일**:
  - `data/quizzes/social_5_2_unit1.json`, `social_5_2_unit2.json`, `social_5_2_unit3.json`: 단원별 15문항씩 총 45문항 분리 저장 (`{ id, category, question, choices, answerIndex, explanation }` 형식 유지).
  - `quiz.js`: `BUILTIN_UNIT_MANIFEST`, `SOCIAL_UNIT_IDS`, `initQuizUnits()`(브라우저 `fetch` / Node `fs/promises` 겸용), `parseImportedUnitJson()`(단일 단원·통합 팩·스튜디오 세트·배열 지원), `getAllQuizUnits()`(기존 10문항 샘플 `기존 퀴즈(요리·상식)` 유지), `getQuizSetForUnits()`, `formatActiveUnitsBadge()`, `loadActiveUnitIds()`/`saveActiveUnitIds()`, 관리자 4자리 PIN 헬퍼(`getAdminPin`, `saveAdminPin`, `verifyAdminPin`, 기본값 `1234`), `sanitizeQuestion` 카테고리 길이 상한 30자로 확대.
  - `store.js`: `state.activeUnitIds` 추가, `SET_ACTIVE_UNITS` 액션(`localStorage` 저장 및 `usedQuizIds` 초기화), `createCloudStore`의 `meta.activeUnitIds` 저장 및 학생 기기 동기화.
  - `classroom.js`: 방 생성 퀴즈 드롭다운에 `현재 확정 단원`, `5-2 사회 1~3단원 전체(혼합)`, 개별 단원 옵션 연결 및 `activeUnitIds` 전달.
  - `admin.js`: `#adminPinModal`(숫자 키패드 + 키보드 입력, 닫힘/확정 시 즉시 재잠금)과 `#adminPanelModal`(빠른 선택 `1단원`/`2단원`/`3단원`/`1~3단원 전체(혼합)`, 복수 단원 체크리스트, 새 단원 JSON 추가/삭제, 문제 스튜디오 열기, PIN 변경, 확정 및 저장).
  - `index.html`, `style.css`, `game.js`, `version.json` (`4.1.0`): 학생 화면의 단원 배지를 읽기 전용(`🔒 출제 단원: ...`)으로 잠그고, 모든 PIN 키패드(`54px`)·단원 프리셋(`48px`)·체크 버튼(`48px`)·관리자 버튼(`48px`)을 S6 Lite 터치 기준 ≥48px로 구현.
  - **초기화 버그 수정 (`game.js`)**: `createQuizStudio`가 초기화 중 동기 호출하는 `onLibraryChange`에서 `admin` TDZ `ReferenceError`가 발생하던 문제를 `let admin = null;` 선선언 및 `admin?.refresh()` 가드로 해결.
  - **추가 버그·엣지 케이스 점검 및 수정**:
    - `quiz.js`: `initQuizUnits()`를 `Promise.all` 병렬 로딩으로 개선하고, 삭제된 단원/스튜디오 세트 ID가 남지 않도록 `pruneMissingUnitIds()` 추가.
    - `admin.js`: 패널 열기 및 커스텀 단원 삭제 시 활성 ID를 즉시 정리(`pruneMissingUnitIds`), PIN 변경 입력칸 숫자 필터링 및 `Enter` 저장 지원.
    - `store.js`: `cloudStore`의 `roomQuizTitle`/`roomQuizCount`를 학생 기기 배지에 동기화하고, 라운드 재시작(`startRoomGame`) 시 학생별 `stats` 초기화(CSV 일관성 확보).
    - `classroom.js`: 모달 열기 시 `initQuizUnits()` 완료 후 드롭다운 자동 갱신, 방 퇴장 시 `autoEndStartAt` 초기화.
    - `game.js` / `index.html`: 불필요한 구 스튜디오 버튼 참조 제거, 학급방 진행 중 로컬 관리자 버튼 안내 가드, `#quiz=z1.` 공유 링크 자동 활성화(`SET_ACTIVE_UNITS`), `<meta name="description">` 최신화.
- **검증 결과**:
  - `node --check`: 전체 JS 모듈 11개 통과.
  - Node ESM 테스트: `STEP5_ALL_CHECKS_PASSED` + `AUDIT_FIX_ALL_CHECKS_PASSED { units: ['social_5_2_unit1', 'social_5_2_unit2', 'social_5_2_unit3'], tokenLen: 2061, roomQuizTitle: '선생님 깜짝 퀴즈', roomQuizCount: 4, resetStats: { ...0 } }`.
  - 브라우저 검증(`1000×600`, `http://localhost:8769/?cachebust=1` & `http://localhost:8770/`, 콘솔 오류 **0건**): 타이틀 읽기 전용 `1~3단원 전체(혼합) (45문항)` 확인 → 학급방 드롭다운 6개 옵션 확인 → PIN 키패드 `54px`·오답 `9999` 차단·`1234` 해제·숫자 입력 필터(`aaaa12`→2자리)·관리자 내 스튜디오(10문항) 실행 → `1단원` 확정·재잠금 및 `Q` 퀴즈(`1단원 · 고조선`) 정상 출제.

---

## 4단계 완료 요약 (`feat/step-4`)

- **브랜치**: `feat/step-4` (`main` `c4aaedb`에서 분기, `feat/step-3` 병합 포함)
- **목표**: `store.js`의 **`cloudStore`(Firebase Realtime Database)** 어댑터 확장, **모둠 협동 학급방**(교사 생성·6자리 코드·QR 코드·대기실·동시 시작), **트랜잭션 기반 동시성 제어**, **네트워크 끊김/재연결 배너**, **교사 실시간 모니터 및 학생별 정답률·참여도 CSV 다운로드** 완성

### 1) 최종 전체 파일 구조 (1~4단계)

```text
cooking-quiz-studio/
├── index.html                  # 진입 HTML(version.json 자동 캐시 갱신, 이중 캔버스 3D/2D, 퀴즈·스튜디오·학급방·QR·교사 모니터 마크업)
├── style.css                   # 따뜻한 주방 디자인 토큰, S6 Lite 가로 1000×600 반응형 HUD·모달·QR·교사 모니터 스타일
├── game.js                     # 입력·오디오·루프·FPS 측정·3D/2D 폴백, localStore ↔ cloudStore 동적 교체(attachStore), ?room= 자동 입력
├── kitchen.js                  # 단일 LAYOUT(14×9) & gridToWorld 공용 좌표, 재료·조리 규칙·메뉴 6종
├── quiz.js                     # 범용 퀴즈 10문항 기본 샘플, localStorage CRUD, 안전 이미지 리사이즈, JSON/압축 URL(#quiz=z1.) 공유
├── studio.js                   # 문제 스튜디오(#studioModal) 편집기 컨트롤러
├── store.js                    # localStore(1인) + cloudStore(Firebase RTDB/in-memory 데모)·원자적 트랜잭션·CSV 내보내기(buildClassroomCsv)
├── classroom.js                # 학급방 모달, 오프라인 SVG QR 모달, 동기화 카운트다운, 네트워크 배너, 교사 실시간 모니터·자동 라운드 종료
├── firebase-config.js          # [4단계 신규] Firebase 설정 분리(빈 값 유지 시 1인 모드·에디터 100% 독립 동작)
├── FIREBASE_SETUP.md           # [4단계 신규] 초보자용 Firebase Spark 무료 프로젝트·RTDB·익명 로그인·보안 규칙 설정 가이드
├── render2d.js                 # 2D Canvas 렌더러(멀티플레이 닉네임 배지·폴백 지원)
├── render3d.js                 # Three.js 고정 쿼터뷰 3D 렌더러(정적 병합·객체 풀링·Blob Shadow·저사양 프리셋·셰프 컬러/이름 태그)
├── version.json                # 배포 버전 매니페스트 (4.0.0, step: 4)
├── vendor/
│   ├── qrcode.js               # [4단계 신규] qrcode-generator v1.4.4 자체 호스팅 ESM (오프라인 SVG QR 생성)
│   └── three/
│       ├── three.module.min.js # 고정 버전 Three.js v0.170.0 (MIT, 자체 호스팅 ESM)
│       ├── BufferGeometryUtils.js # 상대 경로 패치된 mergeGeometries 유틸리티
│       └── LICENSE
├── DEVLOG.md                   # 1~4단계 완료 기록, 검증 결과, 배포 및 테스트 체크리스트
└── README.md
```

### 2) 4단계 핵심 구현

- **Firebase 분리 및 독립 안전 설계 (`firebase-config.js`, `store.js`, `FIREBASE_SETUP.md`)**:
  - `FIREBASE_CONFIG`가 비어 있으면 `isFirebaseConfigured()`가 `false`를 반환하고, Firebase ESM SDK(`gstatic.com/firebasejs/10.14.1`)를 아예 동적 import 하지 않아 1인 모드와 문제 스튜디오가 네트워크 오류 없이 100% 독립 동작합니다.
  - Firebase 미설정 상태에서도 교사가 UI 흐름을 체험할 수 있도록 `createMemoryRtdbBackend()` 기반 **로컬 데모 미리보기** 버튼을 제공합니다.
  - `FIREBASE_SETUP.md`에 Spark 무료 프로젝트 생성, `asia-southeast1` Realtime Database, 익명 로그인(Anonymous Auth), GitHub Pages 승인된 도메인 등록, 실제 DB 경로(`rooms/$roomCode`)와 일치하는 보안 규칙 JSON을 초보자 기준으로 정리했습니다.
- **학급방 생성·입장·동기화 시작 (`classroom.js`, `store.js`, `vendor/qrcode.js`)**:
  - 교사가 모둠 수(1~6개), 모둠당 인원(2~5명), 제한 시간(2~5분), 퀴즈 세트, 출제 시점, 난이도 프리셋을 고르면 6자리 방 코드와 **오프라인 `<svg>` QR 코드 크게 보기 모달(`#qrModal`)**을 생성합니다.
  - QR 스캔/링크(`?room=XXXXXX` 또는 `#room=XXXXXX`) 접속 시 학생 입장 탭과 6자리 코드가 자동 입력됩니다.
  - 학생은 대기실에서 모든 모둠 현황을 확인하며 빈 모둠으로 이동(`switchGroup`)할 수 있고, 게임이 이미 시작되었거나 종료된 방은 입장을 깔끔하게 안내 차단합니다(`lobby` 전용).
  - 교사가 `전체 게임 시작`을 누르면 `startAt`/`endAt` 서버 오프셋 기준 시각을 기록해 모든 기기가 같은 카운트다운 후 동시에 시작하고, 학생 `state.timeLeft`도 방 제한 시간으로 즉시 동기화됩니다.
- **실시간 모둠 협동 & 원자적 트랜잭션 (`store.js`, `render2d.js`, `render3d.js`)**:
  - `applyGroupInteraction`, `commitGroupOrder`, `commitGroupServeWithQuiz`, `handleHoldWorkPulse`, `runLeaderMaintenance`를 `runTransaction`으로 처리해 중복 집기·접시 증발·덮어쓰기를 방지합니다.
  - 트랜잭션 콜백이 `res.committed === true`일 때만 `pendingStatsPatch`와 반환 주문을 반영하도록 안전 가드를 적용했습니다.
  - 플레이어 위치 동기화는 약 80ms 간격으로 쓰로틀링하여 `heldItem` 필드를 절대 덮어쓰지 않고, 2D/3D 렌더러는 `state.localPlayerId` 기준으로 내 셰프를 추적하며 2인 이상일 때만 닉네임 배지와 앞치마 컬러를 표시합니다.
  - 네트워크 끊김·복구(`.info/connected`)를 감지해 상단 배너(`#network-banner`)로 안내하고 자동 재연결합니다.
- **교사 실시간 모니터 & CSV 다운로드 (`classroom.js`, `store.js`)**:
  - 모둠별 순위·점수·완성 요리 수·콤보·남은 주문 수·남은 시간을 실시간 표시하며, 타이머 만료 시 교사 모니터가 `cloud.endRoomGame()`을 자동 호출해 라운드를 깔끔하게 종료합니다.
  - **학생별 결과 CSV 다운로드**는 UTF-8 BOM(`\uFEFF`)을 포함해 Excel 한글 깨짐 없이 방 코드·모둠·닉네임·퀴즈 시도/정답/첫 시도/정답률(%)·참여 액션·서빙/설거지 기여를 내려받습니다(쉼표·따옴표 이스케이프 적용).

### 3) 4단계 검증 결과

- **구문 검사 (`node --check`)**:
  - `firebase-config.js kitchen.js quiz.js store.js render2d.js render3d.js studio.js classroom.js game.js vendor/qrcode.js` 전체 통과 (exit 0).
- **자동화 Node ESM 회귀 및 동시성 테스트**:
  - `STEP4_ALL_CHECKS_PASSED { roomCode: 'N94JWD', csvLines: 4, tokenLen: 2061, localScore: 238, cloudG1Score: 125, boostRatio: 1.35, svgLen: 15204, connEvents: 3 }`
  - 확인 항목:
    - 기본 `isFirebaseConfigured() === false`, `version.json` `4.0.0` (step `4`), 오프라인 QR `<svg>` 생성(`15204` bytes)
    - 1~3단계 회귀: 샘플 10문항 JSON 내보내기/불러오기, `#quiz=z1.` 압축 공유(`2061`자), 난이도 프리셋/슬라이더, `renderMode`/`renderQuality`, 오답 재도전 및 첫 시도 +50점·`1.35x` 스피드 버프, 굽기·탐·러시타임·서빙·설거지, 접시 총량 4개 불변
    - 4단계 `cloudStore`(공유 인메모리 RTDB 백엔드, 교사 1 + 학생 3): 방 생성, 정원 초과 차단(`maxPerGroup`), 대기실 3개 모둠 노출 및 `switchGroup('g3')`, 동시 시작(`endAt - startAt === 180000`) 및 진행 중 방 입장 차단
    - **동시성 트랜잭션 테스트**: 공유 조리대 토마토 1개·마지막 접시 1개를 두 학생이 동시 `INTERACT_PRESS` → **정확히 1명만 획득** 및 조리대 비움 검증
    - 퀴즈 오답·정답 통계(`members/{uid}/stats`), 서빙 후 교사 모니터 반영, 끊김/재연결 이벤트, CSV UTF-8 BOM 및 쉼표·따옴표 이스케이프(`50.0%` 정답률)
- **브라우저 검증 (`1000×600` 태블릿 가로 뷰포트)**:
  - `http://localhost:8768/` 초기 로드 HTTP 200, 앱 콘솔 오류 **0건**(`firebase-config.js` 빈 값 상태에서 오류 없음; 브라우저 검증 도구 한계로 네트워크 목록 직접 캡처는 미지원).
  - 1~3단계 회귀: `1인 영업 시작` → `#game-canvas-3d` 정상 표시, 설정창 `3D / 2D` 토글 및 FPS 모니터 표시(헤드리스 CPU 소프트웨어 WebGL 기준 7~8 FPS), `Q` → `#questionOverlay` 2×2(`388×70px`) 정상 응답·종료, `#studioModal` 10문항 확인.
  - 4단계 학급방 데모 흐름: `Firebase 미설정 (로컬 1인 정상 동작)` 배지 및 `<code>firebase-config.js</code>` 안내 정상 렌더링, 대기실 6자리 방 코드(`WMVXT8`) 및 4개 모둠 카드, `#qrModal` `248×248` 선명한 `<svg>` QR + `W M V X T 8` 표시(클리핑 없음), `#teacherMonitorOverlay`(`Q2B4M9`, `02:51`) 헤더 버튼·4개 모둠 카드·학생 통계 표 겹침/잘림 없음(스크린샷 육안 확인).
  - `http://localhost:8768/?room=K7M4P9` 접속 시 학생 입장 탭 활성화 및 방 코드 `K7M4P9` 자동 입력 확인.

---

## GitHub Pages 배포 및 다중 기기 Firebase 테스트 체크리스트

1. **GitHub Pages 배포**:
   - 로컬 `feat/step-4`(및 `main`에 병합된 2·3·4단계)를 검토 후 GitHub 원격 저장소에 푸시합니다.
   - GitHub 저장소 **Settings → Pages**에서 `Deploy from a branch` (`main` / `/ (root)`)가 활성화되어 있는지 확인합니다.
   - 배포 후 `version.json`이 `4.0.0`으로 응답하며 태블릿에서 한 번 자동 캐시 갱신되는지 확인합니다.
2. **Firebase 실연결 (학급방 사용 시)**:
   - `FIREBASE_SETUP.md` 순서대로 Spark 프로젝트 → Anonymous Auth → 승인된 도메인(`<아이디>.github.io`) → Realtime Database(`asia-southeast1`) → 보안 규칙 게시 → `firebase-config.js` 입력 후 재배포합니다.
3. **실기기 수업 전 리허설**:
   - 교사 PC에서 `학급방 (모둠 협동)` → `학급방 만들기` → `QR 코드 크게 보기`로 띄웁니다.
   - 갤럭시 탭 S6 Lite 2~3대에서 QR 스캔 → 같은 모둠 입장 → 대기실 명단 동기화 확인 → 교사 `전체 게임 시작` → 3-2-1 동시 시작 및 60fps 체감 확인.
   - 동일 조리대 재료 동시 집기·서빙·퀴즈·Wi-Fi 일시 차단/복구(상단 배너) 테스트 후 `학생별 결과 CSV 다운로드`를 Excel에서 열어 한글·정답률·참여도를 확인합니다.

---

## 이전 단계 완료 기록 (요약)

- **1단계 (`feat/step-1` → `main` `86f6de2`)**: 14×9 `LAYOUT` 기반 요리·서빙·설거지 루프, 메뉴 6종, 3분 타이머 + 마지막 45초 러시타임(×1.5), 갤럭시 탭 S6 Lite 터치/S펜 자동 감지·좌측 플로팅 조이스틱·우하단 2버튼·PC 키보드 동시 지원.
- **2단계 (`feat/step-2` → 로컬 `main` `10376af`)**: 기본 샘플 10문항, `#studioModal` 문제 스튜디오(`localStorage` 자동 저장, 안전 이미지 검증/리사이즈), JSON 내보내기/불러오기, `#quiz=z1.` 압축 URL 공유, 퀴즈 출제 시점(`주문 받기`/`서빙 제출`/`둘 다`), 오답 재도전 및 첫 시도 +50점·7초 속도 버프(×1.35), 양손 엄지 2×2 배치, 난이도 프리셋 및 슬라이더 3종.
- **3단계 (`feat/step-3` → 로컬 `main` `c4aaedb`)**: 로컬 `three@0.170.0` 기반 고정 쿼터뷰 3D 렌더러(`render3d.js`), S6 Lite 저사양 프리셋·정적 `mergeGeometries`·객체 풀링·Blob Shadow, `3D/2D` 전환 및 `webglcontextlost` 자동 폴백, `version.json` 캐시 자동 갱신, FPS·모드 표시.
