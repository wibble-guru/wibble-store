"""
매장 밖 배경(src/assets/store/outside.webp)에 자동문을 그려 넣어 닫힘·열림 두 장을 만든다.

    python3 3d/outside_door.py   # 저장소 루트에서

결과: src/assets/store/outside_doorClosed.webp, outside_doorOpen.webp

문 자리는 build_store.py의 DOOR_Y(2.0–3.8m) = 바 테이블·스툴 바로 옆 유리 칸이다.
outside.webp는 flee-look-back 가이드 렌더로 만든 그림이라 그 칸이 x 1059–1195 에 있다.
모델처럼 문짝 높이 2.4m(천장 3.0m), 그 위에 자동문 구동부 상자와 센서, 위로 고정 유리.
열린 문은 문짝 두 장이 양옆 고정 유리 앞으로 밀려나고, 가운데는 유리가 없어진다.
"""
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src/assets/store/outside.webp"
OUT = ROOT / "src/assets/store"

S = 4  # 슈퍼샘플링 배율 (가장자리 계단 없애기)

# 문 칸 (그림 픽셀). 양옆 고정 프레임 안쪽 가장자리
X0, X1 = 1059.0, 1195.0
XM = (X0 + X1) / 2
LEAF_W = XM - X0
TOP0, TOP1 = 402.0, 392.5    # 유리 위 가장자리 (왼쪽, 오른쪽)
BOT0, BOT1 = 724.0, 737.5    # 유리 아래 가장자리 = 하단 프레임 윗면
SILL0, SILL1 = 734.0, 751.0  # 하단 프레임 아랫면

DOOR_T = 0.80                # 문짝 높이 2.4m / 유리 3.0m
HEAD_T = (0.80, 0.85)        # 구동부 상자

FRAME = (30, 40, 36, 255)
FRAME_HI = (92, 112, 104, 255)


def _lerp(a, b, k):
    return a + (b - a) * k


def top(x):
    return _lerp(TOP0, TOP1, (x - X0) / (X1 - X0))


def bot(x):
    return _lerp(BOT0, BOT1, (x - X0) / (X1 - X0))


def sill(x):
    return _lerp(SILL0, SILL1, (x - X0) / (X1 - X0))


def pt(x, t):
    """유리면 위의 점. t = 0 유리 아래 가장자리, 1 위 가장자리"""
    return (x, bot(x) + t * (top(x) - bot(x)))


def quad(x0, x1, t0, t1):
    return [pt(x0, t0), pt(x1, t0), pt(x1, t1), pt(x0, t1)]


class Layer:
    """슈퍼샘플링해서 그린 뒤 줄여 원본에 얹는 RGBA 층"""

    def __init__(self, size):
        self.size = size
        self.im = Image.new("RGBA", (size[0] * S, size[1] * S), (0, 0, 0, 0))
        self.d = ImageDraw.Draw(self.im)

    def poly(self, pts, fill):
        self.d.polygon([(x * S, y * S) for x, y in pts], fill=fill)

    def line(self, pts, fill, width):
        self.d.line([(x * S, y * S) for x, y in pts], fill=fill, width=max(1, round(width * S)))

    def ellipse(self, cx, cy, r, fill):
        self.d.ellipse([(cx - r) * S, (cy - r) * S, (cx + r) * S, (cy + r) * S], fill=fill)

    def result(self, blur=0):
        im = self.im.resize(self.size, Image.LANCZOS)
        return im.filter(ImageFilter.GaussianBlur(blur)) if blur else im


def mask(size, pts, feather=0.0):
    m = Image.new("L", (size[0] * S, size[1] * S), 0)
    ImageDraw.Draw(m).polygon([(x * S, y * S) for x, y in pts], fill=255)
    m = m.resize(size, Image.LANCZOS)
    return m.filter(ImageFilter.GaussianBlur(feather)) if feather else m


def leaf(L, x0, x1, inner_left):
    """문짝 한 장: 얇은 알루미늄 테두리 + 겹친 유리 + 안전 띠. inner_left = 맞닿는 쪽(굵은 세로대)이 왼쪽"""
    # 유리 한 겹 더: 아주 옅게 어둡고 푸르게
    L.poly(quad(x0, x1, 0.0, DOOR_T), (12, 30, 26, 34))
    # 비스듬한 반사 한 줄기
    w = x1 - x0
    L.poly([pt(x0 + w * 0.15, 0.30), pt(x0 + w * 0.38, 0.30), pt(x0 + w * 0.62, 0.74), pt(x0 + w * 0.39, 0.74)], (210, 235, 228, 16))
    # 안전 띠 (서리 유리 스티커) 1.0–1.1m
    L.poly(quad(x0 + 3, x1 - 3, 0.335, 0.365), (225, 236, 232, 92))
    # 테두리: 위·아래 레일, 바깥 세로대, 맞닿는 세로대(굵게)
    L.poly(quad(x0, x1, DOOR_T - 0.014, DOOR_T), FRAME)
    L.poly(quad(x0, x1, 0.0, 0.032), FRAME)
    L.line([pt(x0, 0.032), pt(x1, 0.032)], FRAME_HI, 0.8)
    meet = (x0, x0 + 4.2) if inner_left else (x1 - 4.2, x1)
    outer = (x1 - 2.6, x1) if inner_left else (x0, x0 + 2.6)
    for a, b in (meet, outer):
        L.poly(quad(a, b, 0.0, DOOR_T), FRAME)
    hi = meet[1] - 0.6 if inner_left else meet[0] + 0.6
    L.line([pt(hi, 0.03), pt(hi, DOOR_T - 0.014)], FRAME_HI, 0.8)


def header(L):
    """문 위 구동부 상자와 센서. 센서 표시등은 켜져 있다 (대본: 센서 표시등이 계속 켜져 있다)"""
    L.poly(quad(X0, X1, HEAD_T[0], HEAD_T[1]), (34, 44, 40, 255))
    L.line([pt(X0, HEAD_T[0] + 0.002), pt(X1, HEAD_T[0] + 0.002)], FRAME_HI, 1.0)
    L.line([pt(X0, HEAD_T[1]), pt(X1, HEAD_T[1])], (20, 26, 24, 255), 1.0)
    # 센서: 가운데 아래로 살짝 튀어나온 검은 상자
    L.poly(quad(XM - 9, XM + 9, HEAD_T[0] - 0.012, HEAD_T[0] + 0.01), (16, 20, 19, 255))


def sensor_glow(base):
    x, y = pt(XM + 5, HEAD_T[0] - 0.002)
    L = Layer(base.size)
    L.ellipse(x, y, 5.0, (255, 90, 60, 70))
    glow = L.result(blur=2.5)
    L = Layer(base.size)
    L.ellipse(x, y, 1.3, (255, 170, 140, 255))
    base.alpha_composite(glow)
    base.alpha_composite(L.result())


def closed(src):
    im = src.copy()
    L = Layer(im.size)
    leaf(L, X0, XM, inner_left=False)
    leaf(L, XM, X1, inner_left=True)
    header(L)
    im.alpha_composite(L.result())
    sensor_glow(im)
    return im


def opened(src):
    im = src.copy()
    size = im.size
    # 1) 가운데 유리를 걷어 낸다: 반사·뿌연 기운이 빠져 안쪽이 더 또렷하고 밝다
    hole = quad(X0 + 1, X1 - 1, 0.0, DOOR_T - 0.004)
    clear = ImageEnhance.Contrast(im.convert("RGB")).enhance(1.22)
    clear = ImageEnhance.Brightness(clear).enhance(1.10)
    clear = ImageEnhance.Color(clear).enhance(1.12)
    clear = ImageChops.multiply(clear, Image.new("RGB", size, (250, 255, 252)))
    im.paste(clear.convert("RGBA"), (0, 0), mask(size, hole, feather=0.8))

    # 2) 하단 프레임 자리 → 바닥 레일만 남은 문턱 (안쪽 바닥이 이어 보인다)
    L = Layer(size)
    L.poly([pt(X0 + 1, 0.0), pt(X1 - 1, 0.0), (X1 - 1, sill(X1 - 1)), (X0 + 1, sill(X0 + 1))], (96, 124, 112, 235))
    L.line([pt(X0 + 1, 0.0), pt(X1 - 1, 0.0)], (40, 52, 47, 255), 1.6)
    L.line([(X0 + 1, sill(X0 + 1) - 3.5), (X1 - 1, sill(X1 - 1) - 3.5)], (165, 192, 182, 200), 1.0)
    im.alpha_composite(L.result())

    # 3) 열린 문으로 새어 나온 형광등 빛이 젖은 보도에 번진다 (밖 = 그림 왼쪽 아래 방향)
    out = (-118.0, 19.0)
    a, b = (X0, sill(X0)), (X1, sill(X1))
    spill = [a, b, (b[0] + out[0] * 1.15, b[1] + out[1] * 1.15 + 14), (a[0] + out[0] * 1.35, a[1] + out[1] * 1.35 + 4)]
    m = mask(size, spill, feather=14)
    lit = ImageChops.screen(im.convert("RGB"), Image.new("RGB", size, (70, 98, 90)))
    im.paste(lit.convert("RGBA"), (0, 0), m.point(lambda v: int(v * 0.55)))

    # 4) 문짝 두 장이 양옆 고정 유리 앞으로 밀려나 있다. 맞닿는 세로대가 문틈에 조금 남는다
    L = Layer(size)
    lip = 5.0
    leaf(L, X0 - LEAF_W + lip, X0 + lip, inner_left=False)
    leaf(L, X1 - lip, X1 + LEAF_W - lip, inner_left=True)
    header(L)
    im.alpha_composite(L.result())
    sensor_glow(im)
    return im


def main():
    src = Image.open(SRC).convert("RGBA")
    for name, im in (("outside_doorClosed", closed(src)), ("outside_doorOpen", opened(src))):
        path = OUT / f"{name}.webp"
        im.convert("RGB").save(path, "WEBP", quality=88, method=6)
        print(path.relative_to(ROOT))


if __name__ == "__main__":
    main()
