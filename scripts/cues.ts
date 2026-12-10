/**
 * 대본의 연출 큐를 모아 제작용 큐 시트(docs/CUES.md)를 만든다.
 *   pnpm cues
 *
 * - 컷씬·CCTV·휴대폰 화면·화면 연출·효과음·환경음: 어느 장면 어느 대사에서 쓰이는지
 * - 효과음·환경음: 출처·설명·파일 이름(없으면 **없음**)·쓰이는 곳. 파일 없는 것부터
 * - 휴대폰 화면 그림(src/assets/photos/)이 있는지
 * - 매장 화면 위 연출 그림(src/assets/fx/)이 있는지와 slot
 * - 해 볼지 말지(opt 줄): 어느 장면 어느 대사에서 묻고 버튼 글이 무엇인지
 * - 목록(media.ts)에 있는데 대본에서 안 쓰이는 항목
 */
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { resolveLines, type Beat } from "../src/game/engine.ts";
import { AMB, BACKDROPS, CAMS, CUTS, FX, PHOTOS, PLACE_AMB, SFX, SHOTS, type Cue } from "../src/game/media.ts";

const holdNote = (hold?: number | "scene") => (hold === "scene" ? " (장면 끝까지)" : (hold ?? 1) > 1 ? ` (${hold}줄)` : "");
import { NODES } from "../src/game/script.ts";

type Use = { scene: string; text: string; beat: Beat; cue: Cue };

/** 조건부 대사까지 모두 펼친 장면별 대사 */
const scenes: { id: string; title: string; beats: Beat[] }[] = Object.values(NODES).map((n) => ({
  id: n.id,
  title: n.title ?? "",
  beats: resolveLines(n.lines, "all"),
}));

const uses: Use[] = [
  // 장면 앞 효과음(intro): 첫 대사 전에 나는 소리
  ...Object.values(NODES).flatMap((n) => {
    if (!n.intro) return [];
    const text = `(장면 시작 전, ${n.intro.wait}초 뒤 첫 대사)`;
    return n.intro.cues.map((cue) => ({ scene: n.id, text, beat: { text, cues: [] }, cue }));
  }),
  ...scenes.flatMap((s) => s.beats.flatMap((beat) => beat.cues.map((cue) => ({ scene: s.id, text: beat.text, beat, cue })))),
];
const short = (t: string) => t.replace(/\n/g, " ").slice(0, 40);
const where = (pick: (c: Cue) => string | null | undefined, id: string) =>
  uses
    .filter((u) => pick(u.cue) === id)
    .map((u) => `${u.scene} 「${short(u.text)}」${"cut" in u.cue || "photo" in u.cue ? holdNote(u.cue.hold) : ""}${"fx" in u.cue && u.cue.off ? " (끔)" : ""}`);

const out: string[] = [];
const unused: string[] = [];
const section = <T extends Record<string, { desc: string; source?: string }>>(
  title: string,
  list: T,
  pick: (c: Cue) => string | null | undefined,
  extra: (id: keyof T & string) => string = () => "",
) => {
  out.push(`## ${title}\n`, "| id | 설명 | 쓰이는 곳 |", "|---|---|---|");
  for (const id of Object.keys(list) as (keyof T & string)[]) {
    const at = where(pick, id);
    if (!at.length) unused.push(`${title} ${id}`);
    const src = list[id].source ? ` _(${list[id].source === "record" ? "직접 녹음" : "라이브러리"})_` : "";
    out.push(`| \`${id}\` | ${list[id].desc}${src}${extra(id)} | ${at.join("<br>") || "—"} |`);
  }
  out.push("");
};

out.push(
  "# 심야 편의점 큐 시트",
  "",
  "`pnpm cues`로 만든 파일이다. 직접 고치지 말고 `src/game/script.ts`(큐 위치)와 `src/game/media.ts`(목록)를 고친다.",
  "",
);

out.push(
  "## 컷씬 그림 파일\n",
  "`src/assets/cuts/`에 id 이름으로 넣으면 바로 붙는다. `<id>.gif`(한 장, 움직이는 그림 가능) 또는 `<id>.1.webp` + `<id>.2.webp`(두 장 → 넘김). 쓰이는 곳의 (N줄)은 컷씬이 떠 있는 대사 수.",
  "",
);
section("컷씬", CUTS, (c) => ("cut" in c ? c.cut : null));

out.push("## CCTV 모달\n", "| 칸 | 비추는 곳 |", "|---|---|");
for (const [cam, desc] of Object.entries(CAMS)) out.push(`| ${cam} | ${desc} |`);
out.push("");
section("CCTV 장면", SHOTS, (c) => ("cctv" in c ? c.cctv : null), (id) => ` · **${SHOTS[id].cam} ${SHOTS[id].mode}**`);
out.push(
  "## 휴대폰 화면 그림 파일\n",
  "`src/assets/photos/`에 id 이름으로 넣으면 바로 붙는다. `<id>.webp`(.png .jpg .avif .gif도 됨) 한 장. 영상도 지금은 한 장(움직이는 GIF·WebP 가능). 쓰이는 곳의 (N줄)은 휴대폰 화면이 떠 있는 대사 수.",
  "",
);
const photoFiles = existsSync("src/assets/photos") ? readdirSync("src/assets/photos") : [];
const hasPhoto = (id: string) => photoFiles.some((f) => /\.(gif|webp|png|jpe?g|avif)$/i.test(f) && f.replace(/\.[^.]+$/, "") === id);
section("휴대폰 사진·영상 화면", PHOTOS, (c) => ("photo" in c ? c.photo : null), (id) => (hasPhoto(id) ? " · 그림 있음" : " · **그림 없음**"));
out.push(
  "## 매장 화면 위 연출 그림 파일\n",
  "`src/assets/fx/<id>.webp`(또는 .png). `pano.webp`와 같은 240° 원통형 구도·크기(2016×780)의 배경이 투명한 그림으로, 연출이 있는 자리만 칠한다. 매장 배경 위에 겹쳐 원근 보정하므로 시선을 돌려도 제자리에 붙어 있다. 한 번 뜬 연출은 새 장이 시작될 때까지 남고, 같은 slot의 연출이 나오면 앞의 것을 대신한다(`media.ts` Cue 설명).",
  "",
);
const fxFiles = existsSync("src/assets/fx") ? readdirSync("src/assets/fx") : [];
const fxArt = (id: string) => fxFiles.find((f) => /\.(webp|png)$/i.test(f) && f.replace(/\.[^.]+$/, "") === id);
section(
  "매장 화면 위 연출",
  FX,
  (c) => ("fx" in c ? c.fx : null),
  (id) => {
    const slot = (FX as Record<string, { slot?: string }>)[id].slot;
    const file = fxArt(id);
    return `${slot ? ` · slot \`${slot}\`` : ""} · ${file ? `그림 있음 (\`${file}\`)` : "**그림 없음**"}`;
  },
);
out.push(
  "## 해 볼지 말지 (opt 줄)\n",
  "`src/game/engine.ts` Opt. 그 대사를 보여 준 채 대사창 안에 작은 버튼 두 개를 띄우고(키보드 1·2), 고른 쪽 대사를 이어 붙인다. 점수·분기·엔딩·선택 수와 상관없고, 자동 넘기기도 여기서는 멈춘다. 두 갈래의 큐는 위 표들에 함께 들어 있다.",
  "",
  "| id | 묻는 곳 | 1 (해 본다) | 2 (그만둔다) |",
  "|---|---|---|---|",
);
for (const sc of scenes)
  for (const b of sc.beats) if (b.opt) out.push(`| \`${b.opt.id}\` | ${sc.id} 「${short(b.text)}」 | ${b.opt.yes} | ${b.opt.no} |`);
out.push("");
out.push("## 매장 배경 그림 파일\n", "`src/assets/store/pano_<id>.webp`. `pano.webp`와 같은 구도·크기(2016×780). 큐 `pano: null`은 기본 배경으로 되돌린다.", "");
section("매장 배경", BACKDROPS, (c) => ("pano" in c ? c.pano : null));

out.push(
  "## 출입문 (문 소리 + 바깥 빗소리)\n",
  "`src/door.ts`. 열 때 door-open(without-rain) + rain-start(outside) → rain(outside) 반복, 닫을 때 rain-end(outside) (문 닫히는 소리는 효과음 door-close로 따로). 사이는 모두 크로스페이드. 열려 있는 동안은 장면이 바뀌어도 빗소리가 이어지고, close가 없으면 진행이 끝날 때 잦아든다.",
  "",
  "| 큐 | 쓰이는 곳 |",
  "|---|---|",
);
for (const d of ["open", "close"]) out.push(`| \`door: ${d}\` | ${where((c) => ("door" in c ? c.door : null), d).join("<br>") || "—"} |`);
out.push("");

// ------------------------------------------------------------------ 소리 파일 (효과음·환경음): 파일 없는 것부터

type SoundEntry = { desc: string; source: "record" | "library"; file?: string; duck?: number };
/** 대본 큐 없이 코드가 알아서 트는 곳 */
const autoUse = (kind: "효과음" | "환경음", id: string): string[] => {
  const at: string[] = [];
  if (kind === "효과음") {
    if (id === "cctv-on") at.push("CCTV 모달이 열릴 때 (자동)");
    if (id === "paper") at.push("수칙 용지가 펼쳐질 때 (자동, memo 큐·근무 일지 누름)");
    for (const [cut, c] of Object.entries(CUTS) as [string, { swapSfx?: string }][])
      if (c.swapSfx === id) at.push(`컷씬 \`${cut}\` 1번 → 2번 넘김 (자동)`);
  } else {
    if (id === "cctv-noise") at.push("CCTV 모달이 열려 있는 동안 (자동)");
    for (const [place, ids] of Object.entries(PLACE_AMB) as [string, string[]][])
      if (ids.includes(id)) at.push(`${place === "inside" ? "매장 안" : "매장 밖"} 기본 (자동)`);
  }
  return at;
};
const sounds = [
  ...Object.entries(SFX).map(([id, e]) => ({ kind: "효과음" as const, id, e: e as SoundEntry, pick: (c: Cue) => ("sfx" in c ? c.sfx : null) })),
  ...Object.entries(AMB).map(([id, e]) => ({ kind: "환경음" as const, id, e: e as SoundEntry, pick: (c: Cue) => ("amb" in c ? c.amb : null) })),
].map((s) => {
  const scripted = where(s.pick, s.id);
  if (!scripted.length && !autoUse(s.kind, s.id).length) unused.push(`${s.kind} ${s.id}`);
  return { ...s, at: [...autoUse(s.kind, s.id), ...scripted] };
});
const missing = sounds.filter((s) => !s.e.file);
const countOf = (list: typeof sounds, kind: string) => list.filter((s) => s.kind === kind).length;
out.push(
  "## 소리 파일 (효과음·환경음)\n",
  `파일 없음 **${missing.length}개** / 전체 ${sounds.length}개 (효과음 ${countOf(missing, "효과음")}/${countOf(sounds, "효과음")}, 환경음 ${countOf(missing, "환경음")}/${countOf(sounds, "환경음")}). 파일 없는 것부터 적는다.`,
  "",
  "`public/soundTrack/`에 파일을 넣고 `src/game/media.ts`의 `SFX`·`AMB` 항목 `file` 칸에 파일 이름을 쓰면 코드 수정 없이 난다. 파일이 없는 소리는 조용히 넘어간다.",
  "환경음은 끊김 없이 반복한다(`src/amb.ts`). 장소 기본은 장소가 바뀔 때 크로스페이드로 바뀌고, `amb` 큐는 장면이 바뀔 때까지 그 위에 겹친다.",
  "배경음 `idle.wav`·`rain.wav`(`src/bgm.ts`)는 장소와 상관없이 계속 난다. 단 `rain.wav`는 지금 장소의 `rain-in`/`rain-out`이 실제로 나는 동안 잦아들고, 문 너머 바깥 빗소리(출입문)는 매장 밖에서 `rain-out`이 나는 동안 잦아든다. duck이 있는 환경음은 나는 동안 장소 기본 환경음과 배경음을 그 배율로 낮춘다.",
  "",
  "| id | 종류 | 출처 | 설명 | 파일 | 쓰이는 곳 |",
  "|---|---|---|---|---|---|",
);
for (const s of [...missing, ...sounds.filter((x) => x.e.file)]) {
  const duck = s.e.duck !== undefined ? ` (나는 동안 매장 소리 ×${s.e.duck})` : "";
  out.push(
    `| \`${s.id}\` | ${s.kind} | ${s.e.source === "record" ? "직접 녹음" : "라이브러리"} | ${s.e.desc}${duck} | ${s.e.file ? `\`${s.e.file}\`` : "**없음**"} | ${s.at.join("<br>") || "—"} |`,
  );
}
out.push("");

const warn = unused;
if (warn.length) out.push("## 대본에서 안 쓰이는 항목\n", ...warn.map((w) => `- ${w}`), "");

mkdirSync("docs", { recursive: true });
writeFileSync("docs/CUES.md", out.join("\n"));

const count = (k: string) => uses.filter((u) => k in u.cue).length;
console.log(
  `docs/CUES.md · 컷씬 ${count("cut")} · CCTV ${count("cctv")} · 연출 ${count("fx")} · 효과음 ${count("sfx")} · 환경음 ${count("amb")} · 휴대폰 화면 ${count("photo")}`,
);
console.log(`소리 파일 없음 ${missing.length}개 / ${sounds.length}개`);
if (warn.length) console.log(`안 쓰이는 항목: ${warn.join(", ")}`);
