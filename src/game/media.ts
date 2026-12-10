/**
 * 연출 목록: 컷씬, CCTV 장면, 휴대폰 사진·영상 화면, 매장 화면 위 연출, 효과음, 환경음.
 * 대사는 텍스트로만 나온다(목소리 녹음 없음, 스토리 바이블 v4.1).
 *
 * 대본(script.ts)의 큐는 여기 있는 id만 쓸 수 있다(타입 검사).
 * 그림·소리 파일이 생기면 해당 항목의 file 칸을 채운다.
 * 어느 장면에서 쓰이는지는 `pnpm cues`가 docs/CUES.md 로 뽑아 준다.
 *
 * 컷씬·CCTV 모달의 최종 디자인은 Figma에서 확정한 뒤 만든다. 지금은 기능 확인용 틀만 있다.
 * 휴대폰 화면 틀은 사진마다 고른다: 주인공 휴대폰은 아이폰 6, 주운 휴대폰은 갤럭시 S8 목업(PHOTOS의 device, view/PhoneScreen.tsx).
 */
import type { Spot } from "./engine";

type Entry = { desc: string; file?: string };
type Sound = Entry & {
  /** record = 직접 녹음 권장, library = 효과음 라이브러리로 충분 */
  source: "record" | "library";
  /** 볼륨 배율 (기본 1). 파일이 작게 녹음됐을 때 */
  volume?: number;
  /** 파일 앞에서 건너뛸 길이(초). 본 소리 앞에 잡음·여백이 있어 대사보다 늦게 들릴 때 */
  skip?: number;
  /**
   * 소리가 나는 쪽 (src/spatial.ts). left = 출입문·창문 쪽, right = 화장실·CCTV 쪽에 고정돼
   * 시선을 돌리면 좌우가 따라 바뀐다. 없으면 전체에서 들린다(가운데)
   */
  side?: "left" | "right";
  /** 발소리처럼 걸음이 나뉜 소리: 걸음마다 딛는 시각(초, 파일 기준). 큐의 walk로 걸음마다 위치를 옮길 때 쓴다 */
  steps?: number[];
};

// ------------------------------------------------------------------ 컷씬 (1인칭 손 동작)

/**
 * 그림은 file 칸 대신 src/assets/cuts/ 에 id 이름으로 넣으면 바로 붙는다 (view/Cutscene.tsx).
 * - `q1-pickup.gif` (또는 .webp .png .jpg) 한 장: 그대로 보여 준다. 움직이는 GIF·WebP도 된다
 * - `q1-pickup.1.webp` + `q1-pickup.2.webp` 두 장: 1번을 보여 주다가 2번으로 넘어간다
 * - 파일이 없으면 빈 화면(자리 표시)
 * - `q3-fridge.1.tall.webp`처럼 `.tall`을 붙인 그림이 있으면 세로 화면(게임 영역 가로:세로 3:4 이하)에서만 그 장 대신 쓴다
 *
 * swapSfx: 두 장짜리에서 1번 → 2번으로 넘어가는 순간에 낼 효과음 (꺼진 화면 → 켜지는 휴대폰)
 */
type Cut = Entry & { swapSfx?: SfxId };

export const CUTS = {
  "q1d-send": {
    desc: "계산대 뒤에서 내 휴대폰(실버 아이폰 6)을 들고 진열대 쪽을 찍어 점장에게 보낸다. 1번: 화면에 방금 찍은 통로 사진(q1d-photo 합성). 2번: 그 사진을 확대한 화면 — 통로 끝 냉장고 유리 앞의 흐릿한 얼룩",
  },
  "q1a-box": { desc: "과자 두 봉지를 계산대 아래 검수함에 넣고 뚜껑을 닫는다" },
  "q2a-under": { desc: "직원 쪽에서 계산대 아래를 살핀다. 전선·박스 사이, 통로 가까운 바닥에 물방울 세 개" },
  "q3-fridge": {
    desc: "음료 냉장고 유리문 확대. 1번: 안쪽 거품에 남은 손가락 자국(손바닥 없음). 2번: 같은 구도에서 가운데(가장 긴) 손가락 자국만 아래로 길게 늘어나고 위쪽은 깨끗이 지워짐 (fx handprint·finger-slide 대목, 각각 frame으로 한 장씩)",
  },
  "q4-floor": { desc: "계산대 아래 직원 쪽 바닥에 화면이 꺼진 검은 휴대폰이 떨어져 있다. 위로 연두색 계산대 상판" },
  "q4-phone": {
    desc: "바닥의 검은 휴대폰(정체불명)을 집어 든다. 꺼져 있던 화면이 켜지며 사진 앱에 열린 사진 속에 지금의 내가 찍혀 있다",
    swapSfx: "phone-on",
  },
  "q4a-lock": { desc: "휴대폰을 분실물 보관함에 넣고 잠근다" },
  "q5d-door": { desc: "통로 쪽에서 화장실 문 아래를 살핀다. 물기 있는 타일 위로 통로 쪽을 향한 발자국 흔적이 나타난다" },
  "go-out": { desc: "계산대에서 나와 자동문을 지나 매장 밖으로 나간다 (실외 배경으로 넘어감)" },
  "exit-door": { desc: "밝은 도로 쪽으로 가려고 자동문을 통과한다. 등 뒤에서 젖은 신발이 타일에 닿는 소리" },
  "exit-phone": {
    desc: "어두운 밤길에서 손에 든 휴대폰. 꺼져 있던 화면이 켜지는 소리와 함께 하얗게 밝아진다",
    swapSfx: "phone-on",
  },
  "exit-reflection": { desc: "(END-EXIT 마지막) 손에 든 휴대폰 화면이 저절로 꺼지고, 검은 화면에 내 얼굴과 어깨 바로 뒤 젖은 소매 끝이 비친다. 소매 끝에서 물이 한 방울 떨어진다" },
} satisfies Record<string, Cut>;
export type CutId = keyof typeof CUTS;

// ------------------------------------------------------------------ CCTV 모달

/**
 * 매장 천장 카메라. 위치·구도는 3d/cuts.py의 cctv-cam* 가이드와 같다.
 * 모니터는 4분할 CAM1 CAM2 / CAM3 CAM4. CAM5(화장실 통로)는 상시 칸이 없고, 그 카메라 장면을 볼 때만 CAM3 칸에 띄운다
 * (녹화기에서 칸마다 채널을 골라 돌려 보는 것처럼)
 */
export const CAMS = {
  CAM1: "계산대 위 — 계산대 너머 손님 자리와 왼쪽 출입문 쪽을 내려다봄. 계산대 아래는 사각지대",
  CAM2: "과자 진열대 통로 — 매장 안쪽 오른쪽 구석에서 계산대 쪽을 봄",
  CAM3: "음료 냉장고 앞 통로 — 매장 가운데에서 안쪽 벽 음료 냉장고를 봄",
  CAM4: "출입문 — 유리 자동문·매트·창가 바 테이블",
  CAM5: "화장실 통로 — 통로 입구에서 끝의 화장실 문(옆에 창고 문)을 봄. 모니터에 상시 칸이 없다",
} as const;
export type CamId = keyof typeof CAMS;

type Shot = Entry & {
  cam: CamId;
  /** live = 실시간, replay = 조금 전 영상, rewind = 오래 되감기, saved = 저장된 영상 */
  mode: "live" | "replay" | "rewind" | "saved";
};

export const SHOTS = {
  "q2c-replay": { cam: "CAM1", mode: "replay", desc: "손님이 계산대 앞에서 한 발 물러난다. 카운터 아래는 가려져 안 보이고, 카운터 바깥 바닥을 길쭉한 그림자가 잠깐 스친다" },
  "q4d-replay": { cam: "CAM1", mode: "replay", desc: "직원이 음료 진열대로 자리를 비운 사이, 카운터 바깥 바닥에 검은 물체가 나타나 카운터 아래 가려진 공간으로 미끄러지듯 들어가 사라진다" },
  "q7c-door": { cam: "CAM4", mode: "replay", desc: "05:48:12 마지막 손님이 자동문을 나선다. 문이 열린 채 아무도 없는 출입구" },
  "q7c-print": { cam: "CAM4", mode: "replay", desc: "05:48:15 같은 구도. 아무도 지나가지 않았는데 문턱 안쪽 타일에 젖은 발자국 하나가 생겨 있다 (발끝은 매장 안쪽)" },
  "q6a-capture": { cam: "CAM1", mode: "live", desc: "점장이 보낸 캡처. 계산대 앞에 고개 숙인 사람, 소매가 짙게 젖고 신발 주위 바닥이 어둡다 (실제 계산대 앞엔 영수증 한 장뿐)" },
  "q8-live": { cam: "CAM1", mode: "live", desc: "계산대 앞에 젖은 옷을 입은 사람이 고개를 숙이고 서 있다 (실제 계산대 앞은 비어 있음)" },
  "q8-live-up": { cam: "CAM1", mode: "live", desc: "그 사람이 고개를 들어 카메라를 본다" },
  "q8a-live": { cam: "CAM1", mode: "live", desc: "그 사람이 고개를 숙이고 손을 카운터 위에 올리는 듯한 자세" },
  "q8b-save": { cam: "CAM1", mode: "live", desc: "고개를 든 장면에서 화면 저장 (저장 표시)" },
  "q8c-rewind": { cam: "CAM2", mode: "rewind", desc: "02:11 진열대 앞에 사람이 서 있다. 젖은 소매 끝이 선반 가까이 보이고, 손을 거두는 순간 봉지가 떨어진다" },
  "q8c-0200": { cam: "CAM1", mode: "rewind", desc: "02:00 직원이 출근하는 순간. 화면 가장자리, 계산대 앞에 이미 누군가 서 있다" },
  "rec-0150": { cam: "CAM1", mode: "saved", desc: "01:50 점장이 계산대 뒤에서 일지를 쓴다. 카운터 앞에 젖은 옷을 입은 사람. 점장은 그쪽을 한 번도 보지 않는다" },
  "rec-snack": { cam: "CAM2", mode: "saved", desc: "02:11 과자봉지가 떨어진 곳 옆에 젖은 소매" },
  "rec-fridge": { cam: "CAM3", mode: "saved", desc: "02:46 냉장고 사고 직전, 통로 반대편에 같은 옷차림의 사람. 냉장고 유리 앞을 지나간 기록은 없다" },
  "rec-restroom": { cam: "CAM5", mode: "saved", desc: "03:37 닫힌 화장실 문 앞에 사람이 잠시 서 있다 (화장실 내부는 안 찍힘)" },
  "rec-0200": { cam: "CAM1", mode: "saved", desc: "02:00 자동문이 열리고 직원이 들어온다. 카운터 앞의 사람이 점장에게서 몸을 돌려 출입문 쪽을 보고, 직원이 걷는 동안 고개가 따라 움직인다" },
  "x-witness": { cam: "CAM1", mode: "saved", desc: "(추가 장면 EXTRA-02) 영상 속 손님의 소매 끝이 젖어 있고 손등이 잠깐 보인다" },
  "x-angle": { cam: "CAM1", mode: "saved", desc: "(추가 장면 EXTRA-03) 03:14 카운터 옆쪽으로 젖은 소매가 들어갔다가 사라진다. 하단은 사각지대" },
  "truth-door": { cam: "CAM4", mode: "saved", desc: "(END-EXIT, TRUTH-EXIT) 05:58:04 문이 닫히기 직전, 젖은 옷자락이 프레임을 지나간다" },
  "exit-0558": { cam: "CAM4", mode: "saved", desc: "(END-EXIT-IN, TRUTH-EXIT) 05:58:02 직원이 혼자 자동문을 나선다" },
  "exit-0558-empty": { cam: "CAM4", mode: "saved", desc: "(END-EXIT-OUT) 05:58:04 아무도 없는 출입구에서 자동문이 열렸다가 닫힌다" },
  "exit-0549": { cam: "CAM4", mode: "saved", desc: "(END-EXIT-OUT, TRUTH-EXIT) 05:49:02 직원이 처마 아래로 나간다" },
  "call-twin-in": { cam: "CAM1", mode: "live", desc: "(END-CALL-IN 마지막) 카운터 옆에 휴대폰을 귀에 댄 직원, 바로 등 뒤에 젖은 소매의 사람이 같은 자세로 빈손을 귀에 대고 서 있다" },
  "call-twin-out": { cam: "CAM4", mode: "live", desc: "(END-CALL-OUT 마지막) 처마 아래 휴대폰을 귀에 댄 직원, 유리문 바로 안쪽에 젖은 소매의 사람이 같은 자세로 유리 한 장을 사이에 두고 등 뒤에 서 있다" },
  "truth-call": { cam: "CAM1", mode: "saved", desc: "(TRUTH-CALL) 한 달 전. 휴대폰을 귀에 댄 이전 근무자 옆에 젖은 옷의 사람이 같은 자세로 서 있고, 고개 끄덕임도 한 박자 늦게 따라 한다" },
} satisfies Record<string, Shot>;
export type ShotId = keyof typeof SHOTS;

// ------------------------------------------------------------------ 휴대폰 사진·영상 화면

/**
 * 메신저·사진 앱 안에 들어가는 그림. 매장 화면 위에 휴대폰 틀로 띄운다 (view/PhoneScreen.tsx).
 * 그림은 file 칸 대신 src/assets/photos/ 에 id 이름(`q4-photo.webp`, .png .jpg .avif .gif도 됨)으로 넣으면 바로 붙는다.
 * 영상(-video)도 지금은 그림 한 장으로 보여 준다. 움직임이 필요하면 움직이는 GIF·WebP로 넣는다.
 * 파일이 없으면 어두운 빈 화면.
 *
 * device: 어느 휴대폰 틀에 띄우는지 (없으면 s8)
 * - iphone6: 주인공 자기 휴대폰(실버 아이폰 6, 흰 앞면 — 컷씬 q1d-send에서 들고 있는 것). 직접 찍었거나 받아 본 사진·영상
 * - s8: 주운 휴대폰(갤럭시 S8)과 그 밖의 휴대폰
 * 틀 그림은 src/assets/phone/(iphone-6.png, galaxy-s8.png), 화면 자리 값은 PhoneScreen.tsx의 FRAMES
 */
export type PhoneDevice = "iphone6" | "s8";
type Photo = Entry & { device?: PhoneDevice };

export const PHOTOS = {
  "q1d-photo": {
    device: "iphone6",
    desc: "(Q1-D) 점장에게 보낸 과자 진열대 사진. 통로 끝 냉장고 유리 앞에 사람 어깨 같은 흐릿한 얼룩. 휴대폰 화면으로 띄우지 않고 컷씬 q1d-send 두 장의 휴대폰 화면에 합성해 쓴다 (원본 보관용)",
  },
  "q2d-video": { device: "iphone6", desc: "(Q2-D) 카운터 아래를 찍은 영상. 전선과 박스뿐, 아무도 없다" },
  "q4-photo": { device: "s8", desc: "(Q4) 주운 휴대폰 속 사진. 계산대 아래 바닥에서 올려다본 각도로 찍힌 지금의 나. 앞쪽 카운터 모서리에 물방울 하나" },
  "q4b-zoom": { device: "s8", desc: "(Q4-B) 사진 확대. 카운터 모서리에 맺힌 물방울" },
  "q6c-frame": { device: "iphone6", desc: "(Q6-C) 영상 통화가 멈춘 한 프레임. 빈 카운터 앞, 화면 가장자리에 젖은 소매 끝" },
  "out-video": { device: "iphone6", desc: "(Q8-OUT-A) 유리문 밖에서 찍은 영상. 유리 반사 너머 카운터 앞에 누군가 서 있다" },
  "x-fridge": { device: "iphone6", desc: "(EXTRA-05) 냉장고 손자국 사진. 바깥 유리 반사 속에 짙은 옷자락 같은 것" },
  // 점장이 이전 근무자의 영상을 열어 보여 주는 장면이라 주인공 휴대폰이 아니다. 기본(s8)으로 둔다
  "truth-01-video": { device: "s8", desc: "(TRUTH-01) 이전 근무자가 찍은 영상. 텅 빈 카운터와 호출벨" },
} satisfies Record<string, Photo>;
export type PhotoId = keyof typeof PHOTOS;

// ------------------------------------------------------------------ 매장 화면 위 연출 (배경은 그대로, 위에 얹는 그림·움직임)

/**
 * 그림은 file 칸 대신 src/assets/fx/<id>.webp (또는 .png) 로 넣으면 바로 붙는다 (view/PanoramaView.tsx).
 * pano.webp와 같은 240° 원통형 구도·크기(2016×780)의 **배경이 투명한** 그림이고, 연출이 있는 자리만 칠한다
 * (3D 가이드 렌더나 pano.webp 위에 겹쳐 그리면 자리가 맞는다). 매장 배경에 겹친 한 장을 원근 보정하므로 시선을 돌려도 제자리에 붙어 있다.
 * 여러 개가 함께 떠 있으면 이 목록 순서대로 겹친다(뒤에 있는 것이 위). 파일이 없으면 아무것도 그리지 않는다.
 *
 * slot: 같은 slot의 연출이 새로 나오면 앞의 것을 대신한다 (안내판 세움 → 밀림 → 쓰러짐처럼 같은 물건의 다른 상태)
 */
type Fx = Entry & { slot?: string };

export const FX = {
  "can-burst": { desc: "음료 냉장고 유리 안쪽에 터진 탄산 거품이 흘러내림" },
  handprint: { slot: "fridge-hand", desc: "거품 사이 유리 안쪽에 남은 다섯 갈래 손가락 자국 (손바닥 부분은 거의 없음)" },
  "finger-slide": {
    slot: "fridge-hand",
    desc: "가장 긴 손가락 자국이 아래로 늘어나 있고 그 자국만 위쪽이 깨끗이 지워져 있음 (사진 비교 컷. 움직이는 모습은 보여주지 않음). handprint를 대신한다",
  },
  "sign-fridge": { slot: "fridge-sign", desc: "냉장고 앞 사용 중지 안내판" },
  "sign-moved": { slot: "fridge-sign", desc: "안내판이 옆으로 조금 옮겨져 있음" },
  "sign-fallen": { slot: "fridge-sign", desc: "안내판이 바닥에 쓰러져 있음" },
  "water-door": { desc: "화장실 문 아래로 물이 조금씩 흘러나옴" },
  footprint: { slot: "footprint", desc: "화장실 앞, 바깥쪽을 향한 젖은 발자국 하나" },
  "footprint-door": { slot: "footprint", desc: "출입문 근처의 같은 젖은 발자국" },
  "sign-restroom": { desc: "화장실 통로 사용 중지 안내판" },
  "wet-floor-door": { desc: "매트에는 손님들이 묻혀 온 빗물 얼룩. 그와 이어지지 않고 매트에서 한 걸음 떨어진 마른 타일에서 시작해 매장 안쪽으로 난 젖은 자국" },
  "door-stuck": { desc: "자동문이 닫히지 않고 열려 있음" },
  "sensor-on": { desc: "자동문 위 센서 불이 켜짐" },
} satisfies Record<string, Fx>;
export type FxId = keyof typeof FX;

/**
 * 떠 있던 연출(active)에 fx 큐를 차례로 적용한다. 규칙은 아래 Cue 설명의 fx.
 * 바뀐 것이 없으면 받은 배열을 그대로 돌려준다
 */
export function applyFx(active: readonly FxId[], cues: readonly Cue[]): readonly FxId[] {
  const slot = (id: FxId) => (FX as Record<FxId, Fx>)[id].slot;
  let out = active;
  for (const c of cues) {
    if (!("fx" in c)) continue;
    if (c.fx === null) {
      out = [];
      continue;
    }
    const id = c.fx;
    const kept = out.filter((x) => x !== id && !(slot(id) && slot(x) === slot(id)));
    out = c.off ? kept : [...kept, id];
  }
  return out;
}

// ------------------------------------------------------------------ 매장 배경 바꿔 끼우기

/**
 * 매장 파노라마의 다른 상태. 그림은 src/assets/store/pano_<id>.webp (view/PanoramaView.tsx).
 * pano.webp와 같은 구도·크기(2016×780)로 만든 원통형 파노라마여야 하고, 시선을 돌려도 그대로 따라온다
 */
export const BACKDROPS = {
  wSnack: { desc: "과자 진열대 앞 통로 바닥에 떨어진 과자봉지 하나" },
  wSnacks: { desc: "과자 진열대 앞 통로 바닥에 떨어진 과자봉지 두 개" },
} satisfies Record<string, Entry>;
export type BackdropId = keyof typeof BACKDROPS;

// ------------------------------------------------------------------ 효과음

/** file 칸 = public/soundTrack/ 안의 파일 이름. 채워진 효과음만 실제로 난다 (src/sfx.ts) */
export const SFX = {
  // 직접 녹음 권장: 반복해서 나오고 게임의 정체성이 되는 소리
  bell: { source: "record", desc: "계산대 호출벨 '띵'", file: "bell.mp3" },
  "bell-far": { source: "record", desc: "유리문 너머로 먹먹하게 들리는 호출벨" },
  "bell-phone": { source: "record", desc: "전화기 너머로 들리는 호출벨" },
  "door-chime": { source: "record", side: "left", desc: "자동문 차임 '띵동' (실제 체인점 차임과 겹치지 않게)" },
  "door-open": { source: "record", side: "left", desc: "자동문 열림 모터", file: "door-open.wav" },
  "door-open-dry": { source: "record", side: "left", desc: "자동문 열림, 빗소리 없음. 마지막 손님 장처럼 바깥 빗소리가 따로 깔려 있을 때", file: "door-open(without-rain).wav" },
  "door-close": { source: "record", side: "left", desc: "자동문 닫힘" },
  "door-close-dry": { source: "record", side: "left", desc: "자동문 닫힘, 빗소리 없음. 바깥 빗소리가 따로 깔려 있을 때 (닫히려다 다시 열리는 대목)", file: "door-close(without-rain).wav" },
  "wet-step": { source: "record", desc: "매장 타일 위 젖은 신발 '철벅'" },
  "wet-step-out": { source: "record", desc: "젖은 바깥 길 위 '철벅'" },
  "snack-drop": { source: "record", desc: "과자봉지가 바닥에 떨어지는 '툭'", file: "drop.wav", skip: 0.18 },
  "snack-rustle": { source: "record", desc: "과자봉지 구겨지는 '바스락'", file: "crisp.wav" },
  // 라이브러리로 충분
  "counter-drop": { source: "library", desc: "계산대 쪽에서 물건이 떨어지는 소리", file: "drop2.wav", skip: 0.45 },
  "box-lid": { source: "library", desc: "보관함 뚜껑 여닫기" },
  "box-shutter": {
    source: "library",
    desc: "잠긴 보관함 안에서 먹먹하게 들리는 카메라 '찰칵'",
    // 먹먹하게, 작게 만든 파일이라 볼륨은 그대로
    file: "box_shutter.wav",
  },
  "phone-on": { source: "library", desc: "휴대폰 화면이 켜지는 소리", file: "mobile_phone.mp3" },
  // 들릴 듯 말 듯 작게
  "phone-shutter": { source: "library", desc: "내 휴대폰 카메라 셔터", file: "camera.mp3", volume: 0.25 },
  msg: { source: "library", desc: "메시지 알림" },
  "msg-sent": { source: "library", desc: "메시지 '전송됨' 소리. msg와 짝을 이루되 더 가볍게 (END-WAIT: 내가 보내지 않은 메시지)" },
  "video-call": { source: "library", desc: "영상 통화 연결 신호음" },
  "phone-sleep": { source: "library", desc: "휴대폰 화면 꺼지는 작은 '딸깍' (선택. 무음이 더 무서우면 안 씀)" },
  "phone-vibe": { source: "library", desc: "휴대폰 진동 (전화 옴)" },
  scan: { source: "library", desc: "바코드 스캔·POS" },
  "plastic-bag": { source: "library", desc: "비닐봉지" },
  paper: { source: "library", desc: "종이 메모 펴기·접기" },
  drip: { source: "library", desc: "물방울 '톡'" },
  glitch: { source: "library", desc: "휴대폰 영상 글리치 '탁'" },
  "can-burst": { source: "library", desc: "캔 터짐 '펑!' + 탄산 거품", file: "short_bomb.mp3" },
  "sign-set": { source: "library", desc: "안내판 세우기" },
  flush: { source: "library", side: "right", desc: "물 내림 '쏴아아'", file: "toilet-flush.wav" },
  knock: { source: "library", side: "right", desc: "문 안쪽 노크 '똑. 똑. 똑.'", file: "knock.mp3" },
  "knock-glass": { source: "record", desc: "등 뒤 진열장 유리를 손가락 마디로 '똑. 똑. 똑.' knock과 같은 간격, 더 딱딱하고 맑게 (Q5-A)" },
  "water-seep": { source: "library", side: "right", desc: "문 아래로 물 흐르는 소리" },
  "steps-behind": { source: "library", side: "right", desc: "문 바로 뒤 발소리", file: "footstep.wav" },
  footstep: {
    source: "library",
    desc: "다가오는 발소리 6걸음",
    file: "footstep.wav",
    steps: [0.215, 1.135, 1.955, 2.885, 3.705, 4.64],
  },
  "sensor-beep": { source: "library", side: "left", desc: "출입 센서 감지음" },
  // CCTV 모달: 열 때 소리(cctv-on)는 모달이 알아서 낸다 (view/CctvMonitor.tsx). 닫을 때와 화면만 바뀔 때는 소리가 없다
  "cctv-on": { source: "library", desc: "CCTV 모니터 켜짐 (모달 열림)" },
  "cctv-rewind": { source: "library", desc: "녹화 영상 되감기" },
  "cctv-save": { source: "library", desc: "화면 저장 비프음" },
} satisfies Record<string, Sound>;
export type SfxId = keyof typeof SFX;
/**
 * 자동문 소리 트랙. 매장 화면의 자동문 그림은 이 소리가 끝나기 DOOR_CLOSE_LEAD초 전에 닫히기 시작한다 (door: "close", doorView 큐).
 * door-open처럼 열림 → 빗소리 → 닫힘이 한 파일에 든 트랙이면 그 끝, 닫힘만 든 트랙(door-close)이면 닫힘이 끝날 때가 기준이다
 */
export const DOOR_SFX: readonly SfxId[] = ["door-chime", "door-open", "door-open-dry", "door-close", "door-close-dry"];
/** 자동문 그림을 문 소리가 끝나기 몇 초 전에 닫힌 그림으로 바꾸기 시작할지. 끝 = 파일 끝의 무음을 뺀, 소리가 들리는 끝 */
export const DOOR_CLOSE_LEAD = 0.7;

/**
 * 큰 소리에 맞춰 휴대폰을 짧게 떨게 한다 (navigator.vibrate, 지원하는 기기에서만. 숫자 = ms, 배열 = 진동·쉼 번갈아).
 * 소리 파일이 없어도 떤다 (phone-vibe처럼 진동 자체가 소리인 것). 한 번에 0.6초를 넘기지 않는다
 */
export const SFX_BUZZ: Partial<Record<SfxId, number | number[]>> = {
  "can-burst": 140,
  knock: [40, 170, 40, 170, 40],
  "knock-glass": [30, 170, 30, 170, 30],
  bell: 25,
  "phone-vibe": [180, 90, 180],
  "counter-drop": 35,
  "box-shutter": 25,
  "steps-behind": [30, 120, 30],
};

// ------------------------------------------------------------------ 플레이어 동작 (act 큐)

/**
 * 대사 중간에 플레이어가 직접 하는 짧은 동작. 대사창 위(휴대폰 화면 자리)에 뜨고, 다 하면 다음 줄로 넘어간다 (view/ActPrompt.tsx).
 * 분기·점수와는 상관없다. 키보드는 스페이스·엔터, 자동 넘기기에서는 줄 시간 + 조금 뒤에 저절로 끝난다.
 * - tap: 깜박이는 자리를 한 번 누른다
 * - rub: 김 서린 유리를 문질러 닦는다 (스페이스·엔터는 세 번)
 * - hold: 누르고 있는다 (ms 동안, 심장 박동처럼 떨림). 일찍 떼면 처음부터
 * - swipe: 손잡이를 오른쪽 끝까지 민다
 * - reply: 메신저 입력칸의 답장을 눌러 보낸다. 보낼 글은 바로 다음 대사의 [나] 말풍선
 * sfx = 다 했을 때 내는 소리 (파일이 없으면 조용히)
 */
type Act = { kind: "tap" | "rub" | "hold" | "swipe" | "reply"; label: string; desc: string; ms?: number; sfx?: SfxId; who?: string };
export const ACTS = {
  "pick-snack": { kind: "tap", label: "봉지 줍기", desc: "Q1: 통로에 떨어진 과자봉지를 눌러 줍는다", sfx: "snack-rustle" },
  "reply-q1d": { kind: "reply", label: "답장 보내기", desc: "Q1-D: 점장 메시지에 답장을 보낸다", sfx: "msg-sent" },
  "wipe-glass": { kind: "rub", label: "문질러서 바깥 유리 닦기", desc: "Q3: 냉장고 바깥 유리를 닦아 본다 (자국은 안쪽에 있어 지워지지 않는다)" },
  "pick-phone": { kind: "tap", label: "휴대폰 집어 들기", desc: "Q4: 계산대 아래 휴대폰을 집어 든다" },
  "reply-q4c": { kind: "reply", label: "답장 보내기", desc: "Q4-C: 점장 메시지에 답장을 보낸다", sfx: "msg-sent" },
  "listen-door": { kind: "hold", label: "누른 채로 귀 기울이기", desc: "Q5: 화장실 문 앞에서 숨죽이고 듣는다", ms: 1800 },
  "answer-call": { kind: "swipe", label: "밀어서 전화 받기", desc: "TRANSITION-03 → Q6: 점장의 전화를 받는다", who: "점장님" },
} satisfies Record<string, Act>;
export type ActId = keyof typeof ACTS;
export type ActDef = Act;

// ------------------------------------------------------------------ 환경음 (반복)

/**
 * file 칸 = public/soundTrack/ 안의 파일 이름. 채워진 환경음만 끊김 없이(크로스페이드) 반복한다 (src/amb.ts).
 * 장소 기본(PLACE_AMB)은 장소가 바뀔 때 크로스페이드로 바뀌고, amb 큐는 그 위에 장면이 바뀔 때까지 겹친다.
 * cctv-noise는 CCTV 모달이 열려 있는 동안 모달이 알아서 튼다.
 *
 * 빗소리 겹침 규칙: 배경음 rain.wav(bgm.ts)는 지금 장소의 빗소리(rain-in / rain-out)가 실제로 나기 시작하면 잦아든다.
 * 문 너머 바깥 빗소리(door.ts)는 매장 밖에서 rain-out이 나는 동안 잦아든다. file이 없으면 지금처럼 그대로 난다.
 */
type Ambience = Sound & {
  /**
   * 이 환경음이 나는 동안 장소 기본 환경음과 배경음(bgm.ts)을 이 배율로 낮춘다 (0 = 끈다).
   * 이 환경음의 file이 있을 때만 낮춘다
   */
  duck?: number;
};

export const AMB = {
  store: { source: "library", desc: "형광등 웅웅 + 냉장고 컴프레서. 매장 안 기본" },
  "rain-in": { source: "library", desc: "유리 너머 빗소리. 매장 안 기본" },
  "fridge-only": { source: "library", desc: "다른 소리가 빠지고 냉장고 작동음만 (TRANSITION-01)", duck: 0 },
  "rain-out": { source: "library", desc: "바깥 빗소리, 젖은 길. 매장 밖 기본" },
  street: { source: "record", desc: "새벽 거리 (가능하면 실제 편의점 앞 현장 녹음)" },
  "cctv-noise": { source: "library", desc: "녹화 영상 잡음. CCTV 모달이 열려 있는 동안, 매장 소리는 낮춘다", duck: 0.4 },
} satisfies Record<string, Ambience>;
export type AmbId = keyof typeof AMB;

/** 장소별 기본 환경음 */
export const PLACE_AMB: Record<Place, AmbId[]> = {
  inside: ["store", "rain-in"],
  outside: ["rain-out", "street"],
};
export type Place = "inside" | "outside";

// ------------------------------------------------------------------ 말하는 사람

/** 대사창 위에 붙는 이름표. 바이블의 '점장: / 나: / 손님:' 표기와 같다. 메시지 카드([점장님] …)와 회상 대사에는 안 붙인다 */
export const SPEAKERS = {
  manager: "점장",
  player: "나",
  guest: "손님",
} as const;
export type Speaker = keyof typeof SPEAKERS;

// ------------------------------------------------------------------ 큐: 대본 줄 사이에 끼워 넣는 연출 지시

/**
 * 대본 lines 안에서 대사 바로 앞에 둔다. 그 대사가 화면에 나올 때 실행된다.
 * - cut: 매장 화면을 덮고 컷씬을 띄운다. hold = 이 대사부터 몇 줄 동안 보일지 (기본 1). 장면이 바뀌면 닫힌다.
 *   hold: "scene" 이면 장면 끝까지(그 사이 다른 컷씬이 나오면 그쪽으로 바뀐다).
 *   frame: N 이면 두 장짜리 중 N번 그림만 넘김·효과음 없이 바로 보여 준다 (앞 장면의 컷씬을 이어 갈 때, 화면이 다시 꺼질 때)
 * - cctv: 모달을 열거나 장면을 바꾼다. null 이면 닫는다. 장면(노드)이 바뀌면 자동으로 닫힌다 (다음 장면 첫 줄에 cctv 큐가 있으면 그대로 열려 있다).
 *   이미 열려 있으면 모달·모니터는 그대로 두고 그 카메라 칸의 그림만 바뀐다(짧게 끊김). 켜짐·꺼짐 소리와 애니메이션은 실제로 열고 닫힐 때만.
 *   나머지 칸은 각 카메라의 실시간 대기 화면(빈 매장, src/assets/cctv/idle/)이다.
 *   플레이어도 끄고 켤 수 있다 (App.tsx Play):
 *   · 모달의 닫기 버튼(또는 Esc)으로 닫는다. 큐의 화면이 아직 걸려 있어도 다음 cctv 큐(같은 id라도 뒤 줄의 큐)가 나올 때까지 닫혀 있다.
 *     새 cctv 큐가 나오면 플레이어가 꺼 뒀어도 이야기를 위해 다시 저절로 열린다
 *   · 매장 안에서 계산대 오른쪽 CCTV 모니터를 누르거나(또는 그쪽을 볼 때 뜨는 「CCTV 보기」) 다시 켠다.
 *     큐의 화면이 걸려 있으면 그 화면을, 없으면 네 칸 모두 대기 화면을 보여 준다.
 *     이렇게 켠 것은 다음 cctv 큐·null 큐·장면 전환이 오면 풀리고 큐를 따른다 (대기 화면만 켜 둔 것도 장면이 바뀌면 닫힌다)
 *   · 매장 밖(place: "outside", 휴대폰으로 받아 보는 화면)에는 누를 모니터가 없다. 닫기 버튼으로 닫을 수는 있지만 다시 켜는 것은 다음 cctv 큐뿐이다
 *   · 컷씬이 떠 있는 동안에는 모니터를 누를 수 없다
 * - amb: 장소 기본 환경음 위에 덧씌운다. 장면이 바뀌면 풀린다 (src/amb.ts)
 * - photo: 매장 화면(컷씬·CCTV 모달 위) 위에 휴대폰 화면(메신저·사진 앱)을 띄우고 그 안에 사진·영상을 보여 준다.
 *   cut과 같은 규칙: hold = 이 대사부터 몇 줄 동안 보일지 (기본 1), "scene" 이면 장면 끝까지.
 *   그 사이 다른 photo가 나오면 그쪽으로 바뀌고, photo: null 이면 바로 닫는다. 장면이 바뀌면 닫힌다.
 *   (사진을 보는 동안 hold로 잡고, 휴대폰을 내려놓거나 실제 매장을 보는 줄에서 끝나게 둔다)
 * - memo: 야간 근무 수칙 용지(src/game/rules.ts)를 펼친다(true)·접는다(false). CCTV 모달과 같은 자리(시각과 대사창 사이)에 뜨고
 *   펼칠 때 종이 소리(paper)를 낸다. 장면이 바뀌면 접힌다. CCTV와 같은 규칙으로 플레이어도 다룬다:
 *   · 닫기(또는 Esc)로 접으면 다음 memo 큐까지 접혀 있다
 *   · 매장 안에서 계산대 오른쪽(CCTV 모니터 왼쪽)의 근무 일지를 누르거나 「근무 수칙 보기」로 언제든 다시 펼친다.
 *     이렇게 펼친 것은 다음 memo 큐·장면 전환에서 풀린다
 *   · CCTV·수칙·휴대폰 화면 중 하나가 떠 있거나 컷씬이 덮고 있으면 모니터·근무 일지를 누를 수 없다
 * - seek: "memo" | "cctv": 이 줄에서 진행을 멈추고, 플레이어가 직접 시선을 돌려 계산대의 수칙 용지(memo)나 CCTV 모니터(cctv)를
 *   눌러 열어야 다음 줄로 넘어간다. 그 물건이 화면 밖이면 그쪽 가장자리에 「오른쪽을 눌러 돌아보기」 힌트가 뜬다.
 *   연 용지는 다음 memo 큐(보통 { memo: false })까지, 연 CCTV(대기 화면)는 다음 cctv 큐(보통 { cctv: null })까지 열려 있다
 * - turn: 이 줄에서 진행을 멈추고, 플레이어가 직접 그 방향(Spot)으로 돌아봐야 다음 줄로 넘어간다. 그쪽 가장자리에 힌트가 뜬다.
 *   (튜토리얼: 오른쪽 계산대 끝에서 수칙을 다 본 뒤 매장 안쪽으로 다시 돌아보게)
 * - act: 이 줄을 보여 준 채 진행을 멈추고, 플레이어가 그 동작(ACTS: 누르기·문지르기·누르고 있기·밀기·답장)을 해야 다음 줄로 넘어간다.
 *   스페이스·엔터로도 하고, 자동 넘기기에서는 줄 시간 + ACT_AUTO_EXTRA_MS 뒤에 저절로 끝난다. 질문 장면의 마지막 줄에는 두지 않는다
 * - who: 바로 다음 대사를 말하는 사람. 대사창에 이름표로 붙는다
 * - ink: 바로 다음 대사를 손글씨 색으로 보여 준다 (red = 빨간 볼펜)
 * - door: 출입문이 열리고 닫힌다. 문 소리와 문 너머 바깥 빗소리를 크로스페이드로 묶어 낸다 (src/door.ts).
 *   open 하면 빗소리가 장면이 바뀌어도 계속 이어지다가 close 때 잦아든다. close가 없으면 진행이 끝날 때까지.
 *   문 소리는 열 때만 낸다. 닫힐 때 문 소리가 필요하면 { sfx: "door-close" }를 따로 둔다.
 *   매장 화면의 자동문 그림도 같이 바뀐다: open이면 문이 열린 그림(src/assets/store/props/door-open.webp)을 겹치고
 *   close면 걷는다(짧은 디졸브). close는 같은 줄의 문 소리(DOOR_SFX, 파일 있는 것. 보통 door-close)가 끝나기 DOOR_CLOSE_LEAD(0.7)초 전에 걷고,
 *   그 줄에 문 소리가 없으면 바로 걷는다. 열린 채로 장면이 바뀌어도 그대로, 진행이 끝나면 닫힌 그림으로 돌아온다.
 *   매장 밖 장면의 그림(outside_doorClosed / outside_doorOpen.webp)도 door·doorView 큐를 똑같이 따른다.
 *   문이 닫히려다 다시 열리는 대목은 { door: "close" } + { sfx: "door-close-dry" } 다음 줄에 { door: "open" }
 * - doorView: "open": 소리 없이 매장 화면의 자동문만 열린 그림으로 보여 준다. 손님이 드나드는 줄(차임·문 소리가 나는 줄)에 둔다.
 *   그 줄의 문 소리(DOOR_SFX, 파일 있는 것)가 끝나기 DOOR_CLOSE_LEAD(0.7)초 전에 닫힌다. 한 트랙에 열림 → 닫힘이 다 든 door-open이면 트랙 끝 기준.
 *   대사를 넘겨도, 장면이 바뀌어도 소리가 끝날 때까지는 열려 있다. 그 줄에 문 소리가 없으면 다음 줄로 넘어갈 때 닫힌다.
 *   장면 첫 줄이면 장면 앞 소리(intro)의 문 소리를 따르고, 앞 소리가 나는 동안에도 열려 있다.
 *   door 큐로 열려 있는 동안은 계속 열려 있다
 * - sfx에 wait: true를 주면 그 효과음이 끝날 때까지 대사를 숨기고 진행을 멈춘다 (장면 앞 문 열림처럼).
 *   소리가 끝나면 대사가 나온다
 * - sfx에 walk: [출발, 도착]을 주면 걸음(SFX의 steps)마다 소리 위치를 출발 → 도착으로 옮기고
 *   시선도 걷는 사람을 따라 돌린다. 매장 안 장면에서만 쓴다
 * - clock: 장면 중간에 화면 위 시각을 바꾼다 (시간 경과 몽타주, END-WAIT의 05:59)
 * - fx: 매장 화면 위에 연출(FX)을 얹는다. 시선을 돌려도 매장의 제자리에 붙어 있다. 한 번 뜨면 다음 줄·다음 장면에도 남는다
 *   (Q3의 거품·손자국이 Q3-A~D에서도, Q5의 문 아래 물이 Q5-A~D에서도 보이도록).
 *   같은 slot의 연출이 나오면 앞의 것을 대신하고(sign-fridge → sign-moved → sign-fallen, handprint → finger-slide),
 *   새 장(chapter가 있는 장면)이 시작되면 모두 사라진다. off: true 면 그 연출만 지우고, fx: null 이면 모두 지운다.
 *   매장 밖 장면에서는 outside.webp가 덮어서 보이지 않는다. CCTV 화면에는 넣지 않는다
 * - pano: 매장 배경을 BACKDROPS의 그림으로 바꿔 끼운다(짧은 디졸브). null 이면 기본 배경. 장면이 바뀌면 기본 배경으로 돌아온다.
 *   afterSfx: true 면 같은 줄의 효과음이 끝나고 0.1초 뒤에 바꾼다 (떨어지는 소리 → 바닥에 봉지)
 */
export type Cue =
  | { cut: CutId; hold?: number | "scene"; frame?: 1 | 2 }
  | { cctv: ShotId | null }
  | { fx: FxId | null; off?: true }
  | { sfx: SfxId; wait?: boolean; walk?: [Spot, Spot] }
  | { amb: AmbId }
  | { photo: PhotoId | null; hold?: number | "scene" }
  | { memo: boolean }
  | { seek: "memo" | "cctv" }
  | { turn: Spot }
  | { act: ActId }
  | { who: Speaker }
  | { ink: "red" }
  | { door: "open" | "close" }
  | { doorView: "open" }
  | { clock: string }
  | { pano: BackdropId | null; afterSfx?: boolean };
