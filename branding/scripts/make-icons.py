"""EcomPilot 图标生成：BDZD 波形标（深色圆角方块 + 波线 + 白色落点），配色和路径取自 branding/brand.json 的 mark。

用法：python branding/scripts/make-icons.py
需要 Pillow（pip install pillow）。不往 ZCode 依赖里加包。
24 像素及以下用小尺寸版（线更粗、点更大、去掉描边），与 BDZD 设计套件的规则一致。
macOS 的 .icns 暂不生成（M0 只做 Windows）。
"""
import json
import re
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
BUILD = ROOT / "packages" / "desktop" / "build"
brand = json.loads((ROOT / "branding" / "brand.json").read_text(encoding="utf-8"))
mark = brand["mark"]


def path_points(d: str, steps: int = 48) -> list[tuple[float, float]]:
    """只支持 BDZD 标用到的 M / C / S 绝对命令，把三次贝塞尔曲线采样成折线。"""
    tokens = re.findall(r"[MCS]|-?\d+(?:\.\d+)?", d)
    pts: list[tuple[float, float]] = []
    cur = (0.0, 0.0)
    last_ctrl = None
    i = 0
    cmd = ""
    while i < len(tokens):
        if tokens[i] in "MCS":
            cmd = tokens[i]
            i += 1
        nums = lambda n: [float(t) for t in tokens[i : i + n]]
        if cmd == "M":
            x, y = nums(2)
            i += 2
            cur = (x, y)
            pts.append(cur)
            last_ctrl = None
            continue
        if cmd == "C":
            x1, y1, x2, y2, x, y = nums(6)
            i += 6
        else:  # S：第一个控制点是上一段第二控制点关于当前点的反射
            x2, y2, x, y = nums(4)
            i += 4
            if last_ctrl is None:
                x1, y1 = cur
            else:
                x1, y1 = 2 * cur[0] - last_ctrl[0], 2 * cur[1] - last_ctrl[1]
        x0, y0 = cur
        for k in range(1, steps + 1):
            t = k / steps
            mt = 1 - t
            px = mt**3 * x0 + 3 * mt**2 * t * x1 + 3 * mt * t**2 * x2 + t**3 * x
            py = mt**3 * y0 + 3 * mt**2 * t * y1 + 3 * mt * t**2 * y2 + t**3 * y
            pts.append((px, py))
        last_ctrl = (x2, y2)
        cur = (x, y)
    return pts


def render(size: int, small: bool) -> Image.Image:
    ss = 4  # 超采样后缩小，边缘更平滑
    big = size * ss
    k = big / mark["viewBox"]
    im = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    radius = mark["tileRadius"] * k
    if small:
        d.rounded_rectangle([0, 0, big - 1, big - 1], radius=radius, fill=mark["tile"])
    else:
        d.rounded_rectangle([0, 0, big - 1, big - 1], radius=radius, fill=mark["tile"], outline=mark["tileBorder"], width=max(1, round(k)))
    wave = mark["smallWavePath"] if small else mark["wavePath"]
    stroke = (mark["smallWaveStroke"] if small else mark["waveStroke"]) * k
    # 沿曲线密集盖圆点画线：线宽均匀、圆头线帽，转弯处不会出现折线锯齿。
    pts = [(x * k, y * k) for x, y in path_points(wave, steps=400)]
    r = stroke / 2
    for x, y in pts:
        d.ellipse([x - r, y - r, x + r, y + r], fill=mark["wave"])
    cx, cy, cr = mark["smallDot"] if small else mark["dot"]
    d.ellipse([(cx - cr) * k, (cy - cr) * k, (cx + cr) * k, (cy + cr) * k], fill=mark["dotColor"])
    return im.resize((size, size), Image.LANCZOS)


def main() -> None:
    master = render(1024, small=False)
    for name in ("icon.png", "icon_installer.png", "icon_windows.png"):
        master.save(BUILD / name)
    for s in (16, 24, 32, 48, 64, 128, 256, 512, 1024):
        render(s, small=s <= 24).save(BUILD / "icons" / f"{s}x{s}.png")
    ico_sizes = (16, 24, 32, 48, 64, 128, 256)
    frames = [render(s, small=s <= 24) for s in ico_sizes]
    frames[-1].save(BUILD / "icon.ico", sizes=[(s, s) for s in ico_sizes], append_images=frames[:-1])
    render(256, small=False).save(BUILD / "icon_installer.ico", sizes=[(256, 256)])
    print("[icons] 已生成", BUILD)


if __name__ == "__main__":
    main()
