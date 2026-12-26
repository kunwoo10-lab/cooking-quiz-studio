# FIREBASE_SETUP.md — 분노의 키친 Firebase 설정 가이드

이 문서는 **분노의 키친(4단계 모둠 협동 학급방)**를 여러 태블릿(갤럭시 탭 S6 Lite 등)과 교사 PC에서 실시간으로 연결하기 위한 **무료(Spark) 요금제** 기준 초보자 가이드입니다.

> **중요:** `firebase-config.js`를 비워 두어도 **1인 체험 모드·퀴즈·문제 스튜디오(에디터)·3D/2D 전환**은 Firebase 통신 없이 100% 정상 동작합니다. 실제 수업에서 **모둠 협동 학급방**을 열 때만 아래 설정을 진행하세요.

---

## 1. Firebase 프로젝트 만들기 (무료 Spark 플랜)

1. [Firebase 콘솔](https://console.firebase.google.com/)에 Google 계정으로 로그인합니다.
2. **프로젝트 추가(Create a project)**를 클릭합니다.
3. 프로젝트 이름(예: `cooking-quiz-studio`)을 입력합니다.
4. **Google 애널리틱스**는 수업용으로 필수가 아니므로 **끄고(비활성화)** **프로젝트 만들기**를 클릭합니다.
5. 무료 **Spark 요금제**로 생성되었는지 좌측 하단 요금제 배지에서 확인합니다.

---

## 2. 익명 로그인(Anonymous Auth) 활성화

학생들이 복잡한 회원가입 없이 닉네임과 6자리 방 코드만으로 안전하게 입장하도록 익명 인증을 켭니다.

1. 왼쪽 메뉴 → **빌드(Build) → Authentication** 클릭 → **시작하기**.
2. **Sign-in method(로그인 방법)** 탭으로 이동합니다.
3. **익명(Anonymous)** 항목을 클릭하고 **사용 설정** 스위치를 켠 뒤 **저장**합니다.

---

## 3. GitHub Pages 도메인 허용 등록 (중요!)

GitHub Pages에 배포한 주소에서 익명 로그인과 DB 접속을 허용해야 합니다.

1. **Authentication → Settings(설정) → 승인된 도메인(Authorized domains)** 탭으로 이동합니다.
2. **도메인 추가(Add domain)**를 클릭하고 아래 도메인을 추가합니다.
   - 본인 GitHub Pages 도메인: 예) `kunwoo10-lab.github.io` (`https://` 제외, 경로 제외)
   - 로컬 테스트가 필요하면 `localhost`와 `127.0.0.1`은 보통 기본 포함되어 있는지 확인하세요.

---

## 4. Realtime Database 생성

1. 왼쪽 메뉴 → **빌드(Build) → Realtime Database** 클릭 → **데이터베이스 만들기**.
2. 위치(Region)는 한국에서 지연 시간이 짧은 **`asia-southeast1` (싱가포르)** 선택을 권장합니다.
3. 시작 모드는 일단 **잠금 모드(Locked mode)**로 생성한 뒤, 바로 아래 5번 보안 규칙을 덮어씁니다.

---

## 5. 보안 규칙(Security Rules) 붙여 넣기

**Realtime Database → 규칙(Rules)** 탭의 기존 내용을 모두 지우고 아래 JSON을 그대로 붙여 넣은 뒤 **게시(Publish)**를 클릭합니다.

```json
{
  "rules": {
    "rooms": {
      "$roomCode": {
        ".read": "auth != null",
        ".write": "auth != null && (!data.exists() || data.child('meta/hostUid').val() === auth.uid || data.child('meta/status').val() === 'lobby')",
        "meta": {
          ".validate": "!data.exists() ? newData.child('hostUid').val() === auth.uid : (auth.uid === data.child('hostUid').val() || data.child('status').val() === 'lobby')"
        },
        "members": {
          "$uid": {
            ".write": "auth != null && (auth.uid === $uid || root.child('rooms/' + $roomCode + '/meta/hostUid').val() === auth.uid)"
          }
        },
        "groups": {
          "$groupId": {
            ".write": "auth != null && (root.child('rooms/' + $roomCode + '/meta/hostUid').val() === auth.uid || root.child('rooms/' + $roomCode + '/meta/status').val() === 'lobby' || root.child('rooms/' + $roomCode + '/members/' + auth.uid + '/groupId').val() === $groupId)"
          }
        },
        "pos": {
          "$groupId": {
            "$uid": {
              ".write": "auth != null && (auth.uid === $uid || root.child('rooms/' + $roomCode + '/meta/hostUid').val() === auth.uid)"
            }
          }
        }
      }
    },
    "rankings": {
      ".read": "auth != null",
      ".write": "auth != null",
      ".indexOn": ["unitKey", "score"],
      "$entryId": {
        ".validate": "!newData.exists() || (newData.hasChildren(['teamName', 'score', 'dishes', 'quizCorrect', 'quizTotal', 'unitKey', 'unitLabel', 'mode', 'createdAt']) && newData.child('teamName').isString() && newData.child('teamName').val().length > 0 && newData.child('teamName').val().length <= 20 && (!newData.child('members').exists() || (newData.child('members').isString() && newData.child('members').val().length <= 40)) && newData.child('score').isNumber() && newData.child('score').val() >= 0 && newData.child('score').val() <= 1000000 && newData.child('dishes').isNumber() && newData.child('dishes').val() >= 0 && newData.child('dishes').val() <= 9999 && newData.child('quizCorrect').isNumber() && newData.child('quizCorrect').val() >= 0 && newData.child('quizCorrect').val() <= 9999 && newData.child('quizTotal').isNumber() && newData.child('quizTotal').val() >= newData.child('quizCorrect').val() && newData.child('quizTotal').val() <= 9999 && (newData.child('unitKey').val() === 'unit1' || newData.child('unitKey').val() === 'unit2' || newData.child('unitKey').val() === 'unit3' || newData.child('unitKey').val() === 'mixed') && newData.child('unitLabel').isString() && newData.child('unitLabel').val().length > 0 && newData.child('unitLabel').val().length <= 40 && (newData.child('mode').val() === 'coop' || newData.child('mode').val() === 'solo') && newData.child('createdAt').isNumber() && newData.child('createdAt').val() > 0)"
      }
    }
  }
}
```

### 이 규칙이 하는 일
- 로그인하지 않은 외부 접근(`auth == null`)은 모든 읽기/쓰기를 차단합니다.
- 대기실(`lobby`)에서는 학생들이 6자리 방 코드 조회, 모둠 입장·이동 트랜잭션을 안전하게 수행할 수 있습니다.
- 교사가 **전체 게임 시작**을 누르면(`status === 'playing'`), 방 설정(`meta`)과 문제 세트(`quizSet`)는 교사(`hostUid`)만 바꿀 수 있고, 학생은 **자신의 참여 기록(`members/$uid`), 속한 모둠 주방(`groups/$groupId`), 실시간 캐릭터 이동 좌표 독립 경로(`pos/$groupId/$uid`)**만 동기화할 수 있습니다.
- **명예의 전당(`rankings`)**은 익명 로그인(`auth != null`)을 거친 기기에서 필수 필드·글자 수(`teamName <= 20`)·유효한 `unitKey`/`mode`를 검증해 저장·조회할 수 있으며, UI에서는 관리자(교사) PIN 인증이 해제된 상태에서만 개별 삭제·전체 초기화 버튼이 표시됩니다.

> **참고 (방 데이터 정리):** 수업이 끝난 오래된 방은 Firebase 콘솔 → Realtime Database → `rooms` 아래에서 직접 삭제하면 무료 저장 공간을 쾌적하게 유지할 수 있습니다.

---

## 6. 웹 앱 등록 및 `firebase-config.js` 입력

1. Firebase 콘솔 좌측 상단 톱니바퀴(⚙) → **프로젝트 설정(Project settings)**.
2. 아래 **내 앱(Your apps)**에서 웹 아이콘 **`</>`**을 클릭합니다.
3. 앱 닉네임(예: `cooking-quiz-web`) 입력 → **앱 등록** (Firebase Hosting 체크 해제).
4. 화면에 표시되는 `firebaseConfig` 객체의 값을 복사해 저장소의 [`firebase-config.js`](./firebase-config.js) 파일에 그대로 채워 넣습니다.

```js
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSy...',
  authDomain: 'your-project.firebaseapp.com',
  databaseURL: 'https://your-project-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'your-project',
  storageBucket: 'your-project.firebasestorage.app',
  messagingSenderId: '123456789012',
  appId: '1:123456789012:web:abcdef123456',
};
```

> **주의:** `databaseURL`을 반드시 포함해야 합니다! `apiKey`, `authDomain`, `databaseURL`, `projectId`, `appId` 5개가 모두 채워져야 `isFirebaseConfigured()`가 `true`로 인식합니다.

5. 변경 사항을 커밋·푸시해 GitHub Pages에 반영합니다. (클라이언트용 Firebase 웹 설정값은 보안 규칙으로 보호하는 공개 식별자이며, GitHub Pages 저장소에 포함해도 동작하도록 설계되었습니다.)

---

## 7. 무료(Spark) 플랜 학급 수용 규모 안내

- **동시 접속(Simultaneous connections):** 최대 **100명** (한 학급 25~35명 + 교사 1명 기준 2~3개 학급 동시 운영 가능)
- **데이터 전송량:** 월 **10GB** (플레이어 이동 좌표는 저주기로 쓰로틀 전송하므로 1교시 수업당 수 MB 수준으로 매우 여유롭습니다)
- **저장 용량:** **1GB**

---

## 8. 자주 발생하는 문제 해결

| 증상 | 확인 사항 |
| --- | --- |
| 학급방 모달에 **`Firebase 미설정`** 배지가 계속 뜸 | `firebase-config.js`의 `apiKey`, `authDomain`, `databaseURL`, `projectId`, `appId` 5개가 모두 빈 문자열이 아닌지, 그리고 `version.json` 또는 강력 새로고침으로 최신 파일이 반영됐는지 확인하세요. |
| 방 만들기 클릭 시 `auth/operation-not-allowed` 오류 | **Authentication → Sign-in method → 익명(Anonymous)** 스위치가 켜져 있는지 확인하세요. |
| GitHub Pages에서 `auth/unauthorized-domain` 오류 | **Authentication → Settings → 승인된 도메인**에 `본인아이디.github.io`를 추가하세요. |
| `PERMISSION_DENIED` 오류 | 5번의 보안 규칙 JSON을 빠짐없이 붙여 넣고 **게시(Publish)** 버튼을 눌렀는지, 그리고 `rooms` 노드 구조가 맞는지 확인하세요. |
| 태블릿에서 접속이 잠깐 끊김 | 화면 상단에 빨간 배너(`네트워크 연결이 끊겼어요. 자동으로 재연결 중입니다...`)가 뜨며, Wi-Fi가 복구되면 초록 배너와 함께 자동 동기화됩니다. |
| **학생별 결과 CSV**에서 한글이 깨짐 | UTF-8 BOM(`\uFEFF`)이 포함되어 있어 Excel에서 바로 열어도 한글이 정상 표시됩니다. 구버전 메모장·스프레드시트에서 열 때는 인코딩을 **UTF-8**로 선택하세요. |
