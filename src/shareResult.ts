type Device = {
  share?: (data: ShareData) => Promise<void>;
  clipboard?: Pick<Clipboard, "writeText">;
};
type Outcome = { kind: "SHARE" | "COPY"; refCode?: string; notice: string } | { kind: null; notice: string };

const testLink = "https://www.wibble.guru/t/midnight-store";

// 공유가 완료된 경우에만 링크와 동일한 유입 코드를 집계에 사용한다.
export async function shareResult(text: string, mode: "result" | "link", device: Device = navigator): Promise<Outcome> {
  const refCode = globalThis.crypto?.randomUUID?.();
  const url = refCode ? testLink + "?via=" + refCode : testLink;
  const payload = (link: string) => (mode === "link" ? link : text + "\n" + link);
  const manual = { kind: null, notice: "아래 내용을 직접 복사해 주세요.\n" + payload(testLink) };
  try {
    if (mode === "result" && device.share) {
      await device.share({ text, url });
      return { kind: "SHARE", refCode, notice: "근무 결과를 공유했어요." };
    }
    if (!device.clipboard) return manual;
    await device.clipboard.writeText(payload(url));
    return {
      kind: "COPY",
      refCode,
      notice: mode === "link" ? "테스트 링크를 복사했어요." : "결과와 테스트 링크를 복사했어요.",
    };
  } catch (error) {
    if ((error as Error | null)?.name === "AbortError") return { kind: null, notice: "" };
    return manual;
  }
}
