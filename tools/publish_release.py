#!/usr/bin/env python3
"""把本地 exe 发布到 DesktopPet 的 GitHub Release。

用法（token 只走环境变量 / git 凭证，不落盘、不进命令行历史）：
    GITHUB_TOKEN=ghp_xxx python tools/publish_release.py v1.0.5
    # 不设 token 时，自动读取 git credential（Windows 凭证管理器 / macOS Keychain）
    python tools/publish_release.py v1.0.5

流程：
  1. 若该 tag 的 Release 不存在则创建（target_commitish 固定为 main）
  2. 上传 DesktopPet-setup-<tag>.exe / DesktopPet-portable-<tag>.exe
     （同名 asset 已存在时先删除再上传，保证覆盖的是最新造型）
  3. 打印 releases/latest 实际返回的 tag，确认更新器读到的版本
"""
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

REPO = "daxian942-tech/DesktopPet"
API = f"https://api.github.com/repos/{REPO}"
ROOT = Path(__file__).resolve().parent.parent
DELIVERY = ROOT / "交付产物"
TARGET_BRANCH = "main"


def api(path, method="GET", token=None, payload=None, data=None, content_type=None):
    url = path if path.startswith("http") else f"{API}{path}"
    headers = {
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "DesktopPet-release-script",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        content_type = "application/json"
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
            raise RuntimeError(f"HTTP {e.code} {method} {url}\n{detail}") from e
        except (urllib.error.URLError, OSError) as e:
            last_err = e
            print(f"  [network retry {attempt + 1}/4] {e}")
    raise RuntimeError(f"网络请求反复失败（已重试 4 次）: {method} {url}\n{last_err}")


def resolve_token():
    """优先用环境变量；没有则从 git credential helper 取，避免 token 落盘。"""
    token = os.environ.get("GITHUB_TOKEN", "").strip()
    if token:
        return token
    try:
        out = subprocess.run(
            ["git", "credential", "fill"],
            input="protocol=https\nhost=github.com\n\n",
            capture_output=True,
            text=True,
            timeout=15,
            check=False,
        )
        for line in out.stdout.splitlines():
            if line.startswith("password="):
                return line[len("password="):].strip()
    except Exception:
        pass
    return ""


def release_body(tag):
    v110 = (
        "- 架构：切回官方 v5.1.8 完整基底，引入官方全部新功能与优化；移除二次开发新增的 11 只 IP 动物，"
        "角色列表回到官方小黑猫 / 布偶猫 / 大肥鱼，并保留奶娃。\n"
        "- 保留：奶娃专属 2D 形象与吞文件玩法；系统监控悬浮条（CPU / 内存 / 实时网速 / 累计流量 + 独立参数窗口）；"
        "设置窗口暗色外观（柿子橙强调）。\n"
        "- 更新：采用官方 v5.1.8 的后台检查更新机制（CDN 镜像、抖动间隔、休眠唤醒快速检查），"
        "发布源固定为 Gitee，国内网络无需代理。\n"
        if tag == "v1.1.0" else ""
    )
    return f"""## DesktopPet {tag}

{v110}- 换肤交接动画：旧动物退场、新动物入场的 5 秒接力过场，使用桌面真实动物帧（奶娃 / 大肥鱼专属形象跳过）。
- 系统监控悬浮条支持 CPU / 内存 / 实时网速 / 累计流量和独立参数窗口。
- 应用内检查更新已切换到 Gitee，国内网络无需代理；本版本升级后旧版可正常收到更新提示。

### 下载

- `DesktopPet-setup-{tag}.exe` — NSIS 安装版（推荐）
- `DesktopPet-portable-{tag}.exe` — 免安装绿色版

Gitee 为主发布渠道：https://gitee.com/wang-yimou/DesktopPet/releases/tag/{tag}
"""

def main():
    token = resolve_token()
    if not token:
        sys.exit(
            "ERROR: 未找到 GitHub token。请设置 GITHUB_TOKEN（PAT 需要 repo 权限），"
            "或确保 git credential 中存有 github.com 凭证"
        )

    if len(sys.argv) < 2:
        sys.exit("用法: python tools/publish_release.py v1.0.5")
    tag = sys.argv[1].strip()
    assert tag.startswith("v") and tag.count(".") == 2, f"非法 tag: {tag}"

    setup = DELIVERY / "DesktopPet-安装包.exe"
    portable = DELIVERY / "DesktopPet-绿色版.exe"
    for p in (setup, portable):
        if not p.exists():
            sys.exit(f"缺少交付文件: {p}")

    # 1. 找或建 Release（target_commitish 必须是远端真实存在的分支）
    try:
        rel = api(f"/releases/tags/{tag}", token=token)
        print(f"Release {tag} 已存在，id={rel['id']}")
    except RuntimeError as e:
        if "HTTP 404" not in str(e):
            raise
        rel = api(
            "/releases",
            method="POST",
            token=token,
            payload={
                "tag_name": tag,
                "target_commitish": TARGET_BRANCH,
                "name": f"DesktopPet {tag}",
                "body": release_body(tag),
                "draft": False,
                "prerelease": False,
            },
        )
        print(f"Release {tag} 已创建，id={rel['id']}")

    # 2. 上传两个附件（同名先删后传，确保是最新 exe）
    for src, name in (
        (setup, f"DesktopPet-setup-{tag}.exe"),
        (portable, f"DesktopPet-portable-{tag}.exe"),
    ):
        for asset in rel.get("assets", []):
            if asset["name"] == name:
                print(f"删除旧 asset {name} ...")
                api(f"/releases/assets/{asset['id']}", method="DELETE", token=token)
        data = src.read_bytes()
        print(f"上传 {name} ({len(data)} bytes) ...")
        asset = api(
            f"{rel['upload_url'].split('{')[0]}?name={name}",
            method="POST",
            token=token,
            data=data,
            content_type="application/octet-stream",
        )
        print(f"  完成: {asset['name']}  digest={asset.get('digest')}")

    # 3. 核对更新器实际读取的接口
    latest = api("/releases/latest", token=token)
    print(f"\nreleases/latest 返回: {latest['tag_name']}")
    if latest["tag_name"] != tag:
        print(f"⚠ 警告: 期望 {tag}，实际 {latest['tag_name']}——检查是否为 prerelease/draft")
    else:
        print("✓ 更新器将读到新版本")
    print(f"✓ 发布页: https://github.com/{REPO}/releases/tag/{tag}")


if __name__ == "__main__":
    main()
