import { PHOTOS, type PhotoId } from "../game/media";

/**
 * 휴대폰 화면: 매장 화면(컷씬·CCTV 모달 위)에 휴대폰 틀을 띄우고 그 안에 사진·영상을 보여 준다 (photo 큐).
 * 대사창·시각은 그 위에 그대로 남는다. 언제 뜨고 닫히는지는 media.ts의 Cue 설명(photo) 참고.
 *
 * 그림은 src/assets/photos/ 에 사진 id 이름으로 넣으면 바로 붙는다 (코드 수정 없음).
 * - `<id>.webp` (.png .jpg .avif .gif도 됨): 화면 안에 잘리지 않게(contain) 보여 준다. 움직이는 GIF·WebP면 그 움직임대로
 * - 파일이 없으면 어두운 빈 화면 (개발 서버에서는 id·설명이 글자로 뜬다)
 *
 * ※ 기능 확인용. 휴대폰 틀(크기·베젤·메신저/사진 앱 꾸밈)의 최종 디자인은 Figma에서 확정한 뒤 바꾼다.
 *   틀은 .phone(베젤) > .phone-screen(화면) 두 겹뿐이라 styles.css의 휴대폰 화면 절만 바꾸면 된다.
 */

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

/** 휴대폰 화면 그림을 미리 받아 둔다 */
export function preloadPhotos() {
  for (const url of Object.values(ART)) if (url) new Image().src = url;
}

export function PhoneScreen({ id }: { id: PhotoId }) {
  const art = ART[id];
  return (
    <div className="phone" role="img" aria-label={PHOTOS[id].desc}>
      <div className={`phone-screen${art ? "" : " empty"}`}>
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
    </div>
  );
}
