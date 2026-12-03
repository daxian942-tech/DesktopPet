#!/usr/bin/env python3
"""把本地 exe 覆盖发布到 Gitee Release（应用内更新源）。

用法：
    python tools/publish_gitee_release.py v1.0.5

token 优先取 GITEE_TOKEN 环境变量；没有则从 git credential 的 gitee.com
条目读取，不打印、不落盘。会先删除同名旧附件再上传新文件。
"""
import hashlib
import json
import os
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

OWNER = "wang-yimou"
REPO = "DesktopPet"
ROOT = Path(__file__).resolve().parent.parent
DELIVERY = ROOT / "交付产物"
STAGING = ROOT / "_gitee_release"


def resolve_token():
    token = os.environ.get("GITEE_TOKEN", "").strip()
    if token:
        return token
    try:
        out = subprocess.run(
            ["git", "credential", "fill"],
            input="protocol=https\nhost=gitee.com\n\n",
            capture_output=True,
            text=True,
            timeout=20,
            check=False,
        )
        for line in out.stdout.splitlines():
            if line.startswith("password="):
                return line[len("password="):].strip()
    except Exception:
        pass
    return ""


TOKEN = resolve_token()
if not TOKEN:
    sys.exit("ERROR: 找不到 Gitee token（GITEE_TOKEN 或 git credential gitee.com）")

BASE = f"https://gitee.com/api/v5/repos/{OWNER}/{REPO}"


def api(path, method="GET", payload=None, data=None, content_type=None):
    sep = "&" if "?" in path else "?"
    url = f"{BASE}{path}{sep}access_token={urllib.parse.quote(TOKEN)}"
    if payload is not None:
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        content_type = "application/json;charset=utf-8"
    headers = {"User-Agent": "DesktopPet-gitee-release"}
    if content_type:
        headers["Content-Type"] = content_type
    last_err = None
    for attempt in range(4):
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=180) as resp:
                body = resp.read().decode("utf-8")
                return json.loads(body) if body else None
        except urllib.error.HTTPError as e:
            detail = e.read().decode("utf-8", errors="replace")[:600]
            raise RuntimeError(f"HTTP {e.code} {method} {path}\n{detail}") from e
        except (urllib.error.URLError, OSError) as e:
            last_err = e
            print(f"  [network retry {attempt + 1}/4] {e}")
    raise RuntimeError(f"网络请求反复失败: {method} {path}\n{last_err}")


def upload_attachment(release_id: int, src: Path, name: str):
    boundary = "----DesktopPetUploadBoundary"
    url = (
        f"{BASE}/releases/{release_id}/attach_files"
        f"?access_token={urllib.parse.quote(TOKEN)}"
    )
    payload = []
    payload.append(
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="file"; filename="{name}"\r\n'
        "Content-Type: application/octet-stream\r\n\r\n".encode("utf-8")
    )
    payload.append(src.read_bytes())
    payload.append(f"\r\n--{boundary}--\r\n".encode("utf-8"))
    data = b"".join(payload)
    req = urllib.request.Request(
        url,
        data=data,
        headers={
            "User-Agent": "DesktopPet-gitee-release",
            "Content-Type": f"multipart/form-data; boundary={boundary}",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=300) as resp:
        return json.loads(resp.read().decode("utf-8"))


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def release_body(tag: str) -> str:
    v110 = (
        "- 架构：切回官方 v5.1.8 完整基底，引入官方全部新功能与优化；移除二次开发新增的 11 只 IP 动物，"
        "角色列表回到官方小黑猫 / 布偶猫 / 大肥鱼，并保留奶娃\n"
        "- 保留：奶娃专属 2D 形象与吞文件玩法；系统监控悬浮条（CPU / 内存 / 实时网速 / 累计流量 + 独立参数窗口）；"
        "设置窗口暗色外观（柿子橙强调）\n"
        "- 更新：采用官方 v5.1.8 的后台检查更新机制，发布源固定为 Gitee，国内网络无需代理\n"
        if tag == "v1.1.0" else ""
    )
    return f"""## DesktopPet {tag}

{v110}- 换肤交接动画：旧动物退场、新动物入场的 5 秒接力过场，使用桌面真实动物帧（奶娃 / 大肥鱼专属形象跳过）
- 系统监控悬浮条：CPU / 内存 / 实时上下行网速 / 本次累计流量；右键切换经典双行、单行紧凑、只看网速
- 应用内「检查更新」已切换到 Gitee，国内网络无需代理

### 下载

- 安装版：`DesktopPet-setup-{tag}.exe`
- 绿色版：`DesktopPet-portable-{tag}.exe`
- SHA-256 校验：`SHA256SUMS.txt`
"""


def main():
    if len(sys.argv) < 2:
        sys.exit("用法: python tools/publish_gitee_release.py v1.0.5")
    tag = sys.argv[1].strip()

    setup = DELIVERY / "DesktopPet-安装包.exe"
    portable = DELIVERY / "DesktopPet-绿色版.exe"
    for p in (setup, portable):
        if not p.exists():
            sys.exit(f"缺少交付文件: {p}")

    STAGING.mkdir(exist_ok=True)
    files = [
        (setup, STAGING / f"DesktopPet-setup-{tag}.exe"),
        (portable, STAGING / f"DesktopPet-portable-{tag}.exe"),
    ]
    for src, dst in files:
        dst.write_bytes(src.read_bytes())

    sums = STAGING / "SHA256SUMS.txt"
    # SHA256SUMS 自身不写进文件，避免循环依赖。
    sums.write_text(
        "".join(f"{sha256(dst)}  {dst.name}\n" for _, dst in files),
        encoding="utf-8",
    )

    try:
        rel = api(f"/releases/tags/{tag}")
        if rel is None:
            raise RuntimeError("HTTP 404 empty release response")
        release_id = int(rel["id"])
        print(f"Gitee Release {tag}: id={release_id}")
    except RuntimeError as e:
        if "HTTP 404" not in str(e):
            raise
        rel = api("/releases", method="POST", payload={
            "tag_name": tag,
            "name": f"DesktopPet {tag}",
            "body": release_body(tag),
            "target_commitish": "main",
            "prerelease": False,
        })
        release_id = int(rel["id"])
        print(f"Gitee Release {tag} 已创建: id={release_id}")

    # 更新说明，让更新页能看到本次奶娃修复。
    api(f"/releases/{release_id}", method="PATCH", payload={
        "tag_name": tag,
        "name": f"DesktopPet {tag}",
        "body": release_body(tag),
        "prerelease": False,
    })
    print("Release 说明已更新")

    assets = api(f"/releases/{release_id}/attach_files")
    by_name = {a["name"]: a for a in assets}
    uploads = [dst for _, dst in files] + [sums]
    for dst in uploads:
        old = by_name.get(dst.name)
        if old:
            print(f"删除旧附件 {dst.name} (id={old['id']}) ...")
            api(f"/releases/{release_id}/attach_files/{old['id']}", method="DELETE")
        print(f"上传 {dst.name} ({dst.stat().st_size} bytes) ...")
        result = upload_attachment(release_id, dst, dst.name)
        print(f"  完成: {result.get('name', dst.name)}")

    latest = api("/releases/latest")
    print(f"\nreleases/latest -> {latest['tag_name']}")
    remaining = api(f"/releases/{release_id}/attach_files")
    for a in remaining:
        print(f"  asset: {a['name']}  {a.get('size')} bytes  {a['browser_download_url']}")
    print(f"✓ 发布页: https://gitee.com/{OWNER}/{REPO}/releases/tag/{tag}")


if __name__ == "__main__":
    main()
