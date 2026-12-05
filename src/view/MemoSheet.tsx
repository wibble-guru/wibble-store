import { useEffect } from "preact/hooks";
import { RULES } from "../game/rules";
import { playSfx } from "../sfx";

/**
 * 야간 근무 수칙 용지 (src/game/rules.ts). 계산대 위에서 집어 든 A4 한 장처럼 종이로 그린다.
 * INTRO의 memo 큐로 열리거나, 매장 화면 계산대의 근무 일지(projection.ts MEMO)를 눌러 연다. 닫기·Esc로 닫는다.
 * 열릴 때 종이 소리(paper)를 낸다. closing = 닫히는 페이드아웃 중 (App.tsx MEMO_CLOSE_MS)
 */
export function MemoSheet({ closing, onClose }: { closing: boolean; onClose: () => void }) {
  useEffect(() => {
    void playSfx("paper");
  }, []);

  return (
    <div className={`memo${closing ? " closing" : ""}`} role="dialog" aria-label={RULES.title}>
      <article className="memo-paper">
        <h2>[{RULES.title}]</h2>
        <ol>
          {RULES.items.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ol>
        <p className="memo-note">{RULES.note}</p>
        <p className="memo-pen">{RULES.pen}</p>
        <p className="memo-pen small">{RULES.penSmall}</p>
      </article>
      <button className="memo-close" onClick={onClose} disabled={closing} data-native-keys aria-label="근무 수칙 닫기">
        닫기
      </button>
    </div>
  );
}
