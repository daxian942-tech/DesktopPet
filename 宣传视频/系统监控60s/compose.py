"""60 秒竖屏成片合成：真实引擎素材 + 真实监控条/菜单截图 + 中文旁白字幕。

1080x1920 / 30fps / H.264 + AAC
"""
from pathlib import Path
import json
import math
import subprocess

import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
STILLS = HERE / "stills"
AUDIO = HERE / "audio"
OUT = ROOT / "交付产物/DesktopPet-系统监控新功能-60秒.mp4"
FFMPEG = r"C:/Users/23248/.workbuddy/binaries/ffmpeg-full/ffmpeg-9.0.1-essentials_build/bin/ffmpeg.exe"

W, H, FPS = 1080, 1920, 30
TOTAL = 60.0
N = int(TOTAL * FPS)

PAPER = (251, 247, 239)
PAPER2 = (243, 237, 225)
INK = (42, 37, 33)
SOFT = (107, 98, 89)
ACCENT = (200, 245, 56)
ORANGE = (229, 111, 79)
SAGE = (111, 146, 126)
DARK = (23, 27, 35)
WHITE = (255, 255, 255)

TIMING = json.loads((AUDIO / "timing.json").read_text(encoding="utf-8"))
SEGS = TIMING["segments"]

FONTS = {}


def font(size: int, bold: bool = False):
    key = (size, bold)
    if key not in FONTS:
        path = "C:/Windows/Fonts/msyhbd.ttc" if bold else "C:/Windows/Fonts/msyh.ttc"
        try:
            FONTS[key] = ImageFont.truetype(path, size)
        except Exception:
            FONTS[key] = ImageFont.load_default()
    return FONTS[key]


def clamp(x, a=0.0, b=1.0):
    return max(a, min(b, x))


def ease(x):
    x = clamp(x)
    return x * x * (3 - 2 * x)


def fade_window(t, start, end, edge=0.35):
    return ease((t - start) / edge) * ease((end - t) / edge)


def load(name):
    return Image.open(STILLS / f"{name}.png").convert("RGBA")


def cat(name):
    im = Image.open(ROOT / f"_video_assets/{name}.png").convert("RGBA")
    return im


STILL = {
    "classic": load("capsule_classic"),
    "idle": load("capsule_idle"),
    "hot": load("capsule_hot"),
    "compact": load("capsule_compact"),
    "speed": load("capsule_speed"),
    "menu": load("ctx_menu"),
    "manager": load("manager_window"),
}
CAT = {
    "idle": cat("idle_2d"),
    "charge": cat("charge_2d"),
    "play": cat("play_2d"),
    "air": cat("air_2d"),
}


def scale_to(im, width):
    r = width / im.width
    return im.resize((int(im.width * r), int(im.height * r)), Image.Resampling.LANCZOS)


def rounded_shadow(base, box, radius, fill, blur=18, offset=(0, 10), alpha=52):
    """Local-canvas shadow: blurring a full 1080x1920 RGBA every frame is OOM."""
    x1, y1, x2, y2 = box
    pad = blur * 3 + abs(offset[1]) + 6
    sx1, sy1 = max(0, x1 - pad), max(0, y1 - pad)
    sx2, sy2 = min(base.width, x2 + pad), min(base.height, y2 + pad)
    sh = Image.new("RGBA", (sx2 - sx1, sy2 - sy1), (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle(
        (x1 + offset[0] - sx1, y1 + offset[1] - sy1,
         x2 + offset[0] - sx1, y2 + offset[1] - sy1),
        radius=radius, fill=(40, 34, 25, alpha),
    )
    sh = sh.filter(ImageFilter.GaussianBlur(blur))
    base.alpha_composite(sh, (sx1, sy1))
    ImageDraw.Draw(base).rounded_rectangle(box, radius=radius, fill=fill)


def draw_centered(d, text, y, f, fill, max_width=980):
    w = d.textlength(text, font=f)
    d.text(((W - w) / 2, y), text, font=f, fill=fill)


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


def build_bg():
    yy = np.linspace(0, 1, H, dtype=np.float32)[:, None, None]
    c1 = np.array(PAPER, dtype=np.float32)[None, None, :]
    c2 = np.array(PAPER2, dtype=np.float32)[None, None, :]
    arr = c1 * (1 - yy) + c2 * yy
    arr = np.repeat(arr, W, axis=1)
    im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB").convert("RGBA")
    d = ImageDraw.Draw(im)
    for x in range(48, W, 72):
        for y in range(48, H, 72):
            d.ellipse((x, y, x + 2, y + 2), fill=(190, 180, 160, 42))
    return im


BG = build_bg()

TITLES = [
    "你的桌面，多了一双眼睛",
    "一眼看完四个指标",
    "没有图表，只有文字",
    "网速越快，尾巴越开心",
    "系统和猫，真的连在一起",
    "右键一点，三套样式随手切",
    "独立窗口，逐项开关",
    "让关心状态变得像摸猫一样自然",
]


def segment_index(t):
    for i, s in enumerate(SEGS):
        if s["start"] - 0.2 <= t <= s["end"] + 0.15:
            return i
    return 0 if t < SEGS[0]["start"] else len(SEGS) - 1


def paste_center(base, im, cx, cy, width=None, height=None):
    if width:
        im = scale_to(im, width)
    elif height:
        r = height / im.height
        im = im.resize((int(im.width * r), int(im.height * r)), Image.Resampling.LANCZOS)
    base.alpha_composite(im, (int(cx - im.width / 2), int(cy - im.height / 2)))
    return im


def draw_capsule_card(base, key, cx, cy, width, t, glow=True, alpha=255):
    im = STILL[key].copy()
    im = scale_to(im, width)
    if glow:
        pulse = 0.5 + 0.5 * math.sin(t * 3.4)
        blur = 40
        gx1 = max(0, int(cx - im.width * 0.55) - blur * 3)
        gy1 = max(0, int(cy - im.height * 0.62) - blur * 3)
        gx2 = min(base.width, int(cx + im.width * 0.55) + blur * 3)
        gy2 = min(base.height, int(cy + im.height * 0.62) + blur * 3)
        glow_im = Image.new("RGBA", (gx2 - gx1, gy2 - gy1), (0, 0, 0, 0))
        ImageDraw.Draw(glow_im).ellipse(
            (int(cx - im.width * 0.55) - gx1, int(cy - im.height * 0.62) - gy1,
             int(cx + im.width * 0.55) - gx1, int(cy + im.height * 0.62) - gy1),
            fill=(200, 245, 56, int(18 + pulse * 18)),
        )
        base.alpha_composite(glow_im.filter(ImageFilter.GaussianBlur(blur)), (gx1, gy1))
    box = (int(cx - im.width / 2), int(cy - im.height / 2),
           int(cx + im.width / 2), int(cy + im.height / 2))
    rounded_shadow(base, box, 26, (17, 20, 27, 255), blur=22, offset=(0, 14), alpha=95)
    if alpha < 255:
        im.putalpha(im.getchannel("A").point(lambda p: p * alpha // 255))
    base.alpha_composite(im, (box[0], box[1]))


def pill(d, xy, text, f=None, fill=(255, 255, 255, 235), color=INK):
    f = f or font(24, True)
    x, y = xy
    w = int(d.textlength(text, font=f)) + 30
    d.rounded_rectangle((x, y, x + w, y + 40), radius=20, fill=fill)
    d.text((x + 15, y + 6), text, font=f, fill=color)
    return w


def render(t, idx):
    base = BG.copy()
    d = ImageDraw.Draw(base)
    seg = segment_index(t)
    s = SEGS[seg]
    local = clamp((t - s["start"]) / max(0.01, s["end"] - s["start"]))

    # Header
    d.text((72, 92), "DESKPET  /  SYSTEM MONITOR", font=font(26, True), fill=SAGE)
    d.rounded_rectangle((886, 92, 1008, 124), radius=16, fill=(*ACCENT, 210))
    d.text((902, 97), "NEW", font=font(20, True), fill=INK)

    # Section title
    title = TITLES[seg]
    d.text((72, 176), title, font=font(62, True), fill=INK)
    d.rounded_rectangle((72, 268, 168, 274), radius=3, fill=(*ACCENT, 255))

    # Main stage: white rounded panel with real engine cat
    stage = (72, 360, 1008, 1260)
    rounded_shadow(base, stage, 46, (255, 255, 255, 245), blur=30, offset=(0, 18), alpha=62)
    d = ImageDraw.Draw(base)

    if seg in (5, 6):
        # Popup / manager window take the stage
        if seg == 5:
            menu = STILL["menu"]
            menu = scale_to(menu, 430)
            mx, my = 126, 520
            rounded_shadow(base, (mx, my, mx + menu.width, my + menu.height), 24,
                           (17, 20, 27, 255), blur=20, offset=(0, 10), alpha=80)
            base.alpha_composite(menu, (mx, my))
            d = ImageDraw.Draw(base)
            cx = 610
            for i, (key, label) in enumerate([
                ("classic", "经典双行"), ("compact", "单行紧凑"), ("speed", "只看网速"),
            ]):
                y = 520 + i * 218
                d.text((cx, y), label, font=font(28, True), fill=SOFT)
                draw_capsule_card(base, key, cx + 195, y + 122, 360, t + i, glow=False)
        else:
            mgr = STILL["manager"]
            mgr = scale_to(mgr, 700)
            draw_capsule_card(base, "manager", 540, 810, 700, t, glow=False)
            d = ImageDraw.Draw(base)
            pill(d, (122, 510), "显示样式", fill=(*ACCENT, 230))
            pill(d, (790, 740), "逐项开关", fill=(*ACCENT, 230))
            pill(d, (120, 1030), "采样间隔", fill=(*ACCENT, 230))
    else:
        # Cat on the white stage, gentle breathing zoom
        cat_key = "idle"
        if seg == 3:
            cat_key = "play"
        elif seg == 4:
            cat_key = "charge"
        elif seg == 7:
            cat_key = "air" if (idx // 18) % 2 else "idle"
        breathe = 1.0 + 0.018 * math.sin(t * 2.1)
        cw = int(620 * breathe)
        c = scale_to(CAT[cat_key], cw)
        base.alpha_composite(c, (int(540 - c.width / 2), int(940 - c.height / 2)))

        cap_key = "idle" if seg == 0 else ("hot" if seg in (3, 4) else "classic")
        cap_alpha = int(255 * ease(local * 4)) if seg == 0 else 255
        cy = 430 + int(5 * math.sin(t * 2.4))
        draw_capsule_card(base, cap_key, 540, cy, 700, t, alpha=cap_alpha)

        d = ImageDraw.Draw(base)
        if seg == 0:
            pill(d, (120, 1160), "它开始看数据了", fill=(*ACCENT, 230))
        elif seg == 1:
            # Slow scan line over the text rows, no overlapping labels.
            scan_y = 276 + int(307 * local)
            d.line((190, scan_y, 890, scan_y), fill=(*ACCENT, 170), width=4)
        elif seg == 2:
            d.rounded_rectangle((156, 1140, 924, 1226), radius=32, fill=(*ACCENT, 215))
            d.text((212, 1155), "没有柱状图 · 没有圆环 · 没有图表按钮", font=font(34, True), fill=INK)
        elif seg == 3:
            # Motion streaks near the tail
            for k in range(3):
                off = int((t * 160 + k * 40) % 180)
                d.arc((790 + off, 720, 900 + off, 840), start=200, end=300,
                      fill=(*ORANGE, 180), width=7)
            pill(d, (120, 1160), "尾巴跟着网速摆动", fill=(*ORANGE, 230), color=WHITE)
        elif seg == 4:
            msg = "CPU 好烫，喘不过气～" if (idx // 45) % 2 == 0 else "内存吃撑了！"
            pill(d, (120, 1160), msg, fill=(*ACCENT, 230))
        elif seg == 7:
            d.rounded_rectangle((138, 1100, 942, 1196), radius=36, fill=(*ACCENT, 230))
            d.text((222, 1118), "免费开源 · 让它住进你的桌面", font=font(38, True), fill=INK)

    # Subtitle
    d = ImageDraw.Draw(base)
    sub = s["text"]
    sf = font(43, True)
    lines = wrap(d, sub, sf, 940)
    sy = 1420
    for i, line in enumerate(lines[:3]):
        w = d.textlength(line, font=sf)
        x = (W - w) / 2
        d.rounded_rectangle((x - 16, sy - 6, x + w + 16, sy + 58), radius=14,
                            fill=(255, 255, 255, 190))
        d.text((x, sy), line, font=sf, fill=INK)
        sy += 68

    # Progress
    d.rounded_rectangle((72, 1832, 1008, 1840), radius=4, fill=(205, 197, 183, 255))
    d.rounded_rectangle((72, 1832, 72 + int(936 * clamp(t / TOTAL)), 1840), radius=4,
                        fill=(*ACCENT, 255))
    d.text((72, 1862), "键盘猫咪 · DesktopPet", font=font(22), fill=SOFT)
    pct = f"{int(t / TOTAL * 100):02d}%"
    pw = d.textlength(pct, font=font(22))
    d.text((1008 - pw, 1862), pct, font=font(22), fill=SOFT)

    return base.convert("RGB")


def main():
    cmd = [
        FFMPEG, "-y", "-v", "error",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
        "-i", str(AUDIO / "soundtrack.wav"),
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "160k", "-shortest", str(OUT),
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    try:
        for i in range(N):
            frame = render(i / FPS, i)
            proc.stdin.write(frame.tobytes())
            if i % 300 == 0:
                print(f"frame {i}/{N}", flush=True)
        proc.stdin.close()
        rc = proc.wait()
    except Exception:
        proc.kill()
        raise
    if rc != 0:
        raise RuntimeError(f"ffmpeg exit {rc}")
    print("saved:", OUT, OUT.stat().st_size)


if __name__ == "__main__":
    main()
