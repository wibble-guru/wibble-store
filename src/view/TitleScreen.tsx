import { useEffect, useRef, useState } from "preact/hooks";
import "./title-screen.css";

type Props = {
  /** 한 판에 하는 선택 수 */
  questions: number;
  /** 예상 소요 시간(분) */
  minutes: number;
  onStart: () => void;
};

/** 메뉴를 고르고 화면이 어두워질 때까지 (title-screen.css의 ts-off와 같게) */
const CUT_MS = 220;

/** 녹화 화면 시계는 새벽 1시 59분 52초에서 출발해 곧 02:00을 넘긴다 */
const CLOCK_START = 1 * 3600 + 59 * 60 + 52;

const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

const pad = (n: number) => String(n).padStart(2, "0");

function clock(sec: number) {
  const h = Math.floor(sec / 3600) % 24;
  const m = Math.floor(sec / 60) % 60;
  const s = sec % 60;
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

/**
 * 시작 화면: 매장 CCTV 녹화 화면 위에 제목과 메뉴 한 줄.
 * 야간 근무 공포 게임·아날로그 호러의 관례(화면 구석의 REC·카메라 번호·시각, 왼쪽 아래의 작은 글자 메뉴)를 따른다.
 * 할 일은 하나, "근무 시작"을 고르면 화면이 짧게 어두워지고 근무가 시작된다.
 * (스페이스·엔터는 App의 게임 키가 바로 시작한다)
 */
export function TitleScreen({ questions, minutes, onStart }: Props) {
  const [cut, setCut] = useState(false);
  const [sec, setSec] = useState(CLOCK_START);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const id = window.setInterval(() => setSec((s) => s + 1), 1000);
    return () => {
      window.clearInterval(id);
      window.clearTimeout(timer.current);
    };
  }, []);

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

      {/* 녹화기 화면 표시(OSD): 위 왼쪽 REC·카메라, 위 오른쪽 날짜·시각 */}
      <div className="ts-osd" aria-hidden="true">
        <span className="ts-rec">
          <i className="ts-rec-dot" />
          REC
        </span>
        <span className="ts-cam">CAM 01 카운터</span>
        <span className="ts-time">
          12-11 <b>{clock(sec)}</b>
        </span>
      </div>

      <section className="ts-body" aria-labelledby="ts-title">
        <h1 id="ts-title" className="ts-title">
          심야 편의점
        </h1>
        <p className="ts-sub">마지막 손님</p>

        <p className="ts-hook">새벽 2시. 오늘 밤은 혼자다.</p>

        <nav className="ts-menu" aria-label="시작 메뉴">
          <button className="ts-start" type="button" data-native-keys onClick={start} disabled={cut}>
            <span className="ts-cursor" aria-hidden="true">
              ▶
            </span>
            근무 시작
          </button>
        </nav>

        <p className="ts-info">
          선택 {questions}번 · 약 {minutes}분 · 16가지 유형
          <br />
          소리를 켜고 하세요
        </p>
      </section>
    </div>
  );
}
