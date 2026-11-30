"""项目介绍 60 秒竖屏成片：真实截图 + 中文旁白字幕 + 下载引导卡。"""
from pathlib import Path
import json
import subprocess

import numpy as np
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

INK = (240, 246, 252)
SOFT = (150, 166, 188)
ACCENT = (200, 245, 56)
DARK = (14, 17, 23)
PANEL = (26, 30, 40)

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
    return x*x*(3-2*x)

# 每句配图：真实项目截图
IMAGES = [
    ROOT / "交付产物/DesktopPet-下载页-主视觉.png",          # 0 开场：键盘猫热点
    ROOT / "交付产物/DesktopPet-下载页-主视觉.png",          # 1 vibecoding 项目
    ROOT / "交付产物/2D与3D风格统一验收.png",                # 2 升级优化
    ROOT / "交付产物/DesktopPet-桌面养猫-封面.jpg",          # 3 打字/跳/照顾
    ROOT / "交付产物/DesktopPet-系统监控新功能-封面.png",    # 4 系统监控
    ROOT / "交付产物/动作验收-六只IP.png",                   # 5 12 只动物
    ROOT / "交付产物/奶娃-吞文件特效预览.png",               # 6 奶娃吞文件
    ROOT / "交付产物/DesktopPet-监控图-奶娃.png",            # 7 免费持续更新
    None,                                                    # 8 下载引导卡
]

TITLES = [
    "键盘猫咪火了",
    "我的 Vibe Coding 桌宠",
    "不是照搬，是升级",
    "会打字，也会撒娇",
    "头顶实时监控",
    "十二只动物 + 奶娃",
    "奶娃会吃文件",
    "完全免费 · 持续更新",
    "现在就下载",
]

def load_cover(path, box=(1080, 1060)):
    """裁一张图铺满上半区（保持比例，居中裁切）。"""
    im = Image.open(path).convert("RGB")
    bw, bh = box
    sw, sh = im.size
    scale = max(bw/sw, bh/sh)
    nw, nh = int(sw*scale), int(sh*scale)
    im = im.resize((nw, nh), Image.LANCZOS)
    x = (nw-bw)//2; y = (nh-bh)//2
    return im.crop((x, y, x+bw, y+bh))

COVERS = [load_cover(p) if p else None for p in IMAGES]

def rounded_mask(size, radius):
    m = Image.new("L", size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0,0,size[0]-1,size[1]-1), radius=radius, fill=255)
    return m

def draw_download_card(d):
    """最后一帧的下载引导卡。"""
    cx = W//2
    d.rounded_rectangle((90, 620, W-90, 1500), radius=40, fill=PANEL, outline=(70, 90, 60), width=4)
    d.text((cx, 700), "DesktopPet", font=font(96, True), fill=INK, anchor="mm")
    d.text((cx, 790), "让桌面热闹起来", font=font(46), fill=ACCENT, anchor="mm")
    d.text((cx, 900), "完全免费 · 持续更新", font=font(40), fill=SOFT, anchor="mm")
    # 下载按钮
    d.rounded_rectangle((230, 1010, W-230, 1130), radius=32, fill=ACCENT)
    d.text((cx, 1070), "安装版 EXE  ↓", font=font(46, True), fill=(24,32,10), anchor="mm")
    d.rounded_rectangle((230, 1160, W-230, 1280), radius=32, fill=(44, 52, 66))
    d.text((cx, 1220), "绿色版 EXE  ↓", font=font(46, True), fill=INK, anchor="mm")
    d.text((cx, 1370), "desktoppet-download-00048.app.workbuddy.host",
           font=font(34), fill=SOFT, anchor="mm")
    d.text((cx, 1430), "或搜索 GitHub: daxian942-tech/DesktopPet",
           font=font(26), fill=(110, 128, 150), anchor="mm")

def render_frame(t):
    img = Image.new("RGB", (W, H), DARK)
    d = ImageDraw.Draw(img)
    # 当前句
    idx = len(SEGS)-1
    for i, s in enumerate(SEGS):
        if s["start"] <= t < s["end"]:
            idx = i; break
    else:
        if t < SEGS[0]["start"]: idx = 0

    # 上半区截图
    if idx < len(COVERS) and COVERS[idx] is not None:
        cover = COVERS[idx]
        # 轻微 Ken Burns 推拉
        local = clamp((t - SEGS[idx]["start"]) / max(0.01, SEGS[idx]["end"]-SEGS[idx]["start"]))
        zoom = 1.0 + 0.05*local
        cw, ch = cover.size
        nw, nh = int(cw*zoom), int(ch*zoom)
        cz = cover.resize((nw, nh), Image.LANCZOS)
        x = (nw-W)//2; y = (nh-1060)//2
        img.paste(cz.crop((x, y, x+W, y+1060)), (0, 0))
        # 底部渐隐
        grad = Image.new("L", (W, 220), 0)
        gd = ImageDraw.Draw(grad)
        for yy in range(220):
            gd.line([(0,yy),(W,yy)], fill=int(255*(1-yy/220)))
        fade = Image.new("RGB", (W,220), DARK)
        img.paste(fade, (0, 840), grad)

    # 标题条
    d.rounded_rectangle((60, 1060, W-60, 1170), radius=26, fill=(30,36,46))
    d.rectangle((60, 1060, 72, 1170), fill=ACCENT)
    d.text((104, 1115), TITLES[idx], font=font(50, True), fill=INK, anchor="lm")

    # 字幕
    if idx < len(SEGS):
        text = SEGS[idx]["text"]
        # 换行
        words = text
        maxw = W-120
        lines = []
        cur = ""
        for ch in words:
            test = cur+ch
            if d.textbbox((0,0), test, font=font(44))[2] > maxw and cur:
                lines.append(cur); cur = ch
            else:
                cur = test
        if cur: lines.append(cur)
        y0 = 1250
        for li, line in enumerate(lines[:3]):
            d.text((W//2, y0+li*72), line, font=font(44), fill=INK, anchor="mm")

    # 底部进度点
    n = len(SEGS)
    dot_y = 1820
    spacing = 44
    x0 = W//2 - (n-1)*spacing//2
    for i in range(n):
        col = ACCENT if i == idx else (70, 82, 98)
        d.ellipse((x0+i*spacing-7, dot_y-7, x0+i*spacing+7, dot_y+7), fill=col)

    # 下载引导卡（最后一帧，覆盖字幕区）
    if idx == len(SEGS)-1:
        card = Image.new("RGB", (W, H), DARK)
        cd = ImageDraw.Draw(card)
        draw_download_card(cd)
        # 渐入
        local = clamp((t - SEGS[idx]["start"]) / max(0.01, SEGS[idx]["end"]-SEGS[idx]["start"]))
        if local > 0.18:
            img = Image.blend(img, card, ease((local-0.18)/0.35))

    return img

def main():
    print(f"rendering {N} frames @ {W}x{H} {FPS}fps ...")
    # 逐帧写 PNG 到临时目录
    tmp = HERE / "_frames"
    tmp.mkdir(exist_ok=True)
    for i in range(N):
        t = i/FPS
        render_frame(t).save(tmp / f"f{i:05d}.png")
        if i % 150 == 0:
            print(f"  {i}/{N}")
    # ffmpeg 编码 + 混音
    cmd = [FFMPEG, "-y", "-v", "error",
           "-framerate", str(FPS), "-i", str(tmp/"f%05d.png"),
           "-i", str(AUDIO/"soundtrack.wav"),
           "-map", "0:v", "-map", "1:a",
           "-c:v", "libx264", "-preset", "medium", "-crf", "20",
           "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k",
           "-shortest", str(OUT)]
    subprocess.run(cmd, check=True)
    print("saved", OUT)

if __name__ == "__main__":
    main()
