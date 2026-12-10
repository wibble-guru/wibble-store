import type { PersonalityType } from "./engine";

export type ShareExtra = {
  emoji: string;
  hook: string;
  hashtags: string[];
  good: PersonalityType["id"];
  bad: PersonalityType["id"];
};

/** 결과 카드 제목 위 문구 */
export const SHARE_INTRO = "심야 편의점에서 나는";

/**
 * 공유 카드용 추가 정보.
 * 궁합 규칙: good = 순서를 뒤집은 조합(원칙→탐색 ↔ 탐색→원칙)이거나, 단독형의 약한 축을 채워 주는 유형.
 * bad = 가장 정반대로 부딪히는 스타일(원칙 단독 ↔ 행동 단독 등). 가능한 한 서로 대칭이 되게 짰다.
 */
export const SHARE: Record<PersonalityType["id"], ShareExtra> = {
  "store-01": {
    emoji: "📜",
    hook: "‘이상 없음’ 대신 ‘확인 못 함’을 적는 사람",
    hashtags: ["수칙파", "확인못함", "일지정독"],
    good: "store-13",
    bad: "store-09",
  },
  "store-02": {
    emoji: "📋",
    hook: "체크된 점검표도 언제 봤는지 되묻는 사람",
    hashtags: ["점검표덕후", "체크의체크", "꼼꼼검증"],
    good: "store-06",
    bad: "store-12",
  },
  "store-03": {
    emoji: "🔒",
    hook: "수칙 읽자마자 옮길 물건부터 고르는 사람",
    hashtags: ["수칙즉행", "계획실행러", "창고열쇠"],
    good: "store-10",
    bad: "store-08",
  },
  "store-04": {
    emoji: "🤝",
    hook: "여기까지 했어요, 다음은요? 하고 묻는 사람",
    hashtags: ["인수인계장인", "책임감만렙", "교대의기술"],
    good: "store-14",
    bad: "store-05",
  },
  "store-05": {
    emoji: "📹",
    hook: "화면에 안 잡히면 카메라부터 의심하는 사람",
    hashtags: ["사각지대", "관찰본능", "CCTV러버"],
    good: "store-12",
    bad: "store-04",
  },
  "store-06": {
    emoji: "🧾",
    hook: "기록이 말해 주는 데까지만 결론 내는 사람",
    hashtags: ["근거주의", "영수증탐정", "팩트체크"],
    good: "store-02",
    bad: "store-11",
  },
  "store-07": {
    emoji: "🍪",
    hook: "하나만 바꿔서 한 번 더 해보는 사람",
    hashtags: ["실험정신", "변인통제", "과자봉지"],
    good: "store-11",
    bad: "store-14",
  },
  "store-08": {
    emoji: "📱",
    hook: "내가 본 건 여기까지, 그쪽은요? 하는 사람",
    hashtags: ["정보수집가", "교차확인", "단서맞추기"],
    good: "store-15",
    bad: "store-03",
  },
  "store-09": {
    emoji: "🚨",
    hook: "원인은 나중에, 일단 선반부터 비우는 사람",
    hashtags: ["선조치후분석", "비상구러", "일단비우자"],
    good: "store-02",
    bad: "store-01",
  },
  "store-10": {
    emoji: "🚪",
    hook: "일단 밖으로, 재진입은 확인 뒤에 정하는 사람",
    hashtags: ["안전제일", "일단대피", "재진입조건"],
    good: "store-03",
    bad: "store-15",
  },
  "store-11": {
    emoji: "🧊",
    hook: "손님부터 돌리고 뭐가 달라졌나 다시 보는 사람",
    hashtags: ["현장해결사", "조치후관찰", "냉장고앞"],
    good: "store-07",
    bad: "store-06",
  },
  "store-12": {
    emoji: "🔔",
    hook: "제가 맡을게요, 문 쪽 좀 봐주세요 하는 사람",
    hashtags: ["선두주자", "역할분담", "호출벨"],
    good: "store-05",
    bad: "store-02",
  },
  "store-13": {
    emoji: "🌙",
    hook: "닫힌 문 뒤에 도움 필요해요? 하고 묻는 사람",
    hashtags: ["공감능력자", "문앞의대화", "마음먼저"],
    good: "store-01",
    bad: "store-06",
  },
  "store-14": {
    emoji: "📓",
    hook: "늦어진 교대도 사정 듣고 약속으로 남기는 사람",
    hashtags: ["약속장인", "신뢰형", "연락처확인"],
    good: "store-04",
    bad: "store-07",
  },
  "store-15": {
    emoji: "📞",
    hook: "거기 있어요의 ‘거기’가 어딘지 되묻는 사람",
    hashtags: ["그거기어디", "말뜻탐정", "통화분석"],
    good: "store-08",
    bad: "store-10",
  },
  "store-16": {
    emoji: "🛒",
    hook: "같이 보죠, 저는 매장 쪽 맡을게요 하는 사람",
    hashtags: ["협동작전", "작은역할부터", "계산대너머"],
    good: "store-06",
    bad: "store-01",
  },
};
