/**
 * 배경음: TRACKS의 소리들을 동시에 무한 반복한다. 반복 구간마다 크로스페이드로 이어 붙인다 (audio.ts crossfadeLoop).
 * 반복 주기는 (곡 길이 − crossfade)초가 된다.
 *
 * 환경음(amb.ts)과 같이 날 때: yieldsTo의 환경음이 실제로 나는 동안(파일이 있고 불러온 뒤) 그 트랙은 잦아든다.
 * rain.wav는 지금 장소의 빗소리(rain-in / rain-out)가 생기면 물러나서 빗소리가 두 겹으로 나지 않는다.
 * 매장 소리를 낮추는 환경음(cctv-noise, fridge-only의 duck)은 배경음 전체도 같이 낮춘다.
 */
import { audioContext, crossfadeLoop, loadBuffer, output, rampTo, soundEpoch, unmuteAudio } from "./audio";
import type { AmbId } from "./game/media";

type Track = {
  /** public/soundTrack/ 안의 파일 이름 */
  file: string;
  volume: number;
  /** 반복 구간 사이 크로스페이드 길이(초). 곡이 짧으면 곡 길이의 45%까지로 줄여 쓴다 */
  crossfade: number;
  /** 이 환경음 중 하나가 실제로 나는 동안 이 트랙은 잦아든다 (같은 소리가 두 겹으로 나지 않게) */
  yieldsTo?: AmbId[];
};

const TRACKS: Track[] = [
  { file: "idle.wav", volume: 1, crossfade: 1.5 },
  { file: "rain.wav", volume: 0.5, crossfade: 1.5, yieldsTo: ["rain-in", "rain-out"] },
];

/** 끌 때 페이드아웃 길이(초) */
const STOP_FADE = 0.3;

/** 환경음 쪽에서 정해 주는 섞기: duck = 배경음 전체 배율, playing = 지금 실제로 나는 환경음 */
let mix: { duck: number; playing: ReadonlySet<AmbId> } = { duck: 1, playing: new Set() };
/** 돌고 있는 트랙과 그 트랙의 섞기 단계(GainNode) */
const live = new Set<{ track: Track; gain: GainNode }>();

const levelOf = (track: Track) => (track.yieldsTo?.some((id) => mix.playing.has(id)) ? 0 : mix.duck);

/** 환경음이 바뀔 때 amb.ts가 부른다. fade초 동안 트랙별 크기를 옮긴다 */
export function setBgmMix(duck: number, playing: ReadonlySet<AmbId>, fade: number) {
  mix = { duck, playing };
  live.forEach(({ track, gain }) => rampTo(gain.gain, levelOf(track), fade));
}

/** 배경음을 켠다 (결과 뒤 꺼 둔 출력도 다시 켠다). 돌려준 함수를 부르면 STOP_FADE초 동안 줄이며 끈다 */
export function startBgm(): () => void {
  const ctx = audioContext();
  unmuteAudio();
  const epoch = soundEpoch();
  const stops: (() => void)[] = [];
  let disposed = false;

  for (const track of TRACKS) {
    loadBuffer(track.file)
      .then((buffer) => {
        if (disposed || epoch !== soundEpoch()) return;
        const out = ctx.createGain();
        out.gain.value = track.volume;
        const entry = { track, gain: ctx.createGain() };
        entry.gain.gain.value = levelOf(track);
        out.connect(entry.gain).connect(output());
        live.add(entry);
        const loop = crossfadeLoop(buffer, out, track.crossfade, ctx.currentTime);
        stops.push(() => {
          const t = ctx.currentTime;
          live.delete(entry);
          out.gain.setValueAtTime(out.gain.value, t);
          out.gain.linearRampToValueAtTime(0, t + STOP_FADE);
          loop.stop(t + STOP_FADE);
          window.setTimeout(() => entry.gain.disconnect(), (STOP_FADE + 0.1) * 1000);
        });
      })
      .catch((err) => console.warn(`[bgm] ${track.file}을(를) 불러오지 못했습니다`, err));
  }

  return () => {
    disposed = true;
    stops.forEach((stop) => stop());
  };
}
