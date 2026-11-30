"""DesktopPet 项目介绍片：全屏铺满 / 男声快语速 / GitHub 项目介绍口吻。

1920x1080 / 30fps / H.264 + AAC，画面全部来自真实录屏与 GitHub 仓库截图。
"""
from pathlib import Path
import json
import subprocess

from PIL import Image, ImageDraw, ImageFont, ImageFilter

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
SHOTS = HERE / "shots"
AUDIO = HERE / "audio"
OUT = ROOT / "交付产物/DesktopPet-下载演示-58秒.mp4"
FFMPEG = r"C:/Users/23248/.workbuddy/binaries/ffmpeg-full/ffmpeg-9.0.1-essentials_build/bin/ffmpeg.exe"

W, H, FPS = 1920, 1080, 30
TIMING = json.loads((AUDIO / "timing.json").read_text(encoding="utf-8"))
SEGS = TIMING["segments"]
TOTAL = TIMING["totalSec"]
N = int(TOTAL * FPS)

BG = (7, 10, 15)
INK = (244, 249, 253)
MUTED = (150, 166, 183)
ACCENT = (55, 224, 200)
WARM = (245, 197, 66)
BLACK = Image.new("RGB", (W, H), (0, 0, 0))

FONTS = {}


def font(size, bold=False):
    key = (size, bold)
    if key not in FONTS:
        p = "C:/Windows/Fonts/msyhbd.ttc" if bold else "C:/Windows/Fonts/msyh.ttc"
        FONTS[key] = ImageFont.truetype(p, size)
    return FONTS[key]


def clamp(x, a=0.0, b=1.0):
    return max(a, min(b, x))


def rounded_mask(size, radius):
    m = Image.new("L", size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, size[0] - 1, size[1] - 1), radius=radius, fill=255)
    return m


def cover(im, focus_x=0.5, zoom=1.0):
    sw, sh = im.size
    scale = max(W / sw, H / sh) * zoom
    nw, nh = int(sw * scale) + 1, int(sh * scale) + 1
    im = im.resize((nw, nh), Image.Resampling.LANCZOS)
    x = int((nw - W) * focus_x)
    y = (nh - H) // 2
    return im.crop((x, y, x + W, y + H))


NAMES = [
    "github_repo", "dl_home", "dl_github", "monitor", "demo_frog",
    "demo_duo", "demo_settings", "demo_settings2", "demo_cat", "demo_final",
]
SRC = {}
for n in NAMES:
    p = SHOTS / (f"{n}.png" if n == "github_repo" else f"{n}.jpg")
    SRC[n] = Image.open(p).convert("RGB")

# (shot, 横向裁切焦点, 推近倍率)：开头猫+奶蛙，主体是演示，GitHub 只保留两处
SCENES = [
    ("demo_duo", 0.58, 1.60),
    ("demo_frog", 0.55, 1.55),
    ("demo_duo", 0.50, 1.45),
    ("demo_final", 0.55, 1.45),
    ("demo_frog", 0.45, 1.65),
    ("demo_duo", 0.50, 1.35),
    ("demo_cat", 0.50, 1.35),
    ("demo_settings", 0.50, 1.00),
    ("demo_settings2", 0.50, 1.00),
    ("demo_final", 0.50, 1.25),
    ("github_repo", 0.50, 1.00),
    ("dl_github", 0.32, 1.15),
    ("github_repo", 0.50, 1.00),
    ("demo_duo", 0.50, 1.15),
]

FULL_DARK = []
for shot, fx, zoom in SCENES:
    FULL_DARK.append(Image.blend(cover(SRC[shot], fx, zoom), BLACK, 0.16))


def build_hero():
    """干净的猫 + 奶蛙开场图，用工程现成透明素材合成，避免下载页文字干扰。"""
    hero = Image.new("RGBA", (W, H), (9, 13, 18, 255))
    hd = ImageDraw.Draw(hero)
    for y in range(H):
        p = y / H
        hd.line((0, y, W, y), fill=(int(9 + 4 * p), int(13 + 5 * p), int(18 + 6 * p), 255))
    for x in range(0, W, 64):
        hd.line((x, 0, x, H), fill=(16, 21, 27, 255))
    for y in range(0, H, 64):
        hd.line((0, y, W, y), fill=(16, 21, 27, 255))
    hd.rounded_rectangle((300, 864, 1620, 878), radius=7, fill=(35, 46, 57, 255))

    cat = Image.open(ROOT / "_video_assets/idle_3d.png").convert("RGBA")
    r = 620 / cat.height
    cat = cat.resize((int(cat.width * r), 620), Image.Resampling.LANCZOS)
    frog = Image.open(ROOT / "src/assets/naiwa/idle.png").convert("RGBA")
    r = 500 / frog.height
    frog = frog.resize((int(frog.width * r), 500), Image.Resampling.LANCZOS)
    hero.alpha_composite(cat, (340, 250))
    hero.alpha_composite(frog, (1080, 370))
    return hero.convert("RGB")


FULL_DARK[0] = build_hero()

# 只保留底部轻微压暗，保证字幕可读；不再有顶部角标/进度条
CHROME = Image.new("RGBA", (W, H), (0, 0, 0, 0))
cd = ImageDraw.Draw(CHROME)
for y in range(780, H):
    p = (y - 780) / (H - 780)
    cd.line((0, y, W, y), fill=(0, 0, 0, int(232 * p ** 1.05)))

# 结尾卡底图：GitHub 页压暗模糊，避免死黑
END_BG = Image.blend(cover(SRC["github_repo"]), BLACK, 0.86).filter(ImageFilter.GaussianBlur(7))


def chapter_of(idx):
    if idx <= 3:
        return "01 / 04 · 项目"
    if idx <= 6:
        return "02 / 04 · 功能"
    if idx <= 9:
        return "03 / 04 · 开源与下载"
    return "04 / 04 · 支持"


def scene_at(t):
    idx = 0
    for i, s in enumerate(SEGS):
        if t >= s["start"]:
            idx = i
        else:
            break
    return idx


def wrap(d, text, f, max_width):
    lines, cur = [], ""
    for ch in text:
        trial = cur + ch
        if d.textlength(trial, font=f) > max_width and cur:
            lines.append(cur)
            cur = ch
        else:
            cur = trial
    if cur:
        lines.append(cur)
    return lines


def draw_chip(d, x, y, text):
    f = font(22, True)
    w = int(d.textlength(text, font=f)) + 26
    d.rounded_rectangle((x, y, x + w, y + 38), radius=19,
                        fill=(8, 16, 20, 255), outline=(47, 93, 88, 255), width=1)
    d.text((x + 13, y + 7), text, font=f, fill=ACCENT)
    return w


def draw_subtitle(d, idx):
    sub = SEGS[idx]["text"]
    sf = font(46, True)
    lines = wrap(d, sub, sf, 1700)[:2]
    for i, line in enumerate(lines):
        d.text((W // 2, 930 + i * 60), line, font=sf, fill=INK,
               anchor="mm", stroke_width=2, stroke_fill=(0, 0, 0, 200))


def draw_chips(d, chips):
    f = font(22, True)
    gap = 12
    widths = [int(d.textlength(c, font=f)) + 26 for c in chips]
    total = sum(widths) + gap * (len(chips) - 1)
    x = (W - total) // 2
    for c, w in zip(chips, widths):
        draw_chip(d, x, 844, c)
        x += w + gap


def draw_progress(d, t):
    d.rounded_rectangle((60, 1048, 1860, 1054), radius=3, fill=(255, 255, 255, 40))
    d.rounded_rectangle((60, 1048, 60 + int(1800 * clamp(t / TOTAL)), 1054),
                        radius=3, fill=ACCENT)


def render_end(t):
    base = END_BG.copy().convert("RGBA")
    d = ImageDraw.Draw(base)
    d.text((W // 2, 240), "DesktopPet", font=font(112, True), fill=INK, anchor="mm")
    d.text((W // 2, 358), "开源桌面宠物 · 免费下载", font=font(48, True), fill=ACCENT, anchor="mm")
    d.text((W // 2, 414), "MIT License · Windows 安装版 / 绿色版", font=font(26),
           fill=MUTED, anchor="mm")

    d.rounded_rectangle((430, 500, 930, 600), radius=30, fill=ACCENT)
    d.text((680, 550), "安装版 EXE  ↓", font=font(40, True), fill=(8, 20, 18), anchor="mm")
    d.rounded_rectangle((990, 500, 1490, 600), radius=30,
                        fill=(26, 36, 46, 255), outline=(70, 86, 102), width=2)
    d.text((1240, 550), "绿色版 EXE  ↓", font=font(40, True), fill=INK, anchor="mm")

    d.text((W // 2, 700), "desktoppet-download-00048.app.workbuddy.host",
           font=font(34), fill=(208, 222, 235), anchor="mm")
    d.text((W // 2, 756), "GitHub: daxian942-tech/DesktopPet", font=font(28),
           fill=MUTED, anchor="mm")

    draw_subtitle(d, len(SEGS) - 1)
    return base.convert("RGB")


def render(t):
    if t >= SEGS[-1]["start"]:
        return render_end(t)

    idx = scene_at(t)
    base = FULL_DARK[idx].copy().convert("RGBA")
    base.alpha_composite(CHROME)
    d = ImageDraw.Draw(base)
    draw_subtitle(d, idx)
    return base.convert("RGB")


def main():
    print(f"rendering {N} frames @ {W}x{H} {FPS}fps ...")
    cmd = [
        FFMPEG, "-y", "-v", "error",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
        "-i", str(AUDIO / "soundtrack.wav"),
        "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "160k", "-shortest", str(OUT),
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    try:
        for i in range(N):
            proc.stdin.write(render(i / FPS).tobytes())
            if i % 300 == 0:
                print(f"  frame {i}/{N}", flush=True)
        proc.stdin.close()
        rc = proc.wait()
    except Exception:
        proc.kill()
        raise
    if rc != 0:
        raise RuntimeError(f"ffmpeg exit {rc}")
    print("saved", OUT, OUT.stat().st_size)


if __name__ == "__main__":
    main()
