import { useEffect, useRef, useState } from "preact/hooks";
import "./title-screen.css";

type Props = {
  /** 한 판에 하는 선택 수 */
  questions: number;
  /** 예상 소요 시간(분) */
  minutes: number;
  onStart: () => void;
};

/** 출근 카드를 찍고(도장 02:00) 실제로 시작하기까지의 시간 */
const PUNCH_MS = 950;

const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/**
 * 시작 화면: 깜빡이는 간판 + 빗줄기 + 출근 카드.
 * 할 일은 하나, 출근 카드를 누르면 카드가 기계에 찍히고 02:00이 찍힌 뒤 근무가 시작된다.
 * (스페이스·엔터는 App의 게임 키가 바로 시작한다)
 */
export function TitleScreen({ questions, minutes, onStart }: Props) {
  const [punched, setPunched] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const punch = () => {
    if (punched) return;
    if (reducedMotion()) {
      onStart();
      return;
    }
    setPunched(true);
    navigator.vibrate?.(25);
    timer.current = window.setTimeout(onStart, PUNCH_MS);
  };

  return (
    <div className={`ts${punched ? " is-punched" : ""}`}>
      <div className="ts-rain" aria-hidden="true" />
      <div className="ts-scan" aria-hidden="true" />

      <section className="ts-body" aria-labelledby="ts-title">
        <p className="ts-eyebrow">WIBBLE NIGHT SHIFT</p>

        <div className="ts-sign">
          <span className="ts-24h" aria-hidden="true">24H</span>
          <h1 id="ts-title" className="ts-neon">
            심야 <span className="ts-flicker">편</span>의점
          </h1>
          <p className="ts-sub">마지막 손님</p>
        </div>

        <p className="ts-hook">
          새벽 2시, 혼자 남은 편의점.
          <br />
          이상한 일이 생기면 당신은 무엇부터 할까?
        </p>

        {/* 출근 카드: 화면의 유일한 행동. 누르면 카드가 찍히고 근무가 시작된다 */}
        <button className="ts-card" type="button" data-native-keys onClick={punch} disabled={punched} aria-label="출근 카드 찍고 근무 시작">
          <span className="ts-card-head">
            <span>출근 카드</span>
            <span className="ts-card-no">No. 0200</span>
          </span>
          <span className="ts-card-rows" aria-hidden="true">
            <span className="ts-card-row">
              <span>근무</span>
              <span>야간 · 혼자</span>
            </span>
            <span className="ts-card-row">
              <span>출근</span>
              <span className="ts-card-slot">
                <span className="ts-card-stamp">02:00</span>
              </span>
            </span>
            <span className="ts-card-row">
              <span>퇴근</span>
              <span>06:00 예정</span>
            </span>
          </span>
          <span className="ts-card-meta" aria-hidden="true">
            선택 {questions}번 · 약 {minutes}분
          </span>
          <span className="ts-card-cta" aria-hidden="true">
            {punched ? "출근 완료" : "▶ 눌러서 출근하기"}
          </span>
        </button>
        <p className="ts-sr">선택 {questions}번, 약 {minutes}분이 걸려요.</p>

        <p className="ts-sound">
          <span className="ts-sound-icon" aria-hidden="true" />
          이어폰을 끼고 소리를 켜면 더 무서워요
        </p>
        <p className="ts-foot">선택으로 알아보는 나의 위기 대처 유형 · 16가지</p>
      </section>
    </div>
  );
}
