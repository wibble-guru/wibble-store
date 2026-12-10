import { useEffect, useRef, useState } from "preact/hooks";
import "./title-screen.css";

type Props = {
  onStart: () => void;
};

/** 메뉴를 고르고 화면이 어두워질 때까지 (title-screen.css의 ts-off와 같게) */
const CUT_MS = 220;

const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/**
 * 시작 화면: 어둡게 깐 매장 위에 제목(로고)과 시작 버튼만 둔다.
 * 할 일은 하나, "근무 시작"을 고르면 화면이 짧게 어두워지고 근무가 시작된다.
 * (스페이스·엔터는 App의 게임 키가 바로 시작한다)
 */
export function TitleScreen({ onStart }: Props) {
  const [cut, setCut] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const start = () => {
    if (cut) return;
    if (reducedMotion()) {
      onStart();
      return;
    }
    setCut(true);
    navigator.vibrate?.(20);
    timer.current = window.setTimeout(onStart, CUT_MS);
  };

  return (
    <div className={`ts${cut ? " is-cut" : ""}`}>
      <div className="ts-noise" aria-hidden="true" />
      <div className="ts-scan" aria-hidden="true" />

      <section className="ts-body" aria-labelledby="ts-title">
        <h1 id="ts-title" className="ts-title">
          심야 편의점
        </h1>

        <nav className="ts-menu" aria-label="시작 메뉴">
          <button className="ts-start" type="button" data-native-keys onClick={start} disabled={cut}>
            <span className="ts-cursor" aria-hidden="true">
              ▶
            </span>
            근무 시작
          </button>
        </nav>
      </section>
    </div>
  );
}
