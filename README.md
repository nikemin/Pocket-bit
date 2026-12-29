# Pocket-bit 🎛️

Roland **AIRA Compact T-8 Beat Machine**의 감성과 핵심 워크플로를 PC 브라우저와 안드로이드 휴대폰에서 설치 없이(또는 PWA로 홈 화면에 추가해) 바로 연주할 수 있게 만든 **웹 리듬 컴포저 MVP**입니다.

- **외부 음원·CDN·라이브러리 의존성 제로** — 순수 Web Audio API 실시간 신스 합성 + Vanilla HTML/CSS/JS
- 샘플 없이 드럼 6트랙(808/909 스타일)과 TB-303 스타일 베이스 1트랙을 실시간 합성
- 매트 블랙 패널 + 주황색(`#f97316`) 포인트 + 빨간 7세그먼트 LED BPM 디스플레이의 T-8 오마주 UI
- PC 가로 화면, 휴대폰 세로/가로 화면 모두 터치하기 쉬운 반응형 레이아웃

---

## ✨ 주요 기능

### 1. 실시간 오디오 엔진 (`audio.js`)
| 트랙 | 합성 방식 | 조절 |
| --- | --- | --- |
| **BD** Kick | 피치 엔벨로프 사인파 + 비터 클릭 | LEVEL, TUNE |
| **SD** Snare | 노이즈 버스트 + 바디 톤 | LEVEL, TUNE |
| **CP** Hand Clap | 다중 짧은 노이즈 버스트 + 테일 | LEVEL, TONE |
| **LT** Tom | 피치 엔벨로프 사인파 | LEVEL, TUNE |
| **CH** Closed Hat | 하이패스 노이즈, 짧은 디케이 | LEVEL, DECAY |
| **OH** Open Hat | 긴 디케이, CH·재트리거 시 초크 | LEVEL, DECAY |
| **BASS** | TB-303 스타일 모노 신스 | SAW/SQR, CUTOFF, RESO, DECAY, ENV MOD |

- **BASS**: `Sawtooth / Square` 파형 선택, 로우패스 필터(+ Cutoff/Resonance/Decay/Env Mod), 스텝별 음정·`Accent`(볼륨·필터 강조)·`Slide`(포르타멘토 글라이드)
- **마스터 FX**: `Overdrive`(WaveShaper), `Delay`(피드백 딜레이 + 톤 필터), `Reverb`(프로시저럴 임펄스 응답 ConvolverNode), 마스터 볼륨, 컴프레서 + 리미터

### 2. 정밀 스텝 시퀀서 (`sequencer.js`)
- `AudioContext.currentTime` 기반 **Look-ahead 스케줄링**(25ms 타이머, 120ms 선행 예약)으로 JS 타이머 지터 최소화
- 16스텝 기본, **32스텝 A/B 모드** 토글(노트·드럼 모두 32스텝 저장)
- `BPM` 60~200, `Swing` 0~60%(홀수 16분 스텝 지연), `Play / Stop`
- 트랙별 `MUTE`, 트랙별 `CLR`(스텝 지우기), 전체 `CLEAR ALL`
- 현재 재생 스텝 하이라이트 + LCD의 `STEP 05 · A/B` 표시
- **기본 프리셋 10종**: `House 125`, `Acid Techno 132`, `Trap 140`, `Minimal Break 118`, `Lo-Fi 82`, `Boom Bap 92`, `Tech House 126`, `Electro 128`, `Garage 130`, `DnB 174` (각 프리셋에 16스텝 A + 32스텝 B 배리에이션 내장)
- **`localStorage` 자동 저장·복원**, 패턴 **JSON Export / Import**

### 3. UI (`index.html`, `styles.css`, `app.js`)
- T-8 오마주: 매트 블랙 패널, 주황 포인트, **SVG로 직접 그린 7세그먼트 빨간 LED BPM 디스플레이**
- 노브 컨트롤: 세로 드래그(마우스/터치), 마우스 휠, 방향키(Shift로 10배), 더블클릭 초기화
- 베이스 스텝 편집 패널: 스텝 선택 → 12건반 + `OCT −/+`, `REST`, `ACCENT`, `SLIDE` 토글
- 스텝을 켜거나 베이스 노트를 고를 때 즉시 소리를 미리 들어볼 수 있는 프리뷰
- 휴대폰 세로 화면에서는 스텝 그리드가 **8열 × 2~4행**으로 바뀌어 손가락으로 누르기 쉬움(가로 스크롤 없음)
- iOS/Android 자동재생 정책 대응: 첫 `Play`·탭에서 `AudioContext.resume()` 호출
- 키보드: `Space` = Play / Stop

### 4. PWA 지원
- `manifest.json` — 앱 이름, 테마 색, 아이콘, `standalone` 표시
- `icons/icon.svg` + PNG 아이콘(`icon-192.png`, `icon-512.png`, `icon-maskable-512.png`)
- `sw.js` — Service Worker가 앱 셸을 캐시해 오프라인에서도 실행(HTTPS 또는 localhost에서 동작)

---

## 🚀 실행 방법

### PC / 휴대폰 브라우저에서 로컬 서버로 실행
```bash
# 저장소 루트에서
python3 -m http.server 8080
# 또는
npx serve .
```
- PC: `http://localhost:8080`
- 같은 Wi-Fi의 휴대폰: `http://<PC의 IP>:8080`
  - Service Worker와 홈 화면 설치는 `localhost` 또는 `https`에서만 동작합니다.

> `index.html`을 파일로 직접 열어도(`file://`) 연주는 되지만, Service Worker는 등록되지 않습니다.

### GitHub Pages 정적 배포
1. 저장소 **Settings → Pages**에서 Source를 `Deploy from a branch` → `main` / `/ (root)`로 지정합니다.
2. 잠시 뒤 `https://<사용자>.github.io/Pocket-bit/` 에서 바로 실행됩니다.
3. 안드로이드 Chrome: 주소창 메뉴 → **홈 화면에 추가** → 설치된 PWA처럼 전체 화면으로 실행
4. iPhone Safari: 공유 → **홈 화면에 추가**

> 비공개(private) 저장소에서 Pages를 쓰려면 계정 플랜에 따라 공개 Pages가 필요할 수 있습니다. 공개를 원치 않으면 위의 로컬 서버 방식이나 별도 정적 호스팅을 이용하세요.

---

## 🎮 사용법 요약

1. 첫 **PLAY** 탭 시 오디오 엔진이 깨어나고 시퀀서가 시작됩니다.
2. 상단 **PRESET** 버튼으로 10가지 패턴을 불러오고, 자유롭게 스텝을 편집하세요.
3. 드럼 트랙: 스텝 버튼을 탭해 온/오프, `MUTE`로 음소거, `CLR`로 그 트랙 스텝만 지우기.
4. 베이스 트랙:
   - `NOTE` 줄에서 스텝을 탭해 선택(흰 테두리) → 아래 12건반으로 음정 입력
   - `OCT −/+`로 옥타브 이동, `REST`로 음 제거
   - `ACCENT` / `SLIDE` 줄(또는 편집 패널의 토글)로 스텝별 강조·글라이드 지정
5. 상단 `16 STEPS` 버튼을 누르면 **32 STEPS (A/B)** 모드로 바뀌어 B 파트까지 재생합니다(다시 누르면 16스텝으로 복귀).
6. `EXPORT`로 현재 패턴을 JSON 파일로 저장하고, `IMPORT`로 다시 불러올 수 있습니다. 편집 내용은 자동으로 브라우저에 저장됩니다.

---

## 📁 파일 구조

```
Pocket-bit/
├── index.html              # 앱 셸 (헤더 트랜스포트, 프리셋 바, FX, 트랙 영역)
├── styles.css              # T-8 오마주 테마 · 반응형 · 노브/스텝 UI 스타일
├── audio.js                # Web Audio 합성 엔진 (드럼 6 + 베이스 + 마스터 FX)
├── sequencer.js            # Look-ahead 스텝 시퀀서 (스윙, 16/32, 콜백)
├── app.js                  # 상태·UI·프리셋·저장/불러오기·7세그먼트·노트 편집
├── manifest.json           # PWA 매니페스트
├── sw.js                   # Service Worker (오프라인 앱 셸 캐시)
├── icons/
│   ├── icon.svg            # 벡터 앱 아이콘
│   ├── icon-192.png
│   ├── icon-512.png
│   └── icon-maskable-512.png
└── README.md
```

### 패턴 JSON 형식(요약)
```json
{
  "name": "House 125",
  "bpm": 125,
  "swing": 10,
  "length": 16,
  "root": 36,
  "tracks": {
    "BD": { "muted": false, "level": 0.95, "tone": 0.55, "steps": [1,0,0,0, ... 32개] }
  },
  "bass": {
    "muted": false, "level": 0.8, "wave": "sawtooth",
    "cutoff": 0.3, "resonance": 0.45, "decay": 0.2, "envMod": 0.5,
    "steps": [{ "n": 0, "acc": 1, "sld": 0 }, ... 32개]
  },
  "fx": { "drive": 0.16, "delayMix": 0.18, "delayFeedback": 0.28, "delayTime": 0.36, "reverbMix": 0.16 },
  "master": 0.8
}
```
- `root`: 베이스 기준음 MIDI 번호(기본 36 = C2). `bass.steps[i].n`은 기준음 기준 반음 오프셋, `null`이면 쉼표.
- 스텝 배열은 항상 32개이며 `length`(16/32)에 따라 앞 16개 또는 32개를 재생합니다.

---

## 🧭 향후 확장 아이디어

- **MIDI 출력 / 입력**: Web MIDI API로 외부 신스·컨트롤러 연결, 노트·클록 전송
- **WAV 내보내기**: `OfflineAudioContext`로 패턴을 렌더링해 파일로 저장
- **64패턴 뱅크 & 체인**: A/B/C/D 패턴 뱅크, 패턴 체인·송 모드
- **스텝별 벨로시티/확률**: 드럼 스텝 세기, 래칫(32분 롤), 확률·플램
- **추가 드럼 보이스**: Rim, Cowbell, Clave 등 T-8 계열 확장
- **라이브 녹음/오버더빙**: 연주를 기록해 패턴으로 굳히기
- **프리셋 공유**: URL 해시에 패턴을 인코딩해 링크로 공유
- **테마/데크 스킨**: T-8 오마주 외 다른 색상 변형
