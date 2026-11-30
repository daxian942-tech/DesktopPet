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


def cover(im, focus_x=0.5):
    sw, sh = im.size
    scale = max(W / sw, H / sh)
    nw, nh = int(sw * scale) + 1, int(sh * scale) + 1
    im = im.resize((nw, nh), Image.Resampling.LANCZOS)
    x = int((nw - W) * focus_x)
    y = (nh - H) // 2
    return im.crop((x, y, x + W, y + H))


NAMES = [
    "github_repo", "dl_home", "dl_github", "monitor", "demo_frog",
    "demo_duo", "demo_settings", "demo_cat", "demo_final",
]
SRC = {}
for n in NAMES:
    p = SHOTS / (f"{n}.png" if n == "github_repo" else f"{n}.jpg")
    SRC[n] = Image.open(p).convert("RGB")

# (shot, 横向裁切焦点, 画中画裁切区, 画中画标签, 关键词)
SCENES = [
    ("github_repo", 0.50, (1280, 140, 1720, 390), "Star 2", ["开源", "MIT", "GitHub"]),
    ("demo_frog", 0.50, (950, 220, 1300, 420), "桌面养成", ["键盘猫", "桌面养成"]),
    ("github_repo", 0.50, (1280, 700, 1720, 950), "技术栈", ["Tauri", "Rust", "TypeScript"]),
    ("dl_github", 0.32, (330, 400, 900, 720), "几 MB", ["几 MB", "启动快"]),
    ("demo_duo", 0.50, (600, 220, 1100, 500), "互动", ["喂食", "洗澡", "跳跃", "摸头"]),
    ("demo_duo", 0.50, (200, 0, 700, 214), "实时监控", ["CPU", "内存", "网速", "流量"]),
    ("demo_settings", 0.50, (200, 70, 760, 385), "13 种动物", ["13 种动物", "黑猫 / 奶蛙"]),
    ("github_repo", 0.50, (1280, 140, 1720, 390), "MIT 协议", ["MIT 协议", "源码公开"]),
    ("github_repo", 0.50, (340, 180, 780, 428), "仓库结构", ["下载页", "演示视频", "提交记录"]),
    ("dl_github", 0.32, (330, 400, 900, 720), "Releases", ["Releases", "v1.0.5"]),
    ("github_repo", 0.50, (1280, 450, 1720, 700), "点个 Star", ["Star", "支持项目"]),
    ("demo_final", 0.50, (600, 250, 1150, 560), "持续更新", ["持续更新"]),
]

FULL_DARK = []
INSETS = []
for shot, fx, crop, _, _ in SCENES:
    FULL_DARK.append(Image.blend(cover(SRC[shot], fx), BLACK, 0.16))
    INSETS.append(SRC[shot].crop(crop).resize((400, 225), Image.Resampling.LANCZOS))
INSET_MASK = rounded_mask((400, 225), 14)

# 静态包装层：顶部/底部渐变 + 品牌牌 + 章节牌底
CHROME = Image.new("RGBA", (W, H), (0, 0, 0, 0))
cd = ImageDraw.Draw(CHROME)
for y in range(0, 160):
    a = int(150 * (1 - y / 160))
    cd.line((0, y, W, y), fill=(0, 0, 0, a))
for y in range(760, H):
    p = (y - 760) / (H - 760)
    cd.line((0, y, W, y), fill=(0, 0, 0, int(242 * p ** 1.05)))
cd.rounded_rectangle((48, 26, 404, 88), radius=31, fill=(0, 0, 0, 168))
cd.rounded_rectangle((64, 44, 78, 58), radius=3, fill=(*ACCENT, 255))
cd.text((90, 36), "DesktopPet", font=font(22, True), fill=(*INK, 255))
cd.text((90, 64), "GitHub 开源项目", font=font(13), fill=(*MUTED, 255))
cd.rounded_rectangle((1550, 26, 1872, 88), radius=31, fill=(0, 0, 0, 168))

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
    draw_progress(d, t)
    return base.convert("RGB")


def render(t):
    if t >= SEGS[-1]["start"]:
        return render_end(t)

    idx = scene_at(t)
    shot, fx, crop, label, chips = SCENES[idx]
    seg = SEGS[idx]
    local = t - seg["start"]

    base = FULL_DARK[idx].copy().convert("RGBA")
    base.alpha_composite(CHROME)
    d = ImageDraw.Draw(base)

    # 章节
    d.text((1848, 66), chapter_of(idx), font=font(18, True), fill=ACCENT, anchor="rm")

    # 画中画：滑入 12px，无光影
    slide = clamp(local / 0.3)
    ix = 1450 + int(16 * (1 - slide))
    iy = 555
    base.paste(INSETS[idx], (ix, iy), INSET_MASK)
    d.rounded_rectangle((ix, iy, ix + 400, iy + 225), radius=14, outline=ACCENT, width=2)
    lf = font(17, True)
    lw = int(d.textlength(label, font=lf)) + 24
    d.rounded_rectangle((ix + 10, iy + 10, ix + 10 + lw, iy + 42), radius=16,
                        fill=(6, 12, 16, 255), outline=(47, 93, 88), width=1)
    d.text((ix + 22, iy + 17), label, font=lf, fill=ACCENT)

    draw_chips(d, chips)
    draw_subtitle(d, idx)
    draw_progress(d, t)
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
