"""11 只 IP 动物 3D 现状 / 改造后对照截图。"""
import subprocess
import sys
from pathlib import Path
from PIL import Image, ImageDraw

root = Path(r"C:/Users/23248/WorkBuddy/spaces/2026_11_27_10-33-55/KuroCat")
out_name = sys.argv[1] if len(sys.argv) > 1 else "before"
out = root / ("_ip_" + out_name)
out.mkdir(exist_ok=True)
keys = ["shiba", "fox", "panda", "bunny", "penguin", "frog",
        "chiikawa", "grasscow", "capybara", "loopy", "bubu"]
chrome = r"C:/Program Files/Google/Chrome/Application/chrome.exe"
base = (root / "tools/model-preview.html").as_uri()
for key in keys:
    subprocess.run([
        chrome, "--headless=new", "--disable-gpu-sandbox",
        "--use-gl=angle", "--enable-unsafe-swiftshader", "--allow-file-access-from-files",
        "--window-size=720,720",
        "--screenshot=" + str(out / (key + ".png")),
        "--virtual-time-budget=4500",
        base + "?pet=" + key,
    ], check=True, capture_output=True)

thumb = 260
label_h = 28
cols = 4
rows = 3
sheet = Image.new("RGB", (thumb * cols, (thumb + label_h) * rows), "#e9e5de")
draw = ImageDraw.Draw(sheet)
for i, key in enumerate(keys):
    im = Image.open(out / (key + ".png")).convert("RGBA")
    bg = Image.new("RGBA", im.size, "#e9e5de")
    bg.alpha_composite(im)
    bg = bg.convert("RGB")
    bg.thumbnail((thumb, thumb))
    x = (i % cols) * thumb
    y = (i // cols) * (thumb + label_h)
    sheet.paste(bg, (x + (thumb - bg.width) // 2, y))
    draw.text((x + 8, y + thumb + 6), key, fill="#222222")
target = root / ("_ip_" + out_name + "_sheet.png")
sheet.save(target)
print(target)
