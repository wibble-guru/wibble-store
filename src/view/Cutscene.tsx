import { useEffect, useState } from "preact/hooks";
import { CUTS, type CutId, type SfxId } from "../game/media";
import { playSfx } from "../sfx";
import { preloadImage } from "./preloadImage";

/**
 * 컷씬: 매장 화면을 덮는 1인칭 동작 그림. 대사창·시각은 그 위에 그대로 남는다.
 *
 * 그림은 src/assets/cuts/ 에 컷씬 id 이름으로 넣으면 바로 붙는다 (코드 수정 없음).
 * - `<id>.gif` 한 장 (.webp .png .jpg .avif도 됨): 그대로 보여 준다. 움직이는 GIF·WebP면 그 움직임대로
 * - `<id>.1.webp` + `<id>.2.webp` 두 장: 1번을 SWAP_MS 동안 보여 준 뒤 2번으로 FADE_MS 동안 겹쳐 넘어간다.
 *   CUTS의 swapSfx가 있으면 넘어가기 시작할 때 그 효과음을 낸다
 * - 파일이 없으면 빈 화면 두 장으로 같은 넘김을 흉내 낸다 (개발 서버에서는 id·설명이 글자로 뜬다)
 *
 * 화면 비율이 모바일 세로 / PC 16:9로 달라서 그림은 화면을 꽉 채우도록 잘린다(cover).
 * 그림을 만들 때 중요한 동작은 가운데 세로 띠 안에 두면 양쪽에서 다 보인다.
 * 가운데 띠에 다 안 들어가는 컷은 세로 화면용 그림을 따로 둔다: `<id>.tall.webp`, `<id>.1.tall.webp` + `<id>.2.tall.webp`.
 * 게임 영역이 TALL_MEDIA(세로 화면)일 때만 같은 장 번호의 세로용을 쓰고, 세로용이 없는 장·컷은 보통 그림 그대로다.
 * 게임은 iframe(host)을 꽉 채우므로 미디어 쿼리는 기기 화면이 아니라 게임 영역의 비율을 따른다.
 *
 * ※ 기능 확인용. 컷씬 틀(전환 방식·여백·연출)의 최종 디자인은 Figma에서 확정한 뒤 바꾼다.
 */

/** 두 장짜리 컷씬에서 1번을 보여 주는 시간 */
export const SWAP_MS = 1400;
/** 1번 → 2번 겹쳐 넘어가는 시간 (styles.css의 .cut-frame transition과 같게) */
export const FADE_MS = 600;

const files = import.meta.glob<string>("../assets/cuts/*.{gif,webp,png,jpg,jpeg,avif}", {
  eager: true,
  query: "?url",
  import: "default",
});

/** 세로용 그림(.tall)으로 바꾸는 게임 영역 비율 */
const TALL_MEDIA = "(max-aspect-ratio: 3/4)";

/** 컷씬 id → 그림 주소 (1장 또는 2장). TALL은 세로 화면용 (같은 장 번호 자리) */
const ART: Partial<Record<CutId, string[]>> = {};
const TALL: Partial<Record<CutId, string[]>> = {};
for (const [path, url] of Object.entries(files)) {
  const m = /\/([^/]+?)(?:\.([12]))?(\.tall)?\.[a-z0-9]+$/i.exec(path);
  if (!m || !(m[1] in CUTS)) {
    if (import.meta.env.DEV) console.warn(`[컷씬] ${path}: media.ts CUTS에 없는 id라서 쓰지 않습니다`);
    continue;
  }
  const id = m[1] as CutId;
  ((m[3] ? TALL : ART)[id] ??= [])[m[2] ? Number(m[2]) - 1 : 0] = url;
}

const framesOf = (id: CutId) => (ART[id] ?? []).filter(Boolean);
/** 보통 그림 i번 장에 맞는 세로용 그림 (없으면 undefined) */
const tallOf = (id: CutId, i: number) => TALL[id]?.[framesOf(id).length === 1 ? 0 : i];

/** 컷씬이 처음 뜰 때 그림이 늦게 뜨지 않도록 미리 받아 둔다 (세로 화면이면 세로용이 있는 장은 그쪽을) */
export function preloadCuts() {
  const tall = window.matchMedia(TALL_MEDIA).matches;
  for (const id of Object.keys(ART) as CutId[]) {
    framesOf(id).forEach((url, i) => preloadImage((tall && tallOf(id, i)) || url, "low"));
  }
}

/**
 * frame: 그 번호(1부터)의 그림만 넘김·효과음 없이 바로 보여 준다
 * chained: 다른 컷씬에 바로 이어서 뜬다. 매장 화면이 비치지 않게 페이드인 없이 바로 보여 준다
 */
export function Cutscene({ id, frame, chained }: { id: CutId; frame?: number; chained?: boolean }) {
  const frames = framesOf(id);
  const empty = frames.length === 0;
  const count = empty ? 2 : frames.length;
  const fixed = frame ? Math.min(frame, count) - 1 : null;
  const [step, setStep] = useState(fixed ?? 0);

  useEffect(() => {
    if (count < 2 || fixed !== null) return;
    const swapSfx = (CUTS[id] as { swapSfx?: SfxId }).swapSfx;
    const t = window.setTimeout(() => {
      setStep(1);
      if (swapSfx) void playSfx(swapSfx);
    }, SWAP_MS);
    return () => window.clearTimeout(t);
  }, [count, id, fixed]);

  return (
    <div className={`cut${chained ? " chained" : ""}`} role="img" aria-label={CUTS[id].desc}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={`cut-frame${(fixed === null ? i <= step : i === fixed) ? " on" : ""}${empty ? " empty" : ""}`}>
          {empty ? (
            import.meta.env.DEV && (
              <p className="cut-placeholder">
                <span className="cut-id">
                  컷씬 {id} · {i + 1}/{count}
                </span>
                {CUTS[id].desc}
              </p>
            )
          ) : (
            <CutImage src={frames[i]} tall={tallOf(id, i)} />
          )}
        </div>
      ))}
    </div>
  );
}

/** 그림 한 장. 세로용이 있으면 <picture>로 세로 화면에서만 바꿔 끼운다 (picture는 상자 없이 둬서 .cut-frame img 규칙이 그대로 맞는다) */
function CutImage({ src, tall }: { src: string; tall?: string }) {
  const img = <img src={src} alt="" decoding="async" draggable={false} />;
  if (!tall) return img;
  return (
    <picture style={{ display: "contents" }}>
      <source media={TALL_MEDIA} srcSet={tall} />
      {img}
    </picture>
  );
}
