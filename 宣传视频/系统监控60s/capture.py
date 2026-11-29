"""从真实预览页截取高清素材（SystemMonitor / 右键菜单 / 独立参数窗口）。"""
from pathlib import Path
import subprocess

from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
STILLS = HERE / "stills"
STILLS.mkdir(exist_ok=True)
CHROME = r"C:/Program Files/Google/Chrome/Application/chrome.exe"


def shot(url: str, dest: Path, size=(1200, 700)):
    cmd = [
        CHROME, "--headless=new", "--disable-gpu-sandbox",
        f"--window-size={size[0]},{size[1]}",
        "--force-device-scale-factor=2",
        "--screenshot=" + str(dest.resolve()),
        "--virtual-time-budget=3500",
        "--allow-file-access-from-files",
        url,
    ]
    subprocess.run(cmd, check=True, capture_output=True)
    print("shot", dest.name)


def main():
    page = (ROOT / "tools/sysmon-preview.html").as_uri()
    menu_page = (ROOT / "tools/sysmon-menu-preview.html").as_uri()

    capsule_states = [
        ("capsule_classic", "?state=busy&style=classic"),
        ("capsule_idle", "?state=idle&style=classic"),
        ("capsule_hot", "?state=hot&style=classic"),
        ("capsule_compact", "?state=busy&style=compact"),
        ("capsule_speed", "?state=busy&style=speed"),
    ]
    crops = {
        "capsule_classic": (870, 10, 1530, 300),
        "capsule_idle": (870, 10, 1530, 300),
        "capsule_hot": (870, 10, 1530, 300),
        "capsule_compact": (730, 10, 1670, 300),
        "capsule_speed": (870, 10, 1530, 300),
    }
    for name, query in capsule_states:
        raw = STILLS / f"_{name}_raw.png"
        shot(page + query, raw)
        im = Image.open(raw).convert("RGB")
        im.crop(crops[name]).save(STILLS / f"{name}.png")

    raw_menu = STILLS / "_menu_raw.png"
    shot(menu_page, raw_menu)
    im = Image.open(raw_menu).convert("RGB")
    im.crop((380, 105, 850, 590)).save(STILLS / "ctx_menu.png")

    # 独立参数管理窗口（上一轮已验收的真实窗口截图，直接复用）
    manager = ROOT / "交付产物/系统监控-参数管理窗口.png"
    if manager.exists():
        Image.open(manager).convert("RGB").save(STILLS / "manager_window.png")
        print("copied manager_window.png")


if __name__ == "__main__":
    main()
