import { useEffect, useRef, useState } from "preact/hooks";
import { FRAMES } from "./PhoneScreen";
import { buzz } from "../haptics";

/**
 * 전화 수신 화면 (ring 큐): 주인공 휴대폰(아이폰 6) 화면에 걸려 온 전화를 띄운다.
 * 플레이어가 아래 손잡이를 오른쪽 끝까지 밀거나, 손잡이를 누르거나, 스페이스·엔터를 누르면 받는다 (onAnswer).
 * 받을 때까지 RING_MS 간격으로 진동한다.
 */

/** 진동 한 번(울림·쉼 번갈아)과 다음 울림까지의 간격 */
const RING_PATTERN = [400, 200, 400];
const RING_MS = 2200;
/** 손잡이를 트랙 길이의 이만큼 넘게 밀면 받는다 */
const ANSWER_AT = 0.8;

export function IncomingCall({ caller, sub, onAnswer }: { caller: string; sub: string; onAnswer: () => void }) {
  const frame = FRAMES.iphone6;
  const [w, h] = frame.size;
  const [left, top, width, height] = frame.rect;
  const [answered, setAnswered] = useState(false);
  // 손잡이 위치 0~1 (트랙 안). 끌고 있지 않으면 0으로 돌아간다
  const [pos, setPos] = useState(0);
  const drag = useRef<{ x: number; id: number; moved: boolean } | null>(null);
  const track = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (answered) return;
    buzz(RING_PATTERN);
    const t = window.setInterval(() => buzz(RING_PATTERN), RING_MS);
    return () => {
      window.clearInterval(t);
      buzz(0);
    };
  }, [answered]);

  function answer() {
    if (answered) return;
    setAnswered(true);
    setPos(1);
    buzz(15);
    // 손잡이가 끝까지 가는 짧은 순간을 보여 주고 넘긴다
    window.setTimeout(onAnswer, 180);
  }

  // 키보드: 스페이스·엔터로 받는다 (App의 useGameKeys가 이 화면에선 대사를 넘기지 않는다)
  const answerRef = useRef(answer);
  answerRef.current = answer;
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (e.repeat || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key !== " " && e.key !== "Enter") return;
      e.preventDefault();
      answerRef.current();
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  const range = () => {
    const el = track.current;
    if (!el) return 1;
    const knob = el.querySelector<HTMLElement>(".call-knob");
    return Math.max(1, el.clientWidth - (knob?.offsetWidth ?? 0) - 8);
  };

  function onDown(e: PointerEvent) {
    if (answered) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, id: e.pointerId, moved: false };
  }
  function onMove(e: PointerEvent) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    if (Math.abs(dx) > 4) d.moved = true;
    setPos(Math.min(1, Math.max(0, dx / range())));
  }
  function onUp(e: PointerEvent) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    // 끝까지 밀었거나, 끌지 않고 손잡이를 그냥 눌렀으면 받는다
    if (pos >= ANSWER_AT || !d.moved) answer();
    else setPos(0);
  }

  return (
    <div className="phone call" style={{ "--frame-w": w, "--frame-h": h }}>
      <div
        className="phone-screen call-screen"
        style={{ left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%`, borderRadius: frame.radius }}
      >
        <div className="call-top">
          <p className="call-name">{caller}</p>
          <p className="call-sub">{sub}</p>
        </div>
        <div className="call-actions" aria-hidden="true">
          <span>
            <i className="call-ic remind" />
            나중에 알림
          </span>
          <span>
            <i className="call-ic msg" />
            메시지
          </span>
        </div>
        <div ref={track} className={`call-track${answered ? " done" : ""}`}>
          <button
            type="button"
            className="call-knob"
            data-native-keys
            aria-label={`${caller} 전화 받기`}
            style={{ "--pos": pos, transition: drag.current ? "none" : undefined }}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onKeyDown={(e) => {
              if (e.key === " " || e.key === "Enter") {
                e.preventDefault();
                answer();
              }
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.46.57 3.58a1 1 0 0 1-.25 1z" />
            </svg>
          </button>
          <span className="call-hint" style={{ opacity: Math.max(0, 1 - pos * 2) }}>
            밀어서 응답하기
          </span>
        </div>
      </div>
      <img className="phone-frame" src={frame.src} alt="" draggable={false} />
    </div>
  );
}
