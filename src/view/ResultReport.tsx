import { useEffect, useRef, useState } from "preact/hooks";
import { TRAITS, rankTraits, type GameState, type PersonalityType, type Trait } from "../game/engine";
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

/** 네 성향 축의 이름 (기획서 7절: 원칙 P · 탐색 T · 행동 A · 소통 S) */
const TRAIT_LABEL: Record<Trait, string> = { P: "원칙", T: "탐색", A: "행동", S: "소통" };

/** 영수증 한 줄이 찍히는 간격과, 다 찍힌 뒤 판정 도장까지 기다리는 시간 */
const PRINT_STEP_MS = 190;
const PRINT_HEAD_MS = 900;
const PRINT_TAIL_MS = 1000;

/** 가상의 가게 정보 (실제 편의점 브랜드를 흉내 내지 않는다. 지점명은 일부러 지워져 있다) */
const STORE_NAME = "심야 편의점";
const STORE_BRANCH = "○○점";
const pad2 = (n: number) => String(n).padStart(2, "0");

/** 유형 번호로 늘 같은 모양이 나오는 장식용 바코드 (읽히는 코드가 아니다) */
function Barcode({ code, className }: { code: string; className?: string }) {
  let seed = [...code].reduce((a, c) => (Math.imul(a, 31) + c.charCodeAt(0)) >>> 0, 2166136261);
  const bars = [
    [0, 1],
    [2, 1],
  ];
  let x = 4;
  while (x < 88) {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    const w = 1 + ((seed >>> 16) % 3);
    bars.push([x, w]);
    x += w + 1 + ((seed >>> 22) % 2);
  }
  bars.push([x, 1], [x + 2, 1]);
  return (
    <svg className={className} viewBox={`0 0 ${x + 3} 10`} preserveAspectRatio="none" aria-hidden="true">
      {bars.map(([bx, w]) => (
        <rect key={bx} x={bx} width={w} height="10" />
      ))}
    </svg>
  );
}

const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

export function ResultReport({ type, picks, embedded, sent, onContinue }: Props) {
  const title = useRef<HTMLHeadingElement>(null);

  const share = SHARE[type.id];
  const nameOf = (id: PersonalityType["id"]) => Object.values(TYPES).find((t) => t.id === id)?.name ?? "";
  const report = resultReports[type.id];

  // 그날 밤의 선택: 점수가 붙은(주요) 선택만, 장면 시각·제목과 함께
  const choices = picks.flatMap(({ node, key, main, sub }) => {
    const scene = NODES[node];
    const choice = main && scene.question?.choices.find((option) => option.key === key);
    return choice ? [{ node, time: scene.time ?? "", title: scene.title ?? "", text: choice.label, main, sub }] : [];
  });

  // 성향 축 점수: 선택마다 주요 +2 · 보조 +1 (engine.applyChoice와 같은 계산)
  const scores = { P: 0, T: 0, A: 0, S: 0 } as Record<Trait, number>;
  for (const p of picks) {
    if (p.main) scores[p.main] += 2;
    if (p.sub) scores[p.sub] += 1;
  }
  const [first, second] = rankTraits(scores, picks);
  const top = Math.max(1, ...TRAITS.map((t) => scores[t]));

  // 결과 공개 연출: 근무 일지 영수증이 한 줄씩 찍힌 뒤 결과를 펼친다 (동작 줄이기 설정이면 바로, 누르면 건너뜀)
  const [revealed, setRevealed] = useState(reducedMotion);
  useEffect(() => {
    if (revealed) return;
    const t = window.setTimeout(() => setRevealed(true), PRINT_HEAD_MS + choices.length * PRINT_STEP_MS + PRINT_TAIL_MS);
    return () => window.clearTimeout(t);
  }, []);
  useEffect(() => {
    if (revealed) title.current?.focus({ preventScroll: true });
  }, [revealed]);

  const tabs = [
    {
      id: "summary",
      label: "요약",
      body: (
        <>
          <p className="store-report-big">{report.summary}</p>
          {report.overview.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          <p>{report.introduction}</p>
        </>
      ),
    },
    { id: "daily", label: "사고방식", body: report.daily.map((paragraph) => <p key={paragraph}>{paragraph}</p>) },
    { id: "rel", label: "관계", body: report.relationships.map((paragraph) => <p key={paragraph}>{paragraph}</p>) },
    { id: "team", label: "협업", body: report.teamwork.map((paragraph) => <p key={paragraph}>{paragraph}</p>) },
    {
      id: "strength",
      label: "강점·유의",
      body: (
        <>
          <h3>이런 점이 강점이에요</h3>
          <ul className="store-report-strengths">
            {report.strengths.map(({ label, text }) => (
              <li key={label}>
                <strong>{label}</strong>
                <span>{text}</span>
              </li>
            ))}
          </ul>
          <h3>이런 상황에서는 유의하세요</h3>
          {report.cautions.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
        </>
      ),
    },
    {
      id: "stress",
      label: "지칠 때",
      body: (
        <>
          {report.stress.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          <p className="store-report-advice">{report.advice}</p>
        </>
      ),
    },
  ];
  const [tab, setTab] = useState(0);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const pickTab = (i: number, focus = false) => {
    const next = (i + tabs.length) % tabs.length;
    setTab(next);
    const el = tabRefs.current[next];
    el?.scrollIntoView({ block: "nearest", inline: "center", behavior: reducedMotion() ? "auto" : "smooth" });
    if (focus) el?.focus();
  };
  const onTabKey = (e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    pickTab(tab + step, true);
  };

  const no = pad2(type.no);
  const barcodeDigits = `8 80${no}24 0${no}6 ${(type.no * 7) % 10}`;

  if (!revealed) {
    return (
      <section className="store-reveal" role="status" onClick={() => setRevealed(true)}>
        <p className="store-reveal-time">06:00</p>
        <p className="store-reveal-end">근무 종료</p>
        <div className="store-receipt" aria-label="근무 일지를 정리하는 중">
          <p className="store-receipt-head">
            <strong>{STORE_NAME} {STORE_BRANCH}</strong>
            <span>근무 일지 출력</span>
          </p>
          <p className="store-receipt-row">
            <span>02:00</span>
            <span>출근</span>
          </p>
          {choices.map(({ node, time, title: sceneTitle, main }, i) => (
            <p key={node} className="store-receipt-row" style={{ animationDelay: `${PRINT_HEAD_MS + i * PRINT_STEP_MS}ms` }}>
              <span>{time}</span>
              <span>{sceneTitle}</span>
              <span>{TRAIT_LABEL[main!]}</span>
            </p>
          ))}
          <p className="store-receipt-total" style={{ animationDelay: `${PRINT_HEAD_MS + choices.length * PRINT_STEP_MS}ms` }}>
            판정 중…
          </p>
        </div>
        <p className="store-reveal-skip">화면을 누르면 바로 볼 수 있어요</p>
      </section>
    );
  }

  return (
    <section className="store-report" aria-labelledby="store-result-title" tabIndex={0}>
      {/* 결과 카드: 진열대 가격표처럼. 공유 카드와 같은 내용을 한 장에 (스크린샷 한 번으로 공유되도록) */}
      <header className="store-result-card">
        <p className="store-result-strip">
          <span className="store-result-brand">
            <i aria-hidden="true" />
            {STORE_NAME} · 근무자 판정서
          </span>
          <span>No.{no}</span>
        </p>

        <div className="store-result-name">
          <p className="store-result-emoji" aria-hidden="true">
            {share.emoji}
          </p>
          <div className="store-result-label">
            <p className="store-result-intro">{SHARE_INTRO}</p>
            <h1 id="store-result-title" ref={title} tabIndex={-1}>
              {type.name}
            </h1>
            <p className="store-result-combo">
              {type.combo} · {type.desc}
            </p>
          </div>
          <span className="store-result-stamp" aria-hidden="true">
            판정
          </span>
        </div>

        <p className="store-result-hook">
          <span className="store-result-hook-tag" aria-hidden="true">
            오늘의
            <br />
            한마디
          </span>
          <span>“{share.hook}”</span>
        </p>

        <div className="store-result-facts">
          <p className="store-facts-head">
            <strong>성향정보</strong>
            <span>1회 근무 · 선택 {choices.length}회 기준</span>
          </p>
          <ul className="store-result-axes" aria-label="성향 점수">
            {TRAITS.map((t, i) => (
              <li key={t} className={t === first ? "is-main" : t === second ? "is-sub" : undefined}>
                <span className="store-axis-label">{TRAIT_LABEL[t]}</span>
                <span className="store-axis-track">
                  <span className="store-axis-fill" style={{ width: `${(scores[t] / top) * 100}%`, animationDelay: `${0.5 + i * 0.12}s` }} />
                </span>
                <span className="store-axis-score">{scores[t]}점</span>
              </li>
            ))}
          </ul>
        </div>

        <ul className="store-result-tags" aria-label="해시태그">
          {share.hashtags.map((tag) => (
            <li key={tag}>#{tag}</li>
          ))}
        </ul>

        <div className="store-result-match">
          <p className="is-good">
            <span className="store-match-badge" aria-hidden="true">1+1</span>
            <span>같이 근무하면 든든한</span>
            <strong>
              {SHARE[share.good].emoji} {nameOf(share.good)}
            </strong>
          </p>
          <p className="is-bad">
            <span className="store-match-badge" aria-hidden="true">진열 금지</span>
            <span>같은 조는 피하고 싶은</span>
            <strong>
              {SHARE[share.bad].emoji} {nameOf(share.bad)}
            </strong>
          </p>
        </div>

        <div className="store-result-code" aria-hidden="true">
          <Barcode className="store-barcode" code={type.id} />
          <span>{barcodeDigits}</span>
        </div>
      </header>

      {/* 그날 밤의 기록: 고른 선택을 POS 영수증 품목처럼 시각 순서대로 */}
      {choices.length > 0 && (
        <section className="store-night" aria-labelledby="store-night-title">
          <div className="store-night-paper">
            <div className="store-night-head">
              <p className="store-night-store">
                {STORE_NAME} {STORE_BRANCH}
              </p>
              <p>사업자 000-24-0{no}00 · 24시간 영업</p>
              <h2 id="store-night-title">그날 밤의 기록</h2>
              <p className="store-night-meta">
                <span>근무자: 당신</span>
                <span>02:00~06:00</span>
              </p>
              <p className="store-night-meta">
                <span>방문 손님</span>
                <span>
                  <s>2</s> 3명
                </span>
              </p>
            </div>

            <ol className="store-night-line">
              <li className="store-night-cap">
                <time>02:00</time>
                <p>출근</p>
              </li>
              {choices.map(({ node, time, title: sceneTitle, text, main, sub }, i) => (
                <li key={node} style={{ animationDelay: `${0.15 + i * 0.08}s` }}>
                  <time>{time}</time>
                  <div>
                    <p className="store-night-scene">
                      <span>{sceneTitle}</span>
                      <span className={`store-night-trait trait-${main}`}>{TRAIT_LABEL[main!]}</span>
                    </p>
                    <p className="store-night-pick">{text}</p>
                    <p className="store-night-points" aria-hidden="true">
                      {TRAIT_LABEL[main!]} +2{sub ? ` · ${TRAIT_LABEL[sub]} +1` : ""}
                    </p>
                  </div>
                </li>
              ))}
              <li className="store-night-cap">
                <time>06:00</time>
                <p>퇴근 · {report.quote}</p>
              </li>
            </ol>

            <dl className="store-night-sum" aria-hidden="true">
              {TRAITS.map((t) => (
                <div key={t} className={t === first || t === second ? "is-top" : undefined}>
                  <dt>{TRAIT_LABEL[t]} 적립</dt>
                  <dd>{scores[t]}P</dd>
                </div>
              ))}
            </dl>
            <p className="store-night-total">
              <span>오늘의 판정</span>
              <strong>{type.name}</strong>
            </p>
            <p className="store-night-misprint">
              <span>05:5▒ 마지막 손님 결제</span>
              <span>확인 불가</span>
            </p>
            <div className="store-night-foot">
              <Barcode className="store-barcode" code={`${type.id}-night`} />
              <span aria-hidden="true">교환·환불 불가 · 영수증을 버리지 마세요</span>
              <p className="store-night-pen">한 명 더 있었음</p>
            </div>
          </div>
        </section>
      )}

      {/* 분석: 길게 늘어놓지 않고 탭(진열대 칸 이름표)으로 나눈다 */}
      <section className="store-analysis" aria-label="근무 기록 분석">
        <div className="store-tabs" role="tablist" aria-label="분석 항목" onKeyDown={onTabKey}>
          {tabs.map(({ id, label }, i) => (
            <button
              key={id}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              id={`store-tab-${id}`}
              type="button"
              role="tab"
              aria-selected={tab === i}
              aria-controls={`store-panel-${id}`}
              tabIndex={tab === i ? 0 : -1}
              onClick={() => pickTab(i)}
            >
              <span className="store-tab-code" aria-hidden="true">
                A{i + 1}
              </span>
              {label}
            </button>
          ))}
        </div>
        <div
          key={tabs[tab].id}
          className="store-report-card"
          id={`store-panel-${tabs[tab].id}`}
          role="tabpanel"
          aria-labelledby={`store-tab-${tabs[tab].id}`}
        >
          {tabs[tab].body}
          <div className="store-report-pager">
            {tab < tabs.length - 1 ? (
              <button type="button" onClick={() => pickTab(tab + 1)}>
                다음 · {tabs[tab + 1].label} ▶
              </button>
            ) : (
              <button type="button" onClick={() => pickTab(0)}>
                ◀ 처음으로
              </button>
            )}
          </div>
        </div>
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
