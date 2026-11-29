"""60 秒竖屏宣传片：中文旁白 + 极轻垫音 + 逐句时间轴。

输出：audio/narration.wav、audio/soundtrack.wav、audio/timing.json
"""
from pathlib import Path
import asyncio
import json
import subprocess

import numpy as np
import edge_tts

HERE = Path(__file__).resolve().parent
AUDIO = HERE / "audio"
AUDIO.mkdir(exist_ok=True)
FFMPEG = r"C:/Users/23248/.workbuddy/binaries/ffmpeg-full/ffmpeg-9.0.1-essentials_build/bin/ffmpeg.exe"

VOICE = "zh-CN-XiaoxiaoNeural"
RATE = "-4%"
SR = 24000
TOTAL = 60.0
LEAD_IN = 0.9
GAP = 0.34

SENTS = [
    "你的桌面猫咪，最近多了一双会看系统状态的小眼睛。",
    "它头顶多了一条轻巧的悬浮监控条，CPU、内存、实时上下行网速，还有本次累计流量，一眼就能看完。",
    "没有笨重的图表，也没有花哨的仪表盘，只有跟着数据轻轻呼吸的文字，和垂在猫头上的小吊牌。",
    "下载文件的时候，上下行数字跳得飞快，猫咪的尾巴也会跟着摆得更起劲。",
    "CPU 忙起来，它会眯眼喘气；内存吃紧，小肚子就悄悄鼓起来。系统和猫，真的连在了一起。",
    "想换种看法？在悬浮参数上点一下右键，经典双行、单行紧凑、只看网速，三套样式随手切换。",
    "再点管理参数，还能单独开关每一项指标、调整采样间隔，所有设置都会被记住。",
    "键盘猫咪，让关心电脑状态这件事，变得像摸摸猫一样自然。现在就让它住进你的桌面吧。",
]


async def tts_all():
    for i, text in enumerate(SENTS):
        dest = AUDIO / f"seg{i:02d}.mp3"
        if dest.exists() and dest.stat().st_size > 1000:
            print(f"[tts] {i:02d} cached")
            continue
        print(f"[tts] {i:02d}: {text}")
        await edge_tts.Communicate(text, VOICE, rate=RATE).save(str(dest))


def wav_of_mp3(p: Path, atempo: float) -> np.ndarray:
    wav = AUDIO / f"_{p.stem}_fast.wav"
    subprocess.run(
        [FFMPEG, "-y", "-v", "error", "-i", str(p),
         "-af", f"atempo={atempo:.4f}", "-ar", str(SR), "-ac", "1",
         "-c:a", "pcm_s16le", str(wav)],
        check=True, capture_output=True,
    )
    raw = wav.read_bytes()
    idx = raw.find(b"data")
    return np.frombuffer(raw[idx + 8:], dtype="<i2").astype(np.float32) / 32768.0


def build_pad(duration: float) -> np.ndarray:
    n = int(duration * SR)
    t = np.arange(n, dtype=np.float32) / SR
    out = np.zeros(n, dtype=np.float32)
    chords = [(220.0, 277.18, 329.63), (196.0, 246.94, 293.66), (174.61, 220.0, 261.63)]
    bar = 4.0
    for k, freqs in enumerate(chords):
        for f in freqs:
            tone = np.sin(2 * np.pi * f * t) + 0.26 * np.sin(2 * np.pi * f * 2 * t)
            env = np.zeros(n, dtype=np.float32)
            for start in np.arange(k * bar, duration, bar * len(chords)):
                a, b = int(start * SR), int(min(duration, start + bar) * SR)
                if b <= a:
                    continue
                ln = b - a
                shape = np.minimum(1.0, np.arange(ln) / (0.25 * SR))
                shape *= np.minimum(1.0, (ln - np.arange(ln)) / (0.6 * SR))
                env[a:b] = np.maximum(env[a:b], shape)
            out += tone * env
    out /= max(1e-6, float(np.max(np.abs(out))))
    fade = int(1.5 * SR)
    out[:fade] *= np.linspace(0, 1, fade)
    out[-fade:] *= np.linspace(1, 0, fade)
    return out * 0.05


def write_wav(path: Path, x: np.ndarray):
    pcm = (np.clip(x, -1, 1) * 32767).astype("<i2")
    header = b"RIFF" + (36 + len(pcm) * 2).to_bytes(4, "little") + b"WAVEfmt "
    header += (16).to_bytes(4, "little") + (1).to_bytes(2, "little")
    header += (1).to_bytes(2, "little") + SR.to_bytes(4, "little")
    header += (SR * 2).to_bytes(4, "little") + (2).to_bytes(2, "little")
    header += (16).to_bytes(2, "little") + b"data" + (len(pcm) * 2).to_bytes(4, "little")
    path.write_bytes(header + pcm.tobytes())


def main():
    asyncio.run(tts_all())
    grips = [wav_of_mp3(AUDIO / f"seg{i:02d}.mp3", 1.0) for i in range(len(SENTS))]
    raw_len = sum(len(x) for x in grips) / SR + LEAD_IN + GAP * (len(SENTS) - 1)
    target_spoken = TOTAL - 2.4
    atempo = min(1.35, max(0.95, raw_len / target_spoken))
    print(f"raw={raw_len:.2f}s -> atempo={atempo:.3f} -> ~{target_spoken:.2f}s")

    clips = [wav_of_mp3(AUDIO / f"seg{i:02d}.mp3", atempo) for i in range(len(SENTS))]
    narr = np.zeros(int(LEAD_IN * SR), dtype=np.float32)
    segments = []
    for i, clip in enumerate(clips):
        start = len(narr) / SR
        narr = np.concatenate([narr, clip])
        end = len(narr) / SR
        segments.append({
            "i": i, "text": SENTS[i],
            "start": round(start, 3), "end": round(end, 3), "dur": round(end - start, 3),
        })
        if i < len(clips) - 1:
            narr = np.concatenate([narr, np.zeros(int(GAP * SR), dtype=np.float32)])

    spoken_end = len(narr) / SR
    if spoken_end > TOTAL:
        raise RuntimeError(f"旁白超时 {spoken_end:.2f}s")
    narr = np.concatenate([narr, np.zeros(int((TOTAL - spoken_end) * SR), dtype=np.float32)])
    narr = narr[: int(TOTAL * SR)]

    mix = np.clip(narr * 0.95 + build_pad(len(narr) / SR), -1.0, 1.0)
    write_wav(AUDIO / "narration.wav", narr)
    write_wav(AUDIO / "soundtrack.wav", mix)
    (AUDIO / "timing.json").write_text(
        json.dumps({"totalSec": TOTAL, "fps": 30, "atempo": atempo, "segments": segments},
                   ensure_ascii=False, indent=2), encoding="utf-8")
    for s in segments:
        print(f"  {s['i']} {s['start']:6.2f} - {s['end']:6.2f}  {s['text'][:18]}…")


if __name__ == "__main__":
    main()
