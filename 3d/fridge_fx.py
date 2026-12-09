"""
음료 냉장고 연출(fx) 그림 세 장을 pano.webp 위 자리에 맞춰 그린다.

    python3 3d/fridge_fx.py            # 저장소 루트에서
    python3 3d/fridge_fx.py --preview DIR   # 배경에 겹친 확인용 그림도 DIR에 저장

결과 (2016×780, 투명 바탕, 연출 자리만 칠함):
  src/assets/fx/can-burst.webp     유리 안쪽에 터진 탄산 거품이 튀어 흘러내림
  src/assets/fx/handprint.webp     거품을 안쪽에서 짚어 닦아 낸 다섯 갈래 손가락 자국 (can-burst 위에 겹침)
  src/assets/fx/finger-slide.webp  handprint 대신. 가운데(가장 긴) 손가락 자국만 아래로 늘어나고 위쪽은 깨끗이 지워짐

자리: pano.webp 정면 안쪽 음료 냉장고는 유리문 다섯 칸(왼쪽 두 칸은 진열대에 가림).
그 가운데 칸 유리가 x 943.5–971, y 347.5–435.5 (문 폭 약 60cm → 약 0.47px/cm).
fx는 배경 위에 덧칠만 되므로 handprint는 can-burst를 지울 수 없다. 그래서 손가락 자리는
같은 자리 pano 픽셀을 그대로 옮겨 칠해 "거품이 닦여 유리 안쪽이 비쳐 보이는" 것처럼 만들고,
가장자리에 밀려 쌓인 거품 테두리를 얹는다. 손 크기는 실제(폭 약 10cm)로 그리면 5px도 안 돼
읽히지 않으므로 HAND_SCALE배 과장했다.
"""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
PANO = ROOT / "src/assets/store/pano.webp"
OUT = ROOT / "src/assets/fx"
W, H = 2016, 780

# 가운데 냉장고 문 유리 (그림 픽셀)
GX0, GY0, GX1, GY1 = 943.5, 347.5, 971.0, 435.5
PX_PER_CM = (GX1 - GX0) / 60.0

# 작업 영역(유리를 조금 넘게)과 슈퍼샘플링 배율
RX0, RY0, RX1, RY1 = 940, 344, 975, 440
S = 8
RW, RH = (RX1 - RX0) * S, (RY1 - RY0) * S

# 터진 자리(캔이 터져 거품이 가장 두껍게 묻은 곳)와 손자국 자리
BURST = (956.5, 390.0)
HAND = (957.0, 391.0)      # 손가락 뿌리 가운데 (손바닥 윗선)
HAND_SCALE = 2.4           # 실제 손 크기 대비 과장 배율

FOAM = np.array([236, 230, 214], float)    # 탄산 거품 (약간 누런 흰색)
LIQUID = np.array([146, 108, 62], float)   # 흘러내리는 음료 (옅은 호박색)


# ---------------------------------------------------------------- 도우미

def grid():
    ys, xs = np.mgrid[0:RH, 0:RW].astype(float)
    return RX0 + (xs + 0.5) / S, RY0 + (ys + 0.5) / S


X, Y = grid()


def smooth(e0, e1, v):
    t = np.clip((v - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def noise(rng, cell_px, octaves=4, gain=0.55):
    """값 노이즈를 겹친 fbm. cell_px = 가장 큰 무늬 크기(그림 픽셀). -1..1"""
    out = np.zeros((RH, RW))
    amp, tot = 1.0, 0.0
    cell = cell_px * S
    for _ in range(octaves):
        gw, gh = max(2, int(RW / cell) + 2), max(2, int(RH / cell) + 2)
        g = rng.uniform(-1, 1, (gh, gw)).astype(np.float32)
        im = Image.fromarray(g, "F").resize((RW, RH), Image.BICUBIC)
        out += amp * np.asarray(im)
        tot += amp
        amp *= gain
        cell = max(1.0, cell / 2)
    return out / tot


def blur(a, px):
    """그림 픽셀 단위 가우시안 블러"""
    s = px * S
    r = int(3 * s) + 1
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / s) ** 2)
    k /= k.sum()
    a = np.pad(a, r, mode="edge")
    a = np.apply_along_axis(lambda v: np.convolve(v, k, "valid"), 0, a)
    return np.apply_along_axis(lambda v: np.convolve(v, k, "valid"), 1, a)


def glass_mask():
    """유리 칸 안쪽만 1. 가장자리 0.4px 부드럽게"""
    e = 0.4
    m = smooth(GX0 - e, GX0 + e, X) * (1 - smooth(GX1 - e, GX1 + e, X))
    m *= smooth(GY0 - e, GY0 + e, Y) * (1 - smooth(GY1 - e, GY1 + e, Y))
    return m


def pano_hi(pano):
    """작업 영역의 pano를 슈퍼샘플 크기로"""
    c = pano.crop((RX0, RY0, RX1, RY1)).resize((RW, RH), Image.BICUBIC)
    return np.asarray(c, float)[..., :3]


def downsample(rgb, a):
    """슈퍼샘플 RGBA(프리멀티플라이 평균)를 원래 크기로 줄여 전체 캔버스에 얹는다"""
    pm = rgb * a[..., None]
    h, w = RH // S, RW // S
    pm = pm.reshape(h, S, w, S, 3).mean(axis=(1, 3))
    al = a.reshape(h, S, w, S).mean(axis=(1, 3))
    col = np.where(al[..., None] > 1e-4, pm / np.maximum(al[..., None], 1e-4), 0)
    small = np.dstack([np.clip(col, 0, 255), np.clip(al * 255, 0, 255)]).astype(np.uint8)
    full = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    full.paste(Image.fromarray(small, "RGBA"), (RX0, RY0))
    return full


def over(rgb_a, a_a, rgb_b, a_b):
    """b를 a 위에 (스트레이트 알파)"""
    a = a_b + a_a * (1 - a_b)
    rgb = (rgb_b * a_b[..., None] + rgb_a * (a_a * (1 - a_b))[..., None]) / np.maximum(a[..., None], 1e-6)
    return rgb, a


# ---------------------------------------------------------------- 터진 거품

def can_burst(pano_rgb):
    rng = np.random.default_rng(7)
    bx, by = BURST
    gm = glass_mask()

    # 거품 덩어리: 터진 자리 둘레 큰 덩어리 + 튄 방울들
    d = np.exp(-(((X - bx) / 12.0) ** 2 + ((Y - by) / 16.5) ** 2))
    d += 0.55 * np.exp(-(((X - bx - 4) / 6.0) ** 2 + ((Y - by + 12) / 5.0) ** 2))   # 위로 튄 자락
    d += 0.5 * np.exp(-(((X - bx + 7) / 4.0) ** 2 + ((Y - by - 13) / 6.0) ** 2))   # 아래로 처진 자락
    for _ in range(70):  # 사방으로 튄 작은 방울
        ang = rng.uniform(0, 2 * np.pi)
        r = abs(rng.normal(0, 1)) * 11 + 6
        cx, cy = bx + np.cos(ang) * r * 1.1, by + np.sin(ang) * r * 1.3
        s = rng.uniform(0.35, 1.1)
        d += rng.uniform(0.5, 1.0) * np.exp(-(((X - cx) ** 2 + (Y - cy) ** 2) / (2 * s * s)))
    n = noise(rng, 6.0, 5)
    fine = noise(rng, 1.2, 2)
    dens = d + 0.32 * n + 0.10 * fine
    foam_a = smooth(0.24, 0.50, dens) * (0.88 + 0.1 * smooth(0.55, 1.0, dens))

    # 흘러내린 자국: 거품 아래 가장자리에서 시작해 아래로
    drip_a = np.zeros((RH, RW))
    for _ in range(11):
        x0 = rng.uniform(bx - 11, bx + 11)
        col = foam_a[:, int((x0 - RX0) * S)]
        rows = np.nonzero(col > 0.35)[0]
        if not len(rows):
            continue
        y_start = RY0 + rows.max() / S - rng.uniform(0.5, 2.0)
        length = rng.uniform(8, 40)
        y_end = min(y_start + length, GY1 - 0.8)
        w0 = rng.uniform(0.45, 1.5)
        wob_amp, wob_f, wob_p = rng.uniform(0.1, 0.45), rng.uniform(0.08, 0.2), rng.uniform(0, 6)
        t = np.clip((Y - y_start) / max(y_end - y_start, 1e-3), 0, 1)
        cx = x0 + wob_amp * np.sin(Y * wob_f * 2 * np.pi / 3 + wob_p) * t
        hw = w0 * (1 - 0.55 * t)
        inside = (Y >= y_start) & (Y <= y_end)
        line = np.where(inside, 1 - smooth(hw * 0.5, hw, np.abs(X - cx)), 0)
        bulb = 1 - smooth(w0 * 0.45, w0 * 0.85, np.hypot(X - cx, (Y - y_end) * 0.85))  # 끝에 맺힌 방울
        drip_a = np.maximum(drip_a, np.maximum(line * rng.uniform(0.55, 0.85), bulb * 0.85))
    # 문 아래 가장자리에 고인 음료
    pool = (smooth(GY1 - 3.5, GY1 - 1.5, Y)) * np.exp(-((X - bx) / 13) ** 2) * (0.55 + 0.25 * noise(rng, 2.0, 2))
    drip_a = np.maximum(drip_a, np.clip(pool, 0, 1))
    # 유리에 남은 작은 물방울
    for _ in range(45):
        cx, cy = rng.uniform(GX0 + 1, GX1 - 1), by + rng.normal(0, 18)
        s = rng.uniform(0.25, 0.55)
        drip_a = np.maximum(drip_a, 0.7 * (1 - smooth(s * 0.6, s, np.hypot(X - cx, Y - cy))))

    # 색: 거품은 냉장고 안 빛을 조금 받고 노이즈로 농담. 흘러내린 자국은 반투명 호박색, 가장자리가 밝다
    env = blur(pano_rgb.mean(axis=2), 3.0)[..., None]
    tint = pano_rgb * 0.15 + 0.85 * FOAM
    shade = (1 + 0.12 * n[..., None] - 0.22 * np.clip(fine, 0, 1)[..., None] - 0.18 * (1 - smooth(0.45, 0.9, dens))[..., None])
    top_light = 1 + 0.06 * np.clip((by - Y) / 15, -1, 1)[..., None]
    foam_rgb = np.clip(tint * shade * top_light * (0.88 + 0.12 * env / 160), 0, 255)
    edge = np.clip(blur(drip_a, 0.35) - blur(drip_a, 1.0), 0, 1)
    drip_rgb = LIQUID * 0.75 + 0.25 * pano_rgb + edge[..., None] * 280
    drip_a = drip_a * 0.85

    rgb, a = over(drip_rgb, drip_a, foam_rgb, foam_a)
    # 반짝이는 기포 몇 개
    hl = np.zeros((RH, RW))
    for _ in range(40):
        cx, cy = bx + rng.normal(0, 7), by + rng.normal(0, 8)
        hl = np.maximum(hl, 1 - smooth(0.12, 0.32, np.hypot(X - cx, Y - cy)))
    hl *= foam_a
    rgb = rgb * (1 - hl[..., None]) + 250 * hl[..., None]
    a = np.maximum(a, hl * 0.95)
    return rgb, a * gm, foam_a * gm


# ---------------------------------------------------------------- 손가락 자국

# (이름, 뿌리 위치 cm(손 중심 기준 x, y), 각도 도(위=0, 오른쪽+), 길이 cm, 폭 cm)
# 유리 안쪽에서 짚은 오른손을 바깥에서 본 모양 (엄지가 왼쪽)
FINGERS = [
    ("thumb", (-4.8, 2.6), -52, 6.0, 2.5),
    ("index", (-2.8, -0.3), -15, 7.6, 2.2),
    ("middle", (-0.3, -1.0), 0, 8.6, 2.25),
    ("ring", (2.2, -0.5), 14, 7.9, 2.15),
    ("pinky", (4.4, 0.8), 29, 6.2, 1.9),
]


def cm(v):
    return v * PX_PER_CM * HAND_SCALE


def finger_mask(extend_middle=0.0, middle_only=None):
    """손가락 자국 모양 (슈퍼샘플). extend_middle: 가운데 손가락 자국을 아래로 늘린 길이(그림 px)"""
    im = Image.new("L", (RW, RH), 0)
    dr = ImageDraw.Draw(im)
    hx, hy = HAND

    def P(x, y):
        return ((x - RX0) * S, (y - RY0) * S)

    for name, (ox, oy), ang, length, width in FINGERS:
        if middle_only is not None and (name == "middle") != middle_only:
            continue
        a = np.radians(ang)
        x0, y0 = hx + cm(ox), hy + cm(oy)
        x1, y1 = x0 + np.sin(a) * cm(length), y0 - np.cos(a) * cm(length)
        w = cm(width)
        r = w / 2
        if name == "middle" and extend_middle:
            # 늘어난 자국: 손가락 뿌리에서 아래로 곧게, 끝으로 갈수록 가늘어짐
            steps = 20
            for i in range(steps + 1):
                t = i / steps
                cy = y0 + extend_middle * t
                cx = x0 + 0.25 * np.sin(t * 5.0)
                rr = r * (0.78 - 0.35 * t)
                dr.ellipse([*P(cx - rr, cy - rr), *P(cx + rr, cy + rr)], fill=int(255 * (0.95 - 0.2 * t)))
        # 손가락 끝은 둥글고 뿌리 쪽은 좁게 사라진다 (손바닥이 거의 없음)
        steps = 24
        for i in range(steps + 1):
            t = i / steps
            cx, cy = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
            rr = r * (0.55 + 0.45 * min(1, t * 2.2))
            val = int(255 * (0.45 + 0.55 * min(1, t * 3)))
            dr.ellipse([*P(cx - rr, cy - rr), *P(cx + rr, cy + rr)], fill=val)
        # 손가락 마디 사이 주름: 가는 띠로 살짝 덜 닦인 자리
        for k in (0.42, 0.72):
            cx, cy = x0 + (x1 - x0) * k, y0 + (y1 - y0) * k
            nx, ny = np.cos(a) * r * 0.8, np.sin(a) * r * 0.8
            dr.line([P(cx - nx, cy - ny), P(cx + nx, cy + ny)], fill=150, width=max(1, int(0.25 * S)))
    if middle_only is None or middle_only is False:
        # 손바닥은 거의 없음: 손가락 뿌리 아래 희미한 자국 두어 개만
        for ox, oy, rr, v in ((-1.0, 1.4, 1.5, 70), (2.0, 1.6, 1.3, 55), (-4.0, 4.2, 1.6, 60)):
            cx, cy, r = hx + cm(ox), hy + cm(oy), cm(rr)
            dr.ellipse([*P(cx - r, cy - r), *P(cx + r, cy + r)], fill=v)
    m = np.asarray(im.filter(ImageFilter.GaussianBlur(0.22 * S)), float) / 255
    return m


def wipe_layer(pano_rgb, m, residue, rng, foam_under):
    """닦인 자리: 유리 너머(pano 픽셀)를 다시 칠하고, 가장자리에 밀려 쌓인 거품 테두리"""
    n = noise(rng, 1.5, 3)
    # 닦인 안쪽: 원래 유리 너머 + 젖은 유리라 아주 조금 어둡고 선명
    clear_rgb = pano_rgb * 0.86
    film = np.clip(residue + 0.10 * n, 0, 1)  # 닦이고 남은 얇은 거품 막
    clear_rgb = clear_rgb * (1 - film[..., None]) + FOAM * film[..., None]
    clear_a = np.clip(m * 1.08, 0, 1) * 0.97
    # 밀려 쌓인 테두리: 닦인 자리 바로 바깥 띠. 밝고 거칠게
    halo = np.clip(blur(m, 0.55) * 1.6 - m * 1.25, 0, 1)
    halo *= 0.75 + 0.35 * noise(rng, 0.8, 2)
    halo = np.clip(halo, 0, 1) * np.clip(foam_under * 1.4, 0, 1)
    rim_rgb = np.clip(FOAM * 1.08 + 8, 0, 255) * np.ones_like(pano_rgb)
    rgb, a = over(rim_rgb, halo * 0.9, clear_rgb, clear_a)
    # 닦인 자리 안의 작은 물방울
    for _ in range(14):
        ys, xs = np.nonzero(m > 0.6)
        if not len(xs):
            break
        i = rng.integers(len(xs))
        cx, cy = RX0 + xs[i] / S, RY0 + ys[i] / S
        dd = 1 - smooth(0.15, 0.32, np.hypot(X - cx, Y - cy))
        rgb = rgb * (1 - dd[..., None] * 0.5) + 235 * dd[..., None] * 0.5
    return rgb, a * glass_mask()


def handprint(pano_rgb, foam_a):
    rng = np.random.default_rng(11)
    m = finger_mask()
    residue = 0.06 * np.ones((RH, RW))
    return wipe_layer(pano_rgb, m, residue, rng, foam_a)


def finger_slide(pano_rgb, foam_a):
    """가운데 손가락만 아래로 늘어나고(흐른 것처럼), 그 자국의 위쪽은 막 하나 없이 깨끗"""
    rng = np.random.default_rng(11)
    ext = cm(11.0)
    others = finger_mask(middle_only=False)
    mid = finger_mask(extend_middle=ext, middle_only=True)
    hx, hy = HAND
    tip_y = hy + cm(-1.0) - cm(8.6)
    base_y = hy + cm(-1.0) + ext
    t = np.clip((Y - tip_y) / (base_y - tip_y), 0, 1)  # 0 손끝 .. 1 늘어난 끝
    # 늘어난 아래쪽은 가장자리가 흐물흐물하고 거품이 흘러 들어와 막이 남는다
    wob = noise(rng, 1.0, 2)
    mid = mid * np.clip(1 - smooth(0.7, 1.0, t) * (0.25 + 0.35 * np.clip(wob, 0, 1)), 0, 1)
    m = np.maximum(others, mid)
    # 다른 손가락 자국은 시간이 지나 거품이 조금 되돌아왔다. 가운데 위쪽만 막이 없다
    residue = 0.30 * np.ones((RH, RW))
    residue = np.where(mid > others, 0.0 + 0.12 * smooth(0.6, 1.0, t), residue)
    return wipe_layer(pano_rgb, m, residue, rng, foam_a)


# ---------------------------------------------------------------- 실행

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--preview", type=Path, help="배경에 겹친 확인용 그림을 저장할 폴더")
    args = ap.parse_args()

    pano = Image.open(PANO).convert("RGBA")
    assert pano.size == (W, H), pano.size
    prgb = pano_hi(pano)

    burst_rgb, burst_a, foam_a = can_burst(prgb)
    layers = {
        "can-burst": downsample(burst_rgb, burst_a),
        "handprint": downsample(*handprint(prgb, foam_a)),
        "finger-slide": downsample(*finger_slide(prgb, foam_a)),
    }
    OUT.mkdir(parents=True, exist_ok=True)
    for name, im in layers.items():
        path = OUT / f"{name}.webp"
        im.save(path, "WEBP", lossless=True, method=6)
        print("저장:", path.relative_to(ROOT))

    if args.preview:
        args.preview.mkdir(parents=True, exist_ok=True)
        combos = {
            "a_burst": ["can-burst"],
            "b_hand": ["can-burst", "handprint"],
            "c_slide": ["can-burst", "finger-slide"],
        }
        for key, names in combos.items():
            im = pano.copy()
            for n in names:
                im = Image.alpha_composite(im, layers[n])
            im.convert("RGB").save(args.preview / f"{key}_full.png")
            box = (900, 330, 1015, 450)
            for z in (2, 4):
                pass
            c = im.crop((938, 342, 977, 440))
            c.resize((c.width * 8, c.height * 8), Image.BICUBIC).convert("RGB").save(args.preview / f"{key}_x8.png")
            for z in (2, 4):
                c = im.crop(box)
                c.resize((c.width * z, c.height * z), Image.BICUBIC).convert("RGB").save(args.preview / f"{key}_x{z}.png")
        # 세 가지를 나란히 (2배)
        tiles = [Image.open(args.preview / f"{k}_x2.png") for k in combos]
        base = pano.crop((900, 330, 1015, 450))
        base = base.resize((base.width * 2, base.height * 2), Image.BICUBIC).convert("RGB")
        tiles = [base] + tiles
        sheet = Image.new("RGB", (sum(t.width for t in tiles) + 10 * 3, tiles[0].height), (0, 0, 0))
        x = 0
        for t in tiles:
            sheet.paste(t, (x, 0))
            x += t.width + 10
        sheet.save(args.preview / "sheet_x2.png")
        print("확인용:", args.preview)


if __name__ == "__main__":
    main()
