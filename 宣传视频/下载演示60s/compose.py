"""下载演示宣传片：深色科技评测风 / 录屏截图 + 局部放大标注。

1920x1080 / 30fps / H.264 + AAC，全部画面来自两段真实录屏截图。
"""
from pathlib import Path
import json
import subprocess

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
SHOTS = HERE / "shots"
AUDIO = HERE / "audio"
OUT = ROOT / "交付产物/DesktopPet-下载演示-56秒.mp4"
FFMPEG = r"C:/Users/23248/.workbuddy/binaries/ffmpeg-full/ffmpeg-9.0.1-essentials_build/bin/ffmpeg.exe"

W, H, FPS = 1920, 1080, 30
TIMING = json.loads((AUDIO / "timing.json").read_text(encoding="utf-8"))
SEGS = TIMING["segments"]
TOTAL = TIMING["totalSec"]
N = int(TOTAL * FPS)

BG = (7, 10, 15)
PANEL = (12, 17, 24)
BORDER = (38, 49, 61)
INK = (242, 247, 251)
MUTED = (143, 160, 179)
ACCENT = (55, 224, 200)
WARM = (245, 197, 66)

CW, CH = 1380, 659
CARD_X, CARD_Y = 80, 190
RAIL_X = 1500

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


def build_bg():
    im = Image.new("RGBA", (W, H), (*BG, 255))
    d = ImageDraw.Draw(im)
    for x in range(0, W, 64):
        d.line((x, 0, x, H), fill=(255, 255, 255, 6))
    for y in range(0, H, 64):
        d.line((0, y, W, y), fill=(255, 255, 255, 6))
    return im


BACKGROUND = build_bg()

NAMES = [
    "dl_home", "dl_github", "monitor", "demo_frog", "demo_interact",
    "demo_settings", "demo_cat", "demo_duo", "demo_final",
]
SHOT = {n: Image.open(SHOTS / f"{n}.jpg").convert("RGB") for n in NAMES}

# step / 标题 / 关键词 / 截图 / 局部放大区域（原图 1852x884）/ 小窗标签
SCENES = [
    ("01", "先下载", ["GitHub", "Windows 版"], "dl_home", (300, 300, 640, 490), "下载入口"),
    ("01", "点绿色按钮", ["免费下载", "无需注册"], "dl_home", (300, 300, 640, 490), "下载按钮"),
    ("02", "选 Windows 版", ["安装版", "绿色版"], "dl_github", (330, 400, 900, 720), "两种版本"),
    ("03", "打开就能用", ["免安装", "直接运行"], "demo_frog", (950, 220, 1300, 420), "住进桌面"),
    ("03", "点它、摸它", ["气泡回应", "拖拽互动"], "demo_duo", (600, 220, 1100, 500), "互动反馈"),
    ("03", "设置与换装", ["角色", "大小", "透明度"], "demo_settings", (200, 70, 760, 385), "设置面板"),
    ("03", "实时监控", ["CPU", "内存", "网速", "流量"], "monitor", (180, 280, 560, 495), "悬浮监控条"),
    ("03", "换只黑猫", ["一键切换", "同一套监控"], "demo_cat", (620, 250, 1000, 465), "黑猫模式"),
    ("03", "双宠同屏", ["黑猫 + 奶蛙", "同时陪伴"], "demo_duo", (580, 230, 1150, 550), "双角色"),
    ("03", "安静陪伴", ["不打扰", "角落待着"], "demo_final", (600, 250, 1150, 560), "桌面陪伴"),
    ("04", "完全免费", ["持续更新", "无内购"], "dl_home", (180, 170, 520, 360), "免费开源"),
    ("04", "现在就下载", ["安装版", "绿色版"], "demo_duo", (580, 230, 1150, 550), "链接在下方"),
]

# 预缩放主图 / 小窗
CARD_IMAGES = []
INSETS = []
for _, _, _, name, crop, _ in SCENES:
    CARD_IMAGES.append(SHOT[name].resize((CW, CH), Image.Resampling.LANCZOS))
    INSETS.append(SHOT[name].crop(crop).resize((460, 259), Image.Resampling.LANCZOS))

CARD_MASK = rounded_mask((CW, CH), 20)
INSET_MASK = rounded_mask((460, 259), 14)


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


def draw_corners(d, box, color, length=16, width=2):
    x1, y1, x2, y2 = box
    d.line((x1, y1, x1 + length, y1), fill=color, width=width)
    d.line((x1, y1, x1, y1 + length), fill=color, width=width)
    d.line((x2 - length, y1, x2, y1), fill=color, width=width)
    d.line((x2, y1, x2, y1 + length), fill=color, width=width)
    d.line((x1, y2 - length, x1, y2), fill=color, width=width)
    d.line((x1, y2, x1 + length, y2), fill=color, width=width)
    d.line((x2 - length, y2, x2, y2), fill=color, width=width)
    d.line((x2, y2 - length, x2, y2), fill=color, width=width)


def draw_chip(d, x, y, text):
    f = font(20, True)
    w = int(d.textlength(text, font=f)) + 22
    d.rounded_rectangle((x, y, x + w, y + 34), radius=17,
                        fill=(24, 40, 44, 255), outline=(47, 93, 88, 255), width=1)
    d.text((x + 11, y + 6), text, font=f, fill=ACCENT)
    return w


def draw_end_card(base, t, start):
    d = ImageDraw.Draw(base)
    local = clamp((t - start) / 0.45)
    yoff = int(18 * (1 - local))

    d.text((W // 2, 300 + yoff), "DesktopPet", font=font(104, True), fill=INK, anchor="mm")
    d.text((W // 2, 410 + yoff), "让桌面热闹起来", font=font(48, True), fill=ACCENT, anchor="mm")
    d.text((W // 2, 470 + yoff), "完全免费 · 持续更新 · 黑猫与奶蛙", font=font(28),
           fill=MUTED, anchor="mm")

    d.rounded_rectangle((430, 590 + yoff, 950, 690 + yoff), radius=30, fill=ACCENT)
    d.text((690, 640 + yoff), "安装版 EXE  ↓", font=font(40, True), fill=(8, 20, 18), anchor="mm")
    d.rounded_rectangle((970, 590 + yoff, 1490, 690 + yoff), radius=30,
                        fill=(28, 38, 48), outline=(70, 86, 102), width=2)
    d.text((1230, 640 + yoff), "绿色版 EXE  ↓", font=font(40, True), fill=INK, anchor="mm")

    d.text((W // 2, 790 + yoff), "desktoppet-download-00048.app.workbuddy.host",
           font=font(32), fill=(206, 220, 233), anchor="mm")
    d.text((W // 2, 850 + yoff), "GitHub: daxian942-tech/DesktopPet",
           font=font(26), fill=MUTED, anchor="mm")


def render_end(t):
    base = BACKGROUND.copy()
    d = ImageDraw.Draw(base)
    d.rounded_rectangle((80, 62, 94, 76), radius=3, fill=ACCENT)
    d.text((108, 56), "DESKTPET", font=font(24, True), fill=INK)
    d.text((238, 62), "上手体验 / GETTING STARTED", font=font(16), fill=MUTED)
    draw_end_card(base, t, SEGS[-1]["end"])
    d = ImageDraw.Draw(base)
    d.rounded_rectangle((80, 1042, 1840, 1048), radius=3, fill=(30, 42, 54, 255))
    d.rounded_rectangle((80, 1042, 80 + int(1760 * clamp(t / TOTAL)), 1048), radius=3, fill=ACCENT)
    return base.convert("RGB")


def render(t):
    if t >= SEGS[-1]["end"]:
        return render_end(t)

    idx = scene_at(t)
    step, title, chips, name, crop, label = SCENES[idx]
    seg = SEGS[idx]
    local = t - seg["start"]

    base = BACKGROUND.copy()
    d = ImageDraw.Draw(base)

    # 顶栏
    d.rounded_rectangle((80, 62, 94, 76), radius=3, fill=ACCENT)
    d.text((108, 56), "DESKTPET", font=font(24, True), fill=INK)
    d.text((238, 62), "上手体验 / GETTING STARTED", font=font(16), fill=MUTED)
    d.text((1840, 58), f"STEP {step} / 04", font=font(18, True), fill=ACCENT, anchor="ra")
    mm, ss = divmod(int(t), 60)
    d.text((1840, 86), f"{mm:02d}:{ss:02d}", font=font(16), fill=MUTED, anchor="ra")
    d.line((80, 126, 1840, 126), fill=(255, 255, 255, 18), width=1)

    # 主卡片滑入（纯位移，无光影）
    slide = clamp(local / 0.35)
    cx = CARD_X + int(26 * (1 - slide))
    cy = CARD_Y

    d.rounded_rectangle((cx + 4, cy + 18, cx + CW + 4, cy + CH + 18), radius=24,
                        fill=(0, 0, 0, 110))
    card = CARD_IMAGES[idx]
    base.paste(card, (cx, cy), CARD_MASK)
    d.rounded_rectangle((cx, cy, cx + CW, cy + CH), radius=20, outline=BORDER, width=2)

    # 原图 crop 区域在主卡片上的四角高亮
    sx, sy = CW / 1852, CH / 884
    hx1 = cx + int(crop[0] * sx)
    hy1 = cy + int(crop[1] * sy)
    hx2 = cx + int(crop[2] * sx)
    hy2 = cy + int(crop[3] * sy)
    draw_corners(d, (hx1 - 4, hy1 - 4, hx2 + 4, hy2 + 4), ACCENT, length=18, width=3)

    # 右栏
    d.text((RAIL_X, 186), f"STEP {step}", font=font(18, True), fill=ACCENT)
    ty = 218
    for line in wrap(d, title, font(38, True), 340)[:2]:
        d.text((RAIL_X, ty), line, font=font(38, True), fill=INK)
        ty += 48

    cy_chip = ty + 12
    for chip in chips:
        w = draw_chip(d, RAIL_X, cy_chip, chip)
        cy_chip += 42
        if cy_chip > 420:
            break

    # 局部放大：卡片右下角的大画中画
    inset_x = CARD_X + 860
    inset_y = CARD_Y + 380 + int(14 * (1 - slide))
    d.rounded_rectangle((inset_x + 5, inset_y + 9, inset_x + 465, inset_y + 268), radius=18,
                        fill=(0, 0, 0, 130))
    base.paste(INSETS[idx], (inset_x, inset_y), INSET_MASK)
    d.rounded_rectangle((inset_x, inset_y, inset_x + 460, inset_y + 259), radius=14,
                        outline=(47, 93, 88), width=2)
    lf = font(16, True)
    lw = int(d.textlength(label, font=lf)) + 20
    d.rounded_rectangle((inset_x + 10, inset_y + 10, inset_x + 10 + lw, inset_y + 40),
                        radius=15, fill=(5, 9, 13, 220), outline=(47, 93, 88), width=1)
    d.text((inset_x + 20, inset_y + 16), label, font=lf, fill=ACCENT)

    # 右栏底部：章节导航
    nav_y = 640
    for num, nav_label in [("01", "下载"), ("02", "安装"), ("03", "演示"), ("04", "上手")]:
        active = num == step
        d.rounded_rectangle((RAIL_X, nav_y, RAIL_X + 4, nav_y + 34), radius=2,
                            fill=ACCENT if active else BORDER)
        d.text((RAIL_X + 16, nav_y + 2), num, font=font(18, True),
               fill=ACCENT if active else MUTED)
        d.text((RAIL_X + 58, nav_y + 2), nav_label, font=font(20, True) if active else font(20),
               fill=INK if active else MUTED)
        nav_y += 52

    # 字幕
    sf = font(38, True)
    lines = wrap(d, seg["text"], sf, 1620)[:2]
    widths = [d.textlength(x, font=sf) for x in lines]
    box_w = int(max(widths)) + 64
    box_h = 52 * len(lines) + 26
    bx1 = (W - box_w) // 2
    by1 = 930 - (box_h - 78) // 2
    d.rounded_rectangle((bx1, by1, bx1 + box_w, by1 + box_h), radius=14,
                        fill=(5, 9, 13, 215))
    for i, line in enumerate(lines):
        d.text((W // 2, by1 + 26 + i * 52), line, font=sf, fill=INK, anchor="mm")

    # 进度条
    d.rounded_rectangle((80, 1042, 1840, 1048), radius=3, fill=(30, 42, 54, 255))
    d.rounded_rectangle((80, 1042, 80 + int(1760 * clamp(t / TOTAL)), 1048), radius=3, fill=ACCENT)

    return base.convert("RGB")


def main():
    print(f"rendering {N} frames @ {W}x{H} {FPS}fps ...")
    cmd = [
        FFMPEG, "-y", "-v", "error",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
        "-i", str(AUDIO / "soundtrack.wav"),
        "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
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
