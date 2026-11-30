"""项目介绍 60 秒竖屏成片：产品宣传片风格 · 生成图 + 现成角色图 + 中文旁白字幕。"""
from pathlib import Path
import json
import math
import subprocess

from PIL import Image, ImageDraw, ImageFont, ImageFilter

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

INK = (245, 250, 255)
SOFT = (158, 176, 198)
ACCENT = (190, 240, 60)
DARK = (8, 11, 16)
DIM = (58, 72, 90)

FONTS = {}


def font(size, bold=False):
    key = (size, bold)
    if key not in FONTS:
        path = "C:/Windows/Fonts/msyhbd.ttc" if bold else "C:/Windows/Fonts/msyh.ttc"
        FONTS[key] = ImageFont.truetype(path, size)
    return FONTS[key]


def clamp(x, a=0.0, b=1.0):
    return max(a, min(b, x))


def ease(x):
    x = clamp(x)
    return x * x * (3 - 2 * x)


# ---- 素材：全部使用工程已有的图片，不再使用 AI 生成图 ----
CAT_COVER = ROOT / "交付产物/DesktopPet-猫咪新功能-抖音封面.jpg"
CAT_MONITOR_SRC = ROOT / "交付产物/DesktopPet-监控图-猫咪.png"
FROG_CARD = ROOT / "交付产物/DesktopPet-监控图-奶娃.png"
DUO = ROOT / "交付产物/DesktopPet-下载页-主视觉.png"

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


def cover_image(im):
    """居中裁切铺满 1080x1920。"""
    sw, sh = im.size
    scale = max(W / sw, H / sh)
    nw, nh = int(sw * scale) + 1, int(sh * scale) + 1
    im = im.resize((nw, nh), Image.LANCZOS)
    x, y = (nw - W) // 2, (nh - H) // 2
    return im.crop((x, y, x + W, y + H))


def load_cat_hero():
    # 工程现成封面，只取黑猫 + 键盘区域，去掉上下文字
    im = Image.open(CAT_COVER).convert("RGB").crop((250, 340, 850, 1090))
    im = cover_image(im)
    # 压暗一点，和深色宣传片风格统一
    return Image.blend(im, Image.new("RGB", (W, H), DARK), 0.55)


def load_cat_monitor():
    # 工程现成监控卡，去掉顶部标题和底部说明
    im = Image.open(CAT_MONITOR_SRC).convert("RGB").crop((20, 75, 640, 675))
    return cover_image(im)


def load_frog():
    im = Image.open(FROG_CARD).convert("RGB")
    # 去掉上下文字条，只保留奶蛙 + 监控条 + 键盘
    return cover_image(im.crop((25, 82, 635, 660)))


_cat_hero = load_cat_hero()
_cat_monitor = load_cat_monitor()
_frog = load_frog()

BASE = [
    _cat_hero,     # 0 键盘猫热点
    _cat_hero,     # 1 vibe coding 桌宠
    _cat_monitor,  # 2 升级优化
    _cat_hero,     # 3 打字互动
    _cat_monitor,  # 4 系统监控
    _frog,         # 5 奶蛙出场
    _frog,         # 6 奶蛙打字监控
    _cat_hero,     # 7 免费持续更新
    _cat_hero,     # 8 结尾卡背景
]

# 底部压暗遮罩：保证大字和小字都清晰
SHADE_ALPHA = Image.new("L", (W, H), 0)
_sd = ImageDraw.Draw(SHADE_ALPHA)
for _y in range(H):
    _a = int(78 + 172 * clamp((_y - 520) / (H - 520)) ** 1.35)
    _sd.line([(0, _y), (W, _y)], fill=_a)
SHADE = Image.new("RGB", (W, H), DARK)

# 结尾下载卡：只取现成双角色主视觉的角色卡片区，避开原图大标题，压暗 + 轻模糊
_duo = Image.open(DUO).convert("RGB")
_duo = _duo.crop((100, 180, 1500, 910))
CARD = cover_image(_duo).filter(ImageFilter.GaussianBlur(6))
CARD = Image.blend(CARD, Image.new("RGB", (W, H), DARK), 0.80)


def wrap(draw, text, fnt, max_width):
    lines, cur = [], ""
    for ch in text:
        test = cur + ch
        if draw.textbbox((0, 0), test, font=fnt)[2] > max_width and cur:
            lines.append(cur)
            cur = ch
        else:
            cur = test
    if cur:
        lines.append(cur)
    return lines


def draw_brand(d, idx=None):
    d.ellipse((72, 94, 88, 110), fill=ACCENT)
    d.text((108, 102), "D E S K T O P E T", font=font(27, True),
           fill=(222, 236, 246, 235), anchor="lm")
    if idx is not None:
        d.text((W - 72, 102), f"{idx + 1:02d} / 09", font=font(27),
               fill=SOFT + (220,), anchor="rm")
    d.rectangle((72, 156, 196, 160), fill=ACCENT)


def make_text_layer(idx):
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    draw_brand(d, idx)

    title = TITLES[idx]
    d.text((70, 1248), title, font=font(74, True), fill=(0, 0, 0, 170), anchor="lm")
    d.text((68, 1240), title, font=font(74, True), fill=INK + (255,), anchor="lm")

    lines = wrap(d, SEGS[idx]["text"], font(42), W - 145)
    for li, line in enumerate(lines[:3]):
        d.text((70, 1372 + li * 64), line, font=font(42),
               fill=(218, 230, 242, 255), anchor="lm")

    n = len(SEGS)
    sw, gap = 88, 12
    x0 = (W - (n * sw + (n - 1) * gap)) // 2
    for i in range(n):
        x = x0 + i * (sw + gap)
        col = ACCENT + (255,) if i == idx else DIM + (210,)
        d.rounded_rectangle((x, 1826, x + sw, 1834), radius=4, fill=col)
    return layer


TEXT_LAYERS = [make_text_layer(i) for i in range(len(SEGS))]


def make_card():
    img = CARD.copy()
    d = ImageDraw.Draw(img)
    draw_brand(d)

    d.rounded_rectangle((368, 396, 712, 456), radius=30, outline=ACCENT, width=3)
    d.text((540, 426), "DESKTPET · 桌面宠物", font=font(28, True),
           fill=ACCENT, anchor="mm")

    d.text((540, 620), "DesktopPet", font=font(108, True), fill=INK, anchor="mm")
    d.text((540, 760), "让桌面热闹起来", font=font(54, True), fill=ACCENT, anchor="mm")
    d.text((540, 860), "完全免费 · 持续更新", font=font(38), fill=SOFT, anchor="mm")

    d.rounded_rectangle((210, 1020, 870, 1160), radius=34, fill=ACCENT)
    d.text((540, 1090), "安装版 EXE  ↓", font=font(48, True), fill=(18, 26, 8), anchor="mm")
    d.rounded_rectangle((210, 1200, 870, 1340), radius=34,
                        fill=(38, 48, 62), outline=(86, 104, 124), width=2)
    d.text((540, 1270), "绿色版 EXE  ↓", font=font(48, True), fill=INK, anchor="mm")

    d.text((540, 1452), "desktoppet-download-00048.app.workbuddy.host",
           font=font(34), fill=(214, 228, 240), anchor="mm")
    d.text((540, 1520), "GitHub: daxian942-tech/DesktopPet",
           font=font(27), fill=SOFT, anchor="mm")
    d.text((540, 1660), "键盘猫 · 实时监控 · 奶蛙", font=font(30), fill=SOFT, anchor="mm")
    return img


CARD_IMG = make_card()


def scene_at(t):
    idx = 0
    for i, s in enumerate(SEGS):
        if t >= s["start"]:
            idx = i
        else:
            break
    return idx


def render_frame(t):
    idx = scene_at(t)
    seg = SEGS[idx]
    span = max(0.01, seg["end"] - seg["start"])
    local = clamp((t - seg["start"]) / span, 0.0, 1.6)

    # 缓慢推近 + 轻微平移
    zoom = 1.02 + 0.075 * min(1.0, local)
    cw, ch = int(W / zoom), int(H / zoom)
    x0 = int((W - cw) * (0.35 + 0.30 * min(1.0, local)))
    y0 = int((H - ch) * (0.55 - 0.18 * min(1.0, local)))
    bg = BASE[idx].crop((x0, y0, x0 + cw, y0 + ch)).resize((W, H), Image.LANCZOS)
    if idx > 0 and local < 0.5:
        bg = Image.blend(BASE[idx - 1], bg, ease(local / 0.5))

    img = bg.copy()
    img.paste(SHADE, (0, 0), SHADE_ALPHA)

    # 转场扫光
    if idx > 0 and local < 0.45:
        p = local / 0.45
        sweep = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        sd = ImageDraw.Draw(sweep)
        x = int(-620 + p * 2300)
        sd.polygon([(x, 0), (x + 200, 0), (x + 780, H), (x + 580, H)],
                   fill=(190, 240, 60, 24))
        img.paste(sweep, (0, 0), sweep.getchannel("A"))

    if idx < len(SEGS) - 1:
        ta = ease(clamp(local / 0.35))
        layer = TEXT_LAYERS[idx]
        if ta < 1.0:
            layer = layer.copy()
            layer.putalpha(layer.getchannel("A").point(lambda a: int(a * ta)))
        img.paste(layer, (0, 0), layer.getchannel("A"))
    else:
        cp = ease(clamp((local - 0.08) / 0.22))
        if cp > 0:
            img = Image.blend(img, CARD_IMG, cp)

    return img


def main():
    print(f"rendering {N} frames @ {W}x{H} {FPS}fps ...")
    tmp = HERE / "_frames"
    tmp.mkdir(exist_ok=True)
    for i in range(N):
        render_frame(i / FPS).save(tmp / f"f{i:05d}.png")
        if i % 150 == 0:
            print(f"  {i}/{N}")
    cmd = [FFMPEG, "-y", "-v", "error",
           "-framerate", str(FPS), "-i", str(tmp / "f%05d.png"),
           "-i", str(AUDIO / "soundtrack.wav"),
           "-map", "0:v", "-map", "1:a",
           "-c:v", "libx264", "-preset", "medium", "-crf", "20",
           "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k",
           "-shortest", str(OUT)]
    subprocess.run(cmd, check=True)
    print("saved", OUT)


if __name__ == "__main__":
    main()
