import { test } from "node:test";
import assert from "node:assert/strict";
import { shareResult } from "../src/shareResult.ts";

const link = "https://www.wibble.guru/t/midnight-store";
const summary = "결과 요약";

test("기기 공유와 링크 복사는 각각 다른 유입 코드를 사용하고 주소에 결과를 넣지 않는다", async () => {
  let sent;
  let copied = "";
  const device = {
    async share(data) {
      sent = data;
    },
    clipboard: {
      async writeText(text) {
        copied = text;
      },
    },
  };
  const shared = await shareResult(summary, "result", device);
  const copy = await shareResult(summary, "link", device);
  assert.equal(shared.kind, "SHARE");
  assert.equal(copy.kind, "COPY");
  assert.ok(shared.refCode && copy.refCode && shared.refCode !== copy.refCode);
  assert.deepEqual(sent, { text: summary, url: link + "?via=" + shared.refCode });
  assert.equal(copied, link + "?via=" + copy.refCode);
});

test("공유 취소는 복사나 성공 처리로 이어지지 않는다", async () => {
  let copied = false;
  const outcome = await shareResult(summary, "result", {
    async share() {
      throw new DOMException("취소", "AbortError");
    },
    clipboard: {
      async writeText() {
        copied = true;
      },
    },
  });
  assert.deepEqual(outcome, { kind: null, notice: "" });
  assert.equal(copied, false);
});

test("기기 공유가 없으면 요약도 복사하고 복사가 거부되면 수동 복사를 안내한다", async () => {
  let copied = "";
  const outcome = await shareResult(summary, "result", {
    clipboard: {
      async writeText(text) {
        copied = text;
      },
    },
  });
  assert.equal(outcome.kind, "COPY");
  assert.equal(copied, summary + "\n" + link + "?via=" + outcome.refCode);
  const blocked = await shareResult(summary, "link", {
    clipboard: {
      async writeText() {
        throw new Error("복사 거부");
      },
    },
  });
  assert.equal(blocked.kind, null);
  assert.ok(blocked.notice.endsWith(link) && !blocked.notice.includes(summary));
});
