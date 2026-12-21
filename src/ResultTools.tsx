import { shareResult } from "./shareResult";
import { useRef, useState } from "preact/hooks";
import "./result-tools.css";

type Props = {
  text: string;
  draw: () => Promise<string>;
};

export function ResultTools({ text, draw }: Props) {
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [image, setImage] = useState("");
  const preview = useRef<HTMLDialogElement>(null);

  async function openCard() {
    if (busy) return;
    setBusy(true);
    setNotice("카드를 만들고 있어요.");
    try {
      const png = await draw();
      setImage(png);
      preview.current?.showModal();
      setNotice("");
    } catch {
      setNotice("카드를 만들지 못했어요. 잠시 후 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  async function share(mode: "result" | "link") {
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      const outcome = await shareResult(text, mode);
      if (!preview.current?.isConnected) return;
      if (outcome.kind) {
        const event = outcome.kind === "SHARE" ? "game:share" : "game:copy";
        window.dispatchEvent(new CustomEvent(event, { detail: { refCode: outcome.refCode } }));
      }
      setNotice(outcome.notice);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="result-tools">
      <button type="button" className="save-card" onClick={openCard} disabled={busy} aria-haspopup="dialog">
        카드 저장
      </button>
      <button type="button" className="share-card" onClick={() => share("result")} disabled={busy}>
        공유하기
      </button>
      <button type="button" className="copy-link" onClick={() => share("link")} disabled={busy}>
        링크 복사
      </button>
      <div role="status" className="share-note">
        {notice}
      </div>
      <dialog
        ref={preview}
        className="png-preview"
        aria-label="카드 저장"
        onClose={() => setImage("")}
        onKeyDown={(e) => e.stopPropagation()}
      >
        {image && <img src={image} alt={text} />}
        <div>이미지를 길게 눌러 저장할 수도 있어요.</div>
        <footer>
          <button type="button" onClick={() => preview.current?.close()}>
            닫기
          </button>
          <a href={image} download="심야-편의점.png">
            PNG 저장
          </a>
        </footer>
      </dialog>
    </div>
  );
}
