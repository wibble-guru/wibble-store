/**
 * 스토리 진행 엔진. 데이터(script.ts)와 화면(App.tsx) 사이의 순수 함수만 둔다.
 *
 * - 저장 변수(Vars): 선택 결과가 남기는 상태. 이후 장면의 조건부 대사를 고른다.
 * - 성향 점수(Scores): 선택지마다 주요 +2 / 보조 +1.
 * - 스토리 엔딩과 성향 유형은 서로 따로 계산한다 (기획서 9절).
 */

import type { Cue, Place } from "./media";
import type { resultReports } from "./result-reports";

export type Trait = "P" | "T" | "A" | "S";
export const TRAITS: Trait[] = ["P", "T", "A", "S"];

export type Vars = {
  shelf?: "BOX" | "TEST" | "RESET" | "REPORT";
  counter?: "DIRECT" | "WITNESS" | "CAMERA" | "RECORD";
  fridge?: "BLOCK" | "PHOTO" | "CLEAN" | "CAMERA";
  phone?: "STORED" | "ANGLE" | "SHARED" | "CAMERA";
  bathroom?: "ANSWER" | "WAIT" | "REPORT" | "LOOK";
  call?: "IMAGE" | "DESCRIBE" | "COMPARE" | "REQUEST";
  route?: "IN" | "OUT";
  door?: "FOLLOW" | "OUTSIDE" | "LOG" | "CONFIRM";
};
export type VarKey = keyof Vars;

/** 모든 키가 맞아야 참. 값이 배열이면 그중 하나 */
export type Cond = { [K in VarKey]?: NonNullable<Vars[K]> | NonNullable<Vars[K]>[] };
/** 조건 하나, 또는 조건 여러 개 중 하나라도 맞으면 (예: counter=RECORD 또는 shelf=RESET) */
export type When = Cond | Cond[];

/**
 * 한 줄 = 대사 한 덩어리. 조건부 묶음은 조건이 맞을 때만 펼쳐진다.
 * 큐(Cue, media.ts)는 바로 뒤 대사가 나올 때 실행되는 연출 지시다.
 *
 * slot: 이전 선택을 반영하는 추가 장면 자리 (기획서 6절). options를 위에서부터(우선순위) 보면서
 * 조건이 맞는 것을 최대 max개까지만 펼친다.
 */
export type Line =
  | string
  | Cue
  | { if: When; lines: Line[] }
  | { slot: string; max: number; options: { id: string; if: When; lines: Line[] }[] }
  | Opt;

/**
 * 해 볼지 말지 (opt 줄): 점수·분기·엔딩·선택 수와 상관없는 작은 선택. 바로 앞 대사를 보여 준 채
 * 대사창 안에 작은 버튼 두 개(yes·no)를 띄우고, 고른 쪽의 대사(ifYes·ifNo)를 이어서 펼친다.
 * 고른 결과는 이 판의 화면 진행에만 쓰고 저장 변수·점수에는 남기지 않는다 (App.tsx Play의 opts).
 * - opt: 이 판에서 겹치지 않는 id
 * - ifYes·ifNo: 둘 다 대사가 한 줄 이상 있어야 한다 (scripts/coverage.ts가 확인한다)
 */
export type Opt = { opt: string; yes: string; no: string; ifYes: Line[]; ifNo: Line[] };
/** 대사 줄에 붙은 opt 질문 (그 줄을 보여 준 채 고르게 한다) */
export type OptAsk = { id: string; yes: string; no: string };
/** 이 판에서 고른 opt: id → 해 봤으면 true */
export type OptPicks = Readonly<Record<string, boolean>>;

/** 화면에 한 번에 나오는 대사 한 줄 + 그때 실행할 큐. opt가 있으면 이 줄에서 해 볼지 말지 고른다 */
export type Beat = { text: string; cues: Cue[]; opt?: OptAsk };

/** 시선 방향 (도). 0 = 정면 통로, + 오른쪽. 파노라마 범위를 넘으면 갈 수 있는 끝까지 */
export const SPOTS = {
  aisle: 0,
  counter: 0,
  fridge: 0,
  door: -48,
  window: -95,
  restroom: 62,
  cctv: 87,
} as const;
export type Spot = keyof typeof SPOTS;

export type Choice = {
  key: "A" | "B" | "C" | "D";
  label: string;
  /** 주요 +2, 보조 +1. 진실 공개처럼 점수가 없는 선택은 생략 */
  score?: { main: Trait; sub: Trait };
  next: string;
};

export type EndingId = "END-WAIT" | "END-RECORD" | "END-EXIT" | "END-CALL";

export type SceneNode = {
  id: string;
  /** 화면 위에 띄우는 시각 (예: 02:11) */
  time?: string;
  /** 장 제목. 이 장면에서 새로 시작할 때만 */
  chapter?: string;
  title?: string;
  look?: Spot;
  /** 이 장면부터 장소가 바뀌면. 다음 장면들도 이어서 그 장소 (배경·환경음) */
  place?: Place;
  /**
   * 첫 대사가 나오기 전에 실행할 소리 큐. wait초 동안 대사창을 비워 두고 소리만 들려준 뒤 대사를 시작한다
   * (소리는 끝까지 이어서 난다). 예: 손님이 들어오는 장면 앞의 자동문 소리
   */
  intro?: { cues: Extract<Cue, { sfx: unknown } | { door: unknown }>[]; wait: number };
  lines: Line[];
  /** 장면이 끝난 뒤 저장할 상태 */
  set?: Vars;
  question?: { prompt: string; choices: Choice[] };
  /**
   * 질문이 없는 장면의 다음 장면. "RESULT"면 결과로.
   * 엔딩별로 갈리면 { "END-WAIT": "TRUTH-WAIT", ... } (진실 공개의 엔딩별 기록)
   */
  next?: string | Record<EndingId, string>;
  /** 스토리 엔딩이면 그 id */
  ending?: EndingId;
};

export type Pick = { node: string; key: Choice["key"]; main?: Trait; sub?: Trait };

export type GameState = {
  node: string;
  vars: Vars;
  scores: Record<Trait, number>;
  picks: Pick[];
  ending?: EndingId;
};

export const newGame = (start: string): GameState => ({
  node: start,
  vars: {},
  scores: { P: 0, T: 0, A: 0, S: 0 },
  picks: [],
});

export function matches(when: When, vars: Vars): boolean {
  if (Array.isArray(when)) return when.some((c) => matches(c, vars));
  return (Object.entries(when) as [VarKey, string | string[]][]).every(([k, want]) => {
    const have = vars[k];
    return have !== undefined && (Array.isArray(want) ? want.includes(have) : want === have);
  });
}

/**
 * 대사와 큐를 화면 순서대로 펼친다. vars 가 "all"이면 조건을 모두 참으로 본다(큐 시트용. opt도 두 갈래를 다 펼친다).
 * opts = 이 판에서 고른 opt. 아직 고르지 않은 opt는 어느 갈래도 펼치지 않는다 (고를 때까지 그 줄에서 멈추므로)
 */
export function resolveLines(lines: Line[], vars: Vars | "all", opts: OptPicks = {}): Beat[] {
  const beats: Beat[] = [];
  let pending: Cue[] = [];
  const ok = (when: When) => vars === "all" || matches(when, vars);
  const walk = (ls: Line[], on: boolean) => {
    for (const l of ls) {
      if (typeof l === "string") {
        if (!on) continue;
        beats.push({ text: l, cues: pending });
        pending = [];
      } else if ("if" in l) {
        walk(l.lines, on && ok(l.if));
      } else if ("slot" in l) {
        let picked = 0;
        for (const opt of l.options) {
          const show = ok(opt.if) && (vars === "all" || picked < l.max);
          if (show) picked++;
          walk(opt.lines, on && show);
        }
      } else if ("opt" in l) {
        // 바로 앞 대사 줄에 질문을 붙인다 (앞 대사가 없으면 붙이지 않는다. coverage.ts가 잡는다)
        const last = beats[beats.length - 1];
        if (on && last) last.opt = { id: l.opt, yes: l.yes, no: l.no };
        const picked = opts[l.opt];
        walk(l.ifYes, on && (vars === "all" || picked === true));
        walk(l.ifNo, on && (vars === "all" || picked === false));
      } else if (on) {
        pending.push(l);
      }
    }
  };
  walk(lines, true);
  // 마지막 대사 뒤에 남은 큐는 마지막 대사와 함께
  if (pending.length && beats.length) beats[beats.length - 1].cues.push(...pending);
  return beats;
}

/** 장면을 다 읽은 뒤: 저장 변수 반영 */
export function enterNode(state: GameState, node: SceneNode): GameState {
  return {
    ...state,
    node: node.id,
    vars: node.set ? { ...state.vars, ...node.set } : state.vars,
    ending: node.ending ?? state.ending,
  };
}

/** 질문이 없는 장면의 다음 장면 (enterNode 뒤의 상태로). 없으면 결과 */
export function nextOf(node: SceneNode, state: GameState): string {
  const next = node.next;
  if (!next) return "RESULT";
  if (typeof next === "string") return next;
  return state.ending ? next[state.ending] : "RESULT";
}

export function applyChoice(state: GameState, node: SceneNode, choice: Choice): GameState {
  const scores = { ...state.scores };
  if (choice.score) {
    scores[choice.score.main] += 2;
    scores[choice.score.sub] += 1;
  }
  return {
    ...state,
    scores,
    picks: [...state.picks, { node: node.id, key: choice.key, main: choice.score?.main, sub: choice.score?.sub }],
  };
}

// ------------------------------------------------------------------ 성향 유형 (기획서 7·8절)

export type PersonalityType = {
  no: number;
  id: keyof typeof resultReports;
  name: string;
  combo: string;
  desc: string;
  summary: string;
};

/**
 * 유형 결정 (기획서 7.4)
 * 1. 점수가 가장 높은 성향 = 주요, 두 번째 = 보조
 * 2. 주요가 보조보다 4점 이상 높으면 단독 우세형, 3점 이하면 조합형
 * 3. 동점이면 주요 성향으로 고른 횟수가 많은 쪽 → 주요로 가장 최근에 고른 쪽
 *    → 주요·보조 상관없이 가장 최근에 나온 쪽 → 고정 순서 P > T > A > S
 */
export function rankTraits(scores: Record<Trait, number>, picks: Pick[]): Trait[] {
  const scored = picks.filter((p) => p.main);
  const count = (t: Trait) => scored.filter((p) => p.main === t).length;
  const lastMain = (t: Trait) => scored.map((p) => p.main).lastIndexOf(t);
  const lastAny = (t: Trait) => scored.reduce((at, p, i) => (p.main === t || p.sub === t ? i : at), -1);
  return [...TRAITS].sort(
    (a, b) =>
      scores[b] - scores[a] ||
      count(b) - count(a) ||
      lastMain(b) - lastMain(a) ||
      lastAny(b) - lastAny(a) ||
      TRAITS.indexOf(a) - TRAITS.indexOf(b),
  );
}

export function decideType(
  scores: Record<Trait, number>,
  picks: Pick[],
  types: Record<string, PersonalityType>,
): PersonalityType {
  const [main, sub] = rankTraits(scores, picks);
  const key = scores[main] - scores[sub] >= 4 ? main : `${main}${sub}`;
  return types[key];
}
