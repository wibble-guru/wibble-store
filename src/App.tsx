import { WibbleDevBadge, WibbleGate, useWibbleHost } from "@wibble-guru/boilerplate";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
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
  type PersonalityType,
} from "./game/engine";
import {
  AMB,
  BACKDROPS,
  CUTS,
  PHOTOS,
  PLACE_AMB,
  SHOTS,
  SPEAKERS,
  applyFx,
  type AmbId,
  type BackdropId,
  type Cue,
  type CutId,
  type FxId,
  type PhotoId,
  type Place,
  type ShotId,
  type Speaker,
} from "./game/media";
import { NODES, START, TYPES } from "./game/script";
import { CctvMonitor, preloadShots } from "./view/CctvMonitor";
import { Cutscene, preloadCuts } from "./view/Cutscene";
import { PhoneScreen, preloadPhotos } from "./view/PhoneScreen";
import outsideArt from "./assets/store/outside.webp";
import { PanoramaView, fxArt, preloadBackdrops, preloadFx } from "./view/PanoramaView";
import { stopAllAudio } from "./audio";
import { setAmbience, stopAmbience } from "./amb";
import { setListenerYaw, setSpatialCentered } from "./spatial";
import { startBgm } from "./bgm";
import { closeDoor, openDoor, preloadDoor, resetDoor } from "./door";
import { playSfx, preloadSfx } from "./sfx";
import { game } from "./wibble";

type Phase =
  | { kind: "title" }
  | { kind: "play" }
  | { kind: "result"; type: PersonalityType; state: GameState; sent: boolean };

/**
 * 화면 흐름: 연결 → 타이틀 → 장면 → 결과.
 * 연결 중에도 매장 배경을 보여 주려고 WibbleFrame 대신 useWibbleHost를 쓴다.
 * (8초 안에 init이 없으면 막힌 화면, 그 뒤에 init이 와도 이어서 시작 · <html data-theme> 반영은 boilerplate가 맡는다)
 */
export function App() {
  const { status, host } = useWibbleHost(game);
  const [phase, setPhase] = useState<Phase>({ kind: "title" });
  const [look, setLook] = useState<number>(SPOTS.counter);
  // 장면이 바꿔 끼운 매장 배경 (pano 큐). null = 기본 배경
  const [backdrop, setBackdrop] = useState<BackdropId | null>(null);
  // 매장 화면 위에 떠 있는 연출 (fx 큐)
  const [fx, setFx] = useState<readonly FxId[]>([]);
  // 배경음은 결과 전까지만. 다시 하기로 타이틀에 돌아오면 다시 켠다
  const over = phase.kind === "result";
  useEffect(() => (over ? undefined : startBgm()), [over]);

  function finish(state: GameState) {
    const type = decideType(state.scores, state.picks, TYPES);
    const sent = game.sendResult(type.id, { title: type.name, summary: type.summary });
    // 결과를 보내는 순간 배경음·환경음·효과음·출입문 빗소리를 모두 정리한다
    resetDoor();
    stopAmbience();
    stopAllAudio();
    setPhase({ kind: "result", type, state, sent });
  }

  function restart() {
    setLook(SPOTS.counter);
    setPhase({ kind: "title" });
  }

  // 타이틀의 「근무 시작」, 결과의 「다시 하기」도 스페이스·엔터로 누른다
  useGameKeys((e) => {
    if (!isConfirm(e)) return false;
    if (status === "ready" && phase.kind === "title") setPhase({ kind: "play" });
    else if (phase.kind === "result" && !phase.sent) restart();
    else return false;
    return true;
  });

  if (status === "blocked") return <WibbleGate game={game} />;

  return (
    <main className="game">
      <PanoramaView backdrop={backdrop} fx={fx} lookDeg={look} onYaw={setListenerYaw} />

      {status === "connecting" && (
        <div className="overlay">
          <p className="hint">사이트와 연결하는 중…</p>
        </div>
      )}

      {status === "ready" && phase.kind === "title" && (
        <div className="overlay">
          <section className="title">
            <p className="eyebrow">WIBBLE NIGHT SHIFT</p>
            <h1>심야 편의점</h1>
            <p className="hint">마지막 손님</p>
            <button className="primary" onClick={() => setPhase({ kind: "play" })}>
              근무 시작
            </button>
          </section>
        </div>
      )}

      {phase.kind === "play" && <Play onLook={setLook} onBackdrop={setBackdrop} onFx={setFx} onFinish={finish} />}

      {phase.kind === "result" && (
        <div className="overlay result-overlay">
          <section className="title">
            <p className="eyebrow">근무 종료</p>
            {phase.sent ? (
              <p className="hint">결과 페이지로 이동하는 중…</p>
            ) : (
              <>
                <h1>{phase.type.name}</h1>
                <p className="hint">
                  {phase.type.combo} · {phase.type.desc}
                </p>
                <p className="result-summary">{phase.type.summary}</p>
                <p className="dev-note">
                  결과 id {phase.type.id} · 엔딩 {phase.state.ending} · P{phase.state.scores.P} T{phase.state.scores.T} A
                  {phase.state.scores.A} S{phase.state.scores.S}
                  <br />
                  단독 실행 모드 — 사이트 안에서는 이 결과 id가 사이트로 전달됩니다.
                </p>
                <button className="primary" onClick={restart}>
                  다시 하기
                </button>
              </>
            )}
          </section>
        </div>
      )}

      {host && !host.embedded && <WibbleDevBadge host={host} />}
    </main>
  );
}

/** pano 큐의 afterSfx: 효과음이 끝나고 배경을 바꾸기까지 */
const BACKDROP_AFTER_SFX_MS = 100;

/** 장면 진행: 대사를 한 줄씩 넘기고, 끝나면 선택지 또는 다음 장면 */
function Play({
  onLook,
  onBackdrop,
  onFx,
  onFinish,
}: {
  onLook: (deg: number) => void;
  onBackdrop: (id: BackdropId | null) => void;
  onFx: (ids: readonly FxId[]) => void;
  onFinish: (s: GameState) => void;
}) {
  const [game, setGame] = useState(() => newGame(START));
  const [lineIdx, setLineIdx] = useState(0);
  const [clock, setClock] = useState("02:00");
  const [chapter, setChapter] = useState("");
  const [place, setPlace] = useState<Place>("inside");
  // 매장 밖 장면에서는 매장 안 각도가 맞지 않으므로 좌우 위치 없이 가운데로
  useEffect(() => {
    setSpatialCentered(place === "outside");
    return () => setSpatialCentered(false);
  }, [place]);

  const node = NODES[game.node];
  const beats = useMemo(() => resolveLines(node.lines, game.vars), [node, game.vars]);
  const lines = beats.map((b) => b.text);
  const done = lineIdx >= lines.length - 1;
  // CCTV 모달: 이 장면에서 지금 줄까지 마지막으로 연 화면. 장면이 바뀌면 닫힌다
  const cctv = useMemo(() => {
    let shot: ShotId | null = null;
    for (const b of beats.slice(0, lineIdx + 1)) for (const c of b.cues) if ("cctv" in c) shot = c.cctv;
    return shot;
  }, [beats, lineIdx]);
  // 환경음 (src/amb.ts): 장소 기본 + 이 장면에서 지금 줄까지 나온 amb 큐. 장면이 바뀌면 풀리고, 진행이 끝나면 끈다
  const ambs = beats.slice(0, lineIdx + 1).flatMap((b) => b.cues.flatMap((c) => ("amb" in c ? [c.amb] : [])));
  useEffect(() => setAmbience(place, ambs), [place, ambs.join()]);
  useEffect(() => stopAmbience, []);
  const cut = useMemo(() => cutAt(beats, lineIdx), [beats, lineIdx]);
  // 바로 앞 줄에도 컷씬이 떠 있었으면 매장 화면을 거치지 않고 바로 바꾼다 (페이드인 없음)
  const cutChained = useMemo(() => !!cut && cut.at > 0 && cutAt(beats, cut.at - 1) !== null, [beats, cut]);
  // 휴대폰 화면: cut과 같은 hold 규칙. photo: null 이면 닫고, 장면이 바뀌면 닫힌다
  const photo = useMemo(() => photoAt(beats, lineIdx), [beats, lineIdx]);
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
  useEffect(preloadCuts, []);
  useEffect(preloadShots, []);
  useEffect(preloadPhotos, []);
  useEffect(() => void (new Image().src = outsideArt), []);
  useEffect(preloadBackdrops, []);
  useEffect(preloadFx, []);
  useEffect(preloadSfx, []);
  // 출입문 소리를 미리 받고, 진행이 끝나면(결과·다시 하기) 남은 바깥 빗소리를 끈다
  useEffect(() => {
    preloadDoor();
    return resetDoor;
  }, []);
  // 장면 앞 소리(intro): 소리를 틀고 wait초 동안 대사창을 비워 둔 뒤 첫 대사를 보여 준다
  const [introDone, setIntroDone] = useState<string | null>(null);
  const entering = !!node.intro && introDone !== node.id;
  useEffect(() => {
    if (!node.intro) return;
    node.intro.cues.forEach((c) => runSound(c, onLook));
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
    const waits: Promise<void>[] = [];
    const sounds: Promise<void>[] = [];
    const cues = beats[lineIdx]?.cues ?? [];
    for (const c of cues) {
      // 장면 중간에 시각이 바뀌는 줄 (시간 경과 몽타주 등)
      if ("clock" in c) setClock(c.clock);
      const played = runSound(c, onLook);
      if (played && "sfx" in c) {
        sounds.push(played);
        if (c.wait) waits.push(played);
      }
    }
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
    };
  }, [node.id, lineIdx, entering]);
  const waiting = entering || listening;
  // 매장 화면 위 연출: 앞 장면들에서 이어진 것(fxBase)에 이 장면의 지금 줄까지 fx 큐를 더한다.
  // 새 장(chapter)이 시작되면 비우고 시작한다. 줄이 아직 숨어 있는 동안(intro·wait 소리)은 그 줄의 큐를 미룬다
  const [fxBase, setFxBase] = useState<readonly FxId[]>([]);
  const fx = useMemo(
    () => applyFx(node.chapter ? [] : fxBase, beats.slice(0, waiting ? lineIdx : lineIdx + 1).flatMap((b) => b.cues)),
    [node, fxBase, beats, lineIdx, waiting],
  );
  useEffect(() => onFx(fx), [fx]);
  useEffect(() => () => onFx([]), []);
  const asking = done && !waiting && !!node.question;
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
    if (node.chapter) setChapter(node.chapter);
    if (node.place) setPlace(node.place);
  }, [node, onLook]);

  function goTo(state: GameState, next: string) {
    if (next === "RESULT") return onFinish(state);
    setFxBase(fx);
    setGame({ ...state, node: next });
    setLineIdx(0);
  }

  function advance() {
    if (waiting) return;
    if (!done) return setLineIdx((i) => i + 1);
    if (node.question) return;
    const state = enterNode(game, node);
    goTo(state, nextOf(node, state));
  }

  function choose(choice: Choice) {
    goTo(enterNode(applyChoice(game, node, choice), node), choice.next);
  }

  // 스페이스·엔터로 대사를 넘기고, 선택지는 1·2·3·4(숫자패드 포함)로 고른다.
  // 선택지에서는 스페이스·엔터를 가로채지 않는다 (탭으로 고른 선택지 버튼을 엔터로 누를 수 있게)
  useGameKeys((e) => {
    if (asking) {
      const choice = node.question!.choices[Number(e.key) - 1];
      if (choice) choose(choice);
      return !!choice;
    }
    if (!isConfirm(e)) return false;
    advance();
    return true;
  });

  // 장면 앞 소리 중에는 비워 두고, 줄 소리를 기다리는 중에는 앞 줄들만 보여 준다
  const shownFrom = listening ? Math.max(0, lineIdx - 3) : Math.max(0, lineIdx - 2);
  const shown = entering ? [] : beats.slice(shownFrom, listening ? lineIdx : lineIdx + 1);

  return (
    <>
      {/* 매장 밖: 길 건너에서 돌아본 매장 그림 한 장으로 매장 안 파노라마를 덮는다 (시선 돌리기 없음) */}
      {place === "outside" && <img className="outside-bg" src={outsideArt} alt="" draggable={false} />}
      {cut && <Cutscene key={`${node.id}:${cut.at}`} id={cut.id} frame={cut.frame} chained={cutChained} />}
      {cctv && <div className="cctv-dim" />}
      {cctv && (
        <div className="cctv-layer" style={{ bottom: `${panelH + 24}px` }}>
          <CctvMonitor shot={cctv} clock={clock} bare={place === "outside"} />
        </div>
      )}
      {photo && (
        <div className="phone-layer" style={{ bottom: `${panelH + 24}px` }}>
          <PhoneScreen key={`${node.id}:${photo.at}`} id={photo.id} />
        </div>
      )}

      <header className="hud">
        <span className="clock">{clock}</span>
        <span className="where">
          {chapter && <span className="chapter">{chapter}</span>}
          {node.title}
        </span>
      </header>

      {import.meta.env.DEV && (
        <CueDebug beat={entering ? undefined : beats[lineIdx]} cctv={cctv} cut={cut?.id ?? null} photo={photo?.id ?? null} place={place} fx={fx} ambs={ambs} />
      )}

      <section ref={panelRef} className={`panel${asking ? " asking" : ""}`}>
        {!asking ? (
          <button className="lines" onClick={advance} aria-label="다음">
            {shown.map((b, i) => (
              <Line key={`${node.id}-${shownFrom + i}`} text={b.text} who={speakerOf(b)} current={i === shown.length - 1} />
            ))}
            {!waiting && (
              <span className="more" aria-hidden="true">
                ▼
              </span>
            )}
          </button>
        ) : (
          <div className="question">
            <div className="lines static">
              <Line text={lines[lines.length - 1]} who={speakerOf(beats[beats.length - 1])} current={false} />
            </div>
            {node.question!.prompt && <p className="prompt">{node.question!.prompt}</p>}
            <div className="choices">
              {node.question!.choices.map((c) => (
                <button key={c.key} onClick={() => choose(c)}>
                  <span className="key">{c.key}</span>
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
  place,
  fx,
  ambs,
}: {
  beat?: Beat;
  cctv: ShotId | null;
  cut: CutId | null;
  photo: PhotoId | null;
  place: Place;
  fx: readonly FxId[];
  ambs: readonly AmbId[];
}) {
  const items: string[] = [];
  if (place === "outside") items.push("장소: 매장 밖");
  if (cctv) items.push(`CCTV ${SHOTS[cctv].cam} ${SHOTS[cctv].mode} · ${cctv} — ${SHOTS[cctv].desc}`);
  if (cut) items.push(`컷씬 ${cut} — ${CUTS[cut].desc}`);
  if (photo) items.push(`휴대폰 화면 ${photo} — ${PHOTOS[photo].desc}`);
  // 떠 있는 연출 전부 (fx 큐는 다음 줄·장면에도 남는다). 그림이 없으면 화면에는 안 나온다
  if (fx.length)
    items.push(`연출 ${fx.map((id) => (fxArt(id) ? id : `${id} (그림 없음)`)).join(" · ")}${place === "outside" ? " — 매장 밖이라 안 보임" : ""}`);
  // 지금 깔린 환경음: 장소 기본 + 이 장면의 amb 큐 (+ CCTV 모달이 열려 있으면 cctv-noise). 파일이 없으면 소리는 안 난다
  const ambOn = [...PLACE_AMB[place], ...ambs, ...(cctv ? (["cctv-noise"] as const) : [])];
  items.push(`환경음 ${ambOn.map((id) => ((AMB[id] as { file?: string }).file ? id : `${id} (파일 없음)`)).join(" · ")}`);
  for (const c of beat?.cues ?? []) {
    if ("cut" in c || "photo" in c || "fx" in c) continue;
    else if ("sfx" in c)
      items.push(`효과음 ${c.sfx}${c.walk ? ` (${c.walk[0]} → ${c.walk[1]} 걸음)` : ""}${c.wait ? " (끝날 때까지 대기)" : ""}`);
    else if ("amb" in c) items.push(`환경음 큐 ${c.amb}`);
    else if ("door" in c) items.push(`출입문 ${c.door} (문 소리 + 바깥 빗소리)`);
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
function runSound(c: Cue, onLook: (deg: number) => void): Promise<void> | undefined {
  if ("sfx" in c) {
    const walk = c.walk && { from: SPOTS[c.walk[0]], to: SPOTS[c.walk[1]], onStep: onLook };
    return playSfx(c.sfx, walk);
  }
  if ("door" in c) (c.door === "open" ? openDoor : closeDoor)();
}

/** 이 대사를 말하는 사람 (who 큐) */
function speakerOf(beat: Beat | undefined): Speaker | undefined {
  for (const c of beat?.cues ?? []) if ("who" in c) return c.who;
  return undefined;
}

/** "[점장님]\n..." 처럼 대괄호로 시작하는 줄은 메시지 카드로. who 가 있으면 이름표를 붙인다 */
function Line({ text, who, current }: { text: string; who?: Speaker; current: boolean }) {
  const m = /^\[([^\]]+)\]\n?([\s\S]*)$/.exec(text);
  if (m) {
    return (
      <span className={`line card${current ? " current" : ""}`}>
        <span className="card-label">{m[1]}</span>
        {m[2] && <span className="card-body">{m[2]}</span>}
      </span>
    );
  }
  return (
    <span className={`line${current ? " current" : ""}`}>
      {who && <span className="speaker">{SPEAKERS[who]}</span>}
      {text}
    </span>
  );
}
