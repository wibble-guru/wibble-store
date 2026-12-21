import { TRAITS, type PersonalityType, type Trait } from "../game/engine";
import { SHARE } from "../game/share";

export async function shiftCard(
  type: PersonalityType,
  scores: Record<Trait, number>,
  labels: Record<Trait, string>,
  good: string,
  bad: string,
) {
  await document.fonts.ready;
  const c = canvasCard(675);
  const ink = "#1d2723",
    brand = "#365f54",
    paper = "#f1f1e8",
    red = "#9b2e28";
  const share = SHARE[type.id];
  function box(x: number, y: number, w: number, h: number, color: string) {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  }
  function label(text: string, x: number, y: number, size: number, width: number, color = ink, weight = 750) {
    c.font = weight + " " + size + "px system-ui,sans-serif";
    c.fillStyle = color;
    c.fillText(text, x, y, width);
  }
  box(0, 0, 540, 675, "#101a17");
  box(26, 26, 488, 623, paper);
  box(26, 26, 488, 50, brand);
  label("심야 편의점   /   근무자 판정서", 46, 59, 18, 315, paper);
  label("No. " + String(type.no).padStart(2, "0"), 418, 59, 17, 84, paper);
  label(share.emoji, 46, 155, 52, 70);
  label(type.combo + "   ·   " + type.desc, 128, 120, 16, 355, brand);
  label(type.name, 126, 164, 36, 360);
  label(share.hook, 50, 209, 20, 436);
  box(50, 231, 440, 3, ink);
  const max = Math.max(1, ...Object.values(scores));
  TRAITS.forEach((key, i) => {
    const y = 274 + i * 37;
    label(labels[key], 50, y, 17, 62);
    box(116, y - 14, 300, 12, "#d1d6cd");
    box(116, y - 14, (300 * scores[key]) / max, 12, scores[key] === max ? brand : "#8ba49a");
    label(scores[key] + "점", 438, y, 17, 56);
  });
  label(share.hashtags.map((t) => "#" + t).join("   "), 50, 432, 17, 440, brand);
  box(50, 458, 440, 1, "#b0b5ae");
  label("같이 근무하면 든든한", 50, 494, 15, 200, brand);
  label("같은 조는 피하고 싶은", 280, 494, 15, 200, red);
  label(good, 50, 529, 20, 207);
  label(bad, 280, 529, 20, 207);
  // 장식용 바코드의 줄무늬는 판정 번호에 따라 달라진다.
  for (let x = 50; x < 300;) {
    const w = 1 + ((x * 7 + type.no) % 5);
    box(x, 572, w, 43, ink);
    x += w + 2 + (x % 3);
  }
  label("02:00 — 06:00", 346, 588, 16, 142);
  label("wibble.guru", 346, 614, 16, 142, brand);
  return c.canvas.toDataURL("image/png");
}
function canvasCard(height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = height * 2;
  const c = canvas.getContext("2d");
  if (!c) throw new Error("카드를 그릴 수 없어요.");
  c.scale(2, 2);
  return c;
}
