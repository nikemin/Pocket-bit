# Pocket-bit 🎛️

**English** | [한국어](#pocket-bit-한국어)

A **web rhythm composer** inspired by the workflow and feel of the Roland **AIRA Compact T-8 Beat Machine** — playable directly on desktop and mobile browsers (or installed as a PWA) with zero installation and zero dependencies.

- **Zero external samples, zero CDNs, zero libraries** — pure Web Audio API real-time synthesis + Vanilla HTML/CSS/JS
- Synthesizes **6 drum tracks** (808/909 style) and **1 TB-303 style mono bass track** in real time
- T-8 homage UI: matte black chassis, orange (`#f97316`) accents, and a custom SVG red 7-segment LED BPM display
- Touch-friendly responsive layout for desktop, mobile portrait, and mobile landscape

---

## ✨ Key Features

### 1. Real-Time Audio Engine (`audio.js`)
| Track | Synthesis | Controls |
| --- | --- | --- |
| **BD** Kick | Pitch-enveloped sine + beater click | LEVEL, TUNE |
| **SD** Snare | Noise burst + tuned body tone | LEVEL, TUNE |
| **CP** Hand Clap | Multi-burst filtered noise + tail | LEVEL, TONE |
| **LT** Tom | Pitch-enveloped sine + click | LEVEL, TUNE |
| **CH** Closed Hat | High-passed noise, short decay | LEVEL, DECAY |
| **OH** Open Hat | Long decay, choked by CH & retrigger | LEVEL, DECAY |
| **BASS** | TB-303 style mono synth | SAW/SQR, CUTOFF, RESO, DECAY, ENV MOD |

- **BASS**: `Sawtooth / Square` waveform selector, resonant low-pass filter (`Cutoff`, `Resonance`, `Decay`, `Env Mod`), mono voice choking, per-step pitch, `Accent` (level + filter boost), and `Slide` (portamento glide)
- **Master FX**: `Overdrive` (WaveShaper), `Delay` (feedback delay + low-pass tone), `Reverb` (procedural stereo impulse response via `ConvolverNode`), **`Sidechain`** (BD-triggered pumping on `BASS` and `OH` with isolated FX sends), master volume, compressor + limiter
- **Sidechain Pumping**: `SIDECHAIN` knob (0–100%) in `MASTER FX`. Every `BD` hit ducks `BASS` and `OH` to `1 − amount × 0.92` and releases with a BPM-synced envelope (0.08-beat hold + ~0.42-beat recovery). `House 125` (40%) and `Tech House 126` (45%) come pre-dialed; older JSON patterns without `fx.sidechain` safely default to `0%`.

### 2. Precision Step Sequencer (`sequencer.js`)
- `AudioContext.currentTime`-driven **Look-ahead scheduler** (25 ms tick, 120 ms look-ahead) with background-tab stall recovery
- 16-step default, **32-step A/B mode** toggle (all 32 steps preserved for drums and bass)
- `BPM` 60–200, `Swing` 0–60% (delays odd 16th-note steps), `Play / Stop`
- **Sub Step Rolls**: per-step drum rolls (`subSteps[track][step]` = `1` normal, `2`/`3`/`4` rapid hits) subdividing the step evenly with a subtle crescendo (`0.70 → 1.00`). Try the built-in `Trap 140` preset for instant `×2` hi-hat rolls and `×4` bar-end flurries.
  - **SUB edit mode**: toggle `SUB` in the toolbar and tap drum steps to cycle `×1 → ×2 → ×3 → ×4 → ×1` (mobile & desktop)
  - **Shift+Click** (desktop): cycle rolls directly without entering `SUB` mode
- Per-track `MUTE`, per-track `CLR`, and non-blocking two-tap `CLEAR ALL`
- Active step playhead highlight + LCD readout (`STEP 05 · A/B`)
- **10 Built-in Presets**: `House 125`, `Acid Techno 132`, `Trap 140`, `Minimal Break 118`, `Lo-Fi 82`, `Boom Bap 92`, `Tech House 126`, `Electro 128`, `Garage 130`, `DnB 174` (each with both 16-step A and 32-step B variations)
- **Auto-save via `localStorage`**, plus pattern **JSON Export / Import**
- **WAV Audio Export (`WAV` button)**: renders 2 bars (32 steps, including swing and sub-steps) + 1.5 s reverb/delay tail through `OfflineAudioContext` (44.1 kHz stereo) using the exact same `AudioEngine` and `PB.scheduleStep`, then downloads a 16-bit PCM `RIFF/WAVE` file (`pocket-bit-<name>-<bpm>bpm.wav`)

### 3. UI & Controls (`index.html`, `styles.css`, `app.js`)
- T-8 homage: matte black panel, orange accents, **custom SVG 7-segment red LED BPM display**
- Rotary knobs: vertical drag (mouse/touch), mouse wheel, arrow keys (`Shift` for 10×), double-click to reset
- Bass note editor: select a step → 12-key pitch pad + `OCT −/+`, `REST`, `ACCENT`, `SLIDE`
- Instant audio preview when toggling drum steps or editing bass notes
- Portrait phone layout switches step grids to **8 columns × 2–4 rows** for comfortable thumb tapping (no horizontal scroll)
- Mobile autoplay policy ready (`AudioContext.resume()` on first gesture)
- Keyboard: `Space` = Play / Stop

### 4. PWA Support
- `manifest.json` — app metadata, icons, `standalone` display
- `icons/icon.svg` + PNG icons (`icon-192.png`, `icon-512.png`, `icon-maskable-512.png`)
- `sw.js` — Service Worker with stale-while-revalidate caching for instant offline launch and automatic updates (HTTPS or `localhost`)

---

## 🚀 Quick Start

### Run Locally (Desktop / Mobile on Same Wi-Fi)
```bash
# From the repository root
python3 -m http.server 8080
# or
npx serve .
```
- Desktop: `http://localhost:8080`
- Phone on the same Wi-Fi: `http://<your-PC-IP>:8080`
  - Service Worker and Add to Home Screen require `localhost` or `https`.

> Opening `index.html` directly via `file://` also works for playing, though the Service Worker will not register.

### Deploy to GitHub Pages
1. Go to repository **Settings → Pages** and select `Deploy from a branch` → `main` / `/ (root)`.
2. Open `https://<username>.github.io/Pocket-bit/`.
3. Android Chrome: menu → **Add to Home screen** for a standalone PWA experience.
4. iPhone Safari: Share → **Add to Home Screen**.

---

## 🎮 Controls Overview

1. Tap **PLAY** (or press `Space`) to wake the audio engine and start the sequencer.
2. Pick any of the 10 **PRESET** buttons to load a groove, then customize freely.
3. **Drums**: tap steps to toggle on/off, `MUTE` to silence a track, `CLR` to clear that track.
4. **Bass**:
   - Tap a step in the `NOTE` row to select it → tap a pitch on the 12-key pad below.
   - Use `OCT −/+` to shift octaves and `REST` to clear a note.
   - Toggle `ACCENT` and `SLIDE` per step directly in the grid or in the note editor.
5. Toggle `16 STEPS` / `32 STEPS (A/B)` to switch between 1-bar and 2-bar patterns.
6. Use `EXPORT` / `IMPORT` to save or load patterns as JSON; edits auto-save in your browser.
7. **Sub Step Rolls**: enable `SUB` and tap drum steps (or `Shift+Click` on desktop) to cycle `×1 → ×2 → ×3 → ×4`.
8. **Sidechain Pumping**: raise `SIDECHAIN` under `MASTER FX` to pump `BASS` and `OH` against the kick.
9. **WAV Export**: click `WAV` to render and download a 2-bar 44.1 kHz 16-bit stereo WAV file.

---

## 📁 Project Structure

```
Pocket-bit/
├── index.html              # App shell (transport, presets, FX, drum & bass panels)
├── styles.css              # T-8 homage theme, responsive grids, knob/step UI
├── audio.js                # Web Audio synth engine (6 drums + 303 bass + FX + Sidechain + WAV)
├── sequencer.js            # Look-ahead step sequencer (swing, 16/32, Sub Step, offline shared)
├── app.js                  # State, presets, localStorage, JSON/WAV export, 7-seg, note editor
├── manifest.json           # PWA manifest
├── sw.js                   # Service Worker (stale-while-revalidate offline cache)
├── icons/
│   ├── icon.svg
│   ├── icon-192.png
│   ├── icon-512.png
│   └── icon-maskable-512.png
└── README.md
```

### Pattern JSON Format
```json
{
  "name": "House 125",
  "bpm": 125,
  "swing": 10,
  "length": 16,
  "root": 36,
  "tracks": {
    "BD": { "muted": false, "level": 0.95, "tone": 0.55, "steps": [1,0,0,0, "... 32 items"] }
  },
  "subSteps": {
    "BD": [1,1, "... 32 items"], "CH": [1,1,2,1, "... 32 items"]
  },
  "bass": {
    "muted": false, "level": 0.8, "wave": "sawtooth",
    "cutoff": 0.3, "resonance": 0.45, "decay": 0.2, "envMod": 0.5,
    "steps": [{ "n": 0, "acc": 1, "sld": 0 }, "... 32 items"]
  },
  "fx": { "drive": 0.16, "delayMix": 0.18, "delayFeedback": 0.28, "delayTime": 0.36, "reverbMix": 0.16, "sidechain": 0.4 },
  "master": 0.8
}
```
- `root`: base MIDI note number for bass (default `36` = C2). `bass.steps[i].n` is the semitone offset from `root`, or `null` for rest.
- Step arrays always store 32 steps; `length` (`16` or `32`) controls playback range.
- `subSteps` defaults to `1` and `fx.sidechain` defaults to `0` when omitted, keeping full backward compatibility with older JSON files.

---

## 🧭 Future Ideas

- **Web MIDI I/O**: send/receive MIDI notes and clock with external synths/controllers
- **64-Pattern Banks & Song Mode**: A/B/C/D banks and pattern chaining
- **Per-step Velocity & Probability**: expressive drum dynamics, flams, and generative fills
- **Extra Drum Voices**: Rim, Cowbell, Clave, and other T-8/808 percussion
- **Live Recording / Overdubbing**: tap pads in real time to record into the sequencer
- **URL Hash Sharing**: share patterns directly via link

---
---

# Pocket-bit (한국어)

[English](#pocket-bit-) | **한국어**

Roland **AIRA Compact T-8 Beat Machine**의 감성과 핵심 워크플로를 PC 브라우저와 안드로이드 휴대폰에서 설치 없이(또는 PWA로 홈 화면에 추가해) 바로 연주할 수 있게 만든 **웹 리듬 컴포저**입니다.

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

- **BASS**: `Sawtooth / Square` 파형 선택, 로우패스 필터(+ Cutoff/Resonance/Decay/Env Mod), 모노 보이스 초크, 스텝별 음정·`Accent`(볼륨·필터 강조)·`Slide`(포르타멘토 글라이드)
- **마스터 FX**: `Overdrive`(WaveShaper), `Delay`(피드백 딜레이 + 톤 필터), `Reverb`(프로시저럴 임펄스 응답 ConvolverNode), **`Sidechain`**(킥에 맞춰 BASS·OH가 눌리는 펌핑, 트랙별 FX 센드 분리), 마스터 볼륨, 컴프레서 + 리미터
- **Sidechain 펌핑**: `MASTER FX`의 `SIDECHAIN` 노브(0~100%). `BD`(킥)이 울릴 때마다 BASS·OH가 `1 − amount×0.92`까지 순간적으로 눌렸다가 BPM에 비례한 릴리즈(홀드 0.08비트 + 약 0.42비트 회복)로 돌아옵니다. House 125는 40%, Tech House 126은 45%가 기본값이고, `fx.sidechain` 필드가 없는 기존 저장·JSON 패턴은 0%로 안전하게 폴백합니다.

### 2. 정밀 스텝 시퀀서 (`sequencer.js`)
- `AudioContext.currentTime` 기반 **Look-ahead 스케줄링**(25ms 타이머, 120ms 선행 예약) 및 백그라운드 탭 복귀 시 타이밍 재동기화
- 16스텝 기본, **32스텝 A/B 모드** 토글(노트·드럼 모두 32스텝 저장)
- `BPM` 60~200, `Swing` 0~60%(홀수 16분 스텝 지연), `Play / Stop`
- **Sub Step 연타**: 드럼 6트랙의 스텝별 `subSteps[track][step]`(1=일반, 2/3/4=연타). 한 스텝 길이를 `n`등분해 `t + k×(stepDur/n)` 시각에 `n`번 발음하며, 뒤로 갈수록 벨로시티가 살짝 올라갑니다(0.70 → 1.00). `Trap 140` 프리셋의 `CH`에는 `×2` 롤과 마디 끝 `×4` 플러리가 기본으로 들어 있어 프리셋만 눌러도 바로 체험할 수 있습니다.
  - **SUB 편집 모드**: 상단 `SUB` 버튼을 켜고 드럼 스텝을 탭하면 `×1→×2→×3→×4→×1` 순환(모바일·PC 공용)
  - **Shift+클릭**(PC): `SUB` 모드 없이도 같은 순환. 꺼져 있던 스텝에 연타를 주면 자동으로 켜지고, 켜진 스텝 우상단에 `×2`·`×3`·`×4` 배지가 표시됩니다.
- 트랙별 `MUTE`, 트랙별 `CLR`(스텝·연타 지우기), 재생을 끊지 않는 2단계 확인 `CLEAR ALL`
- 현재 재생 스텝 하이라이트 + LCD의 `STEP 05 · A/B` 표시
- **기본 프리셋 10종**: `House 125`, `Acid Techno 132`, `Trap 140`, `Minimal Break 118`, `Lo-Fi 82`, `Boom Bap 92`, `Tech House 126`, `Electro 128`, `Garage 130`, `DnB 174` (각 프리셋에 16스텝 A + 32스텝 B 배리에이션 내장)
- **`localStorage` 자동 저장·복원**, 패턴 **JSON Export / Import**
- **WAV 오디오 내보내기(`WAV` 버튼)**: `OfflineAudioContext`(스테레오 44.1kHz)에 실시간과 같은 `AudioEngine` 그래프와 `PB.scheduleStep`·스윙 타이밍을 그대로 올려 현재 패턴 2바(32스텝) + 리버브/딜레이 꼬리 1.5초를 오프라인 렌더링하고, 16-bit PCM `RIFF/WAVE` 파일(`pocket-bit-<이름>-<bpm>bpm.wav`)로 즉시 다운로드합니다.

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
- `sw.js` — Service Worker(Stale-While-Revalidate)로 오프라인 즉시 실행과 백그라운드 최신 업데이트 동시 지원(HTTPS 또는 localhost에서 동작)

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

---

## 🎮 사용법 요약

1. 첫 **PLAY** 탭(또는 `Space`) 시 오디오 엔진이 깨어나고 시퀀서가 시작됩니다.
2. 상단 **PRESET** 버튼으로 10가지 패턴을 불러오고, 자유롭게 스텝을 편집하세요.
3. 드럼 트랙: 스텝 버튼을 탭해 온/오프, `MUTE`로 음소거, `CLR`로 그 트랙 스텝만 지우기.
4. 베이스 트랙:
   - `NOTE` 줄에서 스텝을 탭해 선택(흰 테두리) → 아래 12건반으로 음정 입력
   - `OCT −/+`로 옥타브 이동, `REST`로 음 제거
   - `ACCENT` / `SLIDE` 줄(또는 편집 패널의 토글)로 스텝별 강조·글라이드 지정
5. 상단 `16 STEPS` 버튼을 누르면 **32 STEPS (A/B)** 모드로 바뀌어 B 파트까지 재생합니다(다시 누르면 16스텝으로 복귀).
6. `EXPORT`로 현재 패턴을 JSON 파일로 저장하고, `IMPORT`로 다시 불러올 수 있습니다. 편집 내용은 자동으로 브라우저에 저장됩니다.
7. **연타(Sub Step)**: 상단 `SUB` 버튼을 켜고 드럼 스텝을 탭하면 그 스텝이 `×1→×2→×3→×4→×1`로 바뀝니다(PC는 `Shift+클릭`도 가능).
8. **펌핑(Sidechain)**: `MASTER FX`의 `SIDECHAIN` 노브를 올리면 킥마다 베이스·오픈햇이 눌렸다가 BPM에 맞춰 풀립니다.
9. **WAV 저장**: 상단 `WAV` 버튼을 누르면 현재 패턴 2바가 담긴 `pocket-bit-<이름>-<bpm>bpm.wav`(44.1kHz 스테레오 16-bit PCM) 파일이 다운로드됩니다.
