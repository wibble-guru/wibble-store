// CCTV 구도 가이드 렌더러 (Blender 없이, Node 내장 모듈만 사용)
//
// 실행 (저장소 루트에서):
//   node 3d/cctv_guide.mjs            -> 카메라 전부 + plan.png
//   node 3d/cctv_guide.mjs CAM1 CAM3  -> 고른 카메라만 (+ plan.png)
//
// 출력: 3d/renders/cctv/<CAM>_guide.png, 3d/renders/cctv/plan.png
//
// 형상은 3d/build_store.py 의 box()/cyl()/sphere() 를 그대로 옮긴 것이다.
// 좌표: x 오른쪽, y 매장 안쪽(직원에게서 멀어지는 쪽), z 위, 단위 m.
// 카메라 규칙은 3d/cuts.py aim() 과 같다:
//   rotation_euler = (radians(90+pitch), 0, radians(-yaw)),
//   yaw=0 -> +y, yaw=+90 -> +x, pitch 음수 = 아래로 숙임,
//   sensor_fit HORIZONTAL, sensor_width 36mm, 초점거리 = lens(mm).

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

// ------------------------------------------------------------------ 카메라 (여기만 고치면 된다)
const CAMERAS = [
  { name: "CAM1", x: 2.3, y: -0.6, z: 2.85, yaw: -42, pitch: -38, lens: 15 },  // 계산대 오른쪽 위 -> 손님 자리, 왼쪽 뒤에 출입문
  { name: "CAM2", x: 3.3, y: 7.3, z: 2.85, yaw: -168, pitch: -30, lens: 16 },  // 오른쪽 안쪽 구석 -> 과자 통로를 따라 앞쪽
  { name: "CAM3", x: -0.55, y: 2.9, z: 2.85, yaw: -4, pitch: -20, lens: 16 },  // 두 진열대 사이 통로 위 -> 안쪽 벽 음료 냉장고
  { name: "CAM4", x: -1.9, y: 0.1, z: 2.85, yaw: -38, pitch: -34, lens: 16 },  // 출입구: 자동문, 매트, 바 테이블
  { name: "CAM5", x: 3.75, y: 1.7, z: 2.25, yaw: 90, pitch: -18, lens: 16 },   // 화장실 통로 -> 흰 화장실 문, 옆에 회색 창고 문
];
const W = 1920, H = 1080;
const SS = 2;            // 초과 표본(가장자리 계단 줄이기)
const NEAR = 0.03;
const EDGE_W = 3;        // 윤곽선 두께(초과 표본 픽셀). 최종 약 1.5px
const LIGHT_DIR = norm([0.35, -0.55, 0.76]);   // 평행광(위, 앞-오른쪽에서)

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, "renders", "cctv");

// ------------------------------------------------------------------ build_store.py 치수
const CEIL = 3.0;
const WALL_L = -3.5, WALL_R = 3.6, WALL_BACK = -1.0, BACK_MAIN = 11.5;
const BACK_R_X = 1.3, BACK_R = 7.6;
const DOOR_Y = [2.0, 3.8];
const COUNTER_TOP = 0.95;
const CNT_FRONT = [0.4, 1.0], CNT_X = [-1.9, 2.4], WING_X = [2.4, 3.0], WING_Y = [-0.5, 1.0];
const COR_Y = [1.2, 2.2], COR_END = 6.2;
const T = 0.1;

// ------------------------------------------------------------------ 재질 (Blender 기본색, 선형 RGB)
// pattern: products = 칸마다 다른 색, tiles = 60cm 줄눈, emit = 그림자 없이 밝게
const MAT = {
  floor: { c: [0.66, 0.66, 0.64], pattern: "tiles" },
  wall: { c: [0.88, 0.88, 0.86] },
  ceiling: { c: [0.85, 0.85, 0.83] },
  teal: { c: [0.0, 0.42, 0.40] },
  lime: { c: [0.55, 0.78, 0.08] },
  counter_base: { c: [0.86, 0.86, 0.84] },
  metal: { c: [0.55, 0.56, 0.58] },
  frame: { c: [0.62, 0.63, 0.65] },
  glass: { c: [0.07, 0.10, 0.14], glass: 0.78 },             // 유리벽: 어두운 청회색, 거의 불투명
  door_glass: { c: [0.13, 0.19, 0.27], glass: 0.72 },        // 자동문 칸 유리: 조금 더 밝고 푸르게
  fridge_glass: { c: [0.75, 0.85, 0.9], glass: 0.18 },       // 냉장고 문 유리: 음료가 보이게 옅게
  products: { c: [0.8, 0.5, 0.2], pattern: "products" },
  drinks: { c: [0.8, 0.5, 0.2], pattern: "products", bright: 1.15 },
  light: { c: [1, 1, 1], emit: true },
  dark: { c: [0.03, 0.03, 0.035] },
  screen: { c: [0.2, 0.3, 0.4], emit: true },
  cctv: { c: [0.3, 0.35, 0.4], emit: true },
  paper: { c: [0.92, 0.92, 0.9] },
  wood: { c: [0.55, 0.38, 0.22] },
  door_white: { c: [0.9, 0.9, 0.9] },
  door_gray: { c: [0.42, 0.43, 0.44] },
  sign_wc: { c: [0.1, 0.25, 0.7] },
  red: { c: [0.85, 0.08, 0.12] },
  yellow: { c: [0.95, 0.8, 0.1] },
  bin: { c: [0.85, 0.88, 0.9] },
  mat_dark: { c: [0.08, 0.08, 0.08] },
  asphalt: { c: [0.04, 0.04, 0.05] },
  chrome: { c: [0.8, 0.8, 0.82] },
  cig: { c: [0.5, 0.45, 0.4], pattern: "products" },
  corridor_wall: { c: [0.62, 0.62, 0.6] },
};
const BG = [0.006, 0.009, 0.02];   // 밤하늘(선형)

// ------------------------------------------------------------------ 도형
// 면: { v: [[x,y,z],...] (볼록 다각형), n: [nx,ny,nz], gid: 윤곽선 묶음 번호 }
const OBJS = [];
let GID = 0;

function boxFaces(x0, x1, y0, y1, z0, z1) {
  return [
    { v: [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]], n: [0, 0, -1] },
    { v: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], n: [0, 0, 1] },
    { v: [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], n: [0, -1, 0] },
    { v: [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], n: [1, 0, 0] },
    { v: [[x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1]], n: [0, 1, 0] },
    { v: [[x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]], n: [-1, 0, 0] },
  ];
}

function addObj(name, mat, faces, col) {
  if (!MAT[mat]) throw new Error("unknown material " + mat);
  for (const f of faces) if (f.gid === undefined) f.gid = GID++;
  const o = { name, mat, col, faces };
  OBJS.push(o);
  return o;
}

function box(name, x0, x1, y0, y1, z0, z1, mat, col = "store") {
  return addObj(name, mat, boxFaces(x0, x1, y0, y1, z0, z1), col);
}

// Blender rotation_euler (XYZ) = Rz * Ry * Rx
function rotXYZ([rx, ry, rz]) {
  const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
  const Rx = [[1, 0, 0], [0, cx, -sx], [0, sx, cx]];
  const Ry = [[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]];
  const Rz = [[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]];
  return mmul(Rz, mmul(Ry, Rx));
}
function mmul(A, B) {
  return A.map((r) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
}
function mvec(M, v) {
  return [M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2], M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2], M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2]];
}

// 회전한 상자 (stand_monitor 의 모니터/화면처럼 location + rotation_euler 가 붙은 것)
function rbox(name, x0, x1, y0, y1, z0, z1, mat, loc, rot, col = "props") {
  const R = rotXYZ(rot);
  const faces = boxFaces(x0, x1, y0, y1, z0, z1).map((f) => ({
    v: f.v.map((p) => add(mvec(R, p), loc)),
    n: mvec(R, f.n),
  }));
  return addObj(name, mat, faces, col);
}

// cyl() -> 8각 기둥 (옆면은 윤곽선 하나로 묶음)
function cyl(name, x, y, z0, z1, r, mat, col = "store", seg = 8) {
  const ring = [];
  for (let i = 0; i < seg; i++) {
    const a = ((i + 0.5) / seg) * Math.PI * 2;
    ring.push([x + r * Math.cos(a), y + r * Math.sin(a)]);
  }
  const g = GID++;
  const faces = [];
  for (let i = 0; i < seg; i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % seg];
    const am = ((i + 1) / seg) * Math.PI * 2;
    faces.push({ v: [[ax, ay, z0], [bx, by, z0], [bx, by, z1], [ax, ay, z1]], n: [Math.cos(am), Math.sin(am), 0], gid: g });
  }
  faces.push({ v: ring.map(([a, b]) => [a, b, z1]), n: [0, 0, 1] });
  faces.push({ v: ring.map(([a, b]) => [a, b, z0]).reverse(), n: [0, 0, -1] });
  return addObj(name, mat, faces, col);
}

// sphere() -> 8각 기둥 (지름 높이)
function sphere(name, x, y, z, r, mat, col = "store") {
  return cyl(name, x, y, z - r, z + r, r, mat, col);
}

// ------------------------------------------------------------------ 매장 (build_store.py 순서대로)
// 바닥·천장·벽
box("floor", WALL_L, WALL_R, WALL_BACK, BACK_MAIN, -0.05, 0, "floor", "room");
box("floor_corridor", WALL_R, COR_END, COR_Y[0], COR_Y[1], -0.05, 0, "floor", "room");
box("ceiling", WALL_L, WALL_R, WALL_BACK, BACK_MAIN, CEIL, CEIL + 0.05, "ceiling", "room");
box("ceiling_corridor", WALL_R, COR_END, COR_Y[0], COR_Y[1], 2.4, 2.45, "ceiling", "room");

box("wall_R_front", WALL_R, WALL_R + T, WALL_BACK, COR_Y[0], 0, CEIL, "wall", "room");
box("wall_R_back", WALL_R, WALL_R + T, COR_Y[1], BACK_R, 0, CEIL, "wall", "room");
box("wall_R_lintel", WALL_R, WALL_R + T, COR_Y[0], COR_Y[1], 2.2, CEIL, "wall", "room");
box("cor_wall_near", WALL_R, COR_END, COR_Y[0] - T, COR_Y[0], 0, 2.45, "corridor_wall", "room");
box("cor_wall_far", WALL_R, COR_END, COR_Y[1], COR_Y[1] + T, 0, 2.45, "corridor_wall", "room");
box("cor_wall_end", COR_END, COR_END + T, COR_Y[0], COR_Y[1], 0, 2.45, "corridor_wall", "room");
box("cor_door_frame", COR_END - 0.04, COR_END, COR_Y[0] + 0.08, COR_Y[1] - 0.08, 0, 2.1, "frame", "props");
box("teal_cor_near", WALL_R, COR_END, COR_Y[0], COR_Y[0] + 0.01, 2.1, 2.25, "teal", "room");
box("teal_cor_far", WALL_R, COR_END, COR_Y[1] - 0.01, COR_Y[1], 2.1, 2.25, "teal", "room");
// 주의: build_store.py 에서는 wc_door(x 6.17~6.2)가 cor_door_frame(x 6.16~6.2) 안에 통째로 묻혀
// Blender 에서는 문이 안 보이고 알루미늄 틀 색만 보인다. 가이드에서는 흰 문이 보이도록 문 앞면만 1.5cm 앞으로 뺀다.
box("wc_door", COR_END - 0.055, COR_END, COR_Y[0] + 0.12, COR_Y[1] - 0.12, 0, 2.05, "door_white", "props");
box("wc_sign", COR_END - 0.065, COR_END - 0.055, 1.6, 1.8, 1.45, 1.65, "sign_wc", "props");
box("wc_handle", COR_END - 0.08, COR_END - 0.03, COR_Y[1] - 0.25, COR_Y[1] - 0.17, 0.95, 1.0, "chrome", "props");
box("storage_door", 4.6, 5.4, COR_Y[1] - 0.03, COR_Y[1], 0, 2.05, "door_gray", "props");
box("cor_light", 4.6, 5.6, 1.65, 1.75, 2.38, 2.4, "light", "lights");

box("wall_back_main", WALL_L, BACK_R_X, BACK_MAIN, BACK_MAIN + T, 0, CEIL, "wall", "room");
box("wall_back_step", BACK_R_X - T, BACK_R_X, BACK_R, BACK_MAIN, 0, CEIL, "wall", "room");
box("wall_back_R", BACK_R_X, WALL_R + T, BACK_R, BACK_R + T, 0, CEIL, "wall", "room");
box("wall_behind", WALL_L, WALL_R + T, WALL_BACK - T, WALL_BACK, 0, CEIL, "wall", "room");

for (const [nm, a] of [
  ["teal_R1", [WALL_R - 0.01, WALL_R, WALL_BACK, COR_Y[0]]],
  ["teal_R2", [WALL_R - 0.01, WALL_R, COR_Y[1], BACK_R]],
  ["teal_backR", [BACK_R_X, WALL_R, BACK_R - 0.01, BACK_R]],
  ["teal_step", [BACK_R_X - T - 0.01, BACK_R_X - T, BACK_R, BACK_MAIN]],
  ["teal_back", [WALL_L, BACK_R_X - T, BACK_MAIN - 0.01, BACK_MAIN]],
]) box(nm, ...a, 2.25, 2.45, "teal", "room");

// 왼쪽 정면 유리벽 + 자동문
// glass_wall 은 한 장이지만, 가이드에서 자동문 칸(DOOR_Y)이 구분되게 세 조각으로 나눠 문 칸만 색을 조금 다르게 한다(형상은 같음)
box("glass_wall_front", WALL_L - 0.02, WALL_L, WALL_BACK, DOOR_Y[0], 0.05, CEIL, "glass", "facade");
box("glass_wall_door", WALL_L - 0.02, WALL_L, DOOR_Y[0], DOOR_Y[1], 0.05, CEIL, "door_glass", "facade");
box("glass_wall_back", WALL_L - 0.02, WALL_L, DOOR_Y[1], BACK_MAIN, 0.05, CEIL, "glass", "facade");
box("glass_sill", WALL_L - 0.05, WALL_L + 0.05, WALL_BACK, BACK_MAIN, 0, 0.08, "frame", "facade");
box("glass_head", WALL_L - 0.05, WALL_L + 0.05, WALL_BACK, BACK_MAIN, 2.4, 2.5, "frame", "facade");
for (let y = WALL_BACK; y <= BACK_MAIN; y += 1.5) {
  if (!(DOOR_Y[0] + 0.1 < y && y < DOOR_Y[1] - 0.1))
    box(`mullion_${y.toFixed(1)}`, WALL_L - 0.05, WALL_L + 0.05, y - 0.04, y + 0.04, 0, CEIL, "frame", "facade");
}
for (const yy of [DOOR_Y[0], (DOOR_Y[0] + DOOR_Y[1]) / 2, DOOR_Y[1]])
  box(`door_frame_${yy.toFixed(1)}`, WALL_L - 0.04, WALL_L + 0.06, yy - 0.05, yy + 0.05, 0, 2.4, "frame", "facade");
box("door_sensor", WALL_L + 0.02, WALL_L + 0.1, 2.75, 3.05, 2.5, 2.58, "dark", "facade");
box("door_mat", WALL_L + 0.1, WALL_L + 0.9, DOOR_Y[0] + 0.15, DOOR_Y[1] - 0.15, 0, 0.012, "mat_dark", "props");

// 바깥: 길바닥만 (건물·가로등·나무는 생략)
box("street", -30, WALL_L - 0.05, -20, 40, -0.15, -0.1, "asphalt", "outside");

// 진열대
function gondola(name, x0, x1, y0, y1, h, levels = 5) {
  box(name + "_base", x0, x1, y0, y1, 0, 0.12, "metal");
  box(name + "_spine", (x0 + x1) / 2 - 0.03, (x0 + x1) / 2 + 0.03, y0, y1, 0, h, "metal");
  for (let i = 0; i < levels; i++) {
    const z = 0.12 + (i * (h - 0.15)) / levels;
    box(`${name}_shelf${i}`, x0, x1, y0, y1, z, z + 0.025, "metal");
    const zt = z + 0.025 + ((h - 0.15) / levels) * 0.78;
    box(`${name}_prod${i}`, x0 + 0.03, x1 - 0.03, y0 + 0.02, y1 - 0.02, z + 0.025, zt, "products");
  }
  box(name + "_endcap_back", x0, x1, y0 - 0.05, y0, 0, h * 0.9, "metal");
  box(name + "_endcap_base", x0, x1, y0 - 0.45, y0, 0, 0.12, "metal");
  for (let i = 0; i < 4; i++) {
    const z = 0.12 + i * 0.34;
    box(`${name}_endshelf${i}`, x0, x1, y0 - 0.45, y0 - 0.05, z, z + 0.02, "metal");
    box(`${name}_endprod${i}`, x0 + 0.03, x1 - 0.03, y0 - 0.42, y0 - 0.06, z + 0.02, z + 0.27, "products");
  }
}
gondola("gondola_L", -2.55, -1.35, 3.75, 9.4, 1.65);
box("pop_2plus1", -2.45, -2.0, 3.28, 3.3, 1.55, 1.95, "red", "props");
box("pop_1plus1", -1.36, -1.34, 3.9, 4.3, 1.1, 1.55, "red", "props");
gondola("gondola_M", 0.25, 1.15, 3.55, 8.0, 1.7);

// 오른쪽 벽 과자 진열장
{
  const x0 = WALL_R - 0.5, x1 = WALL_R;
  box("wallshelf_back", WALL_R - 0.05, WALL_R, 2.4, 6.9, 0, 2.0, "metal");
  box("wallshelf_base", x0, x1, 2.4, 6.9, 0, 0.12, "metal");
  for (let i = 0; i < 6; i++) {
    const z = 0.12 + i * 0.31;
    box(`wallshelf_${i}`, x0, x1, 2.4, 6.9, z, z + 0.02, "metal");
    box(`wallshelf_prod${i}`, x0 + 0.04, x1 - 0.06, 2.42, 6.88, z + 0.02, z + 0.26, "products");
  }
  box("wallshelf_side", x0, x1, 2.38, 2.42, 0, 2.0, "metal");
}

// 유제품 오픈 냉장대
box("dairy_body", 1.5, WALL_R, BACK_R - 0.75, BACK_R, 0, 0.45, "metal");
box("dairy_top", 1.5, WALL_R, BACK_R - 0.5, BACK_R, 1.95, 2.1, "metal");
for (let i = 0; i < 4; i++) {
  const z = 0.6 + i * 0.34;
  box(`dairy_shelf${i}`, 1.5, WALL_R, BACK_R - 0.6 + i * 0.03, BACK_R, z - 0.02, z, "metal");
  box(`dairy_prod${i}`, 1.55, WALL_R - 0.05, BACK_R - 0.55 + i * 0.03, BACK_R - 0.05, z, z + 0.22, "drinks");
}

// 음료 냉장고 (안쪽 벽)
{
  let fx = WALL_L + 0.6, i = 0;
  while (fx + 0.7 <= BACK_R_X - 0.15) {
    box(`fridge_${i}_body`, fx, fx + 0.7, BACK_MAIN - 0.8, BACK_MAIN, 0, 2.1, "metal");
    box(`fridge_${i}_drinks`, fx + 0.05, fx + 0.65, BACK_MAIN - 0.85, BACK_MAIN - 0.8, 0.15, 1.9, "drinks");
    box(`fridge_${i}_glass`, fx + 0.03, fx + 0.67, BACK_MAIN - 0.9, BACK_MAIN - 0.88, 0.1, 1.95, "fridge_glass");
    box(`fridge_${i}_handle`, fx + 0.6, fx + 0.63, BACK_MAIN - 0.94, BACK_MAIN - 0.9, 0.7, 1.4, "chrome");
    fx += 0.72;
    i++;
  }
}

// 계산대
{
  const ct = COUNTER_TOP;
  box("counter_top", CNT_X[0], WING_X[1], CNT_FRONT[0], CNT_FRONT[1], ct - 0.04, ct, "lime", "counter");
  box("counter_base", CNT_X[0] + 0.02, WING_X[1] - 0.02, CNT_FRONT[0] + 0.05, CNT_FRONT[1] - 0.02, 0, ct - 0.04, "counter_base", "counter");
  box("counter_kick", CNT_X[0] + 0.05, WING_X[1] - 0.05, CNT_FRONT[1] - 0.06, CNT_FRONT[1] - 0.02, 0, 0.1, "dark", "counter");
  box("wing_top", WING_X[0], WING_X[1], WING_Y[0], CNT_FRONT[0], ct - 0.04, ct, "lime", "counter");
  box("wing_back", WING_X[1] - 0.04, WING_X[1], WING_Y[0], CNT_FRONT[0], 0, ct - 0.04, "counter_base", "counter");
  box("wing_end", WING_X[0], WING_X[1], WING_Y[0], WING_Y[0] + 0.03, 0, ct - 0.04, "counter_base", "counter");
  box("wing_bottom", WING_X[0], WING_X[1], WING_Y[0], CNT_FRONT[0], 0, 0.08, "counter_base", "counter");
  box("wing_shelf", WING_X[0], WING_X[1], WING_Y[0], CNT_FRONT[0], 0.47, 0.5, "counter_base", "counter");
  [[-0.45, -0.05], [0.0, 0.38]].forEach(([ya, yb], j) => {
    box(`bin_${j}`, WING_X[0] + 0.05, WING_X[1] - 0.06, ya, yb, 0.08, 0.4, "bin", "props");
    box(`bin_${j}_lid`, WING_X[0] + 0.04, WING_X[1] - 0.05, ya - 0.01, yb + 0.01, 0.4, 0.43, "bin", "props");
  });
  box("counter_end_L", CNT_X[0], CNT_X[0] + 0.03, CNT_FRONT[0], CNT_FRONT[1], 0, ct - 0.04, "counter_base", "counter");

  // 계산대 위 물건
  const camXY = [0.0, 0.0];
  const standMonitor = (name, x, y, w, h, z0, scr, tilt = 0.0) => {
    box(name + "_foot", x - 0.12, x + 0.12, y - 0.08, y + 0.08, z0, z0 + 0.02, "dark", "props");
    box(name + "_neck", x - 0.03, x + 0.03, y - 0.01, y + 0.03, z0, z0 + 0.12, "dark", "props");
    const rot = [tilt, 0, Math.atan2(camXY[0] - x, -(camXY[1] - y))];
    const loc = [x, y, z0 + 0.1];
    rbox(name, -w / 2, w / 2, -0.02, 0.02, 0, h, "dark", loc, rot);
    rbox(name + "_screen", -w / 2 + 0.015, w / 2 - 0.015, -0.025, -0.02, 0.015, h - 0.015, scr, loc, rot);
  };
  standMonitor("pos", -1.15, 0.72, 0.36, 0.3, ct + 0.06, "screen", -0.2);
  box("keyboard", -1.15, -0.8, 0.45, 0.6, ct, ct + 0.025, "paper", "props");
  box("memo", -1.45, -1.18, 0.5, 0.75, ct, ct + 0.003, "paper", "props");
  box("card_terminal", -0.94, -0.74, 0.62, 0.8, ct, ct + 0.07, "dark", "props");
  box("candy_rack", -1.06, -0.79, 0.85, 0.98, ct, ct + 0.16, "products", "props");
  cyl("pen_cup", -0.86, 0.9, ct, ct + 0.11, 0.035, "dark", "props");
  cyl("bell_base", -0.12, 0.87, ct, ct + 0.015, 0.045, "dark", "props");
  sphere("bell_dome", -0.12, 0.87, ct + 0.015, 0.038, "chrome", "props");
  standMonitor("cctv", 2.72, 0.15, 0.48, 0.32, ct, "cctv");
  cyl("cctv_pen_cup", 2.6, 0.45, ct, ct + 0.11, 0.04, "chrome", "props");

  // 직원 뒤 담배 진열장
  box("cig_wall", CNT_X[0], WING_X[1], WALL_BACK, WALL_BACK + 0.35, 1.0, 2.4, "cig", "props");
  box("back_counter", CNT_X[0], WING_X[0], WALL_BACK, WALL_BACK + 0.5, 0, 0.85, "counter_base", "props");
}

// 왼쪽 창가
box("micro_cab", WALL_L + 0.05, WALL_L + 0.65, WALL_BACK + 0.02, WALL_BACK + 0.55, 0, 0.85, "counter_base", "props");
box("microwave", WALL_L + 0.1, WALL_L + 0.55, WALL_BACK + 0.05, WALL_BACK + 0.4, 0.85, 1.12, "paper", "props");
box("water_disp", WALL_L + 0.12, WALL_L + 0.4, WALL_BACK + 0.42, WALL_BACK + 0.55, 0.85, 1.3, "paper", "props");
box("bar_table", WALL_L + 0.02, WALL_L + 0.42, -0.35, 1.9, 1.0, 1.04, "wood", "props");
for (const yy of [-0.3, 1.85])
  box(`bar_leg_${yy}`, WALL_L + 0.2, WALL_L + 0.24, yy - 0.02, yy + 0.02, 0, 1.0, "metal", "props");
[0.1, 0.8, 1.5].forEach((yy, k) => {
  cyl(`stool_${k}_pole`, WALL_L + 0.7, yy, 0, 0.68, 0.025, "metal", "props");
  cyl(`stool_${k}_seat`, WALL_L + 0.7, yy, 0.68, 0.73, 0.17, "wood", "props");
  cyl(`stool_${k}_ring`, WALL_L + 0.7, yy, 0.25, 0.27, 0.14, "metal", "props");
});

// 천장
for (const yy of [-0.1, 1.1, 2.3, 3.5, 4.7, 5.9, 7.1, 8.3, 9.5, 10.7])
  for (const xx of [-2.7, -1.2, 0.3, 1.8, 3.1]) {
    if (yy > BACK_R && xx > BACK_R_X - 0.2) continue;
    box(`light_${xx}_${yy}`, xx - 0.7, xx + 0.7, yy - 0.05, yy + 0.05, CEIL - 0.03, CEIL, "light", "lights");
  }
for (const [xx, yy] of [[0.5, 6.0], [2.4, 4.0], [-2.0, 9.0]]) sphere(`dome_cam_${xx}`, xx, yy, CEIL, 0.07, "dark", "props");
for (const [xx, yy] of [[-0.8, 4.5], [2.0, 2.5]]) box(`vent_${xx}`, xx - 0.3, xx + 0.3, yy - 0.3, yy + 0.3, CEIL - 0.005, CEIL, "door_gray", "props");

// 면 목록 펼치기
const FACES = [];
for (const o of OBJS) for (const f of o.faces) FACES.push({ ...f, mat: o.mat, obj: o.name });

// ------------------------------------------------------------------ 수학
function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function norm(a) { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; }
const rad = (d) => (d * Math.PI) / 180;
const toSrgb = (c) => {
  c = Math.max(0, Math.min(1, c));
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
};

// 카메라 축: Blender 카메라는 로컬 -Z 를 보고 +Y 가 위.
// R = Rz(-yaw) * Rx(90+pitch)  -> 앞 = (sin yaw cos p, cos yaw cos p, sin p), 오른쪽 = (cos yaw, -sin yaw, 0)
function camBasis(cam) {
  const R = rotXYZ([rad(90 + cam.pitch), 0, rad(-cam.yaw)]);
  const right = mvec(R, [1, 0, 0]);
  const up = mvec(R, [0, 1, 0]);
  const fwd = mvec(R, [0, 0, -1]);
  return { pos: [cam.x, cam.y, cam.z], right, up, fwd };
}

// ------------------------------------------------------------------ 재질 색
function hash3(a, b, c) {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function hsv(h, s, v) {
  const i = Math.floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6];
}
// 반환: sRGB 0..1 (그늘 적용 전) 과 emit 여부
function baseColor(mat, p, n, pix) {
  const m = MAT[mat];
  if (m.pattern === "products") {
    // 칸(가로 11cm, 세로 25cm) 마다 다른 색, 칸 사이는 어두운 틈
    const q = [p[0] - n[0] * 0.002, p[1] - n[1] * 0.002, p[2] - n[2] * 0.002];
    const s = [9, 9, 4];
    const cx = Math.floor(q[0] * s[0]), cy = Math.floor(q[1] * s[1]), cz = Math.floor(q[2] * s[2]);
    const r1 = hash3(cx, cy, cz), r2 = hash3(cx + 17, cy - 5, cz + 3), r3 = hash3(cx - 9, cy + 23, cz - 7);
    let c = hsv(r1, 0.55 + 0.4 * r2, 0.6 + 0.35 * r3);
    // 칸 경계 (면에 평행한 축은 빼고)
    let edge = 1;
    for (let k = 0; k < 3; k++) {
      if (Math.abs(n[k]) > 0.5) continue;
      const fr = q[k] * s[k] - Math.floor(q[k] * s[k]);
      const w = Math.max(0.05, (pix * s[k]) * 0.8);
      if (fr < w || fr > 1 - w) edge = 0.55;
    }
    const b = (m.bright || 1) * edge;
    return [c[0] * b, c[1] * b, c[2] * b];
  }
  let c = m.c.map(toSrgb);
  if (m.pattern === "tiles" && Math.abs(n[2]) > 0.5) {
    const w = Math.max(0.006, pix * 0.7);
    const fx = Math.abs(p[0] / 0.6 - Math.round(p[0] / 0.6)) * 0.6;
    const fy = Math.abs(p[1] / 0.6 - Math.round(p[1] / 0.6)) * 0.6;
    if (fx < w || fy < w) c = c.map((v) => v * 0.86);
  }
  return c;
}
// 면 방향별로 밝기가 달라지게: 카메라를 정면으로 보는 면 + 평행광 + 환경광
function shadeFactor(mat, n, fwd) {
  const m = MAT[mat];
  if (m.emit) return 1.0;
  const d = dot(n, LIGHT_DIR);
  const v = Math.abs(dot(n, fwd));
  return 0.6 + 0.25 * v + 0.17 * (0.5 + 0.5 * d);
}

// ------------------------------------------------------------------ 래스터라이저
function renderCam(cam) {
  const w = W * SS, h = H * SS;
  const f = (cam.lens / 36) * w;
  const cx = w / 2, cy = h / 2;
  const B = camBasis(cam);
  const N = w * h;
  const izb = new Float32Array(N);          // 1/깊이 (0 = 무한히 멂)
  const fidb = new Int32Array(N).fill(-1);   // 면 번호
  const rgb = new Float32Array(N * 3);

  const toView = (p) => {
    const d = sub(p, B.pos);
    return [dot(d, B.right), dot(d, B.up), dot(d, B.fwd)];
  };

  // 가까운 면 자르기 (Sutherland–Hodgman, z >= NEAR)
  const clipNear = (poly) => {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const ina = a[2] >= NEAR, inb = b[2] >= NEAR;
      if (ina) out.push(a);
      if (ina !== inb) {
        const t = (NEAR - a[2]) / (b[2] - a[2]);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, NEAR]);
      }
    }
    return out;
  };

  // 삼각형 하나 그리기. mode 0 = 불투명(깊이 기록), mode 1 = 유리(섞기)
  const tri = (a, b, c, fi, mode, gcol, galpha) => {
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(area) < 1e-12) return;
    const inv = 1 / area;
    let x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
    let x1 = Math.min(w - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
    let y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
    let y1 = Math.min(h - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
    if (x0 > x1 || y0 > y1) return;
    // 무게중심 좌표의 픽셀당 변화량
    const e0dx = (b[1] - c[1]) * inv, e0dy = (c[0] - b[0]) * inv;
    const e1dx = (c[1] - a[1]) * inv, e1dy = (a[0] - c[0]) * inv;
    const sx = x0 + 0.5, sy = y0 + 0.5;
    let r0 = ((b[0] - sx) * (c[1] - sy) - (c[0] - sx) * (b[1] - sy)) * inv;
    let r1 = ((c[0] - sx) * (a[1] - sy) - (a[0] - sx) * (c[1] - sy)) * inv;
    const za = a[2], zb = b[2], zc = c[2];
    const eps = -1e-7;
    for (let y = y0; y <= y1; y++) {
      let l0 = r0, l1 = r1;
      let row = y * w + x0;
      for (let x = x0; x <= x1; x++, row++, l0 += e0dx, l1 += e1dx) {
        const l2 = 1 - l0 - l1;
        if (l0 < eps || l1 < eps || l2 < eps) continue;
        const iz = l0 * za + l1 * zb + l2 * zc;
        if (iz <= izb[row]) continue;
        if (mode === 0) {
          izb[row] = iz;
          fidb[row] = fi;
        } else {
          const k = row * 3;
          rgb[k] = rgb[k] * (1 - galpha) + gcol[0] * galpha;
          rgb[k + 1] = rgb[k + 1] * (1 - galpha) + gcol[1] * galpha;
          rgb[k + 2] = rgb[k + 2] * (1 - galpha) + gcol[2] * galpha;
        }
      }
      r0 += e0dy;
      r1 += e1dy;
    }
  };

  const drawFace = (fi, mode, gcol, galpha) => {
    const F = FACES[fi];
    // 뒷면 버리기
    if (dot(F.n, sub(F.v[0], B.pos)) >= 0) return;
    let poly = F.v.map(toView);
    poly = clipNear(poly);
    if (poly.length < 3) return;
    const sp = poly.map(([vx, vy, vz]) => [cx + (f * vx) / vz, cy - (f * vy) / vz, 1 / vz]);
    for (let i = 1; i + 1 < sp.length; i++) tri(sp[0], sp[i], sp[i + 1], fi, mode, gcol, galpha);
  };

  // 1) 불투명
  for (let fi = 0; fi < FACES.length; fi++) if (!MAT[FACES[fi].mat].glass) drawFace(fi, 0);

  // 2) 색 칠하기
  for (let y = 0; y < h; y++) {
    const v = -(y + 0.5 - cy) / f;
    for (let x = 0; x < w; x++) {
      const p = y * w + x, k = p * 3;
      const fi = fidb[p];
      if (fi < 0) {
        const s = BG.map(toSrgb);
        rgb[k] = s[0]; rgb[k + 1] = s[1]; rgb[k + 2] = s[2];
        continue;
      }
      const u = (x + 0.5 - cx) / f;
      const z = 1 / izb[p];
      const wp = [
        B.pos[0] + z * (B.fwd[0] + B.right[0] * u + B.up[0] * v),
        B.pos[1] + z * (B.fwd[1] + B.right[1] * u + B.up[1] * v),
        B.pos[2] + z * (B.fwd[2] + B.right[2] * u + B.up[2] * v),
      ];
      const F = FACES[fi];
      const pix = z / f; // 픽셀 하나가 덮는 길이(m), 대략
      const c = baseColor(F.mat, wp, F.n, pix);
      const s = shadeFactor(F.mat, F.n, B.fwd);
      rgb[k] = c[0] * s; rgb[k + 1] = c[1] * s; rgb[k + 2] = c[2] * s;
    }
  }

  // 3) 윤곽선: 이웃 픽셀과 면 묶음(gid)이 다르면 선
  const gidOf = (p) => (fidb[p] < 0 ? -1 : FACES[fidb[p]].gid);
  const edge = new Uint8Array(N);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x, g = gidOf(p);
      if (x + 1 < w && gidOf(p + 1) !== g) { edge[p] = 1; edge[p + 1] = 1; }
      if (y + 1 < h && gidOf(p + w) !== g) { edge[p] = 1; edge[p + w] = 1; }
    }
  }
  if (EDGE_W > 2) {
    const e2 = edge.slice();
    for (let y = 0; y < h - 1; y++)
      for (let x = 0; x < w - 1; x++) {
        const p = y * w + x;
        if (edge[p]) { e2[p + 1] = 1; e2[p + w] = 1; }
      }
    edge.set(e2);
  }
  const LINE = [0.08, 0.08, 0.09];
  for (let p = 0; p < N; p++)
    if (edge[p]) {
      const k = p * 3;
      // 밤하늘 쪽 선은 밝게(유리 밖이 어두워 검은 선이 안 보이므로)
      rgb[k] = rgb[k] * 0.25 + LINE[0] * 0.75;
      rgb[k + 1] = rgb[k + 1] * 0.25 + LINE[1] * 0.75;
      rgb[k + 2] = rgb[k + 2] * 0.25 + LINE[2] * 0.75;
    }

  // 4) 유리 (깊이 판정 후 섞기, 깊이는 기록 안 함)
  for (let fi = 0; fi < FACES.length; fi++) {
    const m = MAT[FACES[fi].mat];
    if (!m.glass) continue;
    const s = shadeFactor(FACES[fi].mat, FACES[fi].n, B.fwd);
    drawFace(fi, 1, m.c.map((c) => toSrgb(c) * s), m.glass);
  }

  // 5) 줄이기 + PNG
  const out = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      for (let ch = 0; ch < 3; ch++) {
        let s = 0;
        for (let dy = 0; dy < SS; dy++)
          for (let dx = 0; dx < SS; dx++) s += rgb[((y * SS + dy) * w + (x * SS + dx)) * 3 + ch];
        out[(y * W + x) * 3 + ch] = Math.max(0, Math.min(255, Math.round((s / (SS * SS)) * 255)));
      }
    }
  return out;
}

// ------------------------------------------------------------------ PNG
const crc32 = zlib.crc32 ?? ((buf) => {
  let c = ~0;
  for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
  return ~c >>> 0;
});
function writePNG(file, w, h, rgbBuf) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    rgbBuf.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 6 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  fs.writeFileSync(file, png);
}

// ------------------------------------------------------------------ 평면도
const FONT = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  0: ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  1: ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  2: ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  3: ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  4: ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  5: ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  6: ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  7: ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  8: ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  9: ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  "=": ["00000", "00000", "11111", "00000", "11111", "00000", "00000"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
};

function renderPlan(cams) {
  const X0 = -4.3, X1 = 7.0, Y0 = -1.9, Y1 = 12.3;
  const S = 1200 / (X1 - X0);
  const w = 1200, h = Math.round((Y1 - Y0) * S);
  const img = new Float32Array(w * h * 3).fill(0.12);
  const P = (x, y) => [(x - X0) * S, (Y1 - y) * S];
  const put = (x, y, c, a = 1) => {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const k = (y * w + x) * 3;
    for (let i = 0; i < 3; i++) img[k + i] = img[k + i] * (1 - a) + c[i] * a;
  };
  const fillPoly = (pts, c, a = 1) => {
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const xa = Math.max(0, Math.floor(Math.min(...xs))), xb = Math.min(w - 1, Math.ceil(Math.max(...xs)));
    const ya = Math.max(0, Math.floor(Math.min(...ys))), yb = Math.min(h - 1, Math.ceil(Math.max(...ys)));
    // 볼록 다각형: 모든 변의 같은 쪽
    let sgn = 0;
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length], [qx, qy] = pts[(i + 2) % pts.length];
      const cr = (bx - ax) * (qy - ay) - (by - ay) * (qx - ax);
      if (Math.abs(cr) > 1e-9) { sgn = Math.sign(cr); break; }
    }
    if (!sgn) return;
    for (let y = ya; y <= yb; y++)
      for (let x = xa; x <= xb; x++) {
        let ok = true;
        for (let i = 0; i < pts.length && ok; i++) {
          const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
          if (((bx - ax) * (y + 0.5 - ay) - (by - ay) * (x + 0.5 - ax)) * sgn < -0.5 * Math.hypot(bx - ax, by - ay)) ok = false;
        }
        if (ok) put(x, y, c, a);
      }
  };
  const line = (a, b, c, wdt = 1, al = 1) => {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2) + 1;
    for (let i = 0; i <= n; i++) {
      const x = a[0] + ((b[0] - a[0]) * i) / n, y = a[1] + ((b[1] - a[1]) * i) / n;
      for (let dy = -(wdt >> 1); dy <= wdt >> 1; dy++) for (let dx = -(wdt >> 1); dx <= wdt >> 1; dx++) put(x + dx, y + dy, c, al);
    }
  };
  const text = (str, x, y, sc, c) => {
    for (const ch of str) {
      const g = FONT[ch] || FONT[" "];
      for (let r = 0; r < 7; r++) for (let q = 0; q < 5; q++) if (g[r][q] === "1")
        for (let dy = 0; dy < sc; dy++) for (let dx = 0; dx < sc; dx++) put(x + q * sc + dx, y + r * sc + dy, c);
      x += 6 * sc;
    }
  };

  // 1 m 격자
  for (let gx = Math.ceil(X0); gx <= X1; gx++) line(P(gx, Y0), P(gx, Y1), gx === 0 ? [0.4, 0.4, 0.45] : [0.2, 0.2, 0.22]);
  for (let gy = Math.ceil(Y0); gy <= Y1; gy++) line(P(X0, gy), P(X1, gy), gy === 0 ? [0.4, 0.4, 0.45] : [0.2, 0.2, 0.22]);
  for (let gx = Math.ceil(X0); gx <= X1; gx++) text(String(gx), P(gx, 0)[0] + 3, h - 18, 2, [0.6, 0.6, 0.6]);
  for (let gy = Math.ceil(Y0); gy <= Y1; gy++) text(String(gy), 4, P(0, gy)[1] + 3, 2, [0.6, 0.6, 0.6]);

  // 윗면을 낮은 것부터 칠하기 (천장, 조명 등 높은 데 붙은 것은 뺌)
  const tops = [];
  for (const o of OBJS) {
    if (o.col === "outside" || o.col === "lights") continue;
    const zs = o.faces.flatMap((f) => f.v.map((v) => v[2]));
    const z0 = Math.min(...zs);
    if (z0 >= 2.15) continue;
    for (const f of o.faces) if (f.n[2] > 0.5) tops.push({ f, mat: o.mat, z: Math.max(...f.v.map((v) => v[2])) });
  }
  tops.sort((a, b) => a.z - b.z);
  const planColor = (mat) => {
    const m = MAT[mat];
    if (m.pattern === "products") return [0.85, 0.55, 0.25];
    if (mat === "glass" || mat === "door_glass") return [0.35, 0.5, 0.65];
    if (mat === "fridge_glass") return [0.6, 0.75, 0.85];
    return m.c.map(toSrgb);
  };
  for (const t of tops) {
    const pts = t.f.v.map((v) => P(v[0], v[1]));
    if (t.mat === "floor") { fillPoly(pts, [0.42, 0.42, 0.41]); continue; }
    fillPoly(pts, planColor(t.mat));
    for (let i = 0; i < pts.length; i++) line(pts[i], pts[(i + 1) % pts.length], [0.05, 0.05, 0.05], 1, 0.6);
  }

  // 카메라
  for (const cam of cams) {
    const c = P(cam.x, cam.y);
    const half = Math.atan(18 / cam.lens);
    const L = 2.6;
    const dirPt = (a) => P(cam.x + Math.sin(rad(cam.yaw) + a) * L, cam.y + Math.cos(rad(cam.yaw) + a) * L);
    const wl = dirPt(-half), wr = dirPt(half);
    fillPoly([c, wl, wr], [1, 0.85, 0.1], 0.28);
    line(c, wl, [1, 0.85, 0.1], 2);
    line(c, wr, [1, 0.85, 0.1], 2);
    // 광축이 바닥에 닿는 곳
    const dist = cam.pitch < 0 ? cam.z / Math.tan(rad(-cam.pitch)) : L;
    const g = P(cam.x + Math.sin(rad(cam.yaw)) * dist, cam.y + Math.cos(rad(cam.yaw)) * dist);
    line(c, g, [1, 0.3, 0.2], 1);
    line([g[0] - 6, g[1] - 6], [g[0] + 6, g[1] + 6], [1, 0.3, 0.2], 3);
    line([g[0] - 6, g[1] + 6], [g[0] + 6, g[1] - 6], [1, 0.3, 0.2], 3);
    for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) if (dx * dx + dy * dy <= 36) put(c[0] + dx, c[1] + dy, [0.95, 0.15, 0.15]);
    text(cam.name, c[0] + 10, c[1] - 24, 3, [1, 1, 1]);
  }

  const out = Buffer.alloc(w * h * 3);
  for (let i = 0; i < img.length; i++) out[i] = Math.max(0, Math.min(255, Math.round(img[i] * 255)));
  writePNG(path.join(OUT, "plan.png"), w, h, out);
}

// ------------------------------------------------------------------ 실행
const want = process.argv.slice(2).map((s) => s.toUpperCase());
const cams = want.length ? CAMERAS.filter((c) => want.includes(c.name)) : CAMERAS;
for (const n of want) if (!CAMERAS.some((c) => c.name === n)) console.warn("모르는 카메라:", n);
fs.mkdirSync(OUT, { recursive: true });
const t0 = Date.now();
console.log(`면 ${FACES.length}개, 물체 ${OBJS.length}개`);
renderPlan(CAMERAS);
console.log("plan.png");
for (const cam of cams) {
  const t = Date.now();
  const img = renderCam(cam);
  const file = path.join(OUT, `${cam.name}_guide.png`);
  writePNG(file, W, H, img);
  console.log(`${cam.name}_guide.png  ${((Date.now() - t) / 1000).toFixed(1)}s`);
}
console.log(`끝 ${((Date.now() - t0) / 1000).toFixed(1)}s`);
