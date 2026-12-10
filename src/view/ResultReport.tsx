import { useEffect, useRef, useState } from "preact/hooks";
import type { GameState, PersonalityType } from "../game/engine";
import { resultReports } from "../game/result-reports";
import { NODES, TYPES } from "../game/script";
import { SHARE, SHARE_INTRO } from "../game/share";
import "./result-report.css";

type Props = {
  type: PersonalityType;
  picks: GameState["picks"];
  embedded: boolean;
  sent: boolean;
  onContinue: () => void;
};

/** 결과 공개 전 「근무 일지 정리 중」 화면이 떠 있는 시간 */
const REVEAL_MS = 2200;

export function ResultReport({ type, picks, embedded, sent, onContinue }: Props) {
  const title = useRef<HTMLHeadingElement>(null);
  // 결과 공개 연출: 잠깐 근무 일지를 정리하는 화면을 보여 준 뒤 결과를 펼친다 (동작 줄이기 설정이면 바로)
  const [revealed, setRevealed] = useState(() => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
  useEffect(() => {
    if (revealed) return;
    const t = window.setTimeout(() => setRevealed(true), REVEAL_MS);
    return () => window.clearTimeout(t);
  }, []);
  useEffect(() => {
    if (revealed) title.current?.focus({ preventScroll: true });
  }, [revealed]);

  const share = SHARE[type.id];
  const nameOf = (id: PersonalityType["id"]) => Object.values(TYPES).find((t) => t.id === id)?.name ?? "";

  const report = resultReports[type.id];
  const sections = [
    { heading: "당신의 사고방식", paragraphs: report.daily },
    { heading: "사람들과 함께할 때", paragraphs: report.relationships },
    { heading: "함께 일할 때", paragraphs: report.teamwork },
  ];
  const choices = picks.flatMap(({ node, key, main }) => {
    const scene = NODES[node];
    const choice = main && scene.question?.choices.find((option) => option.key === key);
    return choice ? [{ node, title: scene.title, text: choice.label }] : [];
  });

  if (!revealed) {
    return (
      <section className="store-reveal" role="status">
        <p className="store-reveal-time">06:00</p>
        <p>근무 종료</p>
        <p className="store-reveal-log">당신의 근무 일지를 정리하는 중…</p>
      </section>
    );
  }

  return (
    <section className="store-report" aria-labelledby="store-result-title" tabIndex={0}>
      {/* 결과 카드 머리: 공유 카드와 같은 내용 (제목 위 문구 · 이모지 · 유형 · 한 줄 · 해시태그 · 궁합) */}
      <header className="store-result-hero">
        <p className="store-result-intro">{SHARE_INTRO}</p>
        <p className="store-result-emoji" aria-hidden="true">{share.emoji}</p>
        <h1 id="store-result-title" ref={title} tabIndex={-1}>{type.name}</h1>
        <p className="store-result-hook">{share.hook}</p>
        <ul className="store-result-tags" aria-label="해시태그">
          {share.hashtags.map((tag) => <li key={tag}>#{tag}</li>)}
        </ul>
        <div className="store-result-match">
          <p>
            <span>같이 근무하면 든든한</span>
            <strong>{SHARE[share.good].emoji} {nameOf(share.good)}</strong>
          </p>
          <p>
            <span>같은 조는 피하고 싶은</span>
            <strong>{SHARE[share.bad].emoji} {nameOf(share.bad)}</strong>
          </p>
        </div>
      </header>

      <article className="store-report-card">
        <h2 className="store-report-card-title">근무 기록 분석</h2>

        <section className="store-report-summary">
          <h2>한 문장으로</h2>
          <p>{report.summary}</p>
        </section>

        {report.overview.map((paragraph, index) => (
          <p key={paragraph} className={index === 0 ? "store-report-lead" : undefined}>{paragraph}</p>
        ))}
        <p className="store-report-intro">{report.introduction}</p>

        {sections.map(({ heading, paragraphs }) => (
          <section key={heading}>
            <h2>{heading}</h2>
            {paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          </section>
        ))}

        <div className="store-report-pair">
          <section>
            <h2>이런 점이 강점이에요</h2>
            {report.strengths.map(({ label, text }) => (
              <p key={label}><strong>{label}</strong> · {text}</p>
            ))}
          </section>

          <section>
            <h2>이런 상황에서는 유의하세요</h2>
            {report.cautions.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          </section>
        </div>

        <section>
          <h2>부담이 쌓일 때</h2>
          {report.stress.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          <p>{report.advice}</p>
        </section>
      </article>

      <section className="store-report-details">
        <h2>이렇게 분석했어요</h2>
        <p><strong>{type.desc}</strong></p>
        <p className="store-report-note">{report.quote}</p>
        {choices.length > 0 && (
          <ul>
            {choices.map(({ node, title, text }) => (
              <li key={node}>
                {title && <span>{title}</span>}
                <p>{text}</p>
              </li>
            ))}
          </ul>
        )}
        <p className="store-report-note">이번 결과는 게임 속 선택을 바탕으로 한 재미용 해석이에요.</p>
      </section>

      {/* 아래에 붙어 있는 다음 행동: 사이트 안이면 결과 카드(공유)로, 단독 실행이면 다시 하기 */}
      <div className="store-report-cta">
        {sent ? (
          <p className="store-report-note" role="status">결과 카드로 이동하는 중…</p>
        ) : (
          <button className="store-report-next" type="button" onClick={onContinue}>
            {embedded ? "결과 카드 받고 친구에게 공유하기" : "다시 근무하기"}
          </button>
        )}
      </div>
    </section>
  );
}
