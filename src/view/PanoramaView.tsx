import type { TargetedPointerEvent } from "preact";
import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { preloadImage } from "./preloadImage";
import panoUrl from "../assets/store/pano.webp";
import { BACKDROPS, FX, type BackdropId, type FxId } from "../game/media";
import propsUrl from "../assets/store/props/memo.png";
import backWallUrl from "../assets/store/props/back-wall.webp";
import doorOpenUrl from "../assets/store/props/door-open.webp";
import { FRAG, MEMO, MONITOR, PANO, PANO_PX, STOPS, VERT, geometry, panoRectOnScreen, screenToPano } from "./projection";

type Props = {
  /** 첫 배경을 그렸거나 이미지 요청이 완료되어 후반 자산을 예열할 수 있다 */
  onFirstFrame?: () => void;
  /** 바꿔 끼울 매장 배경 (media.ts BACKDROPS). 없으면 기본 배경. 바뀌면 새 그림을 다 받은 뒤 DISSOLVE_MS 동안 겹쳐 넘어간다 */
  backdrop?: BackdropId | null;
  /** 배경 위에 얹을 연출 (media.ts FX). 바뀌면 배경과 같이 겹쳐 넘어간다 */
  fx?: readonly FxId[];
  /** 장면이 바라보게 할 방향(도). 바뀌면 그쪽으로 부드럽게 돌아간다 */
  lookDeg: number;
  /** 파니니 정도. 0 = 일반 원근(기본) */
  panini?: number;
  /** 지금 보고 있는 방향(도)이 바뀔 때마다. 드래그·버튼·장면 전환 애니메이션 모두 */
  onYaw?: (deg: number) => void;
  /**
   * 계산대 위 CCTV 모니터를 눌렀을 때 (projection.ts MONITOR). 있을 때만 모니터를 누를 수 있고,
   * 모니터가 화면 안에 들어오면 테두리 빛과 「CCTV 보기」 버튼(키보드용)이 뜬다. 드래그로 둘러본 것은 누른 것으로 치지 않는다
   */
  onMonitor?: () => void;
  /** 계산대 오른쪽 근무 일지 위 수칙 용지를 눌렀을 때 (projection.ts MEMO). 모니터와 같은 규칙, 버튼은 「근무 수칙 보기」 */
  onMemo?: () => void;
  /** 자동문이 열려 있음 (door 큐). 문 자리에 열린 문 그림(props/door-open.webp)을 겹치고, 바뀔 때 DISSOLVE_MS 동안 겹쳐 넘어간다 */
  doorOpen?: boolean;
  /** 플레이어가 직접 찾아 눌러야 하는 물건 (seek 큐). 화면 밖에 있으면 그쪽 가장자리에 힌트를 띄워 시선을 돌리도록 이끈다 */
  seek?: SpotKey | null;
  /** 플레이어가 직접 이 방향(도)으로 돌아봐야 한다 (turn 큐). 그쪽 가장자리에 힌트를 띄우고, 그 방향이 화면 가운데 가까이 오면 onTurned */
  turnTo?: number | null;
  onTurned?: () => void;
};

/** 매장 화면에서 누를 수 있는 물건: 파노라마 위 자리와 키보드용 버튼 이름 */
const SPOTS = {
  monitor: { ...MONITOR, label: "CCTV 보기" },
  memo: { ...MEMO, label: "근무 수칙 보기" },
} as const;
export type SpotKey = keyof typeof SPOTS;
const SPOT_KEYS = Object.keys(SPOTS) as SpotKey[];

type GL = {
  gl: WebGLRenderingContext;
  /** 그림 두 장: tex[cur] = 지금 그림, tex[1 - cur] = 디졸브로 넘어갈 그림 */
  tex: [WebGLTexture | null, WebGLTexture | null];
  cur: 0 | 1;
  /** 디졸브 진행 (0 = 지금 그림만) */
  mix: number;
  u: Record<"res" | "f" | "cy" | "yaw" | "d" | "pano" | "mixv", WebGLUniformLocation | null>;
  ready: boolean;
};

/** 배경이 바뀔 때 겹쳐 넘어가는 시간 */
export const DISSOLVE_MS = 150;

const backdrops = import.meta.glob<string>("../assets/store/pano_*.webp", { eager: true, query: "?url", import: "default" });
const backdropUrl = (id: BackdropId) => backdrops[`../assets/store/pano_${id}.webp`];
if (import.meta.env.DEV)
  for (const id of Object.keys(BACKDROPS) as BackdropId[])
    if (!backdropUrl(id)) console.warn(`[매장 배경] src/assets/store/pano_${id}.webp 가 없습니다`);

/** 배경이 바뀔 때 늦게 뜨지 않도록 미리 받아 둔다 */
export function preloadBackdrops() {
  for (const url of Object.values(backdrops)) preloadImage(url, "low");
}

/**
 * 매장 화면 위 연출 그림: src/assets/fx/<id>.webp|png. pano.webp와 같은 원통형 구도의 투명 그림이라
 * 배경 위에 그대로 겹친 뒤 한 장으로 원근 보정한다 (시선을 돌려도 제자리). 파일이 없는 연출은 그리지 않는다
 */
const fxFiles = import.meta.glob<string>("../assets/fx/*.{webp,png}", { eager: true, query: "?url", import: "default" });
const FX_ART: Partial<Record<FxId, string>> = {};
for (const [path, url] of Object.entries(fxFiles)) {
  const id = /\/([^/]+)\.[a-z]+$/i.exec(path)?.[1];
  if (id && id in FX) FX_ART[id as FxId] = url;
  else if (import.meta.env.DEV) console.warn(`[연출] ${path}: media.ts FX에 없는 id라서 쓰지 않습니다`);
}
/** 연출 그림 주소. 없으면 undefined */
export const fxArt = (id: FxId) => FX_ART[id];
const FX_ORDER = Object.keys(FX) as FxId[];

export function preloadDoorArt() {
  preloadImage(doorOpenUrl, "high");
}

/** 후반 연출이 늦게 뜨지 않도록 미리 받아 둔다 */
export function preloadFx() {
  for (const url of Object.values(FX_ART)) preloadImage(url, "low");
}

/** 그림 하나 받기. 실패하면 null */
function loadImage(url: string) {
  return new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/**
 * 늘 놓여 있는 소품 (src/assets/store/props/): 배경 그림에 없는 물건을 같은 구도의 투명 그림으로 얹는다.
 * 바꿔 끼우는 배경(pano_<id>.webp)도 같은 구도라 그대로 맞는다. 연출보다 아래.
 * back-wall: 계산대 뒤 벽(파노라마 양 끝)의 과자 선반을 담배 진열장 + 빈 벽으로 덮는다 (3d/back_wall.py). 가장 아래
 */
const PROPS = [backWallUrl, propsUrl];

/** 배경 위에 연출 그림들을 겹친 한 장. 연출이 없으면 배경 그대로 */
function compose(base: HTMLImageElement, layers: HTMLImageElement[]): HTMLImageElement | HTMLCanvasElement {
  if (!layers.length) return base;
  const c = document.createElement("canvas");
  c.width = base.naturalWidth;
  c.height = base.naturalHeight;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(base, 0, 0);
  for (const l of layers) ctx.drawImage(l, 0, 0, c.width, c.height);
  return c;
}

const DEG = Math.PI / 180;
/** 이만큼(CSS px) 안에서 떼면 드래그가 아니라 누른 것 */
const TAP_PX = 8;
/** 화면 좌우 끝에서 이 비율 안쪽을 누르면 그쪽으로 시선을 돌린다 */
const EDGE_TAP = 0.16;
const inRect = (r: { x0: number; x1: number; y0: number; y1: number }, x: number, y: number) =>
  x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** 계산대 뒤에서 본 매장. 원통형 파노라마를 원근 보정해서 그린다 */
export function PanoramaView({ onFirstFrame, backdrop, fx, lookDeg, panini = 0, onYaw, onMonitor, onMemo, doorOpen, seek, turnTo, onTurned }: Props) {
  const src = (backdrop && backdropUrl(backdrop)) || panoUrl;
  // 소품, 열린 문, 그 위에 그림이 있는 연출만 FX 목록 순서대로 (뒤에 있는 것이 위)
  const layers = [
    ...PROPS,
    ...(doorOpen ? [doorOpenUrl] : []),
    ...FX_ORDER.filter((id) => fx?.includes(id)).flatMap((id) => FX_ART[id] ?? []),
  ];
  const layerKey = layers.join(" ");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const glRef = useRef<GL | null>(null);
  const firstFrameReported = useRef(false);
  const yawRef = useRef(lookDeg * DEG);
  const animRef = useRef(0);
  const dragRef = useRef<{ x: number; y: number; yaw: number; moved: number } | null>(null);
  const onYawRef = useRef(onYaw);
  onYawRef.current = onYaw;
  // 지금 누를 수 있는 물건과 누르면 할 일 (없으면 못 누름)
  const actions: Partial<Record<SpotKey, () => void>> = { monitor: onMonitor, memo: onMemo };
  const actionsRef = useRef(actions);
  actionsRef.current = actions;
  const rootRef = useRef<HTMLDivElement>(null);
  const spotRefs = useRef<Partial<Record<SpotKey, HTMLDivElement | null>>>({});
  const btnRefs = useRef<Partial<Record<SpotKey, HTMLButtonElement | null>>>({});
  // 화면 안에 보이는 물건들 ("monitor memo"처럼, 테두리 빛·버튼). 위치는 draw마다 ref로 직접 옮기고, 이 값은 바뀔 때만 다시 그린다
  const [inView, setInView] = useState("");
  const [edges, setEdges] = useState({ start: false, end: false });
  // seek 물건이 화면 밖에 있을 때 그쪽 방향 (가장자리 힌트)
  const [seekDir, setSeekDir] = useState<-1 | 0 | 1>(0);
  const seekRef = useRef(seek);
  seekRef.current = seek;
  const turnRef = useRef({ to: turnTo, done: onTurned });
  turnRef.current = { to: turnTo, done: onTurned };
  const [fallback, setFallback] = useState(false);

  const geom = useCallback(() => {
    const c = canvasRef.current!;
    return geometry(c.width, c.height, panini);
  }, [panini]);

  const clampYaw = useCallback(
    (yaw: number) => {
      const { yawMax } = geom();
      return Math.max(-yawMax, Math.min(yawMax, yaw));
    },
    [geom],
  );

  const stops = useCallback(() => {
    const c = canvasRef.current!;
    const list = c.width < c.height ? STOPS.portrait : STOPS.landscape;
    const values = list.map((s) => clampYaw(s.deg * DEG));
    return values.filter((v, i) => i === 0 || Math.abs(v - values[i - 1]) > 0.01);
  }, [clampYaw]);

  const updateEdges = useCallback(() => {
    const s = stops();
    const yaw = yawRef.current;
    setEdges({ start: yaw <= s[0] + 0.01, end: yaw >= s[s.length - 1] - 0.01 });
  }, [stops]);

  /** 누를 수 있는 물건의 테두리 빛·버튼을 지금 시선에 맞춰 옮긴다 (draw마다) */
  const placeSpots = useCallback(() => {
    const c = canvasRef.current;
    if (!c || !glRef.current?.ready) return setInView("");
    const cssW = c.clientWidth || 1;
    const k = c.width / cssW;
    const seen: SpotKey[] = [];
    for (const key of SPOT_KEYS) {
      const spot = spotRefs.current[key];
      const btn = btnRefs.current[key];
      if (!spot || !btn || !actionsRef.current[key]) continue;
      const r = panoRectOnScreen(SPOTS[key].screen, c.width, geom(), yawRef.current, panini);
      const cx = r ? (r.x0 + r.x1) / 2 / k : -1;
      if (!r || cx <= 0 || cx >= cssW || r.y1 <= 0 || r.y0 >= c.height) continue;
      seen.push(key);
      Object.assign(spot.style, {
        left: `${r.x0 / k}px`,
        top: `${r.y0 / k}px`,
        width: `${(r.x1 - r.x0) / k}px`,
        height: `${(r.y1 - r.y0) / k}px`,
      });
      Object.assign(btn.style, { left: `${Math.min(cssW - 64, Math.max(64, cx))}px`, top: `${r.y0 / k - 8}px` });
    }
    setInView(seen.join(" "));
    const want = seekRef.current;
    const turn = turnRef.current;
    if (turn.to != null) {
      // 돌아볼 방향: 갈 수 있는 끝까지로 잘라서, 화면 가운데에서 화각의 1/3 안쪽이면 다 돌아본 것
      const g = geom();
      const diff = clampYaw(turn.to * DEG) - yawRef.current;
      if (Math.abs(diff) < g.halfFov / 3) {
        setSeekDir(0);
        turn.done?.();
      } else setSeekDir(diff > 0 ? 1 : -1);
    } else if (!want || !actionsRef.current[want] || seen.includes(want)) setSeekDir(0);
    else {
      const r = SPOTS[want].screen;
      const lon = PANO.uMin + ((r.x0 + r.x1) / 2 / PANO_PX.w) * (PANO.uMax - PANO.uMin);
      setSeekDir(lon > yawRef.current ? 1 : -1);
    }
  }, [geom, clampYaw, panini]);

  /** 화면 위 한 점(clientX·Y)에 있는 누를 수 있는 물건. 셰이더(FRAG)와 같은 수식으로 파노라마 좌표를 구해 hit 안인지 본다 */
  const hitSpot = useCallback(
    (clientX: number, clientY: number): SpotKey | null => {
      const c = canvasRef.current;
      if (!c || !glRef.current?.ready) return null;
      const rect = c.getBoundingClientRect();
      const k = c.width / (rect.width || 1);
      const p = screenToPano((clientX - rect.left) * k, (clientY - rect.top) * k, c.width, geom(), yawRef.current, panini);
      if (!p) return null;
      return SPOT_KEYS.find((key) => actionsRef.current[key] && inRect(SPOTS[key].hit, p.u * PANO_PX.w, p.t * PANO_PX.h)) ?? null;
    },
    [geom, panini],
  );

  /** 화면 위 한 점이 좌우 끝 이동 자리면 그 방향 (더 갈 수 없는 쪽은 0) */
  const edgeAt = (clientX: number): -1 | 0 | 1 => {
    const rect = rootRef.current?.getBoundingClientRect();
    if (!rect?.width) return 0;
    const x = (clientX - rect.left) / rect.width;
    if (x > 1 - EDGE_TAP && !edgesRef.current.end) return 1;
    if (x < EDGE_TAP && !edgesRef.current.start) return -1;
    return 0;
  };
  const edgesRef = useRef(edges);
  edgesRef.current = edges;

  /** 마우스가 좌우 끝 이동 자리 위: 손가락 모양 + 그쪽 화살표 밝게 */
  const setEdgeHover = (dir: -1 | 0 | 1) => {
    rootRef.current?.classList.toggle("edge-prev", dir < 0);
    rootRef.current?.classList.toggle("edge-next", dir > 0);
  };

  /** 마우스가 물건 위: 손가락 모양 + 그 물건 테두리 빛 강하게 (다시 그리지 않고 class만) */
  const setHover = (key: SpotKey | null) => {
    rootRef.current?.classList.toggle("spot-hover", !!key);
    for (const k of SPOT_KEYS) spotRefs.current[k]?.classList.toggle("hover", k === key);
  };

  const draw = useCallback(() => {
    const g = glRef.current;
    const c = canvasRef.current;
    if (!g?.ready || !c) return;
    const { gl, u } = g;
    const { f, cy } = geom();
    yawRef.current = clampYaw(yawRef.current);
    gl.viewport(0, 0, c.width, c.height);
    gl.uniform2f(u.res, c.width, c.height);
    gl.uniform1f(u.f, f);
    gl.uniform1f(u.cy, cy);
    gl.uniform1f(u.yaw, yawRef.current);
    onYawRef.current?.(yawRef.current / DEG);
    gl.uniform1f(u.d, panini);
    gl.uniform4f(u.pano, PANO.uMin, PANO.uMax, PANO.vTop, PANO.vBot);
    gl.uniform1f(u.mixv, g.mix);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, g.tex[g.cur]);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, g.tex[1 - g.cur]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    placeSpots();
  }, [clampYaw, geom, panini, placeSpots]);

  const animateTo = useCallback(
    (target: number) => {
      cancelAnimationFrame(animRef.current);
      const to = clampYaw(target);
      const from = yawRef.current;
      const dur = reducedMotion() ? 0 : 450 + Math.abs(to - from) * 250;
      const t0 = performance.now();
      const step = (now: number) => {
        const t = dur ? Math.min(1, (now - t0) / dur) : 1;
        const e = 1 - Math.pow(1 - t, 3);
        yawRef.current = from + (to - from) * e;
        draw();
        if (t < 1) animRef.current = requestAnimationFrame(step);
        else updateEdges();
      };
      animRef.current = requestAnimationFrame(step);
    },
    [clampYaw, draw, updateEdges],
  );

  // WebGL 준비 + 파노라마 불러오기
  useEffect(() => {
    const c = canvasRef.current!;
    const gl = c.getContext("webgl", { antialias: false });
    if (!gl) {
      setFallback(true);
      return;
    }
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const texture = () => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      for (const [k, v] of [
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
        [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
        [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
        [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      ])
        gl.texParameteri(gl.TEXTURE_2D, k, v);
      // 아직 그림이 없는 쪽도 그릴 수 있게 1픽셀로 채워 둔다
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([10, 20, 23, 255]));
      return t;
    };
    const U = (n: string) => gl.getUniformLocation(prog, n);
    gl.uniform1i(U("tex"), 0);
    gl.uniform1i(U("tex2"), 1);
    glRef.current = {
      gl,
      tex: [texture(), texture()],
      cur: 0,
      mix: 0,
      ready: false,
      u: { res: U("res"), f: U("f"), cy: U("cy"), yaw: U("yaw"), d: U("d"), pano: U("pano"), mixv: U("mixv") },
    };
    return () => cancelAnimationFrame(animRef.current);
    // 처음 한 번만
  }, []);

  // 파노라마 불러오기. 새 그림을 다 받을 때까지는 앞 그림을 그대로 두고, 받으면 DISSOLVE_MS 동안 겹쳐 넘어간다.
  // 연출(fx)은 배경 위에 겹쳐 텍스처 한 장으로 올린다. 연출이 바뀔 때만 다시 겹치므로 매 프레임 비용은 그대로다.
  // 처음 그림은 바로 그린다
  useEffect(() => {
    const g = glRef.current;
    if (!g && (!fallback || firstFrameReported.current)) return;
    let alive = true;
    let raf = 0;
    let fading = false;
    const urls = layerKey ? layerKey.split(" ") : [];
    const reportFirstFrame = () => {
      if (firstFrameReported.current) return;
      firstFrameReported.current = true;
      onFirstFrame?.();
    };
    void Promise.all([loadImage(src), ...urls.map(loadImage)]).then(([base, ...over]) => {
      if (!alive) return;
      // WebGL 대체 화면과 이미지 오류도 예열을 이어갈 수 있게 알린다.
      if (!g || !base) {
        reportFirstFrame();
        return;
      }
      const { gl } = g;
      const first = !g.ready;
      const next = first ? g.cur : ((1 - g.cur) as 0 | 1);
      const img = compose(base, over.filter((l) => l !== null));
      gl.activeTexture(gl.TEXTURE0 + next);
      gl.bindTexture(gl.TEXTURE_2D, g.tex[next]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      // 겹치는 데 쓴 캔버스는 텍스처로 올렸으니 메모리를 바로 돌려준다
      if (img instanceof HTMLCanvasElement) img.width = img.height = 0;
      g.ready = true;
      if (first || reducedMotion()) {
        g.cur = next;
        g.mix = 0;
        draw();
        updateEdges();
        reportFirstFrame();
        return;
      }
      fading = true;
      const t0 = performance.now();
      const step = (now: number) => {
        g.mix = Math.min(1, (now - t0) / DISSOLVE_MS);
        if (g.mix >= 1) {
          g.cur = next;
          g.mix = 0;
          fading = false;
        }
        draw();
        if (fading) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    });
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      // 넘어가는 중에 또 바뀌면 지금 넘어가던 그림으로 바로 마치고 다음 그림을 받는다
      if (g && fading) {
        g.cur = (1 - g.cur) as 0 | 1;
        g.mix = 0;
        draw();
      }
    };
    // draw·updateEdges 는 panini 가 바뀌지 않는 한 같은 함수다
  }, [src, layerKey, fallback]);

  // 크기 맞추기
  useEffect(() => {
    const c = canvasRef.current!;
    const ro = new ResizeObserver(() => {
      // 결과 화면으로 전환한 뒤 도착한 마지막 크기 알림은 건너뛴다.
      if (canvasRef.current !== c) return;
      const r = c.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      c.width = Math.max(1, Math.round(r.width * dpr));
      c.height = Math.max(1, Math.round(r.height * dpr));
      draw();
      updateEdges();
    });
    ro.observe(c);
    return () => ro.disconnect();
  }, [draw, updateEdges]);

  // 물건을 누를 수 있게 되거나(모달이 닫힘) 못 누르게 되면 테두리 빛·버튼을 다시 맞춘다
  const usable = SPOT_KEYS.filter((k) => actions[k]).join(" ");
  useEffect(() => {
    placeSpots();
    setHover(null);
  }, [usable, seek, turnTo, placeSpots]);

  // 화살표 버튼이 없으므로 키보드는 ←·→ 로 한 칸씩 돌아본다 (글자 입력칸 안·조합키는 건드리지 않는다)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const t = e.target;
      if (t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      stepRef.current(e.key === "ArrowRight" ? 1 : -1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // 장면이 바뀌면 그 방향으로
  useEffect(() => {
    if (glRef.current) animateTo(lookDeg * DEG);
  }, [lookDeg, animateTo]);

  const stepRef = useRef(step);
  stepRef.current = step;
  function step(dir: -1 | 1) {
    const s = stops();
    const yaw = yawRef.current;
    const target = dir > 0 ? s.find((v) => v > yaw + 0.01) : [...s].reverse().find((v) => v < yaw - 0.01);
    if (target !== undefined) animateTo(target);
  }

  function onPointerDown(e: TargetedPointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest("button")) return;
    cancelAnimationFrame(animRef.current);
    dragRef.current = { x: e.clientX, y: e.clientY, yaw: yawRef.current, moved: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: TargetedPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    const c = canvasRef.current;
    if (!c) return;
    if (!drag) {
      if (e.pointerType === "mouse") {
        const key = hitSpot(e.clientX, e.clientY);
        setHover(key);
        setEdgeHover(key ? 0 : edgeAt(e.clientX));
      }
      return;
    }
    drag.moved = Math.max(drag.moved, Math.hypot(e.clientX - drag.x, e.clientY - drag.y));
    if (drag.moved >= TAP_PX) {
      setHover(null);
      setEdgeHover(0);
    }
    const dpr = c.width / c.getBoundingClientRect().width;
    yawRef.current = drag.yaw - ((e.clientX - drag.x) * dpr) / geom().f;
    draw();
  }
  function onPointerUp(e: TargetedPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    updateEdges();
    // 거의 움직이지 않고 뗐으면 누른 것: 모니터 위면 CCTV, 수칙 용지 위면 수칙을 연다. 드래그하다 물건 위에서 뗀 것은 아니다
    const key = drag.moved < TAP_PX ? hitSpot(e.clientX, e.clientY) : null;
    if (key) {
      setHover(null);
      actionsRef.current[key]?.();
      return;
    }
    // 물건이 아닌 좌우 끝을 누르면 그쪽으로 한 칸 돌아본다 (화살표 버튼과 같다)
    const dir = drag.moved < TAP_PX ? edgeAt(e.clientX) : 0;
    if (dir) {
      setEdgeHover(0);
      step(dir);
    }
  }
  function onPointerCancel() {
    if (!dragRef.current) return;
    dragRef.current = null;
    updateEdges();
  }

  return (
    <div
      ref={rootRef}
      className="pano"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onPointerLeave={() => {
        setHover(null);
        setEdgeHover(0);
      }}
      // WebGL이 없으면 원근 보정 없이 배경으로. 연출도 같은 크기로 겹친다 (CSS는 먼저 쓴 그림이 위)
      style={fallback ? { backgroundImage: [...layers].reverse().concat(src).map((u) => `url(${u})`).join(", ") } : undefined}
    >
      <canvas ref={canvasRef} aria-hidden="true" />
      {SPOT_KEYS.flatMap((key) => {
        const seen = inView.split(" ").includes(key);
        return [
          // 계산대 위 물건 테두리 빛. 누르는 것은 위 포인터 처리가 투영 수식으로 판정한다
          <div
            key={`${key}-glow`}
            ref={(el) => void (spotRefs.current[key] = el)}
            className="spot-glow"
            hidden={!actions[key] || !seen}
            aria-hidden="true"
          />,
          // 키보드·화면 읽기용: 물건이 보일 때 (WebGL이 없으면 늘). 엔터·스페이스는 대사 넘기기 대신 이 버튼을 누른다
          <button
            key={`${key}-open`}
            ref={(el) => void (btnRefs.current[key] = el)}
            className={`spot-open spot-${key}${fallback ? " static" : ""}`}
            hidden={!actions[key] || !(seen || fallback)}
            data-native-keys
            onClick={() => actionsRef.current[key]?.()}
          >
            {SPOTS[key].label}
          </button>,
        ];
      })}
      {/* seek 큐: 찾아야 할 물건이 있는 쪽 가장자리에 띄우는 힌트. 누르는 것은 그 아래 가장자리 영역이 받는다 */}
      {seekDir !== 0 && (
        <p className={`edge-hint ${seekDir > 0 ? "next" : "prev"}`} role="status">
          {seekDir > 0 ? "오른쪽을 눌러 돌아보기 ›" : "‹ 왼쪽을 눌러 돌아보기"}
        </p>
      )}
    </div>
  );
}
