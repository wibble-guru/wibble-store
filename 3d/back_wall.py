"""
계산대 뒤 벽(직원 등 뒤)을 「담배 진열장 + 빈 벽」으로 바꾸는 투명 오버레이를 만든다.

    python3 3d/back_wall.py   # 저장소 루트에서

결과: src/assets/store/props/back-wall.png (원본) 과 back-wall.webp (게임이 쓰는 것)
      2016×780 RGBA. pano.webp와 같은 원통형 구도라 PanoramaView가 매장 배경(pano*.webp) 위에
      가장 먼저(메모·열린 문·연출보다 아래) 겹친다.

배경 그림에서 이 벽은 카메라 뒤쪽이라 파노라마 양 끝(경도 ±108°~±120°)에만 보이고, 원래는 과자 선반이었다.
여기서는 벽을 평면으로 보고 픽셀마다 광선을 쏘아 역투영한다.
  - 진열장 앞면: 벽에서 CAB_DEPTH 만큼 나온 평면. 계산대 바로 뒤(그림 가장자리 쪽)만 차지한다
  - 나머지: 아무것도 없는 빈 벽. 색은 오른쪽 옆벽(청록 띠가 있는 벽)을 높이별로 따서 그대로 잇는다
  - 오른쪽은 옆벽과 만나는 모서리 앞(x 1866–1893)에 있던 선반 옆판 자리도 옆벽으로 메운다
카메라 높이·천장·벽까지 거리는 build_store.py(EYE 1.6, CEIL 3.0, WALL_BACK -1.0)를 바탕으로
배경 그림의 천장선·모서리에 맞춰 다시 잡았다(SIDES). 하부장(계산대 높이 상판)과 전자레인지 캐비닛,
CCTV 받침대는 원래 그림을 그대로 두도록 마스크로 피한다.

담배갑·광고판의 글자와 로고는 읽히지 않는 색 얼룩으로만 그린다(실제 브랜드 없음).
"""
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src/assets/store/pano.webp"
OUT = ROOT / "src/assets/store/props/back-wall"

# ------------------------------------------------------------------ 파노라마 규격 (src/view/projection.ts PANO)
W, H = 2016, 780
U_MIN, U_MAX = -math.radians(120), math.radians(120)
V_TOP, V_BOT = 441 / 580, 500 / 580
EYE, CEIL = 1.6, 3.0
SS = 4  # 슈퍼샘플링

# ------------------------------------------------------------------ 벽 (배경 그림에 맞춘 값)
# dist: 카메라에서 뒷벽까지(m). corner: 뒷벽이 끝나는 곳(벽을 따라 잰 거리, m)
# x: 오버레이를 칠할 그림 x 범위. slab: 하부장 상판 윗선(이 아래는 원래 그림)
SIDES = {
    "right": dict(
        sign=1, dist=0.98, corner=3.57, side_wall=True, x=(1866, 2016),
        cab_end=2.40,  # 진열장 끝(앞면 기준, m) ≈ 그림 x 1906. 세로 화면 87° 정지점의 오른쪽 끝(x 약 1911)에 걸치게
        slab=[(1866, 509), (1906, 513), (1956, 546), (2016, 588)],
        gain=1.0,
    ),
    "left": dict(
        sign=-1, dist=1.034, corner=3.12, side_wall=False, x=(0, 97.5),
        cab_end=2.08,  # ≈ 그림 x 78. 세로 화면 -95° 정지점(왼쪽 끝 x 약 38)에서 한 칸 넘게 보이게
        slab=[(0, 598), (30, 571), (55, 551), (70, 543), (97.5, 545)],
        gain=1.04,
    ),
}
CAB_DEPTH = 0.25
CAB_Z = (0.50, 2.38)   # 받침(대부분 상판에 가림) ~ 광고판 위
SHELF_Z = (0.99, 2.12)  # 담배 칸
ROWS = 8
BAY = 0.40
CAB_START = 0.9        # 앞면 시작(그림 밖)
TEX = 800              # 진열장 입면도 px/m
TEX_BLUR = 0.7         # 입면도 블러(px)
BASE_COL = (178, 190, 184)  # 받침 = 하부장 색 (보정 전)


def pix_dirs(x0, x1, y1):
    """오버레이 칠할 범위의 슈퍼샘플 광선: 경도, 세로 기울기 v(=tan 고도)"""
    xs = (np.arange(int(x0 * SS), int(math.ceil(x1 * SS))) + 0.5) / SS
    ys = (np.arange(0, y1 * SS) + 0.5) / SS
    lon = U_MIN + (U_MAX - U_MIN) * xs / W
    v = V_TOP - (V_TOP + V_BOT) * ys / H
    return xs, ys, lon, v


# ------------------------------------------------------------------ 빈 벽 색: 오른쪽 옆벽을 높이별로 딴다
def wall_profile(src):
    a = np.asarray(src.convert("RGB")).astype(np.float32)
    cols = range(1844, 1861)
    zs, cs = [], []
    for x in cols:
        lon = U_MIN + (U_MAX - U_MIN) * (x + 0.5) / W
        t = SIDES["right"]["corner"] / abs(math.sin(lon))  # 옆벽 평면 x = corner
        for y in range(150, 470):
            v = V_TOP - (V_TOP + V_BOT) * (y + 0.5) / H
            zs.append(EYE + v * t)
            cs.append(a[y, x])
    zs, cs = np.array(zs), np.array(cs)
    grid = np.arange(0.0, 3.2, 0.005)
    prof = np.zeros((len(grid), 3), np.float32)
    for i, z in enumerate(grid):
        m = np.abs(zs - z) < 0.006
        if m.sum() < 3:
            m = np.abs(zs - z) < 0.03
        prof[i] = np.median(cs[m], 0) if m.any() else np.nan
    # 비어 있는 높이는 가장 가까운 값으로
    ok = ~np.isnan(prof[:, 0])
    for c in range(3):
        prof[:, c] = np.interp(grid, grid[ok], prof[ok, c])
    # 하부(0.85m 아래)는 CCTV 받침대라 그 위 벽 색으로
    base = prof[(grid > 0.95) & (grid < 1.3)].mean(0)
    prof[grid < 0.95] = base
    return grid, prof


def sample_profile(grid, prof, z):
    return np.stack([np.interp(z, grid, prof[:, c]) for c in range(3)], -1)


# ------------------------------------------------------------------ 담배 진열장 입면도
RNG = np.random.default_rng(19)

BRAND = [  # (색, 가중치) 흰·은 40, 파랑 20, 빨강 10, 금·노랑 10, 나머지 초록·보라·검정
    ((214, 216, 214), 22), ((184, 188, 192), 18),
    ((40, 80, 170), 9), ((70, 140, 215), 7), ((25, 40, 95), 4),
    ((190, 30, 40), 10),
    ((205, 165, 70), 6), ((235, 200, 60), 4),
    ((40, 130, 80), 5), ((120, 70, 160), 4), ((30, 30, 34), 6), ((150, 200, 190), 5),
]
NEON = [(90, 160, 255), (150, 230, 255), (255, 120, 210), (110, 255, 170)]


def pick_brand():
    w = np.array([b[1] for b in BRAND], float)
    return BRAND[RNG.choice(len(BRAND), p=w / w.sum())][0]


def jitter(c, k=12):
    return tuple(int(np.clip(v + RNG.normal(0, k), 0, 255)) for v in c)


def pack_tile(w, h, col, dim=1.0):
    """담뱃갑 정면 하나(RGBA 타일): 위 1/3 어두운 경고 그림 띠, 얇은 흰 띠, 아래 브랜드 색.
    위에서 비추는 숨은 조명(위 밝고 아래 어둡게), 비닐 포장의 세로 반사, 옆 가장자리 그늘, 살짝 기운 자세"""
    w, h = max(4, int(round(w))), max(6, int(round(h)))
    im = Image.new("RGB", (w, h), col)
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, w, h * 0.36], fill=jitter((105, 55, 45), 18))
    for _ in range(2):  # 경고 그림 = 색 얼룩만
        cx, cy = RNG.uniform(0.15, 0.85) * w, RNG.uniform(0.08, 0.28) * h
        r = RNG.uniform(0.12, 0.3) * w
        d.ellipse([cx - r, cy - r * 0.7, cx + r, cy + r * 0.7], fill=jitter(RNG.choice([(165, 110, 90), (60, 25, 25), (140, 60, 55)]), 15))
    d.rectangle([0, h * 0.36, w, h * 0.44], fill=(228, 230, 226))
    d.rectangle([w * 0.15, h * 0.385, w * 0.85, h * 0.41], fill=(95, 95, 95))
    lum = sum(col) / 3
    ink = (40, 40, 50) if lum > 150 else (235, 235, 230)
    lx, ly = w * RNG.uniform(0.15, 0.3), h * RNG.uniform(0.55, 0.65)
    d.rounded_rectangle([lx, ly, lx + w * RNG.uniform(0.4, 0.6), ly + h * 0.07], radius=3, fill=ink)
    if RNG.random() < 0.6:
        acc = RNG.choice([(200, 30, 40), (30, 70, 160), (200, 170, 70), (120, 120, 130)])
        yy = h * RNG.uniform(0.75, 0.88)
        d.rectangle([0, yy, w, yy + h * 0.05], fill=tuple(int(v) for v in acc))
    a = np.asarray(im).astype(np.float32)
    yy = (np.arange(h) + 0.5) / h
    xx = (np.arange(w) + 0.5) / w
    light = 1.16 - 0.38 * yy ** 0.9                    # 위 밝고 아래 어둡게
    a *= light[:, None, None] * dim
    gx = RNG.uniform(0.18, 0.4)
    a += (34 * np.exp(-(((xx - gx) / 0.06) ** 2)))[None, :, None] * (0.5 + 0.5 * (1 - yy))[:, None, None]
    edge = np.minimum(xx, 1 - xx) * w
    a *= (0.62 + 0.38 * np.clip(edge / 2.5, 0, 1))[None, :, None]
    a[:2] = a[:2] * 0.6 + 255 * 0.4 * dim              # 조명 받는 윗면 모서리
    t = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).convert("RGBA")
    return t.rotate(RNG.uniform(-1.3, 1.3), resample=Image.BICUBIC, expand=True)


def cabinet_texture(s0, s1):
    """진열장 앞면 입면도. 가로 = 벽을 따라 잰 거리 s (s0 → s1, 왼쪽→오른쪽), 세로 = 높이 (위가 CAB_Z[1])"""
    zb, zt = CAB_Z
    w, h = int((s1 - s0) * TEX), int((zt - zb) * TEX)
    im = Image.new("RGBA", (w, h), (7, 8, 10, 255))
    d = ImageDraw.Draw(im)
    X = lambda s: (s - s0) * TEX
    Y = lambda z: (zt - z) * TEX

    # 칸(베이) 경계: 끝(s1)에서부터 BAY 간격
    edges = [s1]
    while edges[-1] - BAY > s0 - BAY:
        edges.append(edges[-1] - BAY)
    edges = sorted(edges)

    # 받침: 하부장과 같은 연회색 판 + 진열장 바로 밑 그늘 + 은색 윗선
    d.rectangle([0, Y(SHELF_Z[0]), w, h], fill=BASE_COL)
    for k in range(14):
        c = tuple(int(v * (0.55 + 0.45 * k / 13)) for v in BASE_COL)
        d.rectangle([0, Y(SHELF_Z[0] - 0.018 - k * 0.002), w, Y(SHELF_Z[0] - 0.02 - k * 0.002)], fill=c)
    d.rectangle([0, Y(SHELF_Z[0]), w, Y(SHELF_Z[0] - 0.018)], fill=(170, 176, 180))
    d.line([0, Y(SHELF_Z[0] - 0.003), w, Y(SHELF_Z[0] - 0.003)], fill=(235, 240, 240), width=2)

    row_h = (SHELF_Z[1] - SHELF_Z[0]) / ROWS
    pack_h, pack_w, gap = 0.085, 0.053, 0.007
    glass = Image.new("RGBA", im.size, (0, 0, 0, 0))   # 아크릴 칸막이·앞턱 (반투명)
    dg = ImageDraw.Draw(glass)
    for r in range(ROWS):
        zr = SHELF_Z[0] + r * row_h
        rail = (zr, zr + 0.026)
        top = zr + row_h
        # 칸 안 어두운 바탕 + 윗단 밑면의 숨은 LED와 그 번짐
        for k in range(26):
            z = top - 0.004 - k * 0.003
            c = 7 + int(80 * math.exp(-k / 5))
            d.rectangle([0, Y(z), w, Y(z - 0.003)], fill=(c, c + 3, c + 6, 255))
        d.rectangle([0, Y(top), w, Y(top - 0.004)], fill=(235, 240, 250, 255))
        for bi in range(len(edges) - 1):
            a, b = edges[bi] + 0.016, edges[bi + 1] - 0.012
            s = a + 0.004
            while s + pack_w <= b:
                n = int(RNG.integers(2, 5))
                col = jitter(pick_brand(), 10)
                for j in range(n):
                    if s + pack_w > b:
                        break
                    if RNG.random() < 0.045:
                        # 빈 자리: 안쪽에 어두운 갑이 조금 보인다
                        t = pack_tile(pack_w * TEX * 0.92, pack_h * TEX * 0.9, col, dim=0.32)
                        im.alpha_composite(t, (int(X(s) + 2), int(Y(rail[1] + pack_h * 0.95))))
                    else:
                        t = pack_tile(pack_w * TEX, pack_h * TEX, tuple(int(min(255, c * RNG.uniform(0.9, 1.05))) for c in col))
                        ox, oy = RNG.uniform(-1.5, 1.5), RNG.uniform(-2.5, 0)
                        im.alpha_composite(t, (int(X(s) + ox), int(Y(rail[1] + pack_h) + oy)))
                    if j == 0:  # 묶음마다 아크릴 칸막이
                        xg = X(s - gap / 2)
                        dg.line([xg, Y(rail[1] + pack_h + 0.004), xg, Y(rail[1])], fill=(220, 240, 255, 70), width=2)
                    s += pack_w + gap
        # 갑 앞 아크릴 앞턱
        dg.rectangle([0, Y(rail[1] + 0.024), w, Y(rail[1] + 0.022)], fill=(230, 245, 255, 60))
        dg.rectangle([0, Y(rail[1] + 0.022), w, Y(rail[1])], fill=(200, 225, 240, 22))
        # 가격 레일: 남색 광택(위 LED, 가운데 하이라이트, 아래 어둡게)
        for k in range(int(Y(rail[0]) - Y(rail[1])) + 1):
            t = k / max(1, Y(rail[0]) - Y(rail[1]))
            gl = math.exp(-((t - 0.3) / 0.12) ** 2)
            c = (int(20 + 50 * gl - 8 * t), int(28 + 60 * gl - 8 * t), int(58 + 80 * gl - 10 * t))
            d.line([0, Y(rail[1]) + k, w, Y(rail[1]) + k], fill=c + (255,))
        d.rectangle([0, Y(rail[1]), w, Y(rail[1] - 0.003)], fill=(120, 195, 255, 255))
        for bi in range(len(edges) - 1):
            a, b = edges[bi] + 0.016, edges[bi + 1] - 0.012
            s = a + 0.004
            while s + pack_w <= b:
                d.rectangle([X(s + 0.009), Y(rail[1] - 0.006), X(s + pack_w - 0.009), Y(rail[0] + 0.005)], fill=jitter((222, 228, 226), 6) + (255,))
                d.rectangle([X(s + 0.014), Y(rail[1] - 0.010), X(s + pack_w - 0.02), Y(rail[1] - 0.013)], fill=(70, 70, 80, 255))
                s += pack_w + gap
    im.alpha_composite(glass)

    # 맨 위 조명 광고판: 칸 두 개씩 흐린 자주 / 하늘색. 가운데가 밝고 가장자리는 어둡게 번진다
    hz = (SHELF_Z[1] + 0.012, zt - 0.02)
    arr = np.asarray(im.convert("RGB")).astype(np.float32).copy()
    ink = Image.new("RGBA", im.size, (0, 0, 0, 0))
    di = ImageDraw.Draw(ink)
    h0, h1 = int(Y(hz[1])), int(Y(hz[0]))
    for bi in range(len(edges) - 1):
        a, b = int(X(edges[bi])), int(X(edges[bi + 1]))
        kind = (len(edges) - 2 - bi) // 2 % 2  # 끝(s1)부터 세어 두 칸씩
        c0 = np.array((150, 112, 150) if kind == 0 else (118, 168, 186), np.float32)
        c1 = np.array((112, 96, 146) if kind == 0 else (100, 150, 176), np.float32)
        yy = np.linspace(0, 1, h1 - h0)[:, None, None]
        xx = np.linspace(-1, 1, max(1, b - a))[None, :, None]
        base = c0 * (1 - yy) + c1 * yy
        glow = 0.72 + 0.42 * np.exp(-(xx / 0.7) ** 2) * np.exp(-((yy - 0.45) / 0.6) ** 2)
        arr[h0:h1, max(0, a):b] = (base * glow)[:, max(0, -a):]
        bh = h1 - h0
        bx = a + (b - a) * 0.10
        while bx < a + (b - a) * 0.6:
            ww = (b - a) * RNG.uniform(0.12, 0.22)
            di.rounded_rectangle([bx, h0 + bh * 0.2, bx + ww, h0 + bh * 0.5], radius=14, fill=(245, 250, 250, 160))
            bx += ww + (b - a) * RNG.uniform(0.02, 0.035)
        di.rounded_rectangle([a + (b - a) * 0.10, h0 + bh * 0.6, a + (b - a) * 0.5, h0 + bh * 0.7], radius=5, fill=(245, 250, 250, 120))
        dx = a + (b - a) * 0.76
        dev = (35, 35, 50, 200) if kind == 0 else (235, 240, 245, 200)
        di.rounded_rectangle([dx, h0 + bh * 0.12, dx + 0.035 * TEX, h1 - bh * 0.1], radius=14, fill=dev)
    im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).convert("RGBA")
    im.alpha_composite(ink.filter(ImageFilter.GaussianBlur(5)))
    d = ImageDraw.Draw(im)
    # 광고판 테두리
    d.rectangle([0, Y(zt), w, Y(hz[1])], fill=(200, 206, 208))
    d.rectangle([0, Y(hz[0]), w, Y(SHELF_Z[1] - 0.004)], fill=(186, 192, 196))

    # 칸 테두리: 흰·은색 몰딩 + 칸 안쪽 양옆에 칸마다 다른 색 네온
    for bi in range(len(edges) - 1):
        neon = NEON[(len(edges) - 2 - bi) % len(NEON)]
        a, b = X(edges[bi] + 0.011), X(edges[bi + 1] - 0.011)
        d.rectangle([a, Y(SHELF_Z[1]), a + 10, Y(SHELF_Z[0])], fill=neon)
        d.rectangle([b - 10, Y(SHELF_Z[1]), b, Y(SHELF_Z[0])], fill=neon)
    for e in edges:
        end = abs(e - s1) < 1e-6
        mw = 0.03 if end else 0.022
        a, b = X(e - mw / 2), X(e + mw / 2)
        if end:
            a, b = X(e - mw), X(e)
        for k in range(int(b - a) + 1):  # 둥근 몰딩: 가운데 밝고 양끝 어둡게
            t = k / max(1, b - a)
            c = int(150 + 95 * math.sin(math.pi * t) ** 0.6)
            d.line([a + k, Y(zt), a + k, Y(SHELF_Z[0] - 0.018)], fill=(c, c + 3, c + 4))

    # 위 모서리 노란 스티커(검은 원 안 「19」, 빨간 사선). 끝(s1) 쪽 광고판 아래 모서리
    sx1 = X(s1 - 0.04)
    sx0 = sx1 - 0.2 * TEX
    sy0, sy1 = Y(hz[0] + 0.05), Y(hz[0] + 0.005)
    d.rectangle([sx0, sy0, sx1, sy1], fill=(236, 205, 50))
    cx, cy, r = sx0 + (sy1 - sy0) * 0.6, (sy0 + sy1) / 2, (sy1 - sy0) * 0.38
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(20, 20, 20))
    d.rectangle([cx - r * 0.45, cy - r * 0.4, cx - r * 0.3, cy + r * 0.4], fill=(240, 240, 240))
    d.ellipse([cx - r * 0.15, cy - r * 0.42, cx + r * 0.45, cy + r * 0.1], outline=(240, 240, 240), width=3)
    d.line([cx - r * 0.75, cy + r * 0.75, cx + r * 0.75, cy - r * 0.75], fill=(225, 30, 30), width=5)
    d.rounded_rectangle([cx + r * 1.6, cy - 6, sx1 - 10, cy + 6], radius=4, fill=(40, 40, 40))

    tex = np.asarray(im.convert("RGB").filter(ImageFilter.GaussianBlur(TEX_BLUR))).astype(np.float32)
    return np.clip(tex, 0, 255)


def bilinear(tex, px, py):
    h, w = tex.shape[:2]
    px = np.clip(px, 0, w - 1.001)
    py = np.clip(py, 0, h - 1.001)
    x0, y0 = px.astype(int), py.astype(int)
    fx, fy = (px - x0)[..., None], (py - y0)[..., None]
    a = tex[y0, x0] * (1 - fx) + tex[y0, x0 + 1] * fx
    b = tex[y0 + 1, x0] * (1 - fx) + tex[y0 + 1, x0 + 1] * fx
    return a * (1 - fy) + b * fy


def slab_mask(points, x0, x1, y1):
    """하부장 상판 선 아래(원래 그림을 살릴 곳) = 0, 위 = 1. 슈퍼샘플 격자 크기"""
    m = Image.new("L", (int(math.ceil(x1 * SS)) - int(x0 * SS), y1 * SS), 255)
    pts = [((x - x0) * SS, y * SS) for x, y in points]
    pts = [(pts[0][0] - 40, pts[0][1])] + pts + [(pts[-1][0] + 40, pts[-1][1]), (pts[-1][0] + 40, y1 * SS + 10), (pts[0][0] - 40, y1 * SS + 10)]
    ImageDraw.Draw(m).polygon(pts, fill=0)
    return np.asarray(m.filter(ImageFilter.GaussianBlur(SS * 0.7))).astype(np.float32) / 255


def render_side(name, cfg, grid, prof):
    Y1 = 640
    x0, x1 = cfg["x"]
    xs, ys, lon, v = pix_dirs(x0, x1, Y1)
    LON, V = np.meshgrid(lon, v)
    along = np.abs(np.sin(LON))     # 벽을 따라 바깥쪽
    toward = -np.cos(LON)           # 뒷벽 쪽 (양수)
    D = cfg["dist"]

    # 1) 진열장 앞면
    dc = D - CAB_DEPTH
    tc = dc / toward
    sc, zc = tc * along, EYE + V * tc
    s1 = cfg["cab_end"]
    cab = (sc >= CAB_START) & (sc <= s1) & (zc >= CAB_Z[0]) & (zc <= CAB_Z[1])

    # 2) 뒷벽
    tw = D / toward
    sw, zw = tw * along, EYE + V * tw
    back = (sw <= cfg["corner"]) & ~cab

    # 3) 옆벽 (오른쪽만): 모서리 너머
    tsd = cfg["corner"] / along
    zs = EYE + V * tsd
    side = (sw > cfg["corner"]) & ~cab & cfg["side_wall"]

    col = np.zeros(LON.shape + (3,), np.float32)
    cover = np.zeros(LON.shape, np.float32)

    # 빈 벽
    wc = sample_profile(grid, prof, zw) * cfg["gain"] * 0.97
    sh = np.ones_like(zw)
    # 진열장 끝 옆 그림자(진열장 높이 안), 모서리·천장 쪽 그늘
    beyond = np.clip(sw - s1, 0, None)
    sh *= 1 - 0.38 * np.exp(-beyond / 0.07) * ((zw > CAB_Z[0]) & (zw < CAB_Z[1] + 0.03)) * (sw > s1 - 0.01)
    sh *= 1 - 0.18 * np.exp(-np.clip(cfg["corner"] - sw, 0, None) / 0.12)
    sh *= 1 - 0.10 * np.exp(-np.clip(CEIL - zw, 0, None) / 0.10)
    # 광고판 아래로 떨어지는 옅은 빛 번짐은 없음. 진열장 위 빈 벽은 형광등에 조금 더 밝다
    sh *= 1 + 0.05 * np.clip((zw - CAB_Z[1]) / 0.5, 0, 1)
    wc *= sh[..., None]
    col[back] = wc[back]
    cover[back & (zw <= CEIL)] = 1

    if cfg["side_wall"]:
        sc_ = sample_profile(grid, prof, zs)
        sc_ *= (1 - 0.15 * np.exp(-np.clip(sw - cfg["corner"], 0, None) / 0.5))[..., None]
        col[side] = sc_[side]
        cover[side & (zs <= CEIL)] = 1

    # 진열장
    tex = cabinet_texture(CAB_START, s1)
    px = (sc - CAB_START) * TEX
    py = (CAB_Z[1] - zc) * TEX
    cc = bilinear(tex, px, py)
    col[cab] = cc[cab]
    cover[cab] = 1

    # 하부장 상판 아래, 왼쪽 모서리 기둥 너머는 원래 그림
    cover *= slab_mask(cfg["slab"], x0, x1, Y1)
    if name == "left":
        cover *= np.clip((x1 - xs[None, :]) * 2, 0, 1)
    else:
        cover *= np.clip((xs[None, :] - x0) * 2, 0, 1)

    # 슈퍼샘플 → 픽셀
    hh, ww = LON.shape[0] // SS, LON.shape[1] // SS
    def down(a):
        a = a[: hh * SS, : ww * SS]
        return a.reshape(hh, SS, ww, SS, *a.shape[2:]).mean((1, 3))
    premul = down(col * cover[..., None])
    alpha = down(cover)
    rgb = np.where(alpha[..., None] > 1e-4, premul / np.maximum(alpha[..., None], 1e-4), 0)
    cabpx = down(cab.astype(np.float32) * cover)
    return int(x0 * SS) // SS, rgb, alpha, cabpx


def grade(rgb, cabw):
    """진열장 쪽 색을 배경의 청록빛·밝기에 맞춘다 (벽은 이미 배경에서 딴 색)"""
    g = rgb.copy()
    lum = g.mean(-1, keepdims=True)
    g = lum + (g - lum) * 0.95                         # 채도는 원본 과자 선반 수준
    g = g * np.array([0.84, 0.98, 0.97])               # 청록 캐스트
    g = np.array([2, 9, 8]) + g * (1 - np.array([2, 9, 8]) / 255)  # 검정 살짝 들어올림
    g = g * 0.86
    w = cabw[..., None]
    return rgb * (1 - w) + g * w


def main():
    src = Image.open(SRC).convert("RGB")
    grid, prof = wall_profile(src)
    canvas = np.zeros((H, W, 4), np.float32)
    for name, cfg in SIDES.items():
        x0, rgb, alpha, cabpx = render_side(name, cfg, grid, prof)
        rgb = grade(rgb, np.clip(cabpx / np.maximum(alpha, 1e-4), 0, 1))
        h, w = alpha.shape
        canvas[:h, x0 : x0 + w, :3] = rgb
        canvas[:h, x0 : x0 + w, 3] = alpha

    # 빛 번짐(광고판·LED·네온), 약한 블러, 노이즈
    rgb = canvas[..., :3]
    a = canvas[..., 3:]
    bright = np.clip((rgb.max(-1, keepdims=True) - 200) / 55, 0, 1) * rgb * a
    glow = np.asarray(Image.fromarray(np.clip(bright, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(4))).astype(np.float32)
    rgb = rgb + glow * 0.35 * (a > 0)
    blurred = np.asarray(Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.35))).astype(np.float32)
    rgb = blurred + RNG.normal(0, 2.6, rgb.shape).astype(np.float32)
    # 큰 얼룩(벽 페인트 고르지 않음)
    blot = np.asarray(Image.fromarray((RNG.random((H // 16, W // 16)) * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC)).astype(np.float32)
    rgb *= (0.975 + 0.05 * blot / 255)[..., None]
    rgb *= a > 0  # 투명한 곳은 색도 0 (파일 크기)
    out = np.concatenate([np.clip(rgb, 0, 255), a * 255], -1).round().astype(np.uint8)
    im = Image.fromarray(out, "RGBA")
    im.save(OUT.with_suffix(".png"), optimize=True)
    im.save(OUT.with_suffix(".webp"), "WEBP", quality=90, alpha_quality=100, method=6)
    for ext in (".png", ".webp"):
        print(OUT.with_suffix(ext).relative_to(ROOT))


if __name__ == "__main__":
    main()
