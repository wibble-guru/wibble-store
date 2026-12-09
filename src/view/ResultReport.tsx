import { useEffect, useRef } from "preact/hooks";
import type { GameState, PersonalityType } from "../game/engine";
import { resultReports } from "../game/result-reports";
import { NODES } from "../game/script";
import "./result-report.css";

type Props = {
  type: PersonalityType;
  picks: GameState["picks"];
  embedded: boolean;
  sent: boolean;
  onContinue: () => void;
};

export function ResultReport({ type, picks, embedded, sent, onContinue }: Props) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus({ preventScroll: true }), []);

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

  return (
    <section className="store-report" aria-labelledby="store-result-title" tabIndex={0}>
      <header className="store-report-head">
        <p>심야 편의점에서 당신은 어떻게 판단했나요?</p>
        <p>낯선 일이 이어진 밤, 무엇을 먼저 확인하고 어떻게 움직였는지 살펴봅니다.</p>
      </header>

      <article className="store-report-card">
        <h1 id="store-result-title" ref={title} tabIndex={-1}>{type.name}</h1>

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

      {sent ? (
        <p className="store-report-note" role="status">결과 카드로 이동하는 중…</p>
      ) : (
        <button className="store-report-next" type="button" onClick={onContinue}>
          {embedded ? "결과 카드로 이동" : "다시 하기"}
        </button>
      )}
    </section>
  );
}
