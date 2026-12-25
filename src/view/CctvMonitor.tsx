import { useEffect, useRef, useState } from "preact/hooks";
import { CAMS, SHOTS, type CamId, type ShotId } from "../game/media";
import pano from "../assets/store/pano.webp";
import { PANO } from "./projection";
import { setCctvAmbience } from "../amb";
import { playSfx } from "../sfx";
import { audioContext, output } from "../audio";
import { preloadImage } from "./preloadImage";
import "./cctv-scare.css";
import { JumpScare } from "./JumpScare";

/**
 * CCTV 모달: 모니터 하나에 4분할(CAM1 CAM2 / CAM3 CAM4). CAM5(화장실 통로) 장면은 CAM3 칸에 띄운다.
 * 장면(shot)이 있으면 그 카메라 칸을 강조하고 영상 상태(실시간·되돌려 보기·되감기·저장)를 표시한다.
 * 나머지 칸과, 장면 없이 플레이어가 모니터를 눌러 켠 경우(shot = null)의 네 칸은 각 카메라의 실시간 대기 화면(빈 매장)이다.
 *
 * bare: 매장 밖에서 휴대폰으로 받아 보는 영상. 모니터 틀·4분할 없이 그 카메라 화면 한 칸만 띄운다 (shot이 있어야 한다).
 *
 * 그림:
 * - 장면 그림: src/assets/cctv/<장면 id>.webp|png|jpg… → 지금 장면이 비추는 칸
 * - 대기 화면: src/assets/cctv/idle/<CAM>.jpg… (CAM1 CAM2 CAM3 CAM4 CAM5) → 나머지 칸·장면 그림이 없는 칸
 * - 둘 다 없으면 매장 파노라마를 잘라 흑백으로 쓴다. 시각·REC·CAM 이름은 화면 위 글자로 그린다.
 *
 * 화면이 바뀔 때(같은 모달에서 다음 cctv 큐): 모달·모니터는 그대로 두고 바뀐 칸의 그림만 짧게 끊겨 바뀐다(.feed.cut).
 * 켜짐 애니메이션과 닫힐 때 페이드아웃은 모달이 실제로 열리고 닫힐 때만 (closing = 닫히는 중, App.tsx가 잠깐 더 그린다).
 *
 * 소리: 열릴 때 cctv-on, 열려 있는 동안 환경음 cctv-noise (useModalSound). 닫을 때는 화면만 닫는 것이라 소리 없이 페이드아웃한다.
 * 파일이 없으면 조용하다.
 */

const urlOf = (path: string) => /\/([^/]+)\.[a-z0-9]+$/i.exec(path)?.[1];

const shotFiles = import.meta.glob<string>("../assets/cctv/*.{webp,png,jpg,jpeg,avif}", {
  eager: true,
  query: "?url",
  import: "default",
});
/** CCTV 장면 id → 그림 주소 */
const ART: Partial<Record<ShotId, string>> = {};
for (const [path, url] of Object.entries(shotFiles)) {
  const id = urlOf(path);
  if (id && id in SHOTS) ART[id as ShotId] = url;
  else if (import.meta.env.DEV) console.warn(`[CCTV] ${path}: media.ts SHOTS에 없는 id라서 쓰지 않습니다`);
}

const idleFiles = import.meta.glob<string>("../assets/cctv/idle/*.{webp,png,jpg,jpeg,avif}", {
  eager: true,
  query: "?url",
  import: "default",
});
/** 카메라 → 대기 화면(빈 매장) 그림 주소 */
const IDLE: Partial<Record<CamId, string>> = {};
for (const [path, url] of Object.entries(idleFiles)) {
  const id = urlOf(path);
  if (id && id in CAMS) IDLE[id as CamId] = url;
  else if (import.meta.env.DEV) console.warn(`[CCTV] ${path}: media.ts CAMS에 없는 카메라라서 쓰지 않습니다`);
}

/** 첫 장면부터 열 수 있는 CCTV의 실시간 대기 화면 */
export function preloadIdleCctv() {
  for (const url of Object.values(IDLE)) preloadImage(url, "high");
}

export function preloadShots() {
  for (const url of Object.values(ART)) preloadImage(url, "low");
}

/** 파노라마에서 각 카메라가 비추는 곳: 가운데 각도(도), 세로 위치(0=위 1=아래), 화각(도). 대기 화면 그림이 없을 때만 쓴다 */
const VIEW: Record<CamId, { deg: number; v: number; span: number }> = {
  CAM1: { deg: -5, v: 0.8, span: 80 },
  CAM2: { deg: 22, v: 0.52, span: 46 },
  CAM3: { deg: 0, v: 0.5, span: 40 },
  CAM4: { deg: -62, v: 0.5, span: 56 },
  CAM5: { deg: 48, v: 0.5, span: 40 },
};

/** pano.webp 세로/가로 (2016×780) */
const PANO_ASPECT = 780 / 2016;

const ORDER: CamId[] = ["CAM1", "CAM2", "CAM3", "CAM4"];

/** 상시 칸이 없는 카메라 → 그 장면을 띄울 칸 */
const SLOT: Partial<Record<CamId, CamId>> = { CAM5: "CAM3" };

const MODE: Record<(typeof SHOTS)[ShotId]["mode"], string> = {
  live: "● REC",
  replay: "◀◀ 재생",
  rewind: "◀◀◀ 되감기",
  saved: "■ 저장 영상",
};

/** 16:9 칸에 파노라마의 해당 부분이 오도록 background-size·position 계산 */
function crop(cam: CamId) {
  const { deg, v, span } = VIEW[cam];
  const min = (PANO.uMin * 180) / Math.PI;
  const range = ((PANO.uMax - PANO.uMin) * 180) / Math.PI;
  const scale = range / span; // 칸 너비 대비 그림 너비
  const imgH = scale * PANO_ASPECT; // 칸 너비 대비 그림 높이
  const tileH = 9 / 16;
  const fx = (deg - min) / range;
  const px = scale === 1 ? 0 : (scale * fx - 0.5) / (scale - 1);
  const py = (v * imgH - tileH / 2) / (imgH - tileH);
  const clamp = (n: number) => Math.min(1, Math.max(0, n));
  return {
    backgroundImage: `url(${pano})`,
    backgroundSize: `${scale * 100}% auto`,
    backgroundPosition: `${clamp(px) * 100}% ${clamp(py) * 100}%`,
  };
}

/**
 * 얼굴이 정면으로 보이는 장면 → 그림 안 얼굴 위치(%, 1280×720 기준).
 * 이 장면이 뜨면 지직거린 뒤 얼굴이 모니터를 넘어 화면 전체를 덮으며 비명을 지른다 (JumpScare.tsx, cctv-scare.css, 소리·진동은 useScareBuzz).
 * 동작 줄이기 설정이면 그대로 둔다.
 */
const FACE: Partial<Record<ShotId, { x: number; y: number }>> = {
  "q8-live-up": { x: 41.6, y: 24.9 },
  "q8b-save": { x: 41.6, y: 24.9 },
};

const pad = (n: number) => String(((n % 60) + 60) % 60).padStart(2, "0");

export function CctvMonitor({
  shot,
  clock,
  bare = false,
  closing = false,
  onClose,
}: {
  /** 지금 장면. null = 장면 없이 켠 대기 화면 (네 칸 모두 실시간) */
  shot: ShotId | null;
  clock: string;
  bare?: boolean;
  /** 닫히는 중 (페이드아웃) */
  closing?: boolean;
  /** 닫기 버튼 */
  onClose: () => void;
}) {
  const active = shot ? SHOTS[shot] : null;
  const cam = active?.cam ?? null;
  const mode = active?.mode ?? "live";
  useModalSound(!closing);
  // 실시간 칸(대기 화면·live 장면)은 모달이 열린 뒤로 같이 흐르고, 되돌려 보는 장면은 장면마다 0초부터
  const liveSecs = useTicker(1);
  const shotSecs = useTicker(mode === "replay" ? 1 : mode === "rewind" ? -7 : 0, shot);
  // 처음 열릴 때 같이 그려진 칸은 켜짐 애니메이션만, 그 뒤에 바뀐 칸만 짧게 끊긴다
  const opened = useRef(false);
  useEffect(() => void (opened.current = true), []);

  if (bare && !cam) return null;
  const tiles = bare ? [cam!] : ORDER.map((id) => (cam && SLOT[cam] === id ? cam : id));
  const label = active ? `CCTV ${cam} ${MODE[mode]} — ${CAMS[cam!]}` : "CCTV 실시간 4분할 — 빈 매장";

  return (
    <div className={`cctv${bare ? " bare" : ""}${closing ? " closing" : ""}`}>
      <div className={bare ? "phone-feed" : "monitor"} key={bare ? "phone" : "monitor"}>
        <div className={`screen${cam ? " has-on" : ""}`} role="img" aria-label={label}>
          {tiles.map((id) => {
            const on = id === cam;
            const tileShot = on ? shot : null;
            const secs = on && mode !== "live" ? shotSecs : liveSecs;
            return (
              <div key={id} className={`cam${on ? ` on ${mode}` : " idle live"}`}>
                <Feed key={tileShot ?? "idle"} cam={id} shot={tileShot} cut={opened.current} />
                <i className="noise" />
                <span className="cam-time">
                  {clock}:{pad(secs)}
                </span>
                <span className="cam-mode">{on ? MODE[mode] : MODE.live}</span>
                <span className="cam-label">{id}</span>
              </div>
            );
          })}
        </div>
        <button className="cctv-close" onClick={onClose} disabled={closing} data-native-keys aria-label="CCTV 화면 닫기">
          닫기
        </button>
      </div>
    </div>
  );
}

/** 칸 하나의 화면. 장면 그림 → 대기 화면 → 파노라마 잘라 쓰기 순. cut이면 생길 때 짧게 끊긴다 (모달이 열린 뒤 바뀐 칸) */
function Feed({ cam, shot, cut }: { cam: CamId; shot: ShotId | null; cut: boolean }) {
  const [glitch] = useState(cut);
  const art = shot && ART[shot];
  const plate = !art && IDLE[cam];
  const face = art && shot ? FACE[shot] : undefined;
  useScareBuzz(!!face);
  const cls = `feed${art ? " shot" : plate ? " plate" : ""}${glitch ? " cut" : ""}${face ? " scare" : ""}`;
  const style =
    art || plate
      ? {
          backgroundImage: `url(${art || plate})`,
          ...(face && { "--face-x": `${face.x}%`, "--face-y": `${face.y}%` }),
        }
      : crop(cam);
  return (
    <>
      <div className={cls} style={style} />
      {face && <JumpScare />}
    </>
  );
}

/** 얼굴 장면이 뜰 때 휴대폰이면 한 번 짧게 떤다 (동작 줄이기 설정이면 안 떤다) */
/** 점프스케어 박자 (cctv-scare.css의 scare-jump 20%·70% 지점, 1.6초 기준) */
const JUMP_IN_MS = 320;
const JUMP_OUT_MS = 1120;

function useScareBuzz(on: boolean) {
  useEffect(() => {
    if (!on || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // 지직(신호 끊김) → 쾅(얼굴이 다가옴, 진동) → 지직(튕겨 나감)
    staticBurst(0, 0.28, 0.35);
    staticBurst(JUMP_IN_MS / 1000, 0.55, 1, true);
    screech(JUMP_IN_MS / 1000, (JUMP_OUT_MS - JUMP_IN_MS) / 1000);
    staticBurst(JUMP_OUT_MS / 1000, 0.32, 0.5);
    const t = window.setTimeout(() => navigator.vibrate?.([120, 30, 500, 40, 200]), JUMP_IN_MS);
    return () => window.clearTimeout(t);
  }, [on]);
}

/** 비명: 살짝 어긋난 톱니파 여러 개를 빠르게 떨며 치솟게 한다. 겹쳐도 찢어지지 않게 압축기를 거친다 */
function screech(delay: number, dur: number) {
  const ctx = audioContext();
  if (ctx.state !== "running") return;
  const at = ctx.currentTime + delay;
  const comp = ctx.createDynamicsCompressor();
  const env = ctx.createGain();
  env.gain.setValueAtTime(0, at);
  env.gain.linearRampToValueAtTime(0.5, at + 0.02);
  env.gain.setValueAtTime(0.5, at + dur * 0.85);
  env.gain.linearRampToValueAtTime(0, at + dur);
  env.connect(comp).connect(output());
  const wobble = ctx.createOscillator();
  wobble.frequency.value = 31;
  const depth = ctx.createGain();
  depth.gain.value = 90;
  wobble.connect(depth);
  for (const f of [740, 788, 1180, 1666, 2350]) {
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(f * 0.7, at);
    osc.frequency.exponentialRampToValueAtTime(f * 1.15, at + 0.12);
    osc.frequency.exponentialRampToValueAtTime(f * 0.9, at + dur);
    depth.connect(osc.frequency);
    osc.connect(env);
    osc.start(at);
    osc.stop(at + dur);
  }
  wobble.onended = () => comp.disconnect();
  wobble.start(at);
  wobble.stop(at + dur);
}

/**
 * 지직 소리를 그 자리에서 만든다 (파일 없음): 흰 잡음을 띠 필터로 거칠게 깎고 툭툭 끊어 낸다.
 * thump면 낮은 '쿵'을 겹친다 (얼굴이 다가오는 순간). 소리가 막혀 있으면(첫 입력 전) 조용히 지나간다.
 */
function staticBurst(delay: number, dur: number, volume: number, thump = false) {
  const ctx = audioContext();
  if (ctx.state !== "running") return;
  const at = ctx.currentTime + delay;
  const len = Math.ceil(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  // 30ms 덩어리마다 켜고 끄고 세기를 바꿔 신호가 끊기는 느낌을 낸다
  const chunk = Math.floor(ctx.sampleRate * 0.03);
  let gain = 1;
  for (let i = 0; i < len; i++) {
    if (i % chunk === 0) gain = Math.random() < 0.2 ? 0.08 : 0.5 + Math.random() * 0.5;
    data[i] = (Math.random() * 2 - 1) * gain;
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const band = ctx.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = 2400;
  band.Q.value = 0.6;
  const env = ctx.createGain();
  env.gain.setValueAtTime(volume, at);
  env.gain.setValueAtTime(volume, at + dur * 0.8);
  env.gain.linearRampToValueAtTime(0, at + dur);
  src.connect(band).connect(env).connect(output());
  src.onended = () => env.disconnect();
  src.start(at);
  if (thump) {
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(90, at);
    osc.frequency.exponentialRampToValueAtTime(35, at + 0.4);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.9, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.45);
    osc.connect(g).connect(output());
    osc.onended = () => g.disconnect();
    osc.start(at);
    osc.stop(at + 0.5);
  }
}

/**
 * 모달이 열릴 때 cctv-on을 내고, 열려 있는 동안 녹화 잡음(AMB cctv-noise)을 깐다.
 * on: 열려 있음 (닫히는 페이드아웃 중에는 false라서 그때 잡음이 물러난다). 닫힐 때 효과음은 없다.
 * 화면(shot)만 바뀔 때는 모달이 그대로 있으므로 아무 소리도 내지 않는다.
 */
function useModalSound(on: boolean) {
  useEffect(() => {
    if (!on) return;
    void playSfx("cctv-on");
    setCctvAmbience(true);
    return () => setCctvAmbience(false);
  }, [on]);
}

/** 초 단위 시계. step 만큼 1초마다 더한다(되감기는 음수). reset이 바뀌면 0초부터 */
function useTicker(step: number, reset?: unknown) {
  const [n, setN] = useState(0);
  useEffect(() => {
    setN(0);
    if (!step) return;
    const t = window.setInterval(() => setN((x) => x + step), step < 0 ? 140 : 1000);
    return () => window.clearInterval(t);
  }, [step, reset]);
  return n;
}
