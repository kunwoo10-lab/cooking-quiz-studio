# DEVLOG — Cooking Quiz Studio (쿠킹 퀴즈 스튜디오)

## 3단계 완료 요약 (`feat/step-3`)

- **브랜치**: `feat/step-3` (`main` `10376af`에서 분기, `feat/step-2` 병합 포함)
- **목표**: `LAYOUT` 공용 좌표 기반 **Three.js 고정 쿼터뷰 3D 렌더러(`render3d.js`)** 도입, **갤럭시 탭 S6 Lite(4GB RAM, 60Hz) 최적화**, `3D ↔ 2D` 전환 및 자동 폴백, `version.json` 캐시 자동 갱신

### 1) 업데이트된 파일 구조

```text
cooking-quiz-studio/
├── vendor/three/
│   ├── three.module.min.js       # [신규] 고정 버전 Three.js v0.170.0 (MIT, 자체 호스팅 ESM, 676KB)
│   ├── BufferGeometryUtils.js    # [신규] 상대 경로 패치된 mergeGeometries 유틸리티 (32KB)
│   └── LICENSE                   # [신규] Three.js MIT 라이선스
├── version.json                  # [신규] 배포 버전 매니페스트 (3.0.0)
├── render3d.js                   # [신규] 고정 쿼터뷰 3D 렌더러(정적 병합·동적 풀링·Blob Shadow·저사양 프리셋)
├── render2d.js                   # 2D Canvas 렌더러(폴백 및 2D 보기 전환 유지)
├── store.js                      # renderMode('3d'|'2d'), renderQuality('auto'|'low'|'high') 설정 추가
├── index.html                    # version.json 캐시 갱신 스크립트, 이중 캔버스(#game-canvas-3d / #game-canvas), #fx-layer, FPS·모드 표시
├── style.css                     # .stage-canvas, #fx-layer 투영 팝업/배지, #perf-status-bar 스타일
├── game.js                       # 3D/2D 핫스왑, webglcontextlost 자동 2D 폴백, 실시간 FPS(0.5초 주기) 측정
├── kitchen.js                    # 단일 LAYOUT(14×9) & gridToWorld 공용 좌표(변경 없음)
├── quiz.js                       # 범용 퀴즈 10문항 샘플·localStorage·JSON·압축 URL 공유(회귀 없음)
├── studio.js                     # 문제 스튜디오 모달(회귀 없음)
├── DEVLOG.md                     # 1·2·3단계 완료 기록 및 4단계(Firebase 모둠 협동 학급방) 준비 사항
└── README.md
```

### 2) 핵심 구현 및 최적화

- **로컬 Three.js ESM 번들 (`./vendor/three/`)**:
  - `three@0.170.0` (MIT) 단일 파일과 `BufferGeometryUtils.js`(`from './three.module.min.js'`)를 저장소 내부에 포함하여 GitHub Pages에서 별도 빌드·외부 CDN 의존성 없이 동작합니다.
- **S6 Lite 60fps 방어 설계 (`render3d.js`)**:
  - `isLowSpecDevice()`(`pointer: coarse`, Android/모바일/SM-P61 UA, `deviceMemory <= 4`) 감지 시 **처음부터 저사양 프리셋(`antialias: false`, `shadowMap.enabled = false`, `pixelRatio ≤ 1.0`, 추가 `PointLight` 비활성)**으로 시작하여 초반 프레임 드랍과 셰이더 재컴파일 멈춤을 방지합니다.
  - 정적 요소(주방 외곽 바닥, 14×9 체커 바닥, 벽, 조리대, 재료 상자, 도마/믹서/화덕/서빙 어닝/반납대/싱크대 수조·수도꼭지/접시 선반/쓰레기통)를 모두 `mergeGeometries`로 **단일 정적 메시**로 병합(버텍스 컬러 `MeshLambertMaterial`).
  - 접시·재료·음식·셰프·진행 바·파티클(48개)·투영 팝업(10개)·배지(8개)의 `Geometry`/`Material`/DOM 노드를 초기 1회 생성 후 `.visible`/`.scale`/`.transform`만 갱신하는 풀링 구조로 GC 끊김을 억제했습니다.
  - 실시간 그림자 대신 셰프 발밑 원형 가짜 그림자(**Blob Shadow**, `CircleGeometry`)와 스피드 업 펄스 링(`RingGeometry`)을 사용합니다.
- **`3D ↔ 2D` 전환 및 자동 안전망 (`game.js`, `index.html`)**:
  - 설정창에서 `3D / 2D` 보기 전환 및 `3D 품질(자동 / 저사양 / 고화질)`을 즉시 전환할 수 있으며, 게임 진행 상태(타이머·주문·점수)가 그대로 유지됩니다.
  - WebGL 초기화 실패 또는 런타임 `webglcontextlost` 이벤트 발생 시 자동으로 `2D (WebGL 폴백)` 모드로 전환하고 안내 토스트를 표시합니다.
- **배포 캐시 자동 갱신 & 성능 모니터**:
  - `index.html` `<head>`의 경량 스크립트가 `./version.json?t=...`를 `no-store`로 조회해 버전 변경 시 `sessionStorage` 1회 가드와 함께 `?v=<version>`으로 자동 새로고침합니다(오프라인 시 무음 무시).
  - 설정창 상단 `#perf-status-bar`에서 실시간 **`FPS` 및 현재 렌더 모드(`3D (저사양)` / `3D (고화질)` / `2D (Canvas)` / `2D (WebGL 폴백)`)**를 표시합니다.

### 3) 3단계 검증 결과

- **구문 및 Node ESM 회귀 검증**:
  - `node --check kitchen.js quiz.js store.js render2d.js render3d.js studio.js game.js` 통과.
  - `STEP3_LOGIC_AND_REGRESSION_OK { version: '3.0.0', score: 225, plates: 4, tokenLen: 2061 }`: `version.json`, 로컬 `three@0.170.0`·`mergeGeometries` 로딩, `renderMode`/`renderQuality` 설정, 1·2단계 전체 루프(퀴즈 재도전/첫 시도 스피드 버프, `serve` 퀴즈 서빙, 반납→싱크대 설거지, 접시 총량 4개 보존, 러시타임, 게임 오버, JSON/URL 공유) 통과.
- **브라우저 검증 (`1000×600` 태블릿 가로 뷰포트)**:
  - 초기 로드 HTTP 200, 콘솔 오류 **0건**, `version.json` 무한 새로고침 없음.
  - `#game-canvas-3d` 쿼터뷰 주방 전체 프레이밍(상단 재료 상자 5종, 좌측 도마/믹서/쓰레기통, 우측 화덕/서빙 벨/반납대/싱크대/접시 선반, 하단 조리대) 정상 확인.
  - 설정창 성능 모니터: `3D (고화질)` → `3D (저사양)` → `2D (Canvas)` → `3D (저사양)` 전환 시 타이머·주문 카드 보존 및 캔버스 가시성/품질 버튼 비활성화 연동 확인. (※ 헤드리스 리눅스 환경의 CPU 소프트웨어 WebGL에서는 8~19 FPS로 표시되며, 실제 갤럭시 탭 S6 Lite Mali-G72 GPU 실기기에서 60fps 검증 예정.)
  - `#questionOverlay`(2×2, `388×70px`) 및 `#studioModal`(샘플 10문항) 회귀 없음 확인.

---

## 4단계 (Firebase 모둠 협동 학급방) 준비 사항

1. **`firebaseStore` 어댑터 구현 (`store.js` 인터페이스 준수)**
   - 기존 `getState()`, `subscribe()`, `onEvent()`, `dispatch(action)`, `tick(dt)`, `getMeta()` 계약에 맞춰 `localStore`를 교체할 수 있도록 `getActiveStore()` / `setActiveStore()` 훅 활용.
   - `players` 맵에 학생별 `uid`, 닉네임, 앞치마 색상(`color`), `heldItem`, 위치(`x, y, facingX, facingY`)를 동기화.
2. **학급방 로비 & 모둠 코드(`roomCode`)**
   - 교사가 4~6자리 입장 코드와 문제 세트를 지정해 방을 생성하고, 학생들은 코드 입력만으로 최대 2~4인 모둠에 참여.
   - 모둠별 공동 점수, 퀴즈 정답률, 실시간 협동 콤보 대시보드 설계.
3. **권한 분리 & 충돌 방지**
   - 호스트(또는 선출된 리더 클라이언트)가 `tick(dt)` 시뮬레이션(주문·화덕·반납대·접시 총량 4개 보존)을 실행하고, 게스트는 `SET_PLAYER_INPUT` / `INTERACT_PRESS` / `INTERACT_HOLD` 액션만 전송.
   - 동일 조리대·접시 선반·싱크대 동시 상호작용 시 트랜잭션/시퀀스 검증으로 접시 복제·증발 방지.
4. **교사 전용 공유 & 보안 규칙**
   - Firebase Anonymous Auth + 방 단위 Firestore/RTDB 보안 규칙, 커스텀 퀴즈 세트를 방 생성 시 스냅샷으로 고정 배포하여 수업 중 일관된 문제 제공.

---

## 1·2단계 완료 기록 (요약)

- **1단계 (`feat/step-1` → `main` `86f6de2`)**: 14×9 `LAYOUT` 기반 요리·서빙·설거지 루프, 메뉴 6종, 3분 타이머 + 마지막 45초 러시타임(×1.5), 갤럭시 탭 S6 Lite 터치/S펜 자동 감지·좌측 플로팅 조이스틱·우하단 2버튼(`주문 받기`·`사용하기`)·상단 유틸(`설정`·`나가기`), PC 키보드 동시 지원.
- **2단계 (`feat/step-2` → `main` `10376af`)**: 기본 샘플 10문항, `#studioModal` 문제 스튜디오(`localStorage` 자동 저장, 안전 이미지 검증/리사이즈), JSON 내보내기/불러오기, `#quiz=z1...` 압축 URL 공유, 퀴즈 출제 시점(`주문 받기`/`서빙 제출`/`둘 다`), 오답 재도전 및 첫 시도 +50점·7초 속도 버프(×1.35), `#questionOverlay` 양손 엄지 2×2 배치, 난이도 프리셋(`편안함`/`기본`/`도전`) 및 슬라이더 3종.
