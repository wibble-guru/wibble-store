import { useEffect, useRef, useState } from "preact/hooks";
import type { TargetedPointerEvent } from "preact";
import { ACTS, type ActId } from "../game/media";
import { playSfx } from "../sfx";

/**
 * 플레이어 동작 (act 큐): 대사 중간에 직접 하는 짧은 동작. 대사창 위에 뜨고, 다 하면 onDone (App.tsx Play가 다음 줄로 넘긴다).
 * 종류와 목록은 media.ts ACTS. 키보드는 Play가 스페이스·엔터를 keyRef로 넘겨 준다 ("down"/"up"),
 * 자동 넘기기는 "auto"로 바로 끝낸다. 동작 줄이기 설정이면 깜박임·떨림 애니메이션 없이 바로 바뀐다.
 */

/** 휴대폰 진동 (지원하는 기기에서만, 막혀 있으면 조용히) */
export function buzz(pattern: number | number[]) {
  try {
    // 화면을 한 번도 누르지 않았으면 브라우저가 막고 콘솔에 경고를 남기므로 부르지 않는다
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    navigator.vibrate?.(pattern);
  } catch {
    // iframe 권한 등으로 막혀 있으면 넘어간다
  }
}

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** 다 했을 때 '됐다' 모습을 보여 주는 시간 (styles.css .act.done 과 맞춘다) */
const FINISH_MS = 280;
/** rub: 이만큼(CSS px) 문지르면 다 닦은 것. 스페이스·엔터 한 번 = 1/3 */
const RUB_PX = 900;
const RUB_RADIUS = 30;
/** swipe: 이 비율 넘게 밀고 떼면 받은 것 */
const SWIPE_DONE = 0.82;
/** hold: 심장 박동 진동 간격 */
const HEART_MS = 760;

export type ActKey = "down" | "up" | "auto";

export function ActPrompt({
  id,
  reply,
  onDone,
  keyRef,
}: {
  id: ActId;
  /** reply: 보낼 글 (다음 줄의 [나] 말풍선) */
  reply?: string;
  onDone: () => void;
  /** Play가 스페이스·엔터·자동 넘기기를 넘겨 줄 자리 */
  keyRef: { current: ((k: ActKey) => void) | null };
}) {
  const def = ACTS[id] as (typeof ACTS)[ActId] & { ms?: number; sfx?: Parameters<typeof playSfx>[0]; who?: string };
  const [done, setDone] = useState(false);
  const doneRef = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    setDone(true);
    buzz(15);
    if (def.sfx) void playSfx(def.sfx);
    timer.current = window.setTimeout(() => onDoneRef.current(), reducedMotion() ? 60 : FINISH_MS);
  };

  // ------------------------------------------------------------ rub: 김 서린 유리
  const fogRef = useRef<HTMLCanvasElement>(null);
  const rubbed = useRef(0);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [rubP, setRubP] = useState(0);
  useEffect(() => {
    if (def.kind !== "rub") return;
    const c = fogRef.current;
    if (!c) return;
    const r = c.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.max(1, Math.round(r.width * dpr));
    c.height = Math.max(1, Math.round(r.height * dpr));
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const g = ctx.createLinearGradient(0, 0, 0, c.height);
    g.addColorStop(0, "rgba(206, 226, 226, 0.62)");
    g.addColorStop(1, "rgba(160, 188, 190, 0.7)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, c.width, c.height);
    // 물방울 얼룩
    for (let i = 0; i < 70; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.08 + Math.random() * 0.16})`;
      ctx.beginPath();
      ctx.arc(Math.random() * c.width, Math.random() * c.height, (1 + Math.random() * 4) * dpr, 0, Math.PI * 2);
      ctx.fill();
    }
  }, []);
  const wipe = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const c = fogRef.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const k = c.width / (c.getBoundingClientRect().width || 1);
    ctx.globalCompositeOperation = "destination-out";
    ctx.lineCap = "round";
    ctx.lineWidth = RUB_RADIUS * 2 * k;
    ctx.beginPath();
    ctx.moveTo(from.x * k, from.y * k);
    ctx.lineTo(to.x * k + 0.01, to.y * k);
    ctx.stroke();
    ctx.globalCompositeOperation = "source-over";
  };
  const addRub = (px: number) => {
    rubbed.current += px;
    const p = Math.min(1, rubbed.current / RUB_PX);
    setRubP(p);
    if (p >= 1) finish();
  };
  const local = (e: TargetedPointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const rubDown = (e: TargetedPointerEvent<HTMLCanvasElement>) => {
    if (doneRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = local(e);
    last.current = p;
    wipe(p, p);
    addRub(40);
  };
  const rubMove = (e: TargetedPointerEvent<HTMLCanvasElement>) => {
    const prev = last.current;
    if (!prev || doneRef.current) return;
    const p = local(e);
    wipe(prev, p);
    last.current = p;
    addRub(Math.hypot(p.x - prev.x, p.y - prev.y));
  };
  const rubUp = () => void (last.current = null);
  /** 키보드: 유리를 가로로 한 번 훔친다 */
  const rubKey = () => {
    const c = fogRef.current;
    if (!c) return addRub(RUB_PX);
    const r = c.getBoundingClientRect();
    const y = r.height * (0.2 + ((rubbed.current / RUB_PX) * 3 * 0.3) % 0.9);
    wipe({ x: 0, y }, { x: r.width, y });
    addRub(RUB_PX / 3 + 1);
  };

  // ------------------------------------------------------------ hold: 누르고 있기
  const [holdP, setHoldP] = useState(0);
  const [holding, setHolding] = useState(false);
  // 시간으로 잰다 (탭이 가려져 rAF가 멈춰도 누른 시간만큼 찬다). 떼면 빠르게 비워진다
  const holdTimer = useRef(0);
  const holdState = useRef({ on: false, p: 0, t: 0, beat: 0 });
  const holdTick = () => {
    const s = holdState.current;
    const now = performance.now();
    const dt = s.t ? now - s.t : 0;
    s.t = now;
    const ms = def.ms ?? 1600;
    s.p = s.on ? Math.min(1, s.p + dt / ms) : Math.max(0, s.p - dt / 350);
    if (s.on && now - s.beat >= HEART_MS) {
      s.beat = now;
      buzz([25, 110, 25]);
    }
    setHoldP(s.p);
    if ((s.on && s.p >= 1) || (!s.on && s.p <= 0)) window.clearInterval(holdTimer.current);
    if (s.on && s.p >= 1) finish();
  };
  const holdRun = () => {
    window.clearInterval(holdTimer.current);
    holdState.current.t = performance.now();
    holdTimer.current = window.setInterval(holdTick, 33);
  };
  const holdStart = () => {
    if (doneRef.current || holdState.current.on) return;
    holdState.current.on = true;
    holdState.current.beat = 0;
    setHolding(true);
    holdRun();
  };
  const holdEnd = () => {
    if (!holdState.current.on) return;
    holdTick();
    holdState.current.on = false;
    setHolding(false);
    if (!doneRef.current) holdRun();
  };
  useEffect(() => () => window.clearInterval(holdTimer.current), []);

  // ------------------------------------------------------------ swipe: 밀어서 받기
  const trackRef = useRef<HTMLDivElement>(null);
  const [swipeX, setSwipeXState] = useState(0);
  const swipeRef = useRef(0);
  const setSwipeX = (x: number) => {
    swipeRef.current = x;
    setSwipeXState(x);
  };
  const [dragging, setDragging] = useState(false);
  const [nudge, setNudge] = useState(0);
  const drag = useRef<{ x0: number; moved: number } | null>(null);
  const swipeAt = (clientX: number) => {
    const t = trackRef.current;
    if (!t) return 0;
    const r = t.getBoundingClientRect();
    const knob = r.height;
    return Math.max(0, Math.min(1, (clientX - r.left - knob / 2) / Math.max(1, r.width - knob)));
  };
  const swipeDown = (e: TargetedPointerEvent<HTMLDivElement>) => {
    if (doneRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x0: e.clientX, moved: 0 };
    setDragging(true);
  };
  const swipeMove = (e: TargetedPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    d.moved = Math.max(d.moved, Math.abs(e.clientX - d.x0));
    // 손잡이를 잡은 자리에서부터 따라온다 (처음 누른 곳으로 튀지 않게)
    if (d.moved > 4) setSwipeX(swipeAt(e.clientX));
  };
  const swipeUp = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    setDragging(false);
    if (d.moved <= 4) {
      setSwipeX(0);
      setNudge((n) => n + 1);
      return;
    }
    if (swipeRef.current >= SWIPE_DONE) {
      setSwipeX(1);
      finish();
    } else setSwipeX(0);
  };

  // ------------------------------------------------------------ 키보드·자동 넘기기
  useEffect(() => {
    keyRef.current = (k) => {
      if (doneRef.current) return;
      if (k === "auto") {
        if (def.kind === "swipe") setSwipeX(1);
        if (def.kind === "rub") setRubP(1);
        if (def.kind === "hold") setHoldP(1);
        return finish();
      }
      if (def.kind === "hold") return k === "down" ? holdStart() : holdEnd();
      if (k !== "down") return;
      if (def.kind === "rub") return rubKey();
      if (def.kind === "swipe") setSwipeX(1);
      finish();
    };
    return () => {
      keyRef.current = null;
    };
  });
  // 스페이스·엔터를 떼면 누르고 있기를 멈춘다 (누르는 것은 Play의 키 처리가 넘겨 준다)
  useEffect(() => {
    if (def.kind !== "hold") return;
    const up = (e: KeyboardEvent) => {
      if (e.key === " " || e.key === "Enter") holdEnd();
    };
    const blur = () => holdEnd();
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);

  const cls = `act act-${def.kind}${done ? " done" : ""}`;
  const keyHint = (
    <span className="act-key" aria-hidden="true">
      {def.kind === "hold" ? "스페이스 누르고 있기" : def.kind === "rub" ? "스페이스 ×3" : "스페이스"}
    </span>
  );

  if (def.kind === "tap")
    return (
      <div className={cls}>
        <button type="button" className="act-target" onClick={finish} aria-label={def.label}>
          <span className="act-ring" aria-hidden="true" />
          <span className="act-ring late" aria-hidden="true" />
          <span className="act-dot" aria-hidden="true" />
        </button>
        <p className="act-label" role="status">
          {def.label}
          {keyHint}
        </p>
      </div>
    );

  if (def.kind === "rub")
    return (
      <div className={cls} style={{ "--p": rubP }}>
        <div className="act-glass">
          <canvas
            ref={fogRef}
            className="act-fog"
            role="img"
            aria-label={def.label}
            onPointerDown={rubDown}
            onPointerMove={rubMove}
            onPointerUp={rubUp}
            onPointerCancel={rubUp}
          />
          {rubP === 0 && <span className="act-swipe-hint" aria-hidden="true" />}
        </div>
        <p className="act-label" role="status">
          {def.label}
          {keyHint}
        </p>
        <span className="act-meter" aria-hidden="true">
          <span />
        </span>
      </div>
    );

  if (def.kind === "hold")
    return (
      <div className={`${cls}${holding ? " holding" : ""}`} style={{ "--p": holdP }}>
        <button
          type="button"
          className="act-hold-btn"
          aria-label={def.label}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            holdStart();
          }}
          onPointerUp={holdEnd}
          onPointerCancel={holdEnd}
          onContextMenu={(e) => e.preventDefault()}
        >
          <span className="act-heart" aria-hidden="true">
            ♥
          </span>
        </button>
        <p className="act-label" role="status">
          {holdP > 0 && holdP < 1 && !holding ? "조금 더…" : def.label}
          {keyHint}
        </p>
      </div>
    );

  if (def.kind === "swipe")
    return (
      <div className={cls}>
        <div className="act-call">
          <span className="act-call-who">{def.who ?? ""}</span>
          <span className="act-call-sub">{done ? "통화 연결됨" : "수신 전화"}</span>
        </div>
        <div
          ref={trackRef}
          className={`act-track${dragging ? " dragging" : ""}`}
          role="button"
          aria-label={def.label}
          onPointerDown={swipeDown}
          onPointerMove={swipeMove}
          onPointerUp={swipeUp}
          onPointerCancel={swipeUp}
          style={{ "--x": swipeX }}
        >
          <span className="act-track-text" aria-hidden="true">
            {def.label} ›››
          </span>
          <span key={nudge} className={`act-knob${nudge ? " nudge" : ""}`} aria-hidden="true">
            ☎
          </span>
        </div>
        <p className="act-label" role="status">
          {keyHint}
        </p>
      </div>
    );

  // reply
  return (
    <div className={cls}>
      <button type="button" className="act-compose" onClick={finish} aria-label={`${def.label}: ${reply ?? ""}`}>
        <span className="act-input">{reply}</span>
        <span className="act-send" aria-hidden="true">
          전송
        </span>
      </button>
      <p className="act-label" role="status">
        {def.label}
        {keyHint}
      </p>
    </div>
  );
}
