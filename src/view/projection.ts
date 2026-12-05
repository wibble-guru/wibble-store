/**
 * 원통형 파노라마 → 화면 투영.
 *
 * 파노라마는 3D 블록아웃(`3d/build_store.py`)을
 * Blender 원통형 카메라로 렌더한 구도를 따른다(배경 그림은 그 렌더를 가이드로 생성). 화면의 픽셀마다 실제로 보는 방향을 계산해
 * 파노라마에서 색을 가져오므로, 휘어 있던 직선이 다시 곧게 펴진다.
 *
 * - d = 0 : 일반 원근(직선이 곧다. 가장자리는 위아래로 늘어남) ← 기본값
 * - d > 0 : 파니니(가장자리가 덜 늘어나고 세로선은 수직 유지)
 */

/** 파노라마 규격. 3d/build_store.py 의 PANO_DEG, V_TOP, V_BOT 과 같아야 한다 */
export const PANO = {
  uMin: (-120 * Math.PI) / 180,
  uMax: (120 * Math.PI) / 180,
  vTop: 441 / 580,
  vBot: 500 / 580,
};

export const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;

export const FRAG = `
precision highp float;
uniform sampler2D tex, tex2; // 지금 그림, 디졸브로 넘어갈 그림
uniform float mixv;           // 0 = tex, 1 = tex2
uniform vec2 res;
uniform float f, cy, yaw, d;
uniform vec4 pano; // uMin, uMax, vTop, vBot
void main(){
  float x = (gl_FragCoord.x - res.x * 0.5) / f;
  float y = (cy - (res.y - gl_FragCoord.y)) / f;
  float k = x * x / ((d + 1.) * (d + 1.));
  float dscr = k * k * d * d - (k + 1.) * (k * d * d - 1.);
  float clon = (-k * d + sqrt(max(dscr, 0.))) / (k + 1.);
  float S = (d + 1.) / (d + clon);
  float lon = atan(x, S * clon) + yaw;
  float v = y / S;
  float u = (lon - pano.x) / (pano.y - pano.x);
  float t = (pano.z - v) / (pano.z + pano.w);
  if (u < 0. || u > 1. || t < 0. || t > 1.) { gl_FragColor = vec4(.04, .08, .09, 1.); return; }
  gl_FragColor = mix(texture2D(tex, vec2(u, t)), texture2D(tex2, vec2(u, t)), mixv);
}`;

/** 화면 가로 위치 x(초점거리 단위)에 해당하는 경도 */
export function lonAt(x: number, d: number): number {
  const k = (x * x) / (d + 1) ** 2;
  const dscr = k * k * d * d - (k + 1) * (k * d * d - 1);
  const clon = (-k * d + Math.sqrt(Math.max(dscr, 0))) / (k + 1);
  const S = (d + 1) / (d + clon);
  return Math.atan2(x, S * clon);
}

export type Geometry = { f: number; cy: number; halfFov: number; yawMax: number };

/** 캔버스 크기에서 초점거리·수평선 위치·돌릴 수 있는 범위를 구한다 */
export function geometry(w: number, h: number, d: number, zoom = 1): Geometry {
  const f = (h / (PANO.vTop + PANO.vBot)) * zoom;
  const cy = h / 2 + ((PANO.vTop - PANO.vBot) / 2) * f;
  const halfFov = lonAt(w / 2 / f, d);
  const yawMax = Math.max(0, Math.min(PANO.uMax - halfFov, -PANO.uMin - halfFov));
  return { f, cy, halfFov, yawMax };
}

/** 버튼으로 멈추는 시선(도). 가로 화면은 3칸, 세로 화면은 화각이 좁아 5칸 */
export const STOPS = {
  landscape: [
    { name: "좌", deg: -180 },
    { name: "정면", deg: 0 },
    { name: "우", deg: 180 },
  ],
  portrait: [
    { name: "창가", deg: -95 },
    { name: "출입문", deg: -48 },
    { name: "정면", deg: 0 },
    { name: "화장실", deg: 62 },
    { name: "CCTV", deg: 87 },
  ],
};

/**
 * 계산대 오른쪽 날개 위 CCTV 모니터 자리 (pano.webp 픽셀, 2016×780). 바꿔 끼우는 배경(pano_<id>.webp)도 같은 구도라 그대로 맞는다.
 * - screen: 모니터 틀(베젤). 화면 위 테두리 빛을 여기에 맞춘다
 * - hit: 누르면 CCTV 모달이 열리는 범위. 받침대까지 + 손가락으로 누르기 쉽게 사방 여유
 * 가운데 x 1739 ≈ 경도 87° (engine.ts SPOTS.cctv)
 */
export const MONITOR = {
  screen: { x0: 1695, x1: 1783, y0: 401, y1: 466 },
  hit: { x0: 1686, x1: 1792, y0: 392, y1: 492 },
};
/**
 * 계산대 오른쪽 날개, 컵 왼쪽의 근무 일지와 그 위 야간 근무 수칙 용지 (src/assets/store/props/memo.png, 같은 픽셀 좌표).
 * 원래 그림의 왼쪽 계산대 용지(x 476–562, y 642–694)는 대사창에 가려서, 모니터와 함께 보이는 이쪽에 따로 얹었다.
 * - screen: 일지 + 용지 둘레. 테두리 빛을 여기에 맞춘다
 * - hit: 누르면 수칙이 열리는 범위 (모니터 hit와 겹치지 않게)
 */
export const MEMO = {
  screen: { x0: 1580, x1: 1653, y0: 463, y1: 500 },
  hit: { x0: 1572, x1: 1662, y0: 452, y1: 508 },
};
export const PANO_PX = { w: 2016, h: 780 };

/**
 * 화면 픽셀(캔버스 픽셀, 왼쪽 위 기준) → 파노라마 그림 좌표 (u, t: 0~1, 왼쪽 위 기준). FRAG와 같은 수식.
 * yaw는 라디안. 파노라마 밖이면 null
 */
export function screenToPano(px: number, py: number, w: number, g: Geometry, yaw: number, d: number) {
  const x = (px - w / 2) / g.f;
  const y = (g.cy - py) / g.f;
  const k = (x * x) / ((d + 1) * (d + 1));
  const dscr = k * k * d * d - (k + 1) * (k * d * d - 1);
  const clon = (-k * d + Math.sqrt(Math.max(dscr, 0))) / (k + 1);
  const S = (d + 1) / (d + clon);
  const lon = Math.atan2(x, S * clon) + yaw;
  const v = y / S;
  const u = (lon - PANO.uMin) / (PANO.uMax - PANO.uMin);
  const t = (PANO.vTop - v) / (PANO.vTop + PANO.vBot);
  return u < 0 || u > 1 || t < 0 || t > 1 ? null : { u, t };
}

/** 파노라마 그림 좌표 (u, t) → 화면 픽셀 (캔버스 픽셀). screenToPano의 역. 보는 방향 뒤쪽이면 null */
export function panoToScreen(u: number, t: number, w: number, g: Geometry, yaw: number, d: number) {
  const lon = PANO.uMin + u * (PANO.uMax - PANO.uMin) - yaw;
  const v = PANO.vTop - t * (PANO.vTop + PANO.vBot);
  const c = Math.cos(lon);
  if (d + c <= 0.05) return null;
  const S = (d + 1) / (d + c);
  return { x: w / 2 + g.f * S * Math.sin(lon), y: g.cy - g.f * S * v };
}

/** 파노라마 픽셀 사각형 → 화면 위 사각형 (네 모서리와 변 가운데를 투영한 바깥 상자, 캔버스 픽셀). 뒤쪽이면 null */
export function panoRectOnScreen(r: { x0: number; x1: number; y0: number; y1: number }, w: number, g: Geometry, yaw: number, d: number) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const px of [r.x0, (r.x0 + r.x1) / 2, r.x1])
    for (const py of [r.y0, (r.y0 + r.y1) / 2, r.y1]) {
      const p = panoToScreen(px / PANO_PX.w, py / PANO_PX.h, w, g, yaw, d);
      if (!p) return null;
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      y0 = Math.min(y0, p.y);
      y1 = Math.max(y1, p.y);
    }
  return { x0, x1, y0, y1 };
}
