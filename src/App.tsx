import { WibbleDevBadge, WibbleGate, useWibbleHost } from "@wibble-guru/boilerplate";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  SPOTS,
  applyChoice,
  decideType,
  enterNode,
  newGame,
  nextOf,
  resolveLines,
  type Beat,
  type Choice,
  type GameState,
  type OptPicks,
  type PersonalityType,
  type Spot,
} from "./game/engine";
import {
  AMB,
  BACKDROPS,
  CUTS,
  PHOTOS,
  PLACE_AMB,
  SHOTS,
  applyFx,
  type AmbId,
  type BackdropId,
  type Cue,
  DOOR_CLOSE_LEAD,
  DOOR_SFX,
  SFX_BUZZ,
  type CutId,
  type FxId,
  type PhotoId,
  type Place,
  type ShotId,
  type Speaker,
} from "./game/media";
import { NODES, START, TYPES } from "./game/script";
import { CctvMonitor, preloadIdleCctv, preloadShots } from "./view/CctvMonitor";
import { Cutscene, preloadCuts } from "./view/Cutscene";
import { PhoneScreen, preloadPhotos } from "./view/PhoneScreen";
import { MemoSheet } from "./view/MemoSheet";
import { IncomingCall } from "./view/IncomingCall";
import { ResultReport } from "./view/ResultReport";
import { TitleScreen } from "./view/TitleScreen";
import { preloadImage } from "./view/preloadImage";
import outsideClosedArt from "./assets/store/outside_doorClosed.webp";
import outsideOpenArt from "./assets/store/outside_doorOpen.webp";
import { PanoramaView, type SpotKey, fxArt, preloadBackdrops, preloadDoorArt, preloadFx } from "./view/PanoramaView";
import { stopAllAudio } from "./audio";
import { setAmbience, stopAmbience } from "./amb";
import { setListenerYaw, setSpatialCentered } from "./spatial";
import { startBgm } from "./bgm";
import { closeDoor, openDoor, preloadDoor, resetDoor } from "./door";
import { hasSfxFile, playSfxTimed, preloadSfx } from "./sfx";
import { buzz } from "./haptics";
import { game } from "./wibble";

type Phase =
  | { kind: "title" }
  | { kind: "play" }
  | { kind: "result"; type: PersonalityType; state: GameState };

/**
 * 화면 흐름: 연결 → 타이틀 → 장면 → 결과.
 * 연결 중에도 매장 배경을 보여 주려고 WibbleFrame 대신 useWibbleHost를 쓴다.
 * (8초 안에 init이 없으면 막힌 화면, 그 뒤에 init이 와도 이어서 시작 · <html data-theme> 반영은 boilerplate가 맡는다)
 */
export function App() {
  const { status, host } = useWibbleHost(game);
  const [phase, setPhase] = useState<Phase>(debugResultPhase);
  const [look, setLook] = useState<number>(SPOTS.counter);
  // 장면이 바꿔 끼운 매장 배경 (pano 큐). null = 기본 배경
  const [backdrop, setBackdrop] = useState<BackdropId | null>(null);
  const [panoramaReady, setPanoramaReady] = useState(false);
  useLayoutEffect(() => {
    // 연결 차단 화면에서 기존 캔버스가 제거되므로 늦게 연결되면 새 그림을 기다린다.
    if (status === "blocked") setPanoramaReady(false);
  }, [status]);
  // 매장 화면 위에 떠 있는 연출 (fx 큐)
  const [fx, setFx] = useState<readonly FxId[]>([]);
  // 매장 화면의 CCTV 모니터를 눌렀을 때 (Play가 모달을 켤 수 있을 때만 넣어 준다)
  const [onMonitor, setOnMonitor] = useState<(() => void) | null>(null);
  // 매장 화면의 근무 일지(수칙 용지)를 눌렀을 때 (Play가 수칙을 펼칠 수 있을 때만)
  const [onMemo, setOnMemo] = useState<(() => void) | null>(null);
  // 플레이어가 직접 찾아 눌러야 하는 물건 (seek 큐)
  const [seek, setSeek] = useState<SpotKey | null>(null);
  // 플레이어가 직접 돌아봐야 하는 방향 (turn 큐)과 다 돌아봤을 때 할 일
  const [turn, setTurn] = useState<TurnRequest | null>(null);
  // 자동문이 열려 있는지 (door 큐). 열려 있으면 매장 화면에 문이 열린 그림을 겹친다. 진행이 끝나면 닫힌다
  const [doorOpen, setDoorOpen] = useState(false);
  // door: "close"는 그 줄의 문 소리가 끝날 때 닫는다. 그 사이 다른 door 큐가 오면 앞의 닫기는 버린다
  const doorGen = useRef(0);
  const setDoor = (open: boolean, until?: Promise<unknown>) => {
    const gen = ++doorGen.current;
    if (open || !until) setDoorOpen(open);
    else void until.then(() => gen === doorGen.current && setDoorOpen(false));
  };
  // 손님이 드나드는 동안 잠깐 열린 문 (doorView 큐): 열어 둔 수. 각각 받은 Promise가 풀리면(문 소리 끝) 하나씩 닫는다.
  // null을 받으면(진행이 끝남) 모두 닫고 남은 Promise는 버린다
  const [doorPeek, setDoorPeek] = useState(0);
  const peekGen = useRef(0);
  const peekDoor = (until: Promise<unknown> | null) => {
    if (!until) {
      peekGen.current++;
      setDoorPeek(0);
      return;
    }
    const gen = peekGen.current;
    setDoorPeek((n) => n + 1);
    void until.then(() => gen === peekGen.current && setDoorPeek((n) => Math.max(0, n - 1)));
  };
  // 근무가 끝나면 배경음도 멈춘다.
  const over = phase.kind === "result";
  useEffect(() => (over ? undefined : startBgm()), [over]);

  function begin() {
    window.dispatchEvent(new Event("game:start"));
    setPhase({ kind: "play" });
  }

  function finish(state: GameState) {
    const type = decideType(state.scores, state.picks, TYPES);
    // 상세 결과 화면을 열 때 배경음·환경음·효과음·출입문 빗소리를 모두 정리한다
    resetDoor();
    stopAmbience();
    stopAllAudio();
    setPhase({ kind: "result", type, state });
    window.dispatchEvent(new CustomEvent("game:complete", { detail: { resultCode: type.name } }));
  }

  // 타이틀의 「근무 시작」도 스페이스·엔터로 누른다
  useGameKeys((e) => {
    if (!isConfirm(e)) return false;
    if (status === "ready" && phase.kind === "title") begin();
    else return false;
    return true;
  });

  if (status === "blocked") return <WibbleGate game={game} />;

  return (
    <main className="game">
      {!over && (
        <PanoramaView
          onFirstFrame={() => setPanoramaReady(true)}
          backdrop={backdrop}
          fx={fx}
          lookDeg={look}
          onYaw={setListenerYaw}
          onMonitor={onMonitor ?? undefined}
          onMemo={onMemo ?? undefined}
          seek={seek}
          turnTo={turn?.deg ?? null}
          onTurned={turn?.done}
          doorOpen={doorOpen || doorPeek > 0}
        />
      )}

      {status === "connecting" && (
        <div className="overlay">
          <p className="hint">사이트와 연결하는 중…</p>
        </div>
      )}

      {status === "ready" && phase.kind === "title" && (
        <TitleScreen onStart={begin} />
      )}

      {phase.kind === "play" && (
        <Play
          panoramaReady={panoramaReady}
          onLook={setLook}
          onBackdrop={setBackdrop}
          onFx={setFx}
          onMonitor={(fn) => setOnMonitor(() => fn)}
          onMemo={(fn) => setOnMemo(() => fn)}
          onSeek={setSeek}
          onTurn={setTurn}
          onDoor={setDoor}
          onDoorPeek={peekDoor}
          doorShown={doorOpen || doorPeek > 0}
          onFinish={finish}
        />
      )}

      {phase.kind === "result" && (
        <ResultReport type={phase.type} picks={phase.state.picks} />
      )}

      {host && !host.embedded && <WibbleDevBadge host={host} />}
    </main>
  );
}

/** 개발용: ?debugResult=store-03 이면 그 유형의 결과 화면부터 연다 (Q1~Q8 선택지를 돌아가며 고른 가짜 기록. 유형과 점수는 맞지 않을 수 있다) */
function debugResultPhase(): Phase {
  const id = import.meta.env.DEV ? new URLSearchParams(location.search).get("debugResult") : null;
  const type = id && Object.values(TYPES).find((t) => t.id === id);
  if (!type) return { kind: "title" };
  let state = newGame(START);
  for (const q of ["Q1", "Q2", "Q3", "Q4", "Q5", "Q6", "Q7", "Q8-IN"]) {
    const choice = NODES[q]?.question?.choices[(q.length + state.picks.length) % 4];
    if (choice) state = applyChoice(state, NODES[q], choice);
  }
  return { kind: "result", type, state };
}

/** 개발용: ?debugNode=Q5 이면 근무를 시작할 때 그 장면부터 연다 (앞 선택의 조건 변수는 비어 있다) */
function debugStartNode(): string {
  const id = import.meta.env.DEV ? new URLSearchParams(location.search).get("debugNode") : null;
  return id && NODES[id] ? id : START;
}

/** 한 판에 하는 선택 수 (진실 공개 선택 제외. scripts/coverage.ts가 모든 경로에서 확인한다) */
const QUESTION_COUNT = 8;

/** 자동 넘기기: 켜 둔 상태를 기억하는 키와 한 줄을 보여 주는 시간 (기본 + 글자당, 최대) */
const AUTO_KEY = "store:auto";
const AUTO_BASE_MS = 900;
const AUTO_PER_CHAR_MS = 45;
const AUTO_MAX_MS = 4500;
/** 선택지를 누른 뒤 고른 표시를 보여 주고 넘어가기까지 (styles.css .choices button.picked 와 맞춘다) */
const PICK_MS = 260;
function readAuto() {
  try {
    return localStorage.getItem(AUTO_KEY) === "1";
  } catch {
    return false;
  }
}

/** turn 큐: 돌아봐야 하는 방향(도)과 다 돌아봤을 때 부를 것 */
type TurnRequest = { deg: number; done: () => void };

/** 첫 그림 요청이 오래 걸려도 후반 자산 예열을 시작한다 */
const PRELOAD_WAIT_MS = 8_000;

/** pano 큐의 afterSfx: 효과음이 끝나고 배경을 바꾸기까지 */
const BACKDROP_AFTER_SFX_MS = 100;
/** CCTV 모달 닫힘 페이드아웃 (styles.css .cctv.closing 과 맞춘다) */
const CCTV_CLOSE_MS = 220;
/** 수칙 용지 닫힘 페이드아웃 (styles.css .memo.closing 과 맞춘다) */
const MEMO_CLOSE_MS = 220;

/**
 * 닫힐 때 애니메이션을 위해 ms 동안 더 그린다. mounted = 그릴지, closing = 닫히는 중.
 * 닫히는 중에 다시 열리면 그대로 열린 상태로 돌아간다. 동작 줄이기 설정이면 바로 사라진다
 */
function usePresence(open: boolean, ms: number) {
  const [shown, setShown] = useState(open);
  useEffect(() => {
    if (open) return setShown(true);
    const wait = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : ms;
    const t = window.setTimeout(() => setShown(false), wait);
    return () => window.clearTimeout(t);
  }, [open, ms]);
  return { mounted: open || shown, closing: !open && shown };
}

/** 장면 진행: 대사를 한 줄씩 넘기고, 끝나면 선택지 또는 다음 장면 */
function Play({
  panoramaReady,
  onLook,
  onBackdrop,
  onFx,
  onMonitor,
  onMemo,
  onSeek,
  onTurn,
  onDoor,
  onDoorPeek,
  doorShown,
  onFinish,
}: {
  panoramaReady: boolean;
  onLook: (deg: number) => void;
  onBackdrop: (id: BackdropId | null) => void;
  onFx: (ids: readonly FxId[]) => void;
  /** 매장 화면의 CCTV 모니터를 눌렀을 때 할 일. null = 지금은 못 누름 */
  onMonitor: (fn: (() => void) | null) => void;
  /** 매장 화면의 근무 일지(수칙 용지)를 눌렀을 때 할 일. null = 지금은 못 누름 */
  onMemo: (fn: (() => void) | null) => void;
  /** seek 큐: 플레이어가 직접 찾아 눌러야 하는 물건. null이면 없음 */
  onSeek: (spot: SpotKey | null) => void;
  /** turn 큐: 플레이어가 직접 돌아봐야 하는 방향. null이면 없음 */
  onTurn: (req: TurnRequest | null) => void;
  /** door 큐로 자동문이 열리고(true) 닫힐 때(false). 매장 화면의 문 그림을 바꾼다 */
  /** 자동문 그림을 연다/닫는다. until이 있으면 그것이 풀릴 때(문 소리 끝) 닫는다 */
  onDoor: (open: boolean, until?: Promise<unknown>) => void;
  /** doorView 큐: until이 풀릴 때까지 자동문을 열린 그림으로. null이면 모두 닫는다 */
  onDoorPeek: (until: Promise<unknown> | null) => void;
  /** 자동문이 열린 그림으로 보이는지 (door·doorView 큐). 매장 밖 그림도 이걸 따른다 */
  doorShown: boolean;
  onFinish: (s: GameState) => void;
}) {
  const [game, setGame] = useState(() => newGame(debugStartNode()));
  const [lineIdx, setLineIdx] = useState(0);
  const [clock, setClock] = useState("02:00");
  const [place, setPlace] = useState<Place>("inside");
  // 매장 밖 장면에서는 매장 안 각도가 맞지 않으므로 좌우 위치 없이 가운데로
  useEffect(() => {
    setSpatialCentered(place === "outside");
    return () => setSpatialCentered(false);
  }, [place]);

  const node = NODES[game.node];
  // 해 볼지 말지(opt 줄)에서 이 판에 고른 것. 점수·저장 변수와 따로 두고 대사 펼치기에만 쓴다
  const [opts, setOpts] = useState<OptPicks>({});
  const beats = useMemo(() => resolveLines(node.lines, game.vars, opts), [node, game.vars, opts]);
  const lines = beats.map((b) => b.text);
  const done = lineIdx >= lines.length - 1;
  // CCTV 큐: 이 장면에서 지금 줄까지 마지막 cctv 큐의 화면과 그 줄 (null 큐 포함, 없으면 at = -1). 장면이 바뀌면 처음부터
  const cctvCue = useMemo(() => {
    let shot: ShotId | null = null;
    let at = -1;
    beats.slice(0, lineIdx + 1).forEach((b, i) => {
      for (const c of b.cues) if ("cctv" in c) [shot, at] = [c.cctv, i];
    });
    return { shot: shot as ShotId | null, at };
  }, [beats, lineIdx]);
  // 환경음 (src/amb.ts): 장소 기본 + 이 장면에서 지금 줄까지 나온 amb 큐. 장면이 바뀌면 풀리고, 진행이 끝나면 끈다
  const ambs = beats.slice(0, lineIdx + 1).flatMap((b) => b.cues.flatMap((c) => ("amb" in c ? [c.amb] : [])));
  useEffect(() => setAmbience(place, ambs), [place, ambs.join()]);
  useEffect(() => stopAmbience, []);
  const cut = useMemo(() => cutAt(beats, lineIdx), [beats, lineIdx]);
  // 바로 앞 줄에도 컷씬이 떠 있었으면 매장 화면을 거치지 않고 바로 바꾼다 (페이드인 없음)
  const cutChained = useMemo(() => !!cut && cut.at > 0 && cutAt(beats, cut.at - 1) !== null, [beats, cut]);
  // 자동문 잠깐 열림 (doorView 큐)은 소리 큐와 함께 아래 playCues에서. 진행이 끝나면 닫는다
  useEffect(() => () => onDoorPeek(null), []);
  // 휴대폰 화면: cut과 같은 hold 규칙. photo: null 이면 닫고, 장면이 바뀌면 닫힌다
  const photo = useMemo(() => photoAt(beats, lineIdx), [beats, lineIdx]);
  // CCTV 모달이 열려 있는지 (규칙은 media.ts Cue의 cctv 설명).
  // cctvKey = 지금 CCTV 큐 상태 (장면 + 마지막 cctv 큐 줄). 새 큐·null 큐·장면 전환마다 바뀐다.
  // - 큐에 화면이 있으면 연다. 플레이어가 끄면(cctvClosed = 그때의 cctvKey) 다음 cctv 큐까지 닫아 둔다
  // - 플레이어가 모니터를 눌러 켜면(cctvManual = 그때의 cctvKey) 지금 화면을, 화면이 없으면 대기 화면을 보여 준다.
  //   다음 cctv 큐·null 큐·장면 전환이 오면 이 켬은 풀리고 큐를 따른다
  const cctvKey = `${node.id}:${cctvCue.at}`;
  const [cctvClosed, setCctvClosed] = useState<string | null>(null);
  const [cctvManual, setCctvManual] = useState<string | null>(null);
  const cctvOpen = cctvManual === cctvKey || (!!cctvCue.shot && cctvClosed !== cctvKey);
  const closeCctv = () => {
    setCctvClosed(cctvKey);
    setCctvManual(null);
  };
  // 닫힐 때 페이드아웃 동안 마지막 화면을 그대로 그린다
  const cctvShown = usePresence(cctvOpen, CCTV_CLOSE_MS);
  const lastShot = useRef<ShotId | null>(null);
  if (cctvOpen) lastShot.current = cctvCue.shot;
  // 수칙 용지: CCTV와 같은 규칙 (media.ts Cue의 memo 설명). memo 큐가 true면 펼치고 false면 접는다.
  // 플레이어가 닫으면 다음 memo 큐까지 닫혀 있고, 근무 일지를 눌러 펼친 것은 다음 memo 큐·장면 전환에서 풀린다
  const memoCue = useMemo(() => {
    let open = false;
    let at = -1;
    beats.slice(0, lineIdx + 1).forEach((b, i) => {
      for (const c of b.cues) if ("memo" in c) [open, at] = [c.memo, i];
    });
    return { open, at };
  }, [beats, lineIdx]);
  const memoKey = `${node.id}:${memoCue.at}`;
  const [memoClosed, setMemoClosed] = useState<string | null>(null);
  const [memoManual, setMemoManual] = useState<string | null>(null);
  const memoOpen = memoManual === memoKey || (memoCue.open && memoClosed !== memoKey);
  const closeMemo = () => {
    setMemoClosed(memoKey);
    setMemoManual(null);
  };
  const memoShown = usePresence(memoOpen, MEMO_CLOSE_MS);
  // 매장 화면의 모니터·근무 일지: 매장 안, CCTV·수칙·휴대폰 화면이 닫혀 있고 컷씬이 덮지 않을 때만 누를 수 있다
  // (매장 밖은 모니터도 계산대도 없다)
  const canTouch = place === "inside" && !cctvShown.mounted && !memoShown.mounted && !photo && !cut;
  const openCctvRef = useRef(() => {});
  openCctvRef.current = () => setCctvManual(cctvKey);
  const openMemoRef = useRef(() => {});
  openMemoRef.current = () => setMemoManual(memoKey);
  useEffect(
    () => () => {
      onMonitor(null);
      onMemo(null);
    },
    [],
  );
  // 매장 배경: 이 장면에서 지금 줄까지 마지막 pano 큐. 장면이 바뀌거나 진행이 끝나면 기본 배경으로.
  // afterSfx 큐는 지금 줄의 효과음이 끝난 뒤(soundDone)부터 친다. 줄을 넘기면 바로 친다
  const [soundDone, setSoundDone] = useState<string | null>(null);
  const backdrop = useMemo(() => {
    let id: BackdropId | null = null;
    beats.slice(0, lineIdx + 1).forEach((b, i) => {
      for (const c of b.cues) {
        if (!("pano" in c)) continue;
        if (c.afterSfx && i === lineIdx && soundDone !== `${node.id}:${lineIdx}`) continue;
        id = c.pano;
      }
    });
    return id;
  }, [beats, lineIdx, soundDone, node.id]);
  useEffect(() => onBackdrop(backdrop), [backdrop]);
  useEffect(() => () => onBackdrop(null), []);
  const preloadLater = useRef<(() => void) | null>(null);
  useEffect(() => {
    // 대사·배경·자동문·컷 전환과 맞춰야 하는 효과음은 기존 우선순위로 받는다.
    const synced = new Set(DOOR_SFX);
    for (const cut of Object.values(CUTS)) {
      if ("swapSfx" in cut && cut.swapSfx) synced.add(cut.swapSfx);
    }
    for (const scene of Object.values(NODES)) {
      for (const cue of scene.intro?.cues ?? []) if ("sfx" in cue) synced.add(cue.sfx);
      for (const { cues } of resolveLines(scene.lines, "all")) {
        const hasSyncedVisual = cues.some((cue) => "cut" in cue || ("pano" in cue && cue.afterSfx));
        for (const cue of cues) {
          if ("sfx" in cue && (cue.wait || hasSyncedVisual)) synced.add(cue.sfx);
        }
      }
    }
    const preloadLaterSfx = preloadSfx([...(node.intro?.cues ?? []), ...beats.flatMap((beat) => beat.cues)], synced);
    preloadDoorArt();
    preloadIdleCctv();
    preloadLater.current = () => {
      preloadLaterSfx();
      preloadShots();
      preloadCuts();
      preloadPhotos();
      preloadImage(outsideClosedArt, "low");
      preloadImage(outsideOpenArt, "low");
      preloadBackdrops();
      preloadFx();
    };
    return () => {
      preloadLater.current = null;
    };
  }, []);
  useEffect(() => {
    const start = () => {
      const preload = preloadLater.current;
      preloadLater.current = null;
      preload?.();
    };
    if (panoramaReady) {
      start();
      return;
    }
    const timer = window.setTimeout(start, PRELOAD_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [panoramaReady]);
  // 출입문 소리를 미리 받고, 진행이 끝나면 남은 바깥 빗소리를 끈다
  useEffect(() => {
    preloadDoor();
    return () => {
      resetDoor();
      onDoor(false);
    };
  }, []);
  /**
   * 한 줄(또는 장면 앞 소리)의 소리 큐를 틀고 자동문 그림을 맞춘다. 문 그림은 문 소리 트랙(DOOR_SFX, 파일 있는 것)이
   * 끝나기 DOOR_CLOSE_LEAD초 전에 닫는다:
   * - 열림→닫힘이 한 트랙(door-open 등)이면 그 트랙 끝, 열림·빗소리·닫힘이 따로면(door 큐 + door-close) 닫힘 트랙 끝
   * - door: "close"인데 그 줄에 문 소리가 없으면 바로 닫는다 (door.ts의 close는 문 소리 없이 빗소리만 잦아든다)
   * - doorView인데 그 줄에 문 소리가 없으면 다음 줄로 넘어갈 때(lineGone) 닫는다
   * 돌려주는 것: 틀어진 효과음(sounds), 그중 wait: true인 것(waits), 문 소리(door, 없으면 null)
   */
  function playCues(cues: readonly Cue[], lineGone: Promise<void> | null) {
    const sounds: Promise<void>[] = [];
    const waits: Promise<void>[] = [];
    const doorSounds: Promise<void>[] = [];
    for (const c of cues) {
      // 큰 소리에는 휴대폰도 짧게 떤다 (media.ts SFX_BUZZ)
      if ("sfx" in c && SFX_BUZZ[c.sfx]) buzz(SFX_BUZZ[c.sfx]!);
      if ("look" in c) onLook(SPOTS[c.look]);
      const played = runSound(c, onLook);
      if (!played || !("sfx" in c)) continue;
      sounds.push(played.done);
      if (c.wait) waits.push(played.done);
      if (DOOR_SFX.includes(c.sfx) && hasSfxFile(c.sfx)) doorSounds.push(played.nearEnd);
    }
    const door = doorSounds.length ? Promise.all(doorSounds) : null;
    for (const c of cues) {
      if ("door" in c) onDoor(c.door === "open", door ?? undefined);
      if ("doorView" in c && (door || lineGone)) onDoorPeek(door ?? lineGone);
    }
    return { sounds, waits, door };
  }
  // 장면 앞 소리(intro): 소리를 틀고 wait초 동안 대사창을 비워 둔 뒤 첫 대사를 보여 준다.
  // 첫 줄에 doorView가 있으면 앞 소리의 문 소리가 나는 동안 문을 열어 둔다 (첫 줄에서 다시 열지 않는다)
  const [introDone, setIntroDone] = useState<string | null>(null);
  const entering = !!node.intro && introDone !== node.id;
  const introDoor = useRef<string | null>(null);
  useEffect(() => {
    introDoor.current = null;
    if (!node.intro) return;
    const { door } = playCues(node.intro.cues, null);
    if (door && beats[0]?.cues.some((c) => "doorView" in c)) {
      onDoorPeek(door);
      introDoor.current = node.id;
    }
    const t = window.setTimeout(() => setIntroDone(node.id), node.intro.wait * 1000);
    return () => window.clearTimeout(t);
  }, [node]);
  // 대사 줄에 걸린 소리 큐. 줄이 바뀔 때만 튼다 (beats는 저장 변수가 바뀌어도 새로 만들어진다)
  // { sfx, wait: true } 가 있으면 그 소리가 끝날 때까지 이 줄을 숨기고 진행을 멈춘다 (장면 앞 문 열림처럼)
  const beatKey = `${node.id}:${lineIdx}`;
  const [heard, setHeard] = useState<string | null>(null);
  const listening = !entering && heard !== beatKey && !!beats[lineIdx]?.cues.some((c) => "sfx" in c && c.wait);
  useEffect(() => {
    if (entering) return;
    let alive = true;
    let timer = 0;
    let leave = () => {};
    const lineGone = new Promise<void>((r) => (leave = r));
    const all = beats[lineIdx]?.cues ?? [];
    // 장면 앞 소리가 이미 문을 열어 둔 첫 줄의 doorView는 건너뛴다
    const cues = lineIdx === 0 && introDoor.current === node.id ? all.filter((c) => !("doorView" in c)) : all;
    // 장면 중간에 시각이 바뀌는 줄 (시간 경과 몽타주 등)
    for (const c of cues) if ("clock" in c) setClock(c.clock);
    // 소리와 자동문 그림 (문 그림은 App이 바꾼다)
    const { sounds, waits } = playCues(cues, lineGone);
    if (waits.length) {
      setHeard(null);
      void Promise.all(waits).then(() => alive && setHeard(beatKey));
    }
    // 효과음이 끝나고 0.1초 뒤에 배경을 바꾼다 (pano 큐의 afterSfx)
    if (cues.some((c) => "pano" in c && c.afterSfx))
      void Promise.all(sounds).then(() => {
        if (alive) timer = window.setTimeout(() => setSoundDone(beatKey), BACKDROP_AFTER_SFX_MS);
      });
    return () => {
      alive = false;
      window.clearTimeout(timer);
      leave();
    };
  }, [node.id, lineIdx, entering]);
  const waiting = entering || listening;
  // seek 큐: 플레이어가 직접 시선을 돌려 그 물건(수칙 용지·CCTV 모니터)을 눌러 열 때까지 이 줄에서 멈춘다. 열면 다음 줄로
  let seekCue: "memo" | "cctv" | null = null;
  if (!waiting) for (const c of beats[lineIdx]?.cues ?? []) if ("seek" in c) seekCue = c.seek;
  // turn 큐: 플레이어가 직접 그 방향으로 돌아볼 때까지 이 줄에서 멈춘다. 다 돌아보면 다음 줄로
  let turnCue: Spot | null = null;
  if (!waiting) for (const c of beats[lineIdx]?.cues ?? []) if ("turn" in c) turnCue = c.turn;
  const [turned, setTurned] = useState<string | null>(null);
  // ring 큐: 걸려 온 전화를 플레이어가 받을 때까지 이 줄에서 멈춘다. 받으면 다음 줄로
  let ringCue: Speaker | null = null;
  if (!waiting) for (const c of beats[lineIdx]?.cues ?? []) if ("ring" in c) ringCue = c.ring;
  const [pickedUp, setPickedUp] = useState<string | null>(null);
  const ringing = !!ringCue && pickedUp !== beatKey;
  const answerCall = () => {
    if (!ringing) return;
    setPickedUp(beatKey);
    next();
  };
  const seeking = !!seekCue || !!turnCue || ringing;
  const found = seekCue === "memo" ? memoOpen : seekCue === "cctv" ? cctvOpen : false;
  useEffect(() => {
    onSeek(seekCue && !found ? (seekCue === "cctv" ? "monitor" : "memo") : null);
    if (seekCue && found) next();
  }, [seekCue, found]);
  useEffect(() => {
    if (!turnCue) return onTurn(null);
    const key = beatKey;
    onTurn({ deg: SPOTS[turnCue], done: () => setTurned(key) });
  }, [turnCue, beatKey]);
  useEffect(() => {
    if (turnCue && turned === beatKey) next();
  }, [turned]);
  useEffect(() => () => onTurn(null), []);
  useEffect(() => () => onSeek(null), []);
  // 매장 화면의 모니터·근무 일지를 누를 수 있게 한다. 튜토리얼 seek 줄에서는 찾아야 할 물건만 누를 수 있다
  // (CCTV를 찾는 동안 근무 일지는 못 누르고, 수칙을 찾는 동안 모니터는 못 누른다)
  const monitorOn = canTouch && seekCue !== "memo";
  // 상단의 「수칙」 버튼: 컷씬·매장 밖·휴대폰 화면 위에서도 언제든 수칙을 펼쳐 본다 (CCTV를 찾는 튜토리얼 줄과 전화 수신 중은 빼고)
  const memoHudOn = !entering && seekCue !== "cctv" && !ringing;
  const toggleMemo = () => (memoOpen ? closeMemo() : setMemoManual(memoKey));
  const memoOn = canTouch && seekCue !== "cctv";
  useEffect(() => {
    onMonitor(monitorOn ? () => openCctvRef.current() : null);
    onMemo(memoOn ? () => openMemoRef.current() : null);
  }, [monitorOn, memoOn]);
  // opt 줄: 이 줄을 보여 준 채 대사창 안의 작은 버튼 두 개로 해 볼지 말지 고른다. 고르면 그 갈래의 첫 줄로.
  // 점수·분기·선택 수와 상관없다. 자동 넘기기도 여기서는 멈춘다 (플레이어가 직접 고르는 것이므로)
  const optAsk = !waiting ? beats[lineIdx]?.opt : undefined;
  const opting = !!optAsk && opts[optAsk.id] === undefined;
  function pickOpt(yes: boolean) {
    if (!opting || !optAsk) return;
    buzz(10);
    setOpts((o) => ({ ...o, [optAsk.id]: yes }));
    // 두 갈래 모두 대사가 한 줄 이상이라 다음 줄은 고른 갈래의 첫 줄이다 (coverage.ts가 확인)
    setLineIdx((i) => i + 1);
  }
  // 매장 화면 위 연출: 앞 장면들에서 이어진 것(fxBase)에 이 장면의 지금 줄까지 fx 큐를 더한다.
  // 새 장(chapter)이 시작되면 비우고 시작한다. 줄이 아직 숨어 있는 동안(intro·wait 소리)은 그 줄의 큐를 미룬다
  const [fxBase, setFxBase] = useState<readonly FxId[]>([]);
  const fx = useMemo(
    () => applyFx(node.chapter ? [] : fxBase, beats.slice(0, waiting ? lineIdx : lineIdx + 1).flatMap((b) => b.cues)),
    [node, fxBase, beats, lineIdx, waiting],
  );
  useEffect(() => onFx(fx), [fx]);
  useEffect(() => () => onFx([]), []);
  const asking = done && !waiting && !opting && !!node.question;
  // CCTV 모니터가 대사창에 가리지 않도록 대사창 높이를 잰다
  const panelRef = useRef<HTMLElement>(null);
  const [panelH, setPanelH] = useState(0);
  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setPanelH(el.getBoundingClientRect().height));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (node.look) onLook(SPOTS[node.look]);
    if (node.time) setClock(node.time);
    if (node.place) setPlace(node.place);
  }, [node, onLook]);

  function goTo(state: GameState, next: string) {
    if (next === "RESULT") return onFinish(state);
    setFxBase(fx);
    setGame({ ...state, node: next });
    setLineIdx(0);
  }

  // 대화 기록: 이 판에서 지금까지 보여 준 줄들 (대사창을 위로 올리거나 「기록」을 눌러 다시 본다)
  const [log, setLog] = useState<{ key: string; beat: Beat }[]>([]);
  const [logOpen, setLogOpen] = useState(false);
  useEffect(() => {
    if (waiting) return;
    const beat = beats[lineIdx];
    if (!beat) return;
    setLog((l) => (l.some((e) => e.key === beatKey) ? l : [...l, { key: beatKey, beat }]));
  }, [beatKey, waiting]);
  // 마우스 휠을 위로, 또는 대사창을 아래로 끌면(손가락으로 내용을 위로 올려 보듯) 기록을 연다
  const touchY = useRef<number | null>(null);
  const openLogByGesture = () => {
    if (log.length > 1) setLogOpen(true);
  };

  // 선택 진행: 점수가 붙은 선택(진실 공개 선택은 빼고)을 몇 번 했는지
  const answered = game.picks.filter((p) => p.main).length;
  const questionStep = asking && node.question?.choices.some((c) => c.score) ? answered + 1 : null;
  useLayoutEffect(() => {
    if (questionStep) window.dispatchEvent(new CustomEvent("game:step", { detail: { step: questionStep } }));
  }, [questionStep]);
  // 자동 넘기기: 켜 두면 줄을 읽을 만큼 기다렸다가 저절로 넘긴다. 선택지·찾기(seek·turn)·소리 대기에서는 멈춘다
  const [auto, setAutoState] = useState(() => readAuto());
  const setAuto = (on: boolean) => {
    setAutoState(on);
    try {
      localStorage.setItem(AUTO_KEY, on ? "1" : "0");
    } catch {
      // 저장이 막혀 있으면 이번 판에서만 켠다
    }
  };
  const advanceRef = useRef(() => {});
  advanceRef.current = () => advance();
  useEffect(() => {
    if (!auto || waiting || seeking || asking || opting || logOpen || memoOpen) return;
    const text = beats[lineIdx]?.text ?? "";
    const t = window.setTimeout(() => advanceRef.current(), Math.min(AUTO_MAX_MS, AUTO_BASE_MS + text.length * AUTO_PER_CHAR_MS));
    return () => window.clearTimeout(t);
  }, [auto, node.id, lineIdx, waiting, seeking, asking, opting, logOpen, memoOpen]);

  function advance() {
    if (waiting || seeking || opting) return;
    next();
  }

  function next() {
    if (!done) return setLineIdx((i) => i + 1);
    if (node.question) return;
    const state = enterNode(game, node);
    goTo(state, nextOf(node, state));
  }

  function choose(choice: Choice) {
    goTo(enterNode(applyChoice(game, node, choice), node), choice.next);
  }

  // 선택지를 고르면 PICK_MS 동안 고른 표시(도장)를 보여 주고 넘어간다. 그 사이 다른 선택은 받지 않는다
  const [picked, setPicked] = useState<string | null>(null);
  const pickTimer = useRef(0);
  const chooseRef = useRef(choose);
  chooseRef.current = choose;
  useEffect(() => () => window.clearTimeout(pickTimer.current), []);
  function pick(choice: Choice) {
    if (picked) return;
    if (questionStep && node.question) {
      const option = node.question.choices.indexOf(choice) + 1;
      window.dispatchEvent(new CustomEvent("game:answer", { detail: { step: questionStep, option } }));
    }
    setPicked(choice.key);
    buzz(12);
    const ms = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 120 : PICK_MS;
    pickTimer.current = window.setTimeout(() => {
      setPicked(null);
      chooseRef.current(choice);
    }, ms);
  }

  // 스페이스·엔터로 대사를 넘기고, 선택지는 1·2·3·4(숫자패드 포함), 해 볼지 말지(opt)는 1·2로 고른다.
  // 선택지·opt에서는 스페이스·엔터를 가로채지 않는다 (탭으로 고른 버튼을 엔터로 누를 수 있게)
  // Esc로 수칙 용지·CCTV 모달을 닫는다 (위에 뜬 수칙부터)
  useGameKeys((e) => {
    if (logOpen) {
      if (e.key === "Escape" || isConfirm(e)) setLogOpen(false);
      return true;
    }
    if (ringing) return false;
    if (e.key === "Escape" && memoOpen) {
      closeMemo();
      return true;
    }
    if (e.key === "Escape" && cctvOpen) {
      closeCctv();
      return true;
    }
    if (asking) {
      const choice = node.question!.choices[Number(e.key) - 1];
      if (choice) pick(choice);
      return !!choice;
    }
    if (opting) {
      if (e.key !== "1" && e.key !== "2") return false;
      pickOpt(e.key === "1");
      return true;
    }
    if (!isConfirm(e)) return false;
    advance();
    return true;
  });

  // 장면 앞 소리 중에는 비워 두고, 줄 소리를 기다리는 중에는 앞 줄들만 보여 준다.
  // 마지막 beat 는 늘 보이고, 앞 beat 는 최대 2개까지 거슬러 올라가되 줄 수(말풍선은 개수만큼) 합이 SHOWN_BUDGET 을 넘으면 멈춘다
  const shownTo = listening ? lineIdx : lineIdx + 1;
  let shownFrom = Math.max(0, shownTo - 1);
  for (let used = lineCost(beats[shownFrom]); shownFrom > Math.max(0, shownTo - 3); shownFrom--) {
    used += lineCost(beats[shownFrom - 1]);
    if (used > SHOWN_BUDGET) break;
  }
  const shown = entering ? [] : beats.slice(shownFrom, shownTo);

  return (
    <>
      {/* 매장 밖: 길 건너에서 돌아본 매장 그림 한 장으로 매장 안 파노라마를 덮는다 (시선 돌리기 없음) */}
      {/* 자동문 열림 그림 위에 닫힘 그림을 겹쳐 두고, 매장 안 문 그림과 같은 문 상태(door·doorView 큐)를 따라 디졸브로 바꾼다 */}
      {place === "outside" && (
        <div className="outside-bg">
          <img src={outsideOpenArt} alt="" draggable={false} />
          <img className={`shut${doorShown ? "" : " on"}`} src={outsideClosedArt} alt="" draggable={false} />
        </div>
      )}
      {cut && <Cutscene key={`${node.id}:${cut.at}`} id={cut.id} frame={cut.frame} chained={cutChained} />}
      {/* CCTV 모달: 다음 cctv 큐로 화면만 바뀔 때는 그대로 두고(다시 마운트하지 않음) 바뀐 칸만 바뀐다 */}
      {cctvShown.mounted && <div className={`cctv-dim${cctvShown.closing ? " closing" : ""}`} />}
      {cctvShown.mounted && (
        <div className="cctv-layer" style={{ bottom: `${panelH + 24}px` }}>
          <CctvMonitor
            shot={cctvOpen ? cctvCue.shot : lastShot.current}
            clock={clock}
            bare={place === "outside"}
            closing={cctvShown.closing}
            onClose={closeCctv}
          />
        </div>
      )}
      {photo && (
        <div className="phone-layer" style={{ bottom: `${panelH + 24}px` }}>
          <PhoneScreen key={`${node.id}:${photo.at}`} id={photo.id} />
        </div>
      )}
      {/* 수칙 용지: CCTV 모달과 같은 자리 (시각과 대사창 사이), 매장 화면을 어둡게. 컷씬·휴대폰 화면 위에도 펼친다 */}
      {memoShown.mounted && <div className={`cctv-dim${memoShown.closing ? " closing" : ""}`} />}
      {memoShown.mounted && (
        <div className="memo-layer" style={{ bottom: `${panelH + 24}px` }}>
          <MemoSheet closing={memoShown.closing} onClose={closeMemo} />
        </div>
      )}
      {/* 걸려 온 전화 (ring 큐): 받을 때까지 진행이 멈춘다 */}
      {ringing && ringCue && (
        <>
          <div className="cctv-dim" />
          <div className="phone-layer call-layer" style={{ bottom: `${panelH + 24}px` }}>
            <IncomingCall key={beatKey} caller={CALLER_NAMES[ringCue]} sub="휴대전화" onAnswer={answerCall} />
          </div>
        </>
      )}
      {/* 대화 기록: 지금까지 나온 대사·메시지를 위로 올려 다시 본다 */}
      {logOpen && <Backlog log={log} onClose={() => setLogOpen(false)} />}

      {/* 상단: CCTV 녹화 표시처럼 REC + 시각 / 지금 있는 곳 */}
      <header className="hud">
        <span className="rec" aria-hidden="true">
          REC
        </span>
        <span className="clock" aria-label={`시각 ${clock}`}>
          {clock.split(":").map((part, i) => (
            <span key={i}>
              {i > 0 && <span className="colon">:</span>}
              {part}
            </span>
          ))}
        </span>
        <span className="where" key={node.title}>
          {node.title}
        </span>
        <span className="hud-right">
          <span className="progress" aria-label={`선택 ${answered}/${QUESTION_COUNT}`}>
            <span className="progress-label">선택</span> {answered}/{QUESTION_COUNT}
          </span>
          <button
            type="button"
            className={`auto-toggle${memoOpen ? " on" : ""}`}
            aria-pressed={memoOpen}
            disabled={!memoHudOn}
            data-native-keys
            onClick={toggleMemo}
          >
            수칙
          </button>
          <button
            type="button"
            className="auto-toggle"
            disabled={log.length < 2}
            data-native-keys
            onClick={() => setLogOpen(true)}
          >
            기록
          </button>
          <button
            type="button"
            className={`auto-toggle${auto ? " on" : ""}`}
            aria-pressed={auto}
            data-native-keys
            onClick={() => setAuto(!auto)}
          >
            자동 ▶▶
          </button>
        </span>
      </header>

      {import.meta.env.DEV && (
        <CueDebug
          beat={entering ? undefined : beats[lineIdx]}
          cctv={{ shot: cctvCue.shot, open: cctvOpen, manual: cctvManual === cctvKey }}
          cut={cut?.id ?? null} photo={photo?.id ?? null} memo={memoOpen ? (memoManual === memoKey ? "manual" : "cue") : null}
          place={place} fx={fx} ambs={ambs} />
      )}

      <section
        ref={panelRef}
        className={`panel${asking ? " asking" : ""}`}
        onWheel={(e) => {
          if (e.deltaY < -10) openLogByGesture();
        }}
        onTouchStart={(e) => {
          touchY.current = e.touches[0]?.clientY ?? null;
        }}
        onTouchMove={(e) => {
          const y0 = touchY.current;
          const y = e.touches[0]?.clientY;
          if (y0 !== null && y !== undefined && y - y0 > 40) {
            touchY.current = null;
            openLogByGesture();
          }
        }}
      >
        {!asking ? (
          <button className="lines" onClick={advance} aria-label="다음">
            {shown.map((b, i) => {
              const who = chatOf(b)?.who;
              const says = talkOf(b);
              const cont =
                i > 0 && ((!!who && chatOf(shown[i - 1])?.who === who) || (!!says && talkOf(shown[i - 1]) === says));
              return <Line key={`${node.id}-${shownFrom + i}`} beat={b} cont={cont} current={i === shown.length - 1} />;
            })}
            {!waiting && !seeking && !opting && (
              <span className="more" aria-hidden="true">
                ■
              </span>
            )}
          </button>
        ) : null}
        {!asking && opting && optAsk && (
          // 해 볼지 말지: 질문 선택지보다 가볍게, 대사 바로 아래 작은 버튼 두 개 (1 = 해 본다, 2 = 그만둔다)
          <div key={optAsk.id} className="opt" role="group" aria-label="선택 (결과에 영향 없음)">
            <span className="opt-tag" aria-hidden="true">
              선택
            </span>
            <button type="button" className="yes" onClick={() => pickOpt(true)}>
              <span className="key">1</span>
              {optAsk.yes}
            </button>
            <button type="button" className="no" onClick={() => pickOpt(false)}>
              <span className="key">2</span>
              {optAsk.no}
            </button>
          </div>
        )}
        {asking && (
          <div className="question">
            <div className="lines static">
              <Line beat={beats[beats.length - 1]} cont={false} current={false} />
            </div>
            {node.question!.choices.some((c) => c.score) && (
              <p className="prompt">
                <span className="q-no">
                  {answered + 1}/{QUESTION_COUNT}
                </span>
                {node.question!.prompt}
              </p>
            )}
            {!node.question!.choices.some((c) => c.score) && node.question!.prompt && (
              <p className="prompt">{node.question!.prompt}</p>
            )}
            <div className="choices">
              {/* 표시 번호는 누르는 숫자키(1~4)와 같다. 대본의 A~D 키는 점수·분기에만 쓴다 */}
              {node.question!.choices.map((c, i) => (
                <button
                  key={c.key}
                  className={picked ? (picked === c.key ? "picked" : "unpicked") : undefined}
                  aria-pressed={picked === c.key}
                  onClick={() => pick(c)}
                >
                  <span className="key">{i + 1}</span>
                  {c.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
    </>
  );
}

/** 전화 수신 화면에 뜨는 이름 (휴대폰 연락처에 저장된 이름) */
const CALLER_NAMES: Record<Speaker, string> = { manager: "점장님", player: "나", guest: "모르는 번호" };

/**
 * 대화 기록: 이 판에서 지금까지 나온 줄을 대사창과 같은 모양(지문·대화·메신저 말풍선·문서 카드)으로 쌓아 보여 준다.
 * 맨 아래(가장 최근)에서 시작해 위로 올려 본다. 맨 아래에서 더 내리거나, 닫기·Esc·바깥을 누르면 닫힌다
 */
function Backlog({ log, onClose }: { log: { key: string; beat: Beat }[]; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);
  return (
    <div className="backlog" role="dialog" aria-modal="true" aria-label="대화 기록" onClick={onClose}>
      <div className="backlog-sheet" onClick={(e) => e.stopPropagation()}>
        <header className="backlog-head">
          <span>대화 기록</span>
          <button type="button" className="backlog-close" data-native-keys onClick={onClose} aria-label="기록 닫기">
            ✕
          </button>
        </header>
        <div ref={box} className="backlog-scroll lines static">
          {log.map(({ key, beat }, i) => {
            const prev = log[i - 1]?.beat;
            const who = chatOf(beat)?.who;
            const says = talkOf(beat);
            const sameScene = i > 0 && log[i - 1].key.split(":")[0] === key.split(":")[0];
            const cont = sameScene && ((!!who && chatOf(prev)?.who === who) || (!!says && talkOf(prev) === says));
            return <Line key={key} beat={beat} cont={cont} current={false} />;
          })}
        </div>
      </div>
    </div>
  );
}

/** 스페이스·엔터 (대사 넘기기, 화면의 주 버튼 누르기) */
function isConfirm(e: KeyboardEvent) {
  return e.key === " " || e.key === "Enter";
}

/**
 * 게임 전체 키보드 입력. 포커스가 어디 있든 window에서 받는다.
 * onKey가 true를 돌려주면 그 키의 기본 동작(포커스된 버튼 클릭·스크롤)을 막아 한 번 누를 때 한 번만 반응한다.
 * 누르고 있을 때의 반복 입력은 무시하고, 스페이스·엔터 반복은 기본 동작도 막는다 (포커스된 버튼이 계속 눌리지 않게).
 * 한글 조합 중 입력, Ctrl·Cmd·Alt 조합, 글자 입력칸 안의 키는 건드리지 않는다.
 */
function useGameKeys(onKey: (e: KeyboardEvent) => boolean) {
  const latest = useRef(onKey);
  latest.current = onKey;
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      // 매장 화면의 「CCTV 보기」·모달의 닫기 버튼에 포커스가 있으면 스페이스·엔터는 그 버튼을 누른다 (대사를 넘기지 않음)
      if (isConfirm(e) && t instanceof HTMLElement && t.closest("[data-native-keys]")) return;
      if (e.repeat) {
        if (isConfirm(e)) e.preventDefault();
        return;
      }
      if (latest.current(e)) e.preventDefault();
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
}

/**
 * 개발용: 지금 줄에 걸린 연출 큐를 글자로 보여 준다. 컷씬·CCTV 모달·소리가 실제로 붙기 전까지의 자리 표시.
 * 운영 빌드에는 나오지 않는다.
 */
/** 컷씬: line 줄까지 마지막으로 나온 컷씬이 hold 줄 안이면 보인다. 장면이 바뀌면 닫힌다 */
function cutAt(beats: Beat[], line: number) {
  for (let i = Math.min(line, beats.length - 1); i >= 0; i--) {
    for (const c of beats[i].cues) {
      if (!("cut" in c)) continue;
      const hold = c.hold === "scene" ? Infinity : (c.hold ?? 1);
      return line < i + hold ? { id: c.cut, at: i, frame: c.frame } : null;
    }
  }
  return null;
}

/** 휴대폰 화면: line 줄까지 마지막 photo 큐가 hold 줄 안이면 보인다. photo: null 이면 닫는다. 장면이 바뀌면 닫힌다 */
function photoAt(beats: Beat[], line: number) {
  for (let i = Math.min(line, beats.length - 1); i >= 0; i--) {
    for (const c of [...beats[i].cues].reverse()) {
      if (!("photo" in c)) continue;
      if (!c.photo) return null;
      const hold = c.hold === "scene" ? Infinity : (c.hold ?? 1);
      return line < i + hold ? { id: c.photo, at: i } : null;
    }
  }
  return null;
}

function CueDebug({
  beat,
  cctv,
  cut,
  photo,
  memo,
  place,
  fx,
  ambs,
}: {
  beat?: Beat;
  /** shot = 지금 큐의 화면, open = 모달이 열려 있음, manual = 플레이어가 모니터를 눌러 켬 */
  cctv: { shot: ShotId | null; open: boolean; manual: boolean };
  cut: CutId | null;
  photo: PhotoId | null;
  /** 수칙 용지: cue = memo 큐로 펼침, manual = 플레이어가 근무 일지를 눌러 펼침 */
  memo: "cue" | "manual" | null;
  place: Place;
  fx: readonly FxId[];
  ambs: readonly AmbId[];
}) {
  const items: string[] = [];
  if (place === "outside") items.push("장소: 매장 밖");
  const { shot } = cctv;
  if (shot)
    items.push(
      `CCTV ${SHOTS[shot].cam} ${SHOTS[shot].mode} · ${shot} — ${SHOTS[shot].desc}${cctv.open ? (cctv.manual ? " (플레이어가 다시 켬)" : "") : " (플레이어가 끔)"}`,
    );
  else if (cctv.open) items.push("CCTV 대기 화면 (플레이어가 켬, 네 칸 실시간)");
  if (cut) items.push(`컷씬 ${cut} — ${CUTS[cut].desc}`);
  if (photo) items.push(`휴대폰 화면 ${photo} — ${PHOTOS[photo].desc}`);
  if (memo) items.push(`야간 근무 수칙 용지${memo === "manual" ? " (플레이어가 펼침)" : ""}`);
  // 떠 있는 연출 전부 (fx 큐는 다음 줄·장면에도 남는다). 그림이 없으면 화면에는 안 나온다
  if (fx.length)
    items.push(`연출 ${fx.map((id) => (fxArt(id) ? id : `${id} (그림 없음)`)).join(" · ")}${place === "outside" ? " — 매장 밖이라 안 보임" : ""}`);
  // 지금 깔린 환경음: 장소 기본 + 이 장면의 amb 큐 (+ CCTV 모달이 열려 있으면 cctv-noise). 파일이 없으면 소리는 안 난다
  const ambOn = [...PLACE_AMB[place], ...ambs, ...(cctv.open ? (["cctv-noise"] as const) : [])];
  items.push(`환경음 ${ambOn.map((id) => ((AMB[id] as { file?: string }).file ? id : `${id} (파일 없음)`)).join(" · ")}`);
  for (const c of beat?.cues ?? []) {
    if ("cut" in c || "photo" in c || "fx" in c) continue;
    else if ("sfx" in c)
      items.push(`효과음 ${c.sfx}${c.walk ? ` (${c.walk[0]} → ${c.walk[1]} 걸음)` : ""}${c.wait ? " (끝날 때까지 대기)" : ""}`);
    else if ("amb" in c) items.push(`환경음 큐 ${c.amb}`);
    else if ("door" in c) items.push(`출입문 ${c.door} (문 소리 + 바깥 빗소리)`);
    else if ("doorView" in c) items.push("자동문 열린 그림 (이 줄의 문 소리가 끝날 때까지, 없으면 이 줄 동안)");
    else if ("clock" in c) items.push(`시각 ${c.clock}`);
    else if ("pano" in c)
      items.push(`매장 배경 ${c.pano ? `${c.pano} — ${BACKDROPS[c.pano].desc}` : "기본"}${c.afterSfx ? " (효과음 끝나고 0.1초 뒤)" : ""}`);
  }
  if (!items.length) return null;
  return (
    <ul className="cue-debug" aria-hidden="true">
      {items.map((t) => (
        <li key={t}>{t}</li>
      ))}
    </ul>
  );
}

/**
 * 소리 큐 실행: 효과음, 출입문(문 소리 + 바깥 빗소리). 다른 큐는 화면 쪽에서 처리한다.
 * 걸어가는 효과음(walk)은 걸음마다 onLook으로 시선을 걷는 사람 쪽으로 돌린다
 */
function runSound(c: Cue, onLook: (deg: number) => void): ReturnType<typeof playSfxTimed> | undefined {
  if ("sfx" in c) {
    const walk = c.walk && { from: SPOTS[c.walk[0]], to: SPOTS[c.walk[1]], onStep: onLook };
    // 문 소리는 끝나기 DOOR_CLOSE_LEAD초 전에 문 그림을 닫으려고 nearEnd를 같이 받는다
    return playSfxTimed(c.sfx, walk, DOOR_SFX.includes(c.sfx) ? DOOR_CLOSE_LEAD : 0);
  }
  if ("door" in c) (c.door === "open" ? openDoor : closeDoor)();
}

/** 이 대사의 손글씨 색 (ink 큐) */
function inkOf(beat: Beat | undefined): "red" | undefined {
  for (const c of beat?.cues ?? []) if ("ink" in c) return c.ink;
  return undefined;
}

/** 말풍선 화자: who 큐의 세 사람 + 메시지 카드에만 나오는 이전 근무자 */
type ChatWho = Speaker | "prev";

/** 말풍선에 보이는 이름 (나는 이름을 표시하지 않지만 스크린리더에는 읽힌다) */
const CHAT_NAMES: Record<ChatWho, string> = { manager: "점장님", player: "나", guest: "손님", prev: "이전 근무자" };

/** 메신저 카드 라벨 → 화자. 여기 없는 라벨([기록], [0번 근무 수칙 …])은 문서 카드로 남는다 */
const CARD_WHO: Record<string, ChatWho> = { 점장님: "manager", 나: "player", "이전 근무자": "prev" };

type Chat = { who: ChatWho; bubbles: string[]; time?: string };

const CARD_RE = /^\[([^\]]+)\]\n?([\s\S]*)$/;

/**
 * 이 대사를 카카오톡 말풍선으로 그릴지와 그 화자·말풍선들. Line 과 대사창의 연속 화자 판정이 같이 쓴다.
 * 메신저 카드("[점장님]\n\"줄1\"\n\"줄2\"")만 말풍선이고 줄마다 말풍선 하나. 마주 보고 하는 말(who 큐)은 talkOf
 */
function chatOf(beat: Beat | undefined): Chat | undefined {
  if (!beat) return undefined;
  const m = CARD_RE.exec(beat.text);
  if (m) {
    const label = /^(.+?)(?:\s*·\s*(\d{1,2}:\d{2}))?$/.exec(m[1].trim());
    const who = label && CARD_WHO[label[1]];
    if (!who) return undefined;
    const bubbles = m[2].split("\n").filter((l) => l.trim()).map(unquote);
    // 본문 없는 메신저 카드는 프로필만 덩그러니 남지 않게 문서 카드로
    return bubbles.length ? { who, bubbles, time: label[2] } : undefined;
  }
  return undefined;
}

/** 마주 보고 하는 말(who 큐)의 화자. 메신저가 아니라 대화로 (이름표 + 대사) */
function talkOf(beat: Beat | undefined): Speaker | undefined {
  if (!beat || CARD_RE.test(beat.text)) return undefined;
  for (const c of beat.cues) if ("who" in c) return c.who;
  return undefined;
}

/** 대화 이름표 */
const TALK_NAMES: Record<Speaker, string> = { manager: "점장", player: "나", guest: "손님" };

/** 대사창에 한 번에 보이는 줄 수 예산 (지문·문서 카드 1, 말풍선 beat 는 말풍선 개수) */
const SHOWN_BUDGET = 4;

function lineCost(beat: Beat | undefined): number {
  return chatOf(beat)?.bubbles.length ?? 1;
}

/** 양끝이 큰따옴표인 줄만 따옴표를 벗긴다 ("…" 또는 “…”) */
function unquote(line: string): string {
  const t = line.trim();
  return /^["“][\s\S]*["”]$/.test(t) && t.length >= 2 ? t.slice(1, -1) : line;
}

/** "05:59" → "오전 5:59" (카카오톡 시각 표기) */
function kakaoTime(hhmm: string): string {
  const [h, mm] = hhmm.split(":").map(Number);
  return `${h < 12 ? "오전" : "오후"} ${h % 12 || 12}:${String(mm).padStart(2, "0")}`;
}

/**
 * 대사 한 줄. 메신저 카드는 카카오톡식 말풍선, 마주 보고 하는 말(who 큐)은 이름표 + 대사, 그 밖의 대괄호 줄은 문서 카드, 나머지는 지문.
 * cont: 바로 앞에 보이는 줄과 같은 화자라 프로필·이름·꼬리(대화는 이름표)를 떼고 이어 붙인다
 */
function Line({ beat, cont, current }: { beat: Beat | undefined; cont: boolean; current: boolean }) {
  const text = beat?.text ?? "";
  const chat = chatOf(beat);
  if (chat) {
    const me = chat.who === "player";
    const name = CHAT_NAMES[chat.who];
    const last = chat.bubbles.length - 1;
    return (
      <span className={`line chat ${me ? "me" : "them"}${cont ? " cont" : ""}${current ? " current" : ""}`}>
        {!me && <span className="chat-avatar" data-who={chat.who} aria-hidden="true" />}
        <span className="chat-main">
          {me || cont ? <span className="sr-only">{name}: </span> : <span className="chat-name" data-who={chat.who}>{name}</span>}
          {chat.bubbles.map((b, i) => (
            <span key={i} className="chat-row">
              <span className={`bubble${i === 0 && !cont ? " tail" : ""}`}>{b}</span>
              {chat.time && i === last && <span className="chat-time">{kakaoTime(chat.time)}</span>}
            </span>
          ))}
        </span>
      </span>
    );
  }
  const says = talkOf(beat);
  if (says) {
    return (
      <span className={`line talk${cont ? " cont" : ""}${current ? " current" : ""}`} data-who={says}>
        {cont ? <span className="sr-only">{TALK_NAMES[says]}: </span> : <span className="talk-name">{TALK_NAMES[says]}</span>}
        <span className="talk-text">{text}</span>
      </span>
    );
  }
  const ink = inkOf(beat);
  const m = CARD_RE.exec(text);
  if (m) {
    return (
      <span className={`line card${current ? " current" : ""}`}>
        <span className="card-label">{m[1]}</span>
        {m[2] && <span className="card-body">{m[2]}</span>}
      </span>
    );
  }
  return <span className={`line${current ? " current" : ""}${ink ? ` ink-${ink}` : ""}`}>{text}</span>;
}
