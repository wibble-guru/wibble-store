import { useEffect, useState } from "preact/hooks";
import { CAMS, SHOTS, type CamId, type ShotId } from "../game/media";
import pano from "../assets/store/pano.webp";
import { PANO } from "./projection";
import { setCctvAmbience } from "../amb";
import { soundEpoch } from "../audio";
import { playSfx } from "../sfx";

/**
 * CCTV 모달: 모니터 하나에 4분할(시안 순서 CAM1 CAM2 / CAM5 CAM4).
 * 지금 장면이 비추는 칸을 강조하고 영상 상태(실시간·되돌려 보기·되감기·저장)를 표시한다.
 *
 * bare: 매장 밖에서 휴대폰으로 받아 보는 영상. 모니터 틀·4분할 없이 그 카메라 화면 한 칸만 띄운다.
 *
 * 장면 그림은 src/assets/cctv/ 에 장면 id 이름(`q8-live.webp`)으로 넣으면 지금 장면이 비추는 칸에 깔린다.
 * 그림이 없는 장면과 나머지 칸은 매장 파노라마를 잘라 흑백으로 쓴다. 시각·REC·CAM 이름은 화면 위 글자로 그린다.
 *
 * 소리: 열릴 때 cctv-on, 닫힐 때 cctv-off, 열려 있는 동안 환경음 cctv-noise (useModalSound). 파일이 없으면 조용하다.
 */

const shotFiles = import.meta.glob<string>("../assets/cctv/*.{webp,png,jpg,jpeg,avif}", {
  eager: true,
  query: "?url",
  import: "default",
});
/** CCTV 장면 id → 그림 주소 */
const ART: Partial<Record<ShotId, string>> = {};
for (const [path, url] of Object.entries(shotFiles)) {
  const id = /\/([^/]+)\.[a-z0-9]+$/i.exec(path)?.[1];
  if (id && id in SHOTS) ART[id as ShotId] = url;
  else if (import.meta.env.DEV) console.warn(`[CCTV] ${path}: media.ts SHOTS에 없는 id라서 쓰지 않습니다`);
}

/** CCTV 장면 그림을 미리 받아 둔다 */
export function preloadShots() {
  for (const url of Object.values(ART)) if (url) new Image().src = url;
}

/** 파노라마에서 각 카메라가 비추는 곳: 가운데 각도(도), 세로 위치(0=위 1=아래), 화각(도) */
const VIEW: Record<CamId, { deg: number; v: number; span: number }> = {
  CAM1: { deg: -5, v: 0.8, span: 80 },
  CAM2: { deg: 22, v: 0.52, span: 46 },
  CAM5: { deg: 44, v: 0.5, span: 56 },
  CAM4: { deg: -62, v: 0.5, span: 56 },
};

/** pano.webp 세로/가로 (2016×780) */
const PANO_ASPECT = 780 / 2016;

const ORDER: CamId[] = ["CAM1", "CAM2", "CAM5", "CAM4"];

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

export function CctvMonitor({ shot, clock, bare = false }: { shot: ShotId; clock: string; bare?: boolean }) {
  const { cam, mode } = SHOTS[shot];
  useModalSound();
  const secs = useTicker(mode === "live" || mode === "replay" ? 1 : mode === "rewind" ? -7 : 0);

  return (
    <div className={`cctv${bare ? " bare" : ""}`} role="img" aria-label={`CCTV ${cam} ${MODE[mode]} — ${CAMS[cam]}`}>
      <div className={bare ? "phone-feed" : "monitor"} key={shot}>
        <div className="screen">
          {(bare ? [cam] : ORDER).map((id) => {
            const on = id === cam;
            return (
              <div key={id} className={`cam${on ? " on" : ""}${on ? ` ${mode}` : ""}`}>
                {on && ART[shot] ? (
                  <div className="feed shot" style={{ backgroundImage: `url(${ART[shot]})` }} />
                ) : (
                  <div className="feed" style={crop(id)} />
                )}
                <span className="cam-time">
                  {clock}:{String(((on ? secs : 0) % 60 + 60) % 60).padStart(2, "0")}
                </span>
                {on && <span className="cam-mode">{MODE[mode]}</span>}
                <span className="cam-label">{id}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/**
 * 모달이 열릴 때 cctv-on, 닫힐 때 cctv-off를 내고, 열려 있는 동안 녹화 잡음(AMB cctv-noise)을 깐다.
 * 화면(shot)만 바뀔 때는 모달이 그대로 있으므로 아무 소리도 내지 않는다.
 * 결과 전송으로 모든 소리가 정리된 뒤(soundEpoch가 바뀐 뒤) 닫히는 것이면 cctv-off를 내지 않는다.
 */
function useModalSound() {
  useEffect(() => {
    const epoch = soundEpoch();
    void playSfx("cctv-on");
    setCctvAmbience(true);
    return () => {
      setCctvAmbience(false);
      if (epoch === soundEpoch()) void playSfx("cctv-off");
    };
  }, []);
}

/** 초 단위 시계. step 만큼 1초마다 더한다(되감기는 음수) */
function useTicker(step: number) {
  const [n, setN] = useState(0);
  useEffect(() => {
    setN(0);
    if (!step) return;
    const t = window.setInterval(() => setN((x) => x + step), step < 0 ? 140 : 1000);
    return () => window.clearInterval(t);
  }, [step]);
  return n;
}
