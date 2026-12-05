/**
 * 환경음 (media.ts AMB): 겹겹이 끊김 없이 반복한다. 반복 구간은 배경음처럼 크로스페이드로 잇는다 (audio.ts crossfadeLoop).
 *
 * - 장소 기본: PLACE_AMB[place] (매장 안 store + rain-in, 매장 밖 rain-out + street). 장소가 바뀌면 PLACE_FADE초 동안 크로스페이드
 * - amb 큐: 장소 기본 위에 겹친다. 장면이 바뀌면 풀린다 (App.tsx가 지금 줄까지의 큐를 넘겨 준다)
 * - cctv-noise: CCTV 모달이 열려 있는 동안 (view/CctvMonitor.tsx가 setCctvAmbience로 알려 준다)
 * - duck이 있는 환경음이 나는 동안 장소 기본 환경음과 배경음(bgm.ts)을 그 배율로 낮춘다
 *
 * file 칸이 비어 있는 환경음은 아무것도 하지 않는다(조용히 넘어간다). 그래서 파일을 넣고 file만 채우면 바로 난다.
 *
 * 배경음·출입문 빗소리와 겹칠 때 (같은 빗소리가 두 겹이 되지 않게):
 * 환경음이 실제로 나기 시작하면(파일을 불러온 뒤) 지금 나는 환경음 목록을 bgm.ts와 door.ts에 알려 준다.
 * - bgm.ts rain.wav: rain-in 또는 rain-out이 나는 동안 잦아든다
 * - door.ts 문 너머 빗소리: rain-out이 나는 동안(매장 밖) 잦아든다. 매장 안에서는 rain-in 위에 그대로 겹친다
 *
 * 좌우: side가 있으면 spatial.ts의 그쪽 묶음으로 보내 시선을 따라 움직인다. 없으면 가운데. 모노 출력은 audio.ts가 맡는다.
 * 정리: stopAllAudio()가 반복을 모두 끊는다. 그 뒤 처음 불릴 때 남은 상태를 버린다. 진행이 끝나면 stopAmbience().
 */
import { audioContext, crossfadeLoop, loadBuffer, rampTo, soundEpoch } from "./audio";
import { setBgmMix } from "./bgm";
import { setDoorMix } from "./door";
import { AMB, PLACE_AMB, type AmbId, type Place } from "./game/media";
import { busFor, type Side } from "./spatial";

type AmbEntry = { file?: string; volume?: number; side?: Side; duck?: number };
const entry = (id: AmbId) => AMB[id] as AmbEntry;

/** 반복 구간 사이 크로스페이드(초). 첫 바퀴도 이만큼 페이드인한다 */
const LOOP_CROSSFADE = 1.5;
/** 장소가 바뀔 때 / amb 큐가 생기거나 풀릴 때 / CCTV 모달을 열고 닫을 때 크로스페이드(초) */
const PLACE_FADE = 2;
const CUE_FADE = 1;
const CCTV_FADE = 0.3;
/** stopAmbience 페이드아웃(초) */
const STOP_FADE = 0.3;

type Layer = {
  gain: GainNode;
  loop: { stop: (at?: number) => void } | null;
  /** 파일을 불러와 반복을 시작했는지 */
  loaded: boolean;
  /** 줄이며 끄는 중이면 그 타이머 */
  removing: number;
};
const layers = new Map<AmbId, Layer>();
/** layers를 만든 때의 soundEpoch. stopAllAudio 뒤에는 반복이 이미 끊겨 있으므로 상태를 버린다 */
let layersEpoch = soundEpoch();

let state: { place: Place | null; cues: AmbId[]; cctv: boolean } = { place: null, cues: [], cctv: false };
let preloaded = false;

/** 진행 중인 장면의 환경음: 장소 기본 + 지금 줄까지의 amb 큐. 바뀐 것만 페이드로 옮긴다 */
export function setAmbience(place: Place, cues: AmbId[]) {
  const fade = state.place !== place ? PLACE_FADE : CUE_FADE;
  state = { ...state, place, cues };
  preload();
  reconcile(fade);
}

/** CCTV 모달이 열리고 닫힐 때: cctv-noise를 켜고 끈다 (매장 소리 낮추기는 AMB의 duck) */
export function setCctvAmbience(open: boolean) {
  if (state.cctv === open) return;
  state = { ...state, cctv: open };
  reconcile(CCTV_FADE);
}

/** 모든 환경음을 줄이며 끈다 (진행이 끝날 때·결과 전송·다시 하기) */
export function stopAmbience() {
  state = { place: null, cues: [], cctv: false };
  reconcile(STOP_FADE);
}

/** 파일이 있는 환경음을 미리 받아 둔다 (장소가 바뀌거나 모달이 열릴 때 늦지 않게) */
function preload() {
  if (preloaded) return;
  preloaded = true;
  for (const id of Object.keys(AMB) as AmbId[]) {
    const { file } = entry(id);
    if (file) loadBuffer(file).catch((err) => console.warn(`[amb] ${file}을(를) 불러오지 못했습니다`, err));
  }
}

function reconcile(fade: number) {
  if (layersEpoch !== soundEpoch()) {
    layers.forEach((l) => {
      window.clearTimeout(l.removing);
      l.gain.disconnect();
    });
    layers.clear();
    layersEpoch = soundEpoch();
  }
  const base = state.place ? PLACE_AMB[state.place] : [];
  const over: AmbId[] = state.place ? [...state.cues, ...(state.cctv ? (["cctv-noise"] as const) : [])] : [];
  // 파일이 없는 환경음은 없는 것으로 친다
  const wanted = new Set([...base, ...over].filter((id) => entry(id).file));
  const playing = new Set([...wanted].filter((id) => layers.get(id)?.loaded));
  const duck = Math.min(1, ...over.filter((id) => playing.has(id)).map((id) => entry(id).duck ?? 1));

  for (const id of wanted) {
    const level = (entry(id).volume ?? 1) * (over.includes(id) ? 1 : duck);
    rampTo(ensure(id).gain.gain, level, fade);
  }
  layers.forEach((layer, id) => {
    if (!wanted.has(id)) remove(id, layer, fade);
  });
  setBgmMix(duck, playing, fade);
  setDoorMix(playing, fade);
}

function ensure(id: AmbId): Layer {
  const found = layers.get(id);
  if (found) {
    window.clearTimeout(found.removing);
    found.removing = 0;
    return found;
  }
  const { file, side } = entry(id);
  const ctx = audioContext();
  const gain = ctx.createGain();
  gain.gain.value = 0;
  gain.connect(busFor(side));
  const layer: Layer = { gain, loop: null, loaded: false, removing: 0 };
  layers.set(id, layer);
  const epoch = soundEpoch();
  loadBuffer(file!)
    .then((buffer) => {
      // 받는 사이에 꺼졌거나 소리가 정리됐으면(결과 전송) 틀지 않는다
      if (layers.get(id) !== layer || epoch !== soundEpoch()) return;
      layer.loop = crossfadeLoop(buffer, gain, LOOP_CROSSFADE, ctx.currentTime);
      layer.loaded = true;
      // 이제 실제로 나므로 배경음·문 빗소리 물러나기와 duck을 다시 맞춘다 (첫 바퀴 페이드인과 같은 길이로)
      reconcile(LOOP_CROSSFADE);
    })
    .catch((err) => console.warn(`[amb] ${id}(${file})을(를) 틀지 못했습니다`, err));
  return layer;
}

function remove(id: AmbId, layer: Layer, fade: number) {
  if (layer.removing) return;
  rampTo(layer.gain.gain, 0, fade);
  layer.removing = window.setTimeout(
    () => {
      if (layers.get(id) === layer) layers.delete(id);
      layer.loop?.stop();
      layer.gain.disconnect();
    },
    (fade + 0.1) * 1000,
  );
}
