"""系统监控（TrafficMonitor 风格网速）验收拼图。

用无头 Chrome 从真实 SystemMonitor 驱动的预览页截 5 种状态，拼成一张验收图。

用法：
    python _shot_sysmon.py
输出：
    交付产物/系统监控-网速验收.png
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import subprocess

root = Path(r"C:/Users/23248/WorkBuddy/spaces/2026_11_27_10-33-55/KuroCat")
try:
    FONT = ImageFont.truetype(r"C:/Windows/Fonts/msyh.ttc", 18)
    FONT_SM = ImageFont.truetype(r"C:/Windows/Fonts/msyh.ttc", 15)
    FONT_NOTE = ImageFont.truetype(r"C:/Windows/Fonts/msyh.ttc", 16)
except Exception:
    FONT = FONT_SM = FONT_NOTE = ImageFont.load_default()

out = root / "_sysmon_shots"
out.mkdir(exist_ok=True)
chrome = r"C:/Program Files/Google/Chrome/Application/chrome.exe"
page = (root / "tools/sysmon-preview.html").as_uri()

STATES = [
    ("idle", "?state=idle", (480, 300), "空闲 · 小流量"),
    ("busy", "?state=busy", (480, 300), "下载中 · 8.2M/s"),
    ("hot", "?state=hot", (480, 300), "高负载 + 高速"),
    ("text_only", "?state=busy&net=off&total=off", (480, 300), "仅 CPU / 内存文本"),
    ("micro", "?state=busy&micro=1", (480, 300), "小窗口模拟 · 只留百分比"),
]


def shot(query, dest, size, page_url=None):
    cmd = [
        chrome, "--headless=new", "--disable-gpu-sandbox",
        f"--window-size={size[0]},{size[1]}",
        "--screenshot=" + str(dest),
        "--virtual-time-budget=3500",
        "--allow-file-access-from-files",
        (page_url or page) + query,
    ]
    subprocess.run(cmd, check=True, capture_output=True)


paths = []
for key, query, size, label in STATES:
    dest = out / f"sysmon_{key}.png"
    print(f"[{key}] -> {dest.name}")
    shot(query, dest, size)
    paths.append((dest, label))

CW, CH = 480, 300
LABEL_H = 30
COLS, ROWS = 3, 2
W = CW * COLS
H = 46 + ROWS * (CH + LABEL_H)
im = Image.new("RGB", (W, H), "#20242b")
d = ImageDraw.Draw(im)
d.text((14, 10), "DesktopPet 系统监控验收 — TrafficMonitor 文本式 CPU / 内存 / ↓↑ 实时网速 / 本次累计吊牌（×2.4 放大）", fill="#ffffff", font=FONT)

for i, (p, label) in enumerate(paths):
    src = Image.open(p).convert("RGB")
    x = (i % COLS) * CW
    y = 46 + (i // COLS) * (CH + LABEL_H)
    im.paste(src, (x, y))
    d.text((x + 10, y + CH + 5), label, fill="#e8e8e8", font=FONT_SM)

# 最后一格放设计说明
x = 2 * CW
y = 46 + (CH + LABEL_H)
d.rectangle((x + 6, y + 6, x + CW - 6, y + CH - 6), fill="#2b303a", outline="#3d4450", width=1)
notes = [
    "TrafficMonitor 风格网速",
    "",
    "Rust: sysinfo Networks",
    "非回环网卡字节增量 / 实际间隔",
    "→ ↓↑ 实时 B/s + 会话累计",
    "",
    "前端: 纯文本指标行 + 悬挂吊牌",
    "不再有柱状图 / 图表开关",
    "吊牌呼吸速度随流量加快",
    "vibe.net → 2D/3D 猫尾更活跃",
    "缩到很小时只留 CPU / 内存",
]
for j, line in enumerate(notes):
    d.text((x + 24, y + 24 + j * 24), line, fill="#c9d2e0", font=FONT_NOTE)

target = root / "交付产物/系统监控-网速验收.png"
im.save(target)
print("saved:", target)

# --- 第二张：TrafficMonitor 风格「显示设置」逐项开关验收 ---
RESOURCE_STATES = [
    ("res_all", "?state=busy", "全部显示（默认）"),
    ("res_cpu", "?state=busy&mem=off&net=off&total=off", "只显示 CPU"),
    ("res_mem", "?state=busy&cpu=off&net=off&total=off", "只显示内存"),
    ("res_net", "?state=busy&cpu=off&mem=off&total=off", "只显示实时网速"),
    ("res_total", "?state=busy&cpu=off&mem=off&net=off", "只显示本次累计吊牌"),
    ("res_cpumem", "?state=busy&net=off&total=off", "只显示 CPU + 内存"),
]
res_paths = []
for key, query, label in RESOURCE_STATES:
    dest = out / f"sysmon_{key}.png"
    print(f"[{key}] -> {dest.name}")
    shot(query, dest, (CW, CH))
    res_paths.append((dest, label))

res_im = Image.new("RGB", (W, H), "#20242b")
res_d = ImageDraw.Draw(res_im)
res_d.text(
    (14, 10),
    "DesktopPet 系统监控「显示设置」验收 — TrafficMonitor 文本式 CPU / 内存 / 实时网速 / 本次累计可独立开关（×2.4 放大）",
    fill="#ffffff", font=FONT,
)
for i, (p, label) in enumerate(res_paths):
    src = Image.open(p).convert("RGB")
    x = (i % COLS) * CW
    y = 46 + (i // COLS) * (CH + LABEL_H)
    res_im.paste(src, (x, y))
    res_d.text((x + 10, y + CH + 5), label, fill="#e8e8e8", font=FONT_SM)

res_target = root / "交付产物/系统监控-资源显示配置验收.png"
res_im.save(res_target)
print("saved:", res_target)

# --- 第三张：右键菜单 + 三套样式 + 独立参数管理窗口 ---
STYLE_STATES = [
    ("style_classic", "?state=busy&style=classic", "经典双行（默认）", page),
    ("style_compact", "?state=busy&style=compact", "单行紧凑", page),
    ("style_speed", "?state=busy&style=speed", "只看网速", page),
    ("ctx_menu", "", "右键菜单：样式 / 管理参数", (root / "tools/sysmon-menu-preview.html").as_uri()),
]
style_paths = []
for key, query, label, page_url in STYLE_STATES:
    dest = out / f"sysmon_{key}.png"
    print(f"[{key}] -> {dest.name}")
    shot(query, dest, (CW, CH), page_url)
    style_paths.append((dest, label))

style_im = Image.new("RGB", (CW * 2, 46 + 2 * (CH + LABEL_H)), "#20242b")
style_d = ImageDraw.Draw(style_im)
style_d.text(
    (14, 10),
    "DesktopPet 悬浮监控右键交互 — 三套 TrafficMonitor 文本样式 + 独立参数管理窗口",
    fill="#ffffff", font=FONT,
)
for i, (p, label) in enumerate(style_paths):
    src = Image.open(p).convert("RGB")
    x = (i % 2) * CW
    y = 46 + (i // 2) * (CH + LABEL_H)
    style_im.paste(src, (x, y))
    style_d.text((x + 10, y + CH + 5), label, fill="#e8e8e8", font=FONT_SM)

style_target = root / "交付产物/系统监控-右键样式验收.png"
style_im.save(style_target)
print("saved:", style_target)
