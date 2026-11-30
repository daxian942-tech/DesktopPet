"""项目介绍 60 秒竖屏成片：沿用最初宣传视频的浅米色静态卡片方案。

只使用工程已有素材，画面静态：无推拉、无扫光、无渐变闪烁、无呼吸动画。
1080x1920 / 30fps / H.264 + AAC
"""
from pathlib import Path
import json
import subprocess

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
AUDIO = HERE / "audio"
OUT = ROOT / "交付产物/DesktopPet-项目介绍-60秒.mp4"
FFMPEG = r"C:/Users/23248/.workbuddy/binaries/ffmpeg-full/ffmpeg-9.0.1-essentials_build/bin/ffmpeg.exe"

W, H, FPS = 1080, 1920, 30
TIMING = json.loads((AUDIO / "timing.json").read_text(encoding="utf-8"))
SEGS = TIMING["segments"]
TOTAL = TIMING["totalSec"]
N = int(TOTAL * FPS)

PAPER = (251, 247, 239)
PAPER2 = (243, 237, 225)
INK = (42, 37, 33)
SOFT = (107, 98, 89)
ACCENT = (200, 245, 56)
ORANGE = (229, 111, 79)
SAGE = (111, 146, 126)
WHITE = (255, 255, 255)

FONTS = {}


def font(size, bold=False):
    key = (size, bold)
    if key not in FONTS:
        path = "C:/Windows/Fonts/msyhbd.ttc" if bold else "C:/Windows/Fonts/msyh.ttc"
        FONTS[key] = ImageFont.truetype(path, size)
    return FONTS[key]


def clamp(x, a=0.0, b=1.0):
    return max(a, min(b, x))


# ---- 工程现成素材 ----
VA = ROOT / "_video_assets"
STILLS = ROOT / "宣传视频/系统监控60s/stills"
NAIWA = ROOT / "src/assets/naiwa"

CAT = {
    "idle": Image.open(VA / "idle_2d.png").convert("RGBA"),
    "play": Image.open(VA / "play_2d.png").convert("RGBA"),
    "charge": Image.open(VA / "charge_2d.png").convert("RGBA"),
    "air": Image.open(VA / "air_2d.png").convert("RGBA"),
}
FROG = Image.open(NAIWA / "idle.png").convert("RGBA")
CAP = {
    "idle": Image.open(STILLS / "capsule_idle.png").convert("RGBA"),
    "classic": Image.open(STILLS / "capsule_classic.png").convert("RGBA"),
    "hot": Image.open(STILLS / "capsule_hot.png").convert("RGBA"),
    "speed": Image.open(STILLS / "capsule_speed.png").convert("RGBA"),
}

TITLES = [
    "键盘猫咪火了",
    "我的 Vibe Coding 桌宠",
    "不是照搬，是升级",
    "会打字，也会撒娇",
    "头顶实时监控",
    "黑猫之外，还有奶蛙",
    "奶蛙也会打字监控",
    "完全免费 · 持续更新",
    "现在就下载",
]

# 场景配色与点缀：0-4/7 黑猫，5-6 奶蛙，8 双角色下载卡
CAT_SCENES = {0, 1, 2, 3, 4, 7}
FROG_SCENES = {5, 6}


def build_bg():
    """静态浅米色渐变 + 点阵底纹。"""
    im = Image.new("RGBA", (W, H), (*PAPER, 255))
    d = ImageDraw.Draw(im)
    for y in range(H):
        p = y / H
        c = tuple(int(PAPER[i] * (1 - p) + PAPER2[i] * p) for i in range(3))
        d.line((0, y, W, y), fill=(*c, 255))
    for x in range(48, W, 72):
        for y in range(48, H, 72):
            d.ellipse((x, y, x + 2, y + 2), fill=(190, 180, 160, 42))
    return im


BG = build_bg()


def scale_to(im, width):
    r = width / im.width
    return im.resize((int(im.width * r), int(im.height * r)), Image.Resampling.LANCZOS)


def paste_center(base, im, cx, cy, width):
    im = scale_to(im, width)
    base.alpha_composite(im, (int(cx - im.width / 2), int(cy - im.height / 2)))
    return im


def draw_stage(base):
    d = ImageDraw.Draw(base)
    d.rounded_rectangle((72, 374, 1008, 1274), radius=46, fill=(40, 34, 25, 42))
    d.rounded_rectangle((72, 360, 1008, 1260), radius=46, fill=(255, 255, 255, 248))
    return ImageDraw.Draw(base)


def pill(d, xy, text, fill=(255, 255, 255, 235), color=INK, f=None):
    f = f or font(26, True)
    x, y = xy
    w = int(d.textlength(text, font=f)) + 30
    d.rounded_rectangle((x, y, x + w, y + 44), radius=22, fill=fill)
    d.text((x + 15, y + 7), text, font=f, fill=color)
    return w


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


def scene_at(t):
    idx = 0
    for i, s in enumerate(SEGS):
        if t >= s["start"]:
            idx = i
        else:
            break
    return idx


def render(t):
    idx = scene_at(t)
    base = BG.copy()
    d = ImageDraw.Draw(base)

    # 顶栏
    d.text((72, 92), "DESKTPET  /  PROJECT INTRO", font=font(26, True), fill=SAGE)
    d.rounded_rectangle((886, 92, 1008, 124), radius=16, fill=(*ACCENT, 210))
    d.text((902, 97), "FREE", font=font(20, True), fill=INK)

    # 大标题 + 强调线
    d.text((72, 176), TITLES[idx], font=font(62, True), fill=INK)
    d.rounded_rectangle((72, 268, 168, 274), radius=3, fill=(*ACCENT, 255))

    # 白色舞台
    d = draw_stage(base)

    if idx in CAT_SCENES:
        cat_key = "idle"
        if idx in (2, 3):
            cat_key = "play"
        elif idx == 4:
            cat_key = "charge"
        elif idx == 7:
            cat_key = "air"
        paste_center(base, CAT[cat_key], 540, 970, 560)
        cap_key = "idle" if idx == 0 else ("hot" if idx in (2, 4) else "classic")
        if idx == 4:
            cap_key = "speed"
        paste_center(base, CAP[cap_key], 540, 470, 700)
        d = ImageDraw.Draw(base)
        if idx == 0:
            pill(d, (120, 1160), "它开始看数据了")
        elif idx == 2:
            d.rounded_rectangle((156, 1140, 924, 1226), radius=32, fill=(*ACCENT, 215))
            d.text((196, 1155), "不是照搬，是实打实的升级", font=font(36, True), fill=INK)
        elif idx == 4:
            pill(d, (120, 1160), "CPU · 内存 · 网速 · 流量")
        elif idx == 7:
            d.rounded_rectangle((138, 1100, 942, 1196), radius=36, fill=(*ACCENT, 230))
            d.text((202, 1118), "免费开源 · 让它住进你的桌面", font=font(38, True), fill=INK)

    elif idx in FROG_SCENES:
        paste_center(base, FROG, 540, 965, 500)
        paste_center(base, CAP["hot"], 540, 470, 700)
        d = ImageDraw.Draw(base)
        pill(d, (120, 1160), "奶蛙也会打字 · 实时监控")

    else:
        # 结尾：黑猫 + 奶蛙同框 + 下载引导，静态卡片
        paste_center(base, CAT["idle"], 320, 860, 340)
        paste_center(base, FROG, 760, 860, 340)
        d = ImageDraw.Draw(base)
        d.rounded_rectangle((190, 1070, 890, 1150), radius=28, fill=ACCENT)
        d.text((540, 1110), "安装版 EXE  ↓", font=font(38, True), fill=INK, anchor="mm")
        d.rounded_rectangle((190, 1165, 890, 1245), radius=28,
                            fill=(238, 233, 221, 255))
        d.text((540, 1205), "绿色版 EXE  ↓", font=font(38, True), fill=INK, anchor="mm")
        d.text((540, 1310), "desktoppet-download-00048.app.workbuddy.host",
               font=font(30), fill=SOFT, anchor="mm")

    # 字幕：白底药丸，静态
    d = ImageDraw.Draw(base)
    sf = font(43, True)
    lines = wrap(d, SEGS[idx]["text"], sf, 940)
    sy = 1420
    for line in lines[:3]:
        w = d.textlength(line, font=sf)
        x = (W - w) / 2
        d.rounded_rectangle((x - 16, sy - 6, x + w + 16, sy + 58), radius=14,
                            fill=(255, 255, 255, 190))
        d.text((x, sy), line, font=sf, fill=INK)
        sy += 68

    # 底部进度条（仅进度随时间变化，无光影效果）
    d.rounded_rectangle((72, 1832, 1008, 1840), radius=4, fill=(205, 197, 183, 255))
    d.rounded_rectangle((72, 1832, 72 + int(936 * clamp(t / TOTAL)), 1840),
                        radius=4, fill=(*ACCENT, 255))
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
            proc.stdin.write(render(i / FPS).tobytes())
            if i % 300 == 0:
                print(f"frame {i}/{N}", flush=True)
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
