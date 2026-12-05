# 심야 편의점 (wibble-store)

「심야 편의점」: 마지막 손님 — 나폴리탄 괴담 × 선택형 성향 테스트.
위블 사이트에 iframe으로 들어가는 게임. Vite + Preact + TypeScript, pnpm.
사이트 연동·막힌 화면·공통 스타일·호스트 시뮬레이터는 위블 법정(wibble-court)과 같이 [`@wibble-guru/boilerplate`](https://www.npmjs.com/package/@wibble-guru/boilerplate)를 쓴다.

## 시작하기

```bash
pnpm install
pnpm dev          # http://localhost:5181
```

| 주소 | 용도 |
|---|---|
| `http://localhost:5181/` | 게임 단독 실행 (개발 서버에서만 가능). `?theme=horror&slug=store`로 사이트 값을 흉내 낼 수 있음 |
| `http://localhost:5181/host.html` | 위블 사이트 흉내: 모바일·PC 16:9 iframe 두 개로 postMessage 규약을 시험 (개발 서버 전용, 빌드에 안 들어감) |

같은 와이파이의 휴대폰에서는 `http://<맥 IP>:5181`으로 열면 됩니다.

```bash
pnpm build        # 타입 검사 + dist/ 생성 (정적 파일, 어디든 올리면 됨)
pnpm preview      # 운영 빌드라 단독으로 열면 막힌 화면이 나옵니다
pnpm check:types  # 모든 선택 조합(65,536개)으로 유형·엔딩 분포와 끊긴 장면을 검사
pnpm cues         # 연출 큐 시트 docs/CUES.md 생성 (컷씬·CCTV·휴대폰 화면·효과음)
```

## 사이트 연동

`@wibble-guru/boilerplate`가 위블 사이트와의 규약을 구현한다. 이 게임의 설정은 `src/wibble.ts`(`defineWibbleGame`, slug `store`, 단독 실행 기본 테마 `horror`)와 `vite.config.ts`(`wibble({ slug, port, theme })`)에 있다.

1. 게임이 `ready`를 300ms마다 보냄 → 사이트가 `init { slug, theme }` 응답
2. 게임이 끝나면 `game.sendResult(resultId)` → 사이트가 `/t/{slug}/result/{resultId}`로 이동

- 운영 빌드는 사이트 안에서만 실행된다. 8초 안에 `init`이 오지 않으면 "위블에서 플레이하기" 안내(boilerplate의 `WibbleGate`). 연결 중에도 매장 배경을 보여 주려고 `WibbleFrame` 대신 `useWibbleHost`를 쓴다.
- **결과 id(`src/game/script.ts`의 `TYPES[].id`)는 지금 임시값 `store-01`~`store-16`이다.** 콘텐츠 서버에 등록된 id로 바꿔야 한다.
- 운영 빌드에는 `VITE_ALLOWED_HOST_ORIGINS=https://<사이트 도메인>`, 배포 서버에는 `Content-Security-Policy: frame-ancestors https://<사이트 도메인>`.

## 매장 화면 (원근 보정)

매장 안 장면의 배경은 계산대 뒤에서 본 매장이다(`src/view/PanoramaView.tsx`).

- 240° 원통형 파노라마(`src/assets/store/pano.webp`)를 화면 픽셀마다 다시 투영해 **직선이 곧게 보이는 원근 화면**으로 그린다(WebGL). 이게 기본값이고, `panini` 값을 주면 가장자리 늘어남을 줄일 수 있다.
- 화면 비율을 따라간다: 모바일 세로(가로 화각 약 49°) / PC 16:9(약 111°).
- 장면마다 `look`(정면·출입문·화장실·CCTV …)으로 시선을 돌리고, 플레이어는 ‹ › 버튼이나 드래그로 둘러볼 수 있다. 버튼이 멈추는 칸은 세로 5칸, 가로 3칸(`src/view/projection.ts`의 `STOPS`).
- 지금 파노라마는 annotation 저장소의 `panorama-v6.webp`(2016×780)다. 3D 블록아웃 렌더를 가이드로 생성해 구도가 같다. 배경을 바꿀 때도 **같은 240° 원통형 구도**(3D 렌더와 겹치는 그림)여야 맞게 보정된다.
  - 3D 모델과 가이드 렌더 스크립트: 이 저장소의 `3d/` (사용법은 `3d/README.md`)
  - 분위기·팔레트: annotation 저장소 `design/Game gate/night-store-scene/mood/MOOD.md`
- 매장 배경 바꿔 끼우기: `pano` 큐로 같은 구도의 다른 그림 `src/assets/store/pano_<id>.webp`(id는 `media.ts`의 `BACKDROPS`)로 짧게 디졸브해 바꾼다. 지금은 과자 장면의 `pano_wSnack.webp`(바닥에 봉지 하나), `pano_wSnacks.webp`(두 개)가 있다. 장면이 바뀌면 기본 배경으로 돌아온다.
- 매장 밖 장면(`place: "outside"`)은 파노라마 대신 길 건너에서 본 매장 그림 한 장(`src/assets/store/outside.webp`)으로 화면을 덮는다. 시선 돌리기는 없고, 효과음의 좌우 위치도 가운데로 모인다.

## 스토리 데이터

`src/game/script.ts`에 스토리 바이블 v4.1(방문객 집계 장치·목소리 연출 삭제판)을 옮겼다. 대사를 고칠 때는 이 파일만 바꾸면 된다.
모든 대사는 텍스트로만 나온다. 목소리 녹음은 쓰지 않는다.

| 항목 | 위치 |
|---|---|
| 장면(INTRO, Q1~Q8, 결과 장면, 전환 장면, 엔딩, 진실 공개) | `NODES` |
| 조건부 대사 `[조건: counter=WITNESS]` | 장면 `lines` 안의 `{ if, lines }` |
| 저장 변수 `저장: shelf=BOX` | 장면의 `set` |
| 엔딩 뒤 추가 장면(기획서 6절) | `EXTRAS` |
| 문항별 점수표(주요 +2 / 보조 +1) | 선택지의 `score` |
| 16가지 유형 | `TYPES` |

## 연출 큐 (컷씬·CCTV·휴대폰 화면·소리)

대본 `lines` 안에서 대사 **바로 앞**에 큐를 두면, 그 대사가 화면에 나올 때 실행된다. 쓸 수 있는 id는 `src/game/media.ts`의 목록뿐이다(타입 검사).

```ts
{ sfx: "snack-drop" }, { pano: "wSnack", afterSfx: true }, "툭.",
{ cut: "q4-floor", hold: 3 }, "계산대 아래에 검은색 휴대폰 하나가 놓여 있다.",
{ cctv: "q2c-replay" }, { sfx: "cctv-rewind" }, "계산대 앞에서 손님이 한 발 물러난다.",
{ who: "manager" }, "\"몇 시쯤이요?\"",
{ sfx: "msg" }, { photo: "q6c-frame", hold: 3 }, "점장이 멈췄던 한 프레임을 캡처해 보낸다.",
```

| 큐 | 뜻 |
|---|---|
| `cut` | 1인칭 동작 컷씬. 매장 화면을 덮고 `hold`줄(기본 1, `"scene"`이면 장면 끝까지) 동안 보인다. `frame: N`이면 두 장 중 N번만 넘김 없이 보여 준다. 장면이 바뀌면 닫힌다 |
| `cctv` | CCTV 모달을 열거나 화면을 바꾼다. `null`이면 닫는다. 장면이 바뀌면 자동으로 닫힌다 |
| `fx` | 매장 화면 위에 얹는 연출 (터진 거품, 안내판, 발자국 …). 시선을 돌려도 제자리에 붙어 있고, 다음 장면에도 남아 있다가 새 장(`chapter`)이 시작되면 사라진다. 같은 `slot`의 연출은 앞의 것을 대신한다(`sign-fridge` → `sign-moved` → `sign-fallen`). `off: true`면 그 연출만, `fx: null`이면 모두 지운다. 매장 밖에서는 안 보인다 |
| `photo` | 휴대폰 화면(메신저·사진 앱) 안의 사진·영상. 매장 화면 위에 휴대폰 틀로 뜬다. `cut`처럼 `hold`줄(기본 1, `"scene"`이면 장면 끝까지) 동안 보이고, `null`이면 닫는다. 장면이 바뀌면 닫힌다 |
| `pano` | 매장 배경을 `BACKDROPS`의 그림으로 바꿔 끼운다. `null`이면 기본 배경. `afterSfx: true`면 같은 줄 효과음이 끝난 뒤 바꾼다 |
| `who` | 다음 대사를 말하는 사람. 대사창에 이름표(점장·나·손님)로 붙는다. 메시지 카드와 회상 대사에는 안 붙인다 |
| `sfx` | 효과음. `wait: true`면 소리가 끝날 때까지 대사를 숨기고 멈춘다. `walk: [출발, 도착]`이면 걸음마다 소리 위치와 시선을 옮긴다 |
| `door` | 출입문 `open` / `close`. `open`은 문 소리와 문 너머 바깥 빗소리를 같이 낸다. 빗소리는 `close`까지 장면이 바뀌어도 이어지고, `close`는 문 소리 없이 빗소리만 잦아들게 한다 |
| `clock` | 장면 중간에 화면 위 시각을 바꾼다 |
| `amb` | 장소 기본 환경음 위에 덧씌우는 환경음. 장면이 바뀔 때까지 겹쳐 반복한다 |

장면 첫 대사 앞에 소리만 먼저 들려줄 때는 장면의 `intro`(`{ cues, wait }`)를 쓴다.

- 장면의 `place: "outside"`부터는 매장 밖이다(Q7-A, Q7-B, Q8-OUT, END-EXIT-IN). 배경은 `outside.webp` 한 장이다(위 매장 화면 절 참고).
- CCTV 모달은 기능 확인용으로 붙어 있다(`src/view/CctvMonitor.tsx`): 4분할 모니터(CAM1 CAM2 / CAM5 CAM4)에서 장면의 카메라 칸을 강조하고 영상 상태(실시간·되돌려 보기·되감기·저장)를 표시한다. 매장 밖에서는 휴대폰으로 받아 보는 화면이라 모니터 틀 없이 그 카메라 한 칸만 띄운다.
  - 장면 그림은 `src/assets/cctv/`에 장면 id 이름(`q8-live.webp`, .png .jpg .avif도 됨)으로 넣으면 코드 수정 없이 지금 장면이 비추는 칸에 깔린다. 지금 25장 모두 있다(1280×720 JPG, 글자·시각 없음 — 화면 위 글자는 게임이 그린다).
  - 그림이 없는 장면과 나머지 칸은 매장 파노라마를 잘라 흑백으로 쓴다. 시각·REC·CAM 이름은 그 위에 글자로 그린다.
  - 카메라별 기준 구도 가이드는 `3d/cuts.py`의 `cctv-cam1` `cctv-cam2` `cctv-cam4` `cctv-cam5f` `cctv-cam5r`로 렌더한다.
- 컷씬은 붙어 있다(`src/view/Cutscene.tsx`). 그림은 `src/assets/cuts/`에 id 이름으로 넣으면 코드 수정 없이 붙는다. 지금 `media.ts`의 `CUTS` 11개 모두 그림이 있다(한 장: `q1d-send` `q2a-under` `q4-floor`, 나머지는 두 장). 대본에서 쓰는 것은 `q1d-send` `q2a-under` `q4-floor` `q4-phone` `q5d-door` `exit-phone`이고, `q1a-box` `q4a-lock` `go-out` `exit-door` `exit-reflection`은 대본에서 뺐지만 그림은 남아 있다.
  - `q1d-send.webp` 한 장(.gif .png .jpg .avif도 됨, 움직이는 그림 가능) → 그대로 보여 준다
  - `q4-phone.1.webp` + `q4-phone.2.webp` 두 장 → 1번을 1.4초 보여 준 뒤 0.6초 동안 2번으로 겹쳐 넘어간다(`SWAP_MS`·`FADE_MS`). `CUTS`의 `swapSfx`가 있으면 넘어갈 때 그 효과음을 낸다
  - 바로 앞 줄에도 컷씬이 떠 있었으면 매장 화면을 거치지 않고 페이드인 없이 바로 바꾼다
  - 파일이 없으면 빈 화면 두 장으로 같은 넘김을 흉내 낸다. 개발 서버에서는 id·설명이 글자로 뜬다
  - 그림은 화면을 꽉 채우도록 잘린다(모바일 세로 / PC 16:9). 중요한 동작은 가운데 세로 띠 안에 둔다
  - 가이드 렌더는 `3d/cuts.py` (`3d/README.md` 참고)
- 휴대폰 화면은 붙어 있다(`src/view/PhoneScreen.tsx`). 매장 화면·컷씬·CCTV 모달 위, 시각과 대사창 사이에 세로 휴대폰 틀을 띄운다. 그림은 `src/assets/photos/`에 `media.ts` `PHOTOS`의 id 이름(`q4-photo.webp`, .png .jpg .avif .gif도 됨)으로 넣으면 코드 수정 없이 붙는다. 지금 8장 모두 있다(720×1280 JPG).
  - 언제까지 보이는지는 `cut`과 같다: `hold`줄(기본 1, `"scene"`이면 장면 끝까지). 다른 `photo`가 나오면 바뀌고, `{ photo: null }`이면 닫히고, 장면이 바뀌면 닫힌다. 대본에서는 사진을 들여다보는 줄까지만 `hold`로 잡았다(2~5줄)
  - 영상(`-video`)도 지금은 그림 한 장이다. 움직임이 필요하면 움직이는 GIF·WebP로 넣는다
  - 그림은 화면 안에 잘리지 않게(contain) 맞춘다. 파일이 없으면 어두운 빈 화면이고, 개발 서버에서는 id·설명이 글자로 뜬다
- 매장 화면 위 연출(`fx`)은 붙어 있다(`src/view/PanoramaView.tsx`). 그림은 `src/assets/fx/<id>.webp`(.png도 됨)로 넣으면 코드 수정 없이 붙는다. **이 폴더는 아직 없다**(그림 0장).
  - `pano.webp`와 **같은 240° 원통형 구도·크기(2016×780)의 배경이 투명한 그림**이다. 연출이 있는 자리만 칠하고 나머지는 비워 둔다. 3D 가이드 렌더나 `pano.webp` 위에 겹쳐 그리면 자리가 맞는다
  - 떠 있는 연출을 매장 배경(`pano` 큐로 바꾼 배경 포함) 위에 `media.ts` `FX` 순서대로 겹쳐 한 장으로 원근 보정한다. 그래서 시선을 돌려도 제자리에 붙어 있고, 연출이 바뀔 때 배경처럼 짧게 디졸브된다. 겹치는 일은 연출이 바뀔 때만 한다
  - 파일이 없는 연출은 그리지 않는다. 개발 서버에서는 왼쪽 위 큐 글자에 떠 있는 연출과 「그림 없음」이 뜬다
  - CCTV 칸(파노라마를 잘라 쓰는 칸)에는 연출을 넣지 않는다. 녹화 영상은 연출이 생기기 전 시각이 많고 카메라 구도도 다르기 때문이다
- 소리: 배경음은 `public/soundTrack/`의 `idle.wav`와 `rain.wav`를 결과 전까지 장소와 상관없이 계속 반복한다(`src/bgm.ts`). 효과음(`SFX`)과 환경음(`AMB`)은 `media.ts`의 `file` 칸에 `public/soundTrack/` 파일 이름이 채워진 것만 나고, 비어 있으면 조용히 넘어간다(지금 환경음 파일은 0개). 결과를 보내는 순간 모든 소리를 정리한다.
  - 환경음(`src/amb.ts`): 장소 기본 `PLACE_AMB`(매장 안 `store`+`rain-in`, 밖 `rain-out`+`street`)를 끊김 없이 반복하고 장소가 바뀌면 크로스페이드로 바꾼다. `amb` 큐는 그 위에 장면이 바뀔 때까지 겹친다. `duck`이 있는 환경음(`fridge-only`, `cctv-noise`)이 나는 동안 장소 기본 환경음과 배경음을 낮춘다.
  - 빗소리 겹침: 배경음 `rain.wav`는 지금 장소의 `rain-in`/`rain-out`이 실제로 나는 동안 잦아든다. 문 너머 바깥 빗소리(`door`)는 매장 밖에서 `rain-out`이 나는 동안 잦아든다. 파일이 없으면 지금처럼 그대로 난다.
  - CCTV 모달은 열릴 때 `cctv-on`, 닫힐 때 `cctv-off`를 내고(화면만 바뀔 때는 안 냄), 열려 있는 동안 `cctv-noise`를 깐다.
- 자리만 잡혀 있는 큐는 이제 없다(`fx`·`photo`·`amb`도 모두 화면·소리에 나온다). 그림·소리 파일이 아직 없는 항목만 휴대폰은 빈 화면, 연출은 안 그림, 환경음·효과음은 무음으로 넘어간다. 개발 서버에서만 화면 왼쪽 위에 현재 큐가 글자로 뜬다. 컷씬·휴대폰 화면과 CCTV 모달의 최종 디자인은 Figma에서 확정한 뒤 만든다.
- 제작용 목록은 `pnpm cues`로 만드는 `docs/CUES.md`를 본다. 그림 프롬프트와 효과음 느낌은 노션의 「에셋·연출 제작 목록 — v4.1」에 있다.

유형 판정(`src/game/engine.ts`의 `decideType`): 1위 성향이 2위보다 4점 이상 높으면 단독형, 아니면 1위→2위 조합형. 동점이면 주요 성향으로 고른 횟수, 그래도 같으면 최근 선택 순.

> 진실 공개(TRUTH-GATE~03)는 결과를 사이트로 보내기 **전에** 보여 준다. 사이트로 결과를 보내면 결과 페이지로 이동해 버리기 때문이다. 기획서는 "결과 공개 후"라서, 결과 페이지 쪽에서 보여 줄지 정해야 한다.

## 구조

```
src/
  main.tsx              진입점 + 공통 base.css
  wibble.ts             사이트 연동 설정 (slug, 단독 실행 기본 테마)
  App.tsx               화면 흐름: 연결 → 타이틀 → 장면 → 결과
  game/engine.ts        상태·조건·점수·유형 판정 (순수 함수)
  game/script.ts        스토리 데이터 + 연출 큐 위치
  game/media.ts         연출 목록 (컷씬, CCTV 칸·장면, 휴대폰 화면, 화면 연출, 매장 배경, 효과음, 환경음, 말하는 사람)
  view/PanoramaView.tsx 원근 보정 매장 화면
  view/CctvMonitor.tsx  CCTV 모달 (4분할 모니터)
  view/Cutscene.tsx     컷씬 (한 장 / 두 장 넘김 / 빈 화면)
  view/PhoneScreen.tsx  휴대폰 화면 (photo 큐, 휴대폰 틀 안의 사진 한 장 / 빈 화면)
  view/projection.ts    투영 수식, 파노라마 규격, 시선 칸
  audio.ts              Web Audio 공용 도구 (AudioContext 하나, 파일 불러오기, 페이드·크로스페이드 반복, 모노 출력 자동 전환, stopAllAudio)
  bgm.ts                배경음 (idle.wav + rain.wav 무한 반복)
  amb.ts                환경음 (장소 기본 + amb 큐 + CCTV 잡음, 크로스페이드 반복)
  sfx.ts                효과음 재생 (media.ts SFX 중 file이 있는 것만)
  spatial.ts            좌우 위치: 출입문 쪽·화장실 쪽에 고정된 소리가 시선 방향을 따라 움직임, 걸어가는 소리
  door.ts               출입문 큐: 문 소리 + 문 너머 바깥 빗소리 크로스페이드
  assets/store/         매장 파노라마 pano.webp, 바꿔 끼우는 배경 pano_<id>.webp, 매장 밖 outside.webp
  assets/cuts/          컷씬 그림 (id 이름)
  assets/cctv/          CCTV 장면 그림 (SHOTS id 이름)
  assets/fx/            매장 화면 위 연출 그림 (id 이름, 파노라마와 같은 구도의 투명 그림. 아직 없음)
  assets/photos/        휴대폰 화면 그림 (id 이름)
  styles.css            팔레트(MOOD.md), 세로·가로 레이아웃
public/soundTrack/      배경음·효과음·출입문 소리 파일
scripts/coverage.ts     선택 조합 전수 검사
scripts/cues.ts         큐 시트(docs/CUES.md) 생성
3d/                     매장 3D 블록아웃, 파노라마·컷씬·CCTV 가이드 렌더 (3d/README.md)
```

훅은 `preact/hooks`에서 가져온다. Preact 코어에는 `StrictMode`가 없고, 마운트 때 `autoFocus`를 대신 처리해 주지 않으므로 필요하면 ref로 직접 `focus()`한다.

조작: 대사는 대사창 클릭·터치나 Enter·Space로 한 줄씩 넘긴다. Enter를 누르고 있어도 한 줄만 넘어간다. 선택지는 클릭하거나 숫자키 1~4(숫자패드 포함)로 고른다.

화면 디자인(대사창, 선택지, 타이틀)은 기능 확인용이다. 실제 UI는 Figma에서 확정한 뒤 바꾼다.
