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
| `cctv` | CCTV 모달을 열거나 화면을 바꾼다(열려 있으면 그 칸 그림만 바뀐다). `null`이면 닫는다. 장면이 바뀌면 자동으로 닫힌다. 플레이어가 꺼 둔 상태여도 새 `cctv` 큐가 나오면 다시 열린다(아래 CCTV 모달 참고) |
| `fx` | 매장 화면 위에 얹는 연출 (터진 거품, 안내판, 발자국 …). 시선을 돌려도 제자리에 붙어 있고, 다음 장면에도 남아 있다가 새 장(`chapter`)이 시작되면 사라진다. 같은 `slot`의 연출은 앞의 것을 대신한다(`sign-fridge` → `sign-moved` → `sign-fallen`). `off: true`면 그 연출만, `fx: null`이면 모두 지운다. 매장 밖에서는 안 보인다 |
| `photo` | 휴대폰 화면(메신저·사진 앱) 안의 사진·영상. 매장 화면 위에 휴대폰 틀로 뜬다. `cut`처럼 `hold`줄(기본 1, `"scene"`이면 장면 끝까지) 동안 보이고, `null`이면 닫는다. 장면이 바뀌면 닫힌다 |
| `pano` | 매장 배경을 `BACKDROPS`의 그림으로 바꿔 끼운다. `null`이면 기본 배경. `afterSfx: true`면 같은 줄 효과음이 끝난 뒤 바꾼다 |
| `who` | 다음 대사를 말하는 사람. 대사창에 이름표(점장·나·손님)로 붙는다. 메시지 카드와 회상 대사에는 안 붙인다 |
| `ink` | `"red"`면 다음 대사를 빨간 볼펜 글씨 색으로 보여 준다. 수칙 용지의 볼펜 메모를 그대로 옮긴 대사(INTRO, TRUTH-02)에 붙인다 |
| `sfx` | 효과음. `wait: true`면 소리가 끝날 때까지 대사를 숨기고 멈춘다. `walk: [출발, 도착]`이면 걸음마다 소리 위치와 시선을 옮긴다 |
| `door` | 출입문 `open` / `close`. `open`은 문 소리와 문 너머 바깥 빗소리를 같이 낸다. 빗소리는 `close`까지 장면이 바뀌어도 이어지고, `close`는 문 소리 없이 빗소리만 잦아들게 한다. 매장 화면의 자동문도 `open`이면 열린 그림, `close`면 닫힌 그림으로 짧은 디졸브로 바뀐다. `close`는 같은 줄의 문 소리(`DOOR_SFX`, 보통 `door-close`)가 끝나기 0.7초 전(`DOOR_CLOSE_LEAD`, 파일 끝의 무음은 빼고 소리가 들리는 끝 기준)에 닫히기 시작하고, 그 줄에 문 소리가 없으면 바로 닫힌다 |
| `doorView` | `"open"`이면 소리 없이 매장 화면의 자동문만 열린 그림으로 보여 준다. 그 줄의 문 소리(`DOOR_SFX`, 파일 있는 것)가 끝나기 0.7초 전(`DOOR_CLOSE_LEAD`, 파일 끝의 무음은 빼고 소리가 들리는 끝 기준)에 닫히기 시작한다: 열림 → 닫힘이 한 트랙에 든 `door-open`이면 그 트랙 끝, 닫힘 소리가 따로면 그 트랙 끝. 대사를 넘기거나 장면이 바뀌어도 소리가 끝날 때까지 열려 있고, 그 줄에 문 소리가 없으면(파일 없는 `door-chime` 등) 다음 줄로 넘어갈 때 닫힌다. 장면 첫 줄이면 장면 앞 소리의 문 소리를 따른다. 손님이 드나드는 줄(INTRO 도착·점장 퇴장, Q2 손님 입장·퇴장, TRANSITION-01)에 걸려 있다. `door` 큐로 열려 있는 동안은 계속 열려 있다 |
| `clock` | 장면 중간에 화면 위 시각을 바꾼다 |
| `amb` | 장소 기본 환경음 위에 덧씌우는 환경음. 장면이 바뀔 때까지 겹쳐 반복한다 |

장면 첫 대사 앞에 소리만 먼저 들려줄 때는 장면의 `intro`(`{ cues, wait }`)를 쓴다.

- 장면의 `place: "outside"`부터는 매장 밖이다(Q7-A, Q7-B, Q8-OUT, END-EXIT-IN). 배경은 `outside.webp` 한 장이다(위 매장 화면 절 참고).
- CCTV 모달은 기능 확인용으로 붙어 있다(`src/view/CctvMonitor.tsx`): 4분할 모니터(CAM1 CAM2 / CAM3 CAM4)에서 장면의 카메라 칸을 강조하고 영상 상태(실시간·되돌려 보기·되감기·저장)를 표시한다. 매장 밖에서는 휴대폰으로 받아 보는 화면이라 모니터 틀 없이 그 카메라 한 칸만 띄운다.
  - 장면 그림은 `src/assets/cctv/`에 장면 id 이름(`q8-live.webp`, .png .jpg .avif도 됨)으로 넣으면 코드 수정 없이 지금 장면이 비추는 칸에 깔린다. 지금 25장 모두 있다(1280×720 JPG, 글자·시각 없음 — 화면 위 글자는 게임이 그린다).
  - 나머지 칸은 각 카메라의 실시간 대기 화면(빈 매장)이다. 그림은 `src/assets/cctv/idle/<CAM>.jpg`(CAM1~CAM5, 1280×720, 글자 없음. CAM5 화장실 통로는 상시 칸이 없어 그 장면을 볼 때만 CAM3 칸에 뜬다)이고, 시각은 흐르고 `● REC`가 깜빡이며 옅은 잡음·가끔 깜빡임이 있다(동작 줄이기 설정이면 멈춤). 장면 그림이 없는 칸도 대기 화면을 쓰고, 대기 화면 그림까지 없으면 매장 파노라마를 잘라 흑백으로 쓴다. 시각·REC·CAM 이름은 그 위에 글자로 그린다.
  - 다음 `cctv` 큐로 화면이 바뀌면 모달·모니터는 그대로 있고 바뀐 칸만 짧게 끊겨 바뀐다(강조 칸도 그 카메라로 옮겨 간다). 켜짐 애니메이션과 `cctv-on` 소리는 실제로 열릴 때만 난다. 닫힐 때는 소리 없이 페이드아웃한다(CCTV가 꺼지는 게 아니라 화면만 닫는 것).
  - 플레이어가 끄고 켤 수 있다. 모니터 아래 베젤의 「닫기」 버튼(또는 Esc)으로 닫고, 매장 안에서 계산대 오른쪽 날개 위 CCTV 모니터(시선 「CCTV」 쪽, 87°)를 누르면 다시 켠다. 모니터가 화면에 보이면 은은한 테두리 빛과 키보드용 「CCTV 보기」 버튼이 뜨고, 마우스를 올리면 손가락 모양이 된다. 드래그로 둘러보다가 모니터 위에서 손을 뗀 것은 누른 것으로 치지 않고, 눌러도 대사는 넘어가지 않는다.
    - 큐의 화면이 걸려 있을 때 끄면 다음 `cctv` 큐(뒤 줄의 큐면 같은 id라도)가 나올 때까지 닫혀 있다. 새 큐가 오면 이야기를 위해 다시 저절로 열린다. 그 사이에 모니터를 누르면 지금 큐의 화면으로 켜진다.
    - 큐가 없을 때 모니터를 누르면 네 칸 모두 대기 화면이다. 이렇게 켠 것도 다음 `cctv` 큐·`null` 큐·장면 전환이 오면 풀린다(장면이 바뀌면 닫힌다).
    - 매장 밖(휴대폰으로 받아 보는 화면)에서는 「닫기」 버튼으로 닫을 수만 있다. 누를 모니터가 없어서 다시 켜지는 것은 다음 `cctv` 큐뿐이다. 컷씬이 떠 있는 동안에도 모니터를 누를 수 없다.
    - 모니터 자리는 `src/view/projection.ts`의 `MONITOR`(pano.webp 픽셀 사각형)이고, 누른 화면 좌표를 셰이더와 같은 수식(`screenToPano`)으로 파노라마 좌표로 되돌려 판정한다. 배경 그림을 바꿔 모니터 자리가 달라지면 이 값을 고친다.
- 야간 근무 수칙은 A4 종이 한 장으로 뜬다(`src/view/MemoSheet.tsx`, 내용은 `src/game/rules.ts`). 인쇄된 수칙 6개와 ※ 주석, 그 아래 빨간 볼펜 글씨 두 줄. 손글씨 글꼴은 번들하지 않아서 기기에 나눔손글씨 펜 같은 글꼴이 없으면 기울인 빨간 글씨로 나온다.
  - `{ memo: true }` 큐로 펼치고 `{ memo: false }`로 접는다. INTRO에서 「계산대에는 … A4 용지 한 장이 놓여 있다.」 다음 줄에 펼치고, 「용지를 근무 일지 사이에 끼워 둔다.」에서 접는다. 펼칠 때 `paper` 소리를 낸다.
  - CCTV와 같은 규칙: 「닫기」(또는 Esc)로 접으면 다음 `memo` 큐까지 접혀 있고, 매장 안에서 계산대 오른쪽 날개(CCTV 모니터 왼쪽, 컵 옆)의 근무 일지를 누르거나 키보드용 「근무 수칙 보기」로 언제든 다시 펼친다. 장면이 바뀌면 접힌다.
  - 근무 일지와 용지는 배경 그림에 없어서 `src/assets/store/props/memo.png`(파노라마와 같은 구도의 투명 그림)로 모든 배경 위에 늘 얹는다. 원래 그림 왼쪽 계산대의 용지는 대사창에 가려서 누를 수 없다. 누르는 자리는 `projection.ts`의 `MEMO`.
  - CCTV·수칙·휴대폰 화면 중 하나가 떠 있거나 컷씬이 덮고 있으면 모니터도 근무 일지도 누를 수 없다(한 번에 하나만).
- 계산대 뒤 벽: 배경 그림에서는 파노라마 양 끝(계산대 뒤, 직원 등 뒤 벽)이 과자 선반이었다. `src/assets/store/props/back-wall.png`(원본)과 `back-wall.webp`(게임이 쓰는 것)는 이 자리를 담배 진열장과 빈 벽으로 덮는 같은 구도(2016×780)의 투명 그림이다. 왼쪽 끝은 x 0–77 진열장, 78–97 빈 벽, 오른쪽 끝은 x 1866–1906 빈 벽, 1906–2016 진열장. 진열장 위쪽도 빈 벽이다. 하부장·전자레인지 캐비닛·CCTV 모니터·근무 일지 자리는 원래 그림을 그대로 둔다. `python3 3d/back_wall.py`로 다시 만든다(역투영 방식과 조정 값은 `3d/README.md`).
  - `PanoramaView.tsx`의 `PROPS` 맨 앞이라 가장 아래 층(근무 일지·열린 문·연출보다 아래)이고, 바꿔 끼운 배경(`pano_wSnack` `pano_wSnacks`)에도 똑같이 겹친다. 매장 밖 화면에는 안 나온다.
- 자동문 열림: `src/assets/store/props/door-open.png`는 pano.webp의 출입문 부분(크롭 x 360–820, y 150–610)을 생성 모델로 문만 열린 모습으로 고친 뒤 같은 픽셀 자리에 맞춰(어긋남 0, 색 보정 약 2%) 문 둘레만 잘라 낸 투명 그림이다(POS 모니터 자리는 원본 그대로). 게임은 같은 픽셀을 담은 무손실 `door-open.webp`를 불러온다. 원통형 구도 그대로라 원근 보정 뒤에도 이어 붙인 티가 나지 않는다. `door` 큐로 열려 있는 동안, 그리고 `doorView` 큐의 문 소리가 나는 동안 배경(바꿔 끼운 배경 포함) 위에 겹친다.
  - 카메라별 기준 구도 가이드는 `3d/cuts.py`의 `cctv-cam1` `cctv-cam2` `cctv-cam4` `cctv-cam5f` `cctv-cam5r`로 렌더한다.
- 컷씬은 붙어 있다(`src/view/Cutscene.tsx`). 그림은 `src/assets/cuts/`에 id 이름으로 넣으면 코드 수정 없이 붙는다. 지금 `media.ts`의 `CUTS` 12개 모두 그림이 있다(한 장: `q2a-under` `q4-floor`, 나머지는 두 장). 대본에서 쓰는 것은 `q1d-send` `q2a-under` `q3-fridge` `q4-floor` `q4-phone` `q5d-door` `exit-phone`이고, `q1a-box` `q4a-lock` `go-out` `exit-door` `exit-reflection`은 대본에서 뺐지만 그림은 남아 있다.
  - `q2a-under.webp` 한 장(.gif .png .jpg .avif도 됨, 움직이는 그림 가능) → 그대로 보여 준다
  - `q4-phone.1.jpg` + `q4-phone.2.jpg` 두 장 → 1번을 1.4초 보여 준 뒤 0.6초 동안 2번으로 겹쳐 넘어간다(`SWAP_MS`·`FADE_MS`). `CUTS`의 `swapSfx`가 있으면 넘어갈 때 그 효과음을 낸다
  - 큐에 `frame: N`을 주면 두 장 중 N번만 넘김·효과음 없이 보여 준다. `q1d-send`는 1번(방금 찍은 사진이 뜬 휴대폰 화면)을 `frame: 1`로 띄워 두었다가 「사진을 확대한다.」에서 `frame: 2`(확대한 화면)로 바꾼다. 두 장 모두 `q1d-photo`를 휴대폰 화면 자리에 원근 합성한 것이라 휴대폰 화면(`photo` 큐)은 따로 띄우지 않는다
  - 바로 앞 줄에도 컷씬이 떠 있었으면 매장 화면을 거치지 않고 페이드인 없이 바로 바꾼다
  - `q3-fridge`는 배경에서 폭 28px뿐인 냉장고 문의 손자국을 크게 보여 주는 확대 컷이다. Q3 「다섯 갈래의 손가락 모양이…」부터 3줄 `frame: 1`(손자국), Q3-B 「…가장 긴 손가락 자국이 아래로 늘어나 있다.」부터 3줄 `frame: 2`(가운데 손가락 자국만 아래로 늘어남). 선택지가 뜨는 마지막 줄 전에 닫힌다. fx `handprint`·`finger-slide`는 그대로 함께 걸려 있어 컷이 닫히면 배경에 남는다
    - 두 장 모두 휴대폰 사진 `src/assets/photos/x-fridge.jpg`(720×1281)를 16:9로 잘라(x 0–720, y 192–597) 키워 만든다. `python3 3d/fridge_cut.py`. 사진 오른쪽 아래 유리 반사의 옷자락(EXTRA-05 설정)은 크롭 밖이다. 세로 화면에서는 따로 만든 `q3-fridge.1.tall.webp` `q3-fridge.2.tall.webp`(900×1800, x 160–580, y 58–898)를 써서 손가락 네 개가 다 보인다
  - 파일이 없으면 빈 화면 두 장으로 같은 넘김을 흉내 낸다. 개발 서버에서는 id·설명이 글자로 뜬다
  - 그림은 화면을 꽉 채우도록 잘린다(모바일 세로 / PC 16:9). 중요한 동작은 가운데 세로 띠 안에 둔다
  - 가운데 띠에 다 안 들어가는 컷은 세로 화면용 그림을 따로 둔다: `<id>.tall.webp` 또는 `<id>.1.tall.webp` + `<id>.2.tall.webp`. 게임 영역(iframe)이 가로:세로 3:4 이하일 때만 같은 장 번호의 세로용을 쓰고(`<picture>`의 `media`), 세로용이 없는 장·컷은 보통 그림 그대로다. 지금은 `q3-fridge`만 있다
  - 가이드 렌더는 `3d/cuts.py` (`3d/README.md` 참고)
- 휴대폰 화면은 붙어 있다(`src/view/PhoneScreen.tsx`). 매장 화면·컷씬·CCTV 모달 위, 시각과 대사창 사이에 세로 휴대폰 틀을 띄운다. 그림은 `src/assets/photos/`에 `media.ts` `PHOTOS`의 id 이름(`q4-photo.webp`, .png .jpg .avif .gif도 됨)으로 넣으면 코드 수정 없이 붙는다. 지금 8장 모두 있다(720×1280 JPG).
  - 언제까지 보이는지는 `cut`과 같다: `hold`줄(기본 1, `"scene"`이면 장면 끝까지). 다른 `photo`가 나오면 바뀌고, `{ photo: null }`이면 닫히고, 장면이 바뀌면 닫힌다. 대본에서는 사진을 들여다보는 줄까지만 `hold`로 잡았다(2~5줄)
  - 영상(`-video`)도 지금은 그림 한 장이다. 움직임이 필요하면 움직이는 GIF·WebP로 넣는다
  - 그림은 화면 안에 잘리지 않게(contain) 검은 바탕 위에 맞춘다. 파일이 없으면 어두운 빈 화면이고, 개발 서버에서는 id·설명이 글자로 뜬다
  - 틀은 사진마다 `PHOTOS`의 `device`로 고른다(없으면 `s8`). 둘 다 화면 자리가 투명한 정면 목업 PNG(`src/assets/phone/`)이고, 화면 내용을 그 아래 화면 자리에 깔고 틀을 덮는다
    - `iphone6`: 주인공 자기 휴대폰. 실버 아이폰 6(흰 앞면, 컷씬 `q1d-send`에서 들고 있는 것) `iphone-6.png`(594×1200). 16:9 화면이라 9:16 사진이 꽉 찬다. `q2d-video` `q6c-frame` `out-video` `x-fridge`. `q1d-photo`는 이 틀로 띄우지 않고 컷씬 `q1d-send` 두 장(1번 그대로, 2번 확대)의 휴대폰 화면에 합성해 쓴다
    - `s8`: 주운 휴대폰. 갤럭시 S8(미드나잇 블랙) `galaxy-s8.png`(546×1200). 18.5:9 화면이라 안드로이드 사진 보기처럼 9:16 사진의 위아래가 검게 남는다. `q4-photo` `q4b-zoom`, 그리고 점장이 이전 근무자의 영상을 여는 `truth-01-video`
    - 두 틀은 같은 높이(최대 681px)로 뜨고, 좁은 화면에서는 너비가 먼저 막는다. 틀마다 PNG 크기·화면 자리 위치·모서리 값은 `PhoneScreen.tsx`의 `FRAMES` 한 곳에 있으니, 틀 그림을 바꾸면 그 값도 다시 잰다
- 매장 화면 위 연출(`fx`)은 붙어 있다(`src/view/PanoramaView.tsx`). 그림은 `src/assets/fx/<id>.webp`(.png도 됨)로 넣으면 코드 수정 없이 붙는다. 지금 `FX` 13개 중 3장이 있다: Q3 음료 냉장고의 `can-burst`(유리 안쪽에 터져 흘러내리는 거품) · `handprint`(거품 위 다섯 갈래 손가락 자국) · `finger-slide`(handprint 대신, 가장 긴 손가락 자국만 아래로 늘어남). 셋 다 가운데 냉장고 문 유리(x 943–971, y 348–435) 안에만 칠했고 `python3 3d/fridge_fx.py`로 다시 만든다. 손은 실제 크기로는 5px도 안 돼서 2.4배 키웠지만, 게임 화면에서는 냉장고가 멀어 "거품 위 부채꼴 자국" 정도로만 보인다. 그래서 손자국 대목에는 확대 컷 `q3-fridge`를 함께 띄운다.
  - `pano.webp`와 **같은 240° 원통형 구도·크기(2016×780)의 배경이 투명한 그림**이다. 연출이 있는 자리만 칠하고 나머지는 비워 둔다. 3D 가이드 렌더나 `pano.webp` 위에 겹쳐 그리면 자리가 맞는다
  - 떠 있는 연출을 매장 배경(`pano` 큐로 바꾼 배경 포함) 위에 `media.ts` `FX` 순서대로 겹쳐 한 장으로 원근 보정한다. 그래서 시선을 돌려도 제자리에 붙어 있고, 연출이 바뀔 때 배경처럼 짧게 디졸브된다. 겹치는 일은 연출이 바뀔 때만 한다
  - 파일이 없는 연출은 그리지 않는다. 개발 서버에서는 왼쪽 위 큐 글자에 떠 있는 연출과 「그림 없음」이 뜬다
  - CCTV 칸(파노라마를 잘라 쓰는 칸)에는 연출을 넣지 않는다. 녹화 영상은 연출이 생기기 전 시각이 많고 카메라 구도도 다르기 때문이다
- 소리: 배경음은 `public/soundTrack/`의 `idle.wav`와 `rain.wav`를 결과 전까지 장소와 상관없이 계속 반복한다(`src/bgm.ts`). 효과음(`SFX`)과 환경음(`AMB`)은 `media.ts`의 `file` 칸에 `public/soundTrack/` 파일 이름이 채워진 것만 나고, 비어 있으면 조용히 넘어간다(지금 환경음 파일은 0개). 결과를 보내는 순간 모든 소리를 정리한다.
  - `src/assets/sound/`에 WAV 원본과 확장자만 다른 무손실 FLAC이 있으면 FLAC을 먼저 불러온다. 지원하지 않거나 읽지 못하면 `public/soundTrack/`의 WAV를 사용한다. 원본을 교체할 때 대응하는 FLAC도 갱신한다.
  - 환경음(`src/amb.ts`): 장소 기본 `PLACE_AMB`(매장 안 `store`+`rain-in`, 밖 `rain-out`+`street`)를 끊김 없이 반복하고 장소가 바뀌면 크로스페이드로 바꾼다. `amb` 큐는 그 위에 장면이 바뀔 때까지 겹친다. `duck`이 있는 환경음(`fridge-only`, `cctv-noise`)이 나는 동안 장소 기본 환경음과 배경음을 낮춘다.
  - 빗소리 겹침: 배경음 `rain.wav`는 지금 장소의 `rain-in`/`rain-out`이 실제로 나는 동안 잦아든다. 문 너머 바깥 빗소리(`door`)는 매장 밖에서 `rain-out`이 나는 동안 잦아든다. 파일이 없으면 지금처럼 그대로 난다.
  - 수칙 용지는 펼칠 때(`memo` 큐, 근무 일지를 눌러 펼칠 때) `paper`를 낸다.
  - CCTV 모달은 열릴 때 `cctv-on`을 내고(화면만 바뀔 때는 안 냄, 플레이어가 모니터로 열 때도 냄, 닫을 때는 소리 없음), 열려 있는 동안 `cctv-noise`를 깐다.
- 자리만 잡혀 있는 큐는 이제 없다(`fx`·`photo`·`amb`도 모두 화면·소리에 나온다). 그림·소리 파일이 아직 없는 항목만 휴대폰은 빈 화면, 연출은 안 그림, 환경음·효과음은 무음으로 넘어간다. 개발 서버에서만 화면 왼쪽 위에 현재 큐가 글자로 뜬다. 컷씬과 CCTV 모달의 최종 디자인은 Figma에서 확정한 뒤 만든다(휴대폰 화면 틀은 주인공 휴대폰 아이폰 6, 주운 휴대폰 갤럭시 S8 목업으로 정했다).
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
  game/rules.ts         야간 근무 수칙 용지 내용
  game/media.ts         연출 목록 (컷씬, CCTV 칸·장면, 휴대폰 화면, 화면 연출, 매장 배경, 효과음, 환경음, 말하는 사람)
  view/PanoramaView.tsx 원근 보정 매장 화면
  view/CctvMonitor.tsx  CCTV 모달 (4분할 모니터)
  view/Cutscene.tsx     컷씬 (한 장 / 두 장 넘김 / 빈 화면)
  view/PhoneScreen.tsx  휴대폰 화면 (photo 큐, 휴대폰 틀 안의 사진 한 장 / 빈 화면)
  view/MemoSheet.tsx    야간 근무 수칙 용지 (memo 큐, 근무 일지를 눌러 펼침)
  view/projection.ts    투영 수식, 파노라마 규격, 시선 칸
  audio.ts              Web Audio 공용 도구 (AudioContext 하나, 파일 불러오기, 페이드·크로스페이드 반복, 모노 출력 자동 전환, stopAllAudio)
  bgm.ts                배경음 (idle.wav + rain.wav 무한 반복)
  amb.ts                환경음 (장소 기본 + amb 큐 + CCTV 잡음, 크로스페이드 반복)
  sfx.ts                효과음 재생 (media.ts SFX 중 file이 있는 것만)
  spatial.ts            좌우 위치: 출입문 쪽·화장실 쪽에 고정된 소리가 시선 방향을 따라 움직임, 걸어가는 소리
  door.ts               출입문 큐: 문 소리 + 문 너머 바깥 빗소리 크로스페이드
  assets/store/         매장 파노라마 pano.webp, 바꿔 끼우는 배경 pano_<id>.webp, 매장 밖 outside.webp, props/ 얹는 소품(계산대 뒤 벽, 근무 일지, 열린 자동문)
  assets/cuts/          컷씬 그림 (id 이름)
  assets/cctv/          CCTV 장면 그림 (SHOTS id 이름), idle/ 카메라별 대기 화면 (CAMS id 이름)
  assets/fx/            매장 화면 위 연출 그림 (id 이름, 파노라마와 같은 구도의 투명 그림. 지금 냉장고 연출 3장)
  assets/photos/        휴대폰 화면 그림 (id 이름)
  assets/fonts/         UI 글꼴 Neo둥근모 Code (neodgm_code.woff2, OFL 1.1 — neodgm-OFL.txt)
  styles.css            팔레트(MOOD.md), 세로·가로 레이아웃, 옛날 단말 UI(--retro-*)
public/soundTrack/      배경음·효과음·출입문 소리 파일
scripts/coverage.ts     선택 조합 전수 검사
scripts/cues.ts         큐 시트(docs/CUES.md) 생성
3d/                     매장 3D 블록아웃, 파노라마·컷씬·CCTV 가이드 렌더 (3d/README.md)
```

훅은 `preact/hooks`에서 가져온다. Preact 코어에는 `StrictMode`가 없고, 마운트 때 `autoFocus`를 대신 처리해 주지 않으므로 필요하면 ref로 직접 `focus()`한다.

조작: 대사는 대사창 클릭·터치나 Enter·Space로 한 줄씩 넘긴다. Enter를 누르고 있어도 한 줄만 넘어간다. 선택지는 클릭하거나 숫자키 1~4(숫자패드 포함)로 고른다. CCTV 모달은 Esc나 「닫기」 버튼으로 닫고, 매장 화면의 모니터(또는 「CCTV 보기」)로 켠다. 근무 수칙도 같다: 계산대 오른쪽의 근무 일지(또는 「근무 수칙 보기」)로 펼치고 Esc·「닫기」로 접는다. 「CCTV 보기」·「근무 수칙 보기」·「닫기」 버튼에 포커스가 있을 때는 Enter·Space가 대사 대신 그 버튼을 누른다(`data-native-keys`).

화면 디자인(대사창, 선택지, 타이틀)은 기능 확인용이다. 실제 UI는 Figma에서 확정한 뒤 바꾼다.
