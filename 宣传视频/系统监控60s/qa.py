"""成片验收：抽帧拼图 + 3:4 封面 + 基础媒体信息。"""
from pathlib import Path
import subprocess

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
VIDEO = ROOT / "交付产物/DesktopPet-系统监控新功能-60秒.mp4"
QA = HERE / "qa"
QA.mkdir(exist_ok=True)
FFMPEG = r"C:/Users/23248/.workbuddy/binaries/ffmpeg-full/ffmpeg-9.0.1-essentials_build/bin/ffmpeg.exe"
FFPROBE = r"C:/Users/23248/.workbuddy/binaries/ffmpeg-full/ffmpeg-9.0.1-essentials_build/bin/ffprobe.exe"

TIMES = [2.5, 8.5, 17.5, 24.5, 31.5, 39.5, 47.5, 55.0]
LABELS = [
    "开场：桌面猫咪的新眼睛", "四个指标一眼看完", "没有图表，只有文字",
    "网速与尾巴联动", "CPU / 内存动画联动", "右键菜单 + 三套样式",
    "独立参数管理窗口", "收尾 CTA",
]

for t in TIMES:
    dest = QA / f"frame_{int(t)}s.png"
    subprocess.run(
        [FFMPEG, "-y", "-v", "error", "-ss", str(t), "-i", str(VIDEO),
         "-frames:v", "1", str(dest)],
        check=True, capture_output=True,
    )

try:
    FONT = ImageFont.truetype("C:/Windows/Fonts/msyh.ttc", 22)
    FONT_B = ImageFont.truetype("C:/Windows/Fonts/msyhbd.ttc", 32)
except Exception:
    FONT = FONT_B = ImageFont.load_default()

TW, TH = 270, 480
COLS = 4
rows = 2
sheet = Image.new("RGB", (COLS * TW, 60 + rows * (TH + 34)), "#1a1e26")
d = ImageDraw.Draw(sheet)
d.text((16, 14), "DesktopPet 系统监控新功能 · 60 秒竖屏宣传片抽帧验收", font=FONT_B, fill="#ffffff")
for i, (t, label) in enumerate(zip(TIMES, LABELS)):
    im = Image.open(QA / f"frame_{int(t)}s.png").convert("RGB").resize((TW, TH), Image.Resampling.LANCZOS)
    x = (i % COLS) * TW
    y = 60 + (i // COLS) * (TH + 34)
    sheet.paste(im, (x, y))
    d.text((x + 8, y + TH + 5), f"{t:04.1f}s  {label}", font=FONT, fill="#e8e8e8")
sheet.save(QA / "contact_sheet.png")
print("saved", QA / "contact_sheet.png")

# 3:4 封面（取收尾帧的中间 1440px）
cover = Image.open(QA / "frame_55s.png").convert("RGB")
cover = cover.crop((0, 120, 1080, 1560)).resize((1080, 1440), Image.Resampling.LANCZOS)
cover_path = ROOT / "交付产物/DesktopPet-系统监控新功能-封面.png"
cover.save(cover_path)
print("saved", cover_path, cover.size)

probe = subprocess.run(
    [FFPROBE, "-v", "error", "-show_entries",
     "format=duration,size:stream=codec_name,width,height,r_frame_rate",
     "-of", "default=noprint_wrappers=1", str(VIDEO)],
    capture_output=True, text=True,
)
print(probe.stdout)
