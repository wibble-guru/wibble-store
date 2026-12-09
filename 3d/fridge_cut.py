"""
Q3 냉장고 확대 컷씬을 src/assets/photos/x-fridge.jpg 에서 잘라 만든다. 가로(PC)용 두 장 + 세로(폰)용 두 장.

    python3 3d/fridge_cut.py              # 저장소 루트에서
    python3 3d/fridge_cut.py --preview DIR   # 확인용 PNG(전체, 세로 화면 모의 화면, 나란히 비교)도 DIR에 저장

결과:
  src/assets/cuts/q3-fridge.1.webp       1672×941. 유리 안쪽 거품에 남은 손가락 자국 확대 (handprint 대목)
  src/assets/cuts/q3-fridge.2.webp       같은 구도. 가운데(가장 긴) 손가락 자국만 아래로 길게 늘어나고
                                          그 자국 위쪽은 막 하나 없이 깨끗함 (finger-slide 대목)
  src/assets/cuts/q3-fridge.1.tall.webp  900×1800. 세로 화면용 같은 두 장 (view/Cutscene.tsx가 세로 화면에서만 쓴다)
  src/assets/cuts/q3-fridge.2.tall.webp

x-fridge.jpg(720×1281 세로)는 냉장고 유리문을 가까이서 찍은 구도다.
- 가로용: 폭 전체(720)를 16:9로 잘라(y 192–597) 약 2.3배 키운다. 세로 화면에서 cover로 보면 가운데 약 26% 폭만
  남아 손 모양이 읽히지 않아서 세로용을 따로 둔다.
- 세로용: x 160–580, y 58–898(1:2, 900×1800)을 약 2.1배 키운다. 9:16이 아니라 1:2인 것은 375×812(9:19.5)에서
  cover로 잘리는 좌우를 줄이려고다(폭의 약 92%, 원본 x 176–564가 보인다). 360×640(9:16)에서는 대신 위아래가
  5.5%씩 잘린다. 손가락 네 개는 두 화면 모두 다 보이고 엄지 쪽 흐린 자국은 일부만 보인다. 손은 그림 높이 20–55%에
  와서 위쪽 시각·장 제목(약 60px)과 아래쪽 대사 영역(아래 약 236px)에 가리지 않는다.
확대로 흐려지는 것은 Lanczos 리샘플 + 약한 언샤프 + 미세한 필름 그레인으로 메운다.

사진 오른쪽 아래 유리 반사의 옷자락은 뒤 장면(EXTRA-05)에서 밝혀지는 설정이라 크롭에 들어오면 안 된다.
옷자락 몸통은 y 약 620부터 왼쪽 끝이 아래로 갈수록 왼쪽으로 넓어지고(REFLECTION), 그 위로 x 622–642에
y 520부터 아주 흐린 가는 줄이 이어진다(REFLECTION_TOP). 세로용은 둘 다 피한다(assert).
가로용은 폭 전체를 써야 해서 아래 끝에 그 흐린 줄 끝(y 520–597)이 걸치지만, 옷자락으로는 읽히지 않는 정도다.

2번 그림은 1번 픽셀을 재료로 고친다: 늘어난 자리는 그 자리 거품을 걷어 낸 유리 너머
(흐리게 한 원본을 어둡게·대비 높여 거품의 흰 막을 뺀 것)로 칠하고, 가장자리에 안쪽 어두운 물 테두리와
바깥에 밀려 쌓인 밝은 거품 테두리를 얹는다. 원래 자국 자리는 잔물방울·막을 걷어 더 깨끗하게 하고
다른 손가락 자국은 1번 그대로 둔다 (fx의 finger-slide와 같은 해석: 늘어나고 위쪽은 깨끗이 지워짐).
"""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src/assets/photos/x-fridge.jpg"
OUT = ROOT / "src/assets/cuts"
# 그림마다 (출력 크기, 원본에서 자를 영역의 왼쪽 x·위 y·폭). 높이는 출력 비율대로
VIEWS = {
    # 가로(PC 16:9): 폭은 사진 전체. 손가락 끝(y 226)이 위 8%쯤, 늘어난 자국 끝까지 대사창 그늘(아래 약 20%) 위에 오게
    "": ((1672, 941), 0, 192, 720),
    # 세로(폰) 1:2: 오른쪽 끝은 옷자락 반사 왼쪽(아래 끝 y 898에서 x 약 589)보다 안쪽, 손가락 네 개가 가운데에 오게.
    # 9:16으로 자르면 375×812에서 cover로 좌우 9%씩 더 잘려 새끼손가락이 잘리고, 오른쪽으로 옮기면 반사가 들어온다
    ".tall": ((900, 1800), 160, 58, 420),
}

# 유리 반사의 옷자락 (원본 픽셀): (y, 그 높이에서 옷자락 왼쪽 끝 x). 아래로 갈수록 넓어진다
REFLECTION = [(620, 612), (700, 610), (800, 602), (870, 597), (900, 588), (1000, 570), (1040, 565)]
# 몸통 위로 이어지는 아주 흐린 가는 줄 (x0, y0, x1, y1)
REFLECTION_TOP = (622, 520, 642, 620)


def use(view):
    """VIEWS의 한 구도로 전역 값(출력 크기·크롭·배율)을 맞춘다"""
    global W, H, CROP_X0, CROP_Y0, CROP_W, CROP_H, SC
    (W, H), CROP_X0, CROP_Y0, CROP_W = VIEWS[view]
    CROP_H = CROP_W * H / W
    SC = W / CROP_W


use("")

# 가운데 손가락 자국 (원본 픽셀): 손끝 → 끝 물방울
MID_TIP = (397, 227)
MID_BASE = (390, 366)
MID_W = 32                         # 자국 폭
SLIDE_TO = 505                     # 늘어난 자국의 아래 끝 y (원래 끝 366에서 약 140px 아래)

FOAM = np.array([226, 222, 208], float)
SS = 4                              # 모양 그릴 때 슈퍼샘플링


def to_out(x, y):
    return ((x - CROP_X0) * SC, (y - CROP_Y0) * SC)


def _box(a, r, axis):
    """axis 방향 폭 2r+1 상자 평균 (가장자리는 늘려 채움)"""
    pad = [(0, 0)] * a.ndim
    pad[axis] = (r + 1, r)
    c = np.cumsum(np.pad(a, pad, mode="edge"), axis=axis)
    n = a.shape[axis]
    hi = np.take(c, np.arange(2 * r + 1, 2 * r + 1 + n), axis=axis)
    lo = np.take(c, np.arange(0, n), axis=axis)
    return (hi - lo) / (2 * r + 1)


def blur(a, px):
    """float 배열(2D/3D)을 가우시안에 가깝게 흐린다 (상자 평균 세 번)"""
    if px <= 0:
        return a.astype(float)
    r = max(1, int(round(np.sqrt(12 * px * px / 3 + 1) / 2 - 0.5)))
    out = a.astype(float)
    for _ in range(3):
        out = _box(_box(out, r, 0), r, 1)
    return out


def smooth(e0, e1, v):
    t = np.clip((v - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def noise(rng, cell, octaves=3, gain=0.55):
    """0 근처의 부드러운 잡음 (대략 -1..1)"""
    out = np.zeros((H, W))
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        c = max(1.0, cell / 2 ** o)
        small = rng.standard_normal((int(H / c) + 2, int(W / c) + 2)).astype(np.float32)
        big = np.asarray(Image.fromarray(small, "F").resize((W, H), Image.BICUBIC, box=(0, 0, W / c, H / c)), float)
        out += amp * big
        tot += amp
        amp *= gain
    return out / tot


def capsule_mask(points, widths):
    """원본 좌표의 점들을 따라 굵기가 바뀌는 자국 모양 (출력 해상도, 0..1)"""
    im = Image.new("L", (W * SS, H * SS), 0)
    dr = ImageDraw.Draw(im)
    for (x, y), w in zip(points, widths):
        cx, cy = to_out(x, y)
        r = w * SC / 2
        dr.ellipse([(cx - r) * SS, (cy - r) * SS, (cx + r) * SS, (cy + r) * SS], fill=255)
    im = im.resize((W, H), Image.LANCZOS)
    return np.asarray(im, float) / 255


def lum(rgb):
    return rgb @ np.array([0.299, 0.587, 0.114])


# ---------------------------------------------------------------- 1번: 잘라 키우기

def check_reflection(box, strict):
    """크롭에 옷자락 반사가 들어오지 않는지. strict면 위쪽의 흐린 가는 줄도 피한다"""
    x0, y0, x1, y1 = box
    ys = [y for y, _ in REFLECTION]
    if y1 > ys[0]:
        left = np.interp(min(y1, ys[-1]), ys, [x for _, x in REFLECTION])
        assert x1 <= left - 8, f"크롭 오른쪽 끝 {x1}이 옷자락 반사(y {y1}에서 x {left:.0f}) 쪽으로 넘어갔다"
    if strict:
        tx0, ty0, tx1, ty1 = REFLECTION_TOP
        assert x1 <= tx0 - 8 or y1 <= ty0, "크롭이 옷자락 위로 이어지는 흐린 줄에 걸친다"
    else:
        assert y1 < 600, "크롭 아래 끝이 유리 반사(옷자락) 쪽으로 내려갔다"


def base_crop():
    src = Image.open(SRC).convert("RGB")
    box = (CROP_X0, CROP_Y0, CROP_X0 + CROP_W, CROP_Y0 + CROP_H)
    check_reflection(box, strict=CROP_W < 720)
    up = src.resize((W, H), Image.LANCZOS, box=box)
    return np.asarray(up, float)


def finish(rgb, seed):
    """언샤프 + 그레인 + 아주 약한 비네트 → 8비트"""
    im = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8))
    im = im.filter(ImageFilter.UnsharpMask(radius=2.2, percent=55, threshold=2))
    a = np.asarray(im, float)
    rng = np.random.default_rng(seed)
    g = rng.standard_normal((H, W)).astype(np.float32)
    for ax in (0, 1):                                       # [1 2 1]/4: 알갱이가 한 픽셀보다 조금 굵게
        g = (np.roll(g, 1, ax) + 2 * g + np.roll(g, -1, ax)) / 4
    g /= g.std() + 1e-6
    shade = np.clip(lum(a) / 255, 0, 1)
    a += (g * (2.2 + 1.0 * (1 - shade)))[..., None]       # 어두운 곳에 조금 더
    ys, xs = np.mgrid[0:H, 0:W]
    d = np.hypot((xs - W / 2) / (W / 2), (ys - H / 2) / (H / 2))
    a *= (1 - 0.16 * smooth(0.55, 1.45, d))[..., None]
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


# ---------------------------------------------------------------- 2번: 가운데 손가락이 아래로

def slide_path():
    """늘어난 자국: 원래 자국 아래쪽(끝 물방울 조금 위)에서 아래로 (원본 좌표 점·폭)"""
    pts, ws = [], []
    bx, by = MID_BASE
    y0 = by - 26
    n = 80
    for i in range(n + 1):
        k = i / n
        y = y0 + (SLIDE_TO - y0) * k
        # 원래 드립 줄(x 약 400)로 살짝 기울며 흘러내림. 손가락 뿌리 폭에서 시작해 끝으로 갈수록 가늘다
        x = bx + 7 * k + 1.6 * np.sin(k * 9.0)
        w = MID_W * (0.68 - 0.26 * k) * (1 + 0.10 * np.sin(k * 17.0 + 0.6))
        pts.append((x, y))
        ws.append(w)
    # 끝에 맺힌 물방울
    pts.append((bx + 7.5, SLIDE_TO + 3))
    ws.append(MID_W * 0.46)
    return pts, ws


def clear_glass(rgb):
    """거품을 걷어 낸 유리 너머: 흐린 원본에서 거품의 흰 막을 빼고 대비를 되살린다"""
    # 거품 방울·물방울의 밝은 점을 먼저 눌러 둔다 (주변 평균보다 밝은 것은 평균으로)
    base = np.minimum(rgb, blur(rgb, 4 * SC))
    low = blur(base, 3.0 * SC)
    big = blur(base, 14 * SC)
    detail = low - big
    out = big * 0.60 + detail * 1.3
    # 손가락 자국 안쪽처럼 살짝 차갑고 어두운 유리 색
    out = out * np.array([0.94, 1.0, 1.0]) - 4
    return np.clip(out, 0, 255)


def mark_mask(rgb1):
    """원래 가운데 손가락 자국 모양: 손끝~끝 물방울 둘레에서 거품보다 어두운 곳 (출력 해상도, 0..1)"""
    (tx, ty), (bx, by) = MID_TIP, MID_BASE
    pp = [(tx + (bx - tx) * k / 40, ty + (by - ty) * k / 40) for k in range(41)]
    area = blur(capsule_mask(pp, [MID_W * 1.5] * 41), 2.0)
    L = blur(lum(rgb1), 1.2 * SC)
    foam = blur(L, 18 * SC)
    dark = smooth(-2, -16, L - foam)
    return np.clip(dark * area, 0, 1)


def finger_slide(rgb1):
    rng = np.random.default_rng(7)
    (bx, by) = MID_BASE
    yy, xx = np.mgrid[0:H, 0:W].astype(float)
    _, by_o = to_out(0, by)
    _, end_o = to_out(0, SLIDE_TO)
    t = np.clip((yy - by_o) / (end_o - by_o), 0, 1)        # 0 원래 끝 .. 1 늘어난 끝

    top = mark_mask(rgb1)
    pts, ws = slide_path()
    ext = capsule_mask(pts, ws)
    m = np.clip(np.maximum(top, blur(ext, 1.2)), 0, 1)
    m_hard = np.maximum(top, ext)

    out = rgb1.copy()
    # 위쪽(원래 자국): 막·잔물방울이 걷혀 더 깨끗하다. 원래 그림을 조금 흐리고 살짝 어둡게
    cleaned = blur(np.minimum(rgb1, blur(rgb1, 3 * SC)), 1.0 * SC) * 0.95
    # 늘어난 자리: 거품을 걷어 낸 유리 너머. 아래 끝으로 갈수록 흘러 들어온 거품 막이 조금 남는다
    clear = clear_glass(rgb1)
    film = smooth(0.7, 1.0, t) * np.clip(0.12 + 0.10 * noise(rng, 4, 2), 0, 1)
    clear = clear * (1 - film[..., None]) + FOAM * film[..., None]
    # 늘어난 자리의 밝기·색을 원래 자국 안쪽에 맞춘다 (이음매가 보이지 않게)
    wt, we = top * (1 - ext), ext * (yy > by_o)
    mean_top = (cleaned * wt[..., None]).sum((0, 1)) / wt.sum()
    mean_ext = (clear * we[..., None]).sum((0, 1)) / we.sum()
    clear = clear * (mean_top / mean_ext)
    # 원래 끝 물방울 조금 위에서부터 늘어난 자국으로 넘어간다 (물방울은 덮인다)
    ramp = smooth(by_o - 30 * SC, by_o - 10 * SC, yy)
    in_ext = ext * ramp
    # 손가락이 끌려 내려간 자리답게 세로 결을 아주 약하게 (열마다 다른 밝기)
    col = blur(rng.standard_normal((1, W)), 2.5 * SC)
    col = col / (np.abs(col).max() + 1e-6)
    clear = clear * (1 + 0.07 * col[..., None] * smooth(0.0, 0.3, t)[..., None])
    inner = cleaned * (1 - in_ext[..., None]) + clear * in_ext[..., None]
    out = out * (1 - m[..., None]) + inner * m[..., None]

    # 물 테두리: 안쪽 가장자리 어둡게, 왼쪽 가장자리에 빛이 가늘게 맺힌다 (원래 자국들처럼)
    ring = np.clip(blur(m_hard, 0.8) - blur(m_hard, 2.6), 0, 1) * m
    out *= (1 - 0.7 * ring)[..., None]
    gx = np.gradient(blur(ext, 1.6), axis=1) * in_ext
    hi = np.clip(gx * 9, 0, 1) * np.clip(0.55 + 0.8 * noise(rng, 6, 2), 0, 1)   # 군데군데 끊긴 빛
    out = out * (1 - 0.45 * hi[..., None]) + 222 * 0.45 * hi[..., None]
    # 밀려 쌓인 거품 테두리: 늘어난 자국 바로 바깥, 밝고 거칠게
    halo = np.clip(blur(ext, 5.0) * 2.2 - blur(ext, 1.0) * 1.9, 0, 1) * (1 - top)
    halo *= np.clip(0.5 + 0.8 * noise(rng, 1.4, 3), 0, 1)
    out = out * (1 - 0.7 * halo[..., None]) + FOAM * 0.7 * halo[..., None]

    # 늘어난 끝의 물방울: 조금 어두운 몸통 + 왼쪽 위 하이라이트 (원래 자국 끝 물방울처럼)
    dx, dy = to_out(*pts[-1])
    r = ws[-1] * SC / 2
    d = np.hypot(xx - dx, (yy - dy) * 0.9)
    body = 1 - smooth(r * 0.7, r * 1.05, d)
    out *= (1 - 0.18 * body)[..., None]
    rim = np.clip(smooth(r * 0.55, r * 0.85, d) - smooth(r * 0.9, r * 1.1, d), 0, 1) * (yy > dy)
    out = out * (1 - 0.45 * rim[..., None]) + 210 * 0.45 * rim[..., None]
    sp = 1 - smooth(0, r * 0.3, np.hypot(xx - (dx - r * 0.3), yy - (dy - r * 0.35)))
    out = out * (1 - sp[..., None] * 0.85) + 242 * sp[..., None] * 0.85
    # 늘어난 자리 안의 작은 물방울 몇 개
    yi, xi = np.nonzero((in_ext > 0.8) & (t > 0.35) & (t < 0.9))
    for _ in range(6):
        if not len(xi):
            break
        i = rng.integers(len(xi))
        rr = rng.uniform(1.3, 2.4)
        dd = 1 - smooth(rr * 0.6, rr, np.hypot(xx - xi[i], yy - yi[i]))
        out = out * (1 - dd[..., None] * 0.5) + 225 * dd[..., None] * 0.5
    return out


# ---------------------------------------------------------------- 실행

def cover(im, w, h):
    """w×h 화면을 cover로 덮을 때 보이는 부분 (가운데)"""
    sc = max(w / im.width, h / im.height)
    sw, sh = round(im.width * sc), round(im.height * sc)
    r = im.resize((sw, sh), Image.LANCZOS)
    x0, y0 = (sw - w) // 2, (sh - h) // 2
    return r.crop((x0, y0, x0 + w, y0 + h))


def mock(im, w, h):
    """세로 화면 모의: cover 크롭 위에 위쪽 시각·장 제목(약 0–60px, 그라데이션 ~84px)과
    아래쪽 대사 영역(아래 164px 진하게, 그 위 72px 그라데이션. styles.css .hud·.panel 기준)을 붉은 반투명 띠로 표시"""
    c = cover(im, w, h).convert("RGBA")
    ov = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    d.rectangle([0, 0, w, 60], fill=(255, 40, 40, 90))
    d.rectangle([0, 60, w, 84], fill=(255, 40, 40, 40))
    d.rectangle([0, h - 236, w, h - 164], fill=(255, 40, 40, 40))
    d.rectangle([0, h - 164, w, h], fill=(255, 40, 40, 90))
    return Image.alpha_composite(c, ov).convert("RGB")


def side_by_side(a, b, gap=12):
    s = Image.new("RGB", (a.width + b.width + gap, max(a.height, b.height)), (0, 0, 0))
    s.paste(a, (0, 0))
    s.paste(b, (a.width + gap, 0))
    return s


def render(view):
    use(view)
    rgb1 = base_crop()
    rgb2 = finger_slide(rgb1)
    ims = {"1": finish(rgb1, 3), "2": finish(rgb2, 3)}
    OUT.mkdir(parents=True, exist_ok=True)
    for k, im in ims.items():
        path = OUT / f"q3-fridge.{k}{view}.webp"
        im.save(path, "WEBP", quality=86, method=6)
        print(path.relative_to(ROOT), path.stat().st_size, "bytes")
    return ims


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--preview", type=Path, help="확인용 PNG를 저장할 폴더")
    args = ap.parse_args()

    wide = render("")
    if args.preview:
        p = args.preview
        p.mkdir(parents=True, exist_ok=True)
        for k, im in wide.items():
            im.save(p / f"q3-fridge.{k}.png")
            cover(im, 375, 812).save(p / f"q3-fridge.{k}.portrait.png")
        a, b = wide["1"], wide["2"]
        side = side_by_side(a, b, 16)
        side.resize((side.width // 2, H // 2), Image.LANCZOS).save(p / "q3-fridge.side.png")
        side_by_side(cover(a, 375, 812), cover(b, 375, 812)).save(p / "q3-fridge.portrait-side.png")
        # 가운데 손가락 근처 1:1
        cx, cy = to_out(*MID_BASE)
        box = (int(cx - 300), int(cy - 340), int(cx + 300), int(cy + 340))
        side_by_side(a.crop(box), b.crop(box)).save(p / "q3-fridge.zoom-side.png")

    tall = render(".tall")
    if args.preview:
        for k, im in tall.items():
            im.save(p / f"q3-fridge.{k}.tall.png")
        a, b = tall["1"], tall["2"]
        side = side_by_side(a, b, 16)
        side.resize((side.width // 2, side.height // 2), Image.LANCZOS).save(p / "q3-fridge.tall.side.png")
        for w, h in ((375, 812), (360, 640)):
            side_by_side(mock(a, w, h), mock(b, w, h)).save(p / f"q3-fridge.tall.mock-{w}x{h}.png")


if __name__ == "__main__":
    main()
