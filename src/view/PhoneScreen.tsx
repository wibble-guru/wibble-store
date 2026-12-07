import { PHOTOS, type PhoneDevice, type PhotoId } from "../game/media";
import s8Url from "../assets/phone/galaxy-s8.png";
import iphone6Url from "../assets/phone/iphone-6.png";
import { preloadImage } from "./preloadImage";

/**
 * 휴대폰 화면: 매장 화면(컷씬·CCTV 모달 위)에 휴대폰을 띄우고 그 화면에 사진·영상을 보여 준다 (photo 큐).
 * 대사창·시각은 그 위에 그대로 남는다. 언제 뜨고 닫히는지는 media.ts의 Cue 설명(photo) 참고.
 *
 * 그림은 src/assets/photos/ 에 사진 id 이름으로 넣으면 바로 붙는다 (코드 수정 없음).
 * - `<id>.webp` (.png .jpg .avif .gif도 됨): 화면 안에 잘리지 않게(contain) 검은 바탕 위에 보여 준다.
 *   움직이는 GIF·WebP면 그 움직임대로
 * - 파일이 없으면 어두운 빈 화면 (개발 서버에서는 id·설명이 글자로 뜬다)
 *
 * 틀은 사진마다 media.ts PHOTOS의 device로 고른다 (없으면 s8). 틀 그림은 화면 자리가 투명한 정면 목업 PNG이고,
 * 화면 내용(.phone-screen)을 틀 아래 화면 자리에 깔고 틀 그림(.phone-frame)을 위에 덮는다.
 * 틀마다 그림 크기·화면 자리는 아래 FRAMES 한 곳에 PNG 기준 비율로 적는다 — 틀 그림을 바꾸면 그 값도 다시 잰다.
 */

type Frame = {
  src: string;
  /** PNG 픽셀 크기 (가로, 세로). 휴대폰 상자의 비율이 된다 */
  size: readonly [number, number];
  /** 화면 내용 상자: PNG 기준 % (왼쪽, 위, 너비, 높이) */
  rect: readonly [number, number, number, number];
  /** 화면 내용 상자의 모서리 (CSS border-radius, 이 상자 기준 %) */
  radius: string;
};

export const FRAMES: Record<PhoneDevice, Frame> = {
  /**
   * 갤럭시 S8 (미드나잇 블랙), 주운 휴대폰. 18.5:9 화면이라 9:16 사진은 위아래가 검게 남는다(안드로이드 사진 보기처럼).
   * 잰 화면 자리: 왼쪽 4.568% 위 5.396% 너비 91.111% 높이 89.713%, 모서리 반지름 ≈ PNG 너비 6.05%·높이 2.75%.
   * 틈이 나지 않게 사방으로 조금(가로 0.25%, 세로 0.12%) 넓혀 베젤 밑으로 들어가게 한다
   */
  s8: { src: s8Url, size: [546, 1200], rect: [4.318, 5.276, 91.611, 89.953], radius: "6.6% / 3.06%" },
  /**
   * 아이폰 6 (실버, 흰 앞면), 주인공 휴대폰. 4.7인치 16:9 화면이라 720×1280(9:16) 사진이 꽉 찬다.
   * 잰 화면 자리: 왼쪽 6.559% 위 12.737% 너비 87.005% 높이 74.280%, 모서리는 거의 직각(반지름 ≈ 2px).
   * 상자는 가로로 사방 약 0.19%씩 넓히고 높이는 그 너비의 정확히 16:9로 맞춰(위아래로 약 1.3%씩 흰 베젤 밑으로 들어간다)
   * 9:16 사진이 contain으로도 빈틈 없이 화면을 채운다
   */
  iphone6: { src: iphone6Url, size: [594, 1200], rect: [6.374, 11.448, 87.376, 76.858], radius: "0.4% / 0.22%" },
};

const files = import.meta.glob<string>("../assets/photos/*.{gif,webp,png,jpg,jpeg,avif}", {
  eager: true,
  query: "?url",
  import: "default",
});

/** 사진 id → 그림 주소 */
const ART: Partial<Record<PhotoId, string>> = {};
for (const [path, url] of Object.entries(files)) {
  const id = /\/([^/]+)\.[a-z0-9]+$/i.exec(path)?.[1];
  if (id && id in PHOTOS) ART[id as PhotoId] = url;
  else if (import.meta.env.DEV) console.warn(`[휴대폰 화면] ${path}: media.ts PHOTOS에 없는 id라서 쓰지 않습니다`);
}

/** 사진 id → 휴대폰 틀 (device가 없으면 s8) */
const frameOf = (id: PhotoId): Frame => {
  const entry: { device?: PhoneDevice } = PHOTOS[id];
  return FRAMES[entry.device ?? "s8"];
};

/** 휴대폰 화면 그림(과 휴대폰 틀 둘 다)을 미리 받아 둔다 */
export function preloadPhotos() {
  for (const frame of Object.values(FRAMES)) preloadImage(frame.src, "low");
  for (const url of Object.values(ART)) preloadImage(url, "low");
}

export function PhoneScreen({ id }: { id: PhotoId }) {
  const art = ART[id];
  const frame = frameOf(id);
  const [w, h] = frame.size;
  const [left, top, width, height] = frame.rect;
  return (
    <div className="phone" role="img" aria-label={PHOTOS[id].desc} style={{ "--frame-w": w, "--frame-h": h }}>
      <div
        className={`phone-screen${art ? "" : " empty"}`}
        style={{ left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%`, borderRadius: frame.radius }}
      >
        {art ? (
          <img src={art} alt="" decoding="async" draggable={false} />
        ) : (
          import.meta.env.DEV && (
            <p className="phone-placeholder">
              <span className="phone-id">휴대폰 화면 {id}</span>
              {PHOTOS[id].desc}
            </p>
          )
        )}
      </div>
      <img className="phone-frame" src={frame.src} alt="" draggable={false} />
    </div>
  );
}
