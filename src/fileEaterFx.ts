import { invoke } from '@tauri-apps/api/core';
import type { NaiwaFrame } from './naiwaRenderer';
import bajiUrl from './assets/naiwa/baji.wav';
import gulpUrl from './assets/naiwa/gulp.wav';
import laughUrl from './assets/naiwa/laugh.wav';

/**
 * 吞文件特效（所有动物共用）。
 * 参考 MIT 项目 wang125394/naiwa-file-deleter 的状态机与节奏：
 *   确认 → 张嘴吞入（文件卡片飞入）→ 吧唧咀嚼 → 大笑 → 旋转飞走
 * 文件真实送进回收站（可还原），动画期间不改变宠物绑定/状态。
 */

export type EatPhase = 'idle' | 'confirm' | 'eat' | 'chew' | 'laugh' | 'spin';

interface RecycleResult {
  moved: number;
  failed: string[];
}

const EAT_MS = 1050;
const CHEW_MS = 1120;
const LAUGH_MS = 1500;
const SPIN_MS = 1000;
const TOTAL_MS = EAT_MS + CHEW_MS + LAUGH_MS + SPIN_MS;

class FileEaterFx {
  private phase: EatPhase = 'idle';
  private phaseStart = 0;
  private raf = 0;
  private paths: string[] = [];
  private deleteDone = false;
  private chewTick = -1;
  private overlay: HTMLElement | null = null;
  private bubble: HTMLElement | null = null;
  private card: HTMLElement | null = null;
  private canvases: HTMLElement[] = [];
  private audio: Record<'baji' | 'gulp' | 'laugh', HTMLAudioElement | null> = {
    baji: null,
    gulp: null,
    laugh: null,
  };

  public getPhase(): EatPhase {
    return this.phase;
  }

  public isBusy(): boolean {
    return this.phase !== 'idle';
  }

  /** 给奶娃渲染器用：按特效阶段选帧。 */
  public getNaiwaFrame(): NaiwaFrame {
    switch (this.phase) {
      case 'confirm':
      case 'eat':
        return 'mouth';
      case 'chew':
        return this.chewTick % 2 === 0 ? 'chew' : 'idle';
      case 'laugh':
      case 'spin':
        return 'laugh';
      default:
        return 'idle';
    }
  }

  /** 飞走阶段的旋转角度（度）。 */
  public getSpinDeg(): number {
    if (this.phase !== 'spin') return 0;
    const t = this.progress();
    return t * 540;
  }

  /** 特效期间翅膀/身体的位移偏移（逻辑像素）。 */
  public getThrowOffset(): { x: number; y: number } {
    if (this.phase !== 'spin') return { x: 0, y: 0 };
    const t = this.progress();
    return { x: t * 240, y: -t * 180 + t * t * 90 };
  }

  private progress(): number {
    if (this.phase === 'idle') return 0;
    const span =
      this.phase === 'eat' ? EAT_MS
      : this.phase === 'chew' ? CHEW_MS
      : this.phase === 'laugh' ? LAUGH_MS
      : this.phase === 'spin' ? SPIN_MS
      : 0;
    return Math.max(0, Math.min(1, (performance.now() - this.phaseStart) / span));
  }

  /** 弹确认气泡，等用户点「吃掉！」或「算了」。 */
  public requestEat(paths: string[], onConfirm: () => void, onCancel: () => void): void {
    if (this.isBusy()) return;
    this.paths = paths.filter((p) => Boolean(p && p.trim()));
    if (this.paths.length === 0) return;
    this.teardownDom();
    this.ensureDom();
    this.setPhase('confirm');
    const name = this.shortName(this.paths[0]);
    const extra = this.paths.length > 1 ? ` 等 ${this.paths.length} 个` : '';
    this.setBubble(`这个「${name}」${extra}\n真的要让我一口吃掉吗？`, true);
    this.onConfirm = onConfirm;
    this.onCancel = onCancel;
  }

  private onConfirm: (() => void) | null = null;
  private onCancel: (() => void) | null = null;

  /** 确认后开始整套表演。 */
  public confirm(): void {
    if (this.phase !== 'confirm') return;
    const cb = this.onConfirm;
    this.onConfirm = null;
    this.onCancel = null;
    cb?.();
    this.setPhase('eat');
    this.deleteDone = false;
    this.chewTick = -1;
    this.setBubble('啊——张嘴！', false);
    this.showCard(true);
    this.play('gulp', 420);
    this.tick();
  }

  public cancel(): void {
    if (this.phase !== 'confirm') return;
    const cb = this.onCancel;
    this.onConfirm = null;
    this.onCancel = null;
    this.setPhase('idle');
    this.setBubble('哼，那我就不吃了～', false);
    cb?.();
    window.setTimeout(() => {
      if (this.phase === 'idle') this.clearBubble();
    }, 1500);
  }

  private setPhase(next: EatPhase): void {
    this.phase = next;
    this.phaseStart = performance.now();
  }

  private tick(): void {
    cancelAnimationFrame(this.raf);
    const loop = () => {
      if (this.phase === 'idle' || this.phase === 'confirm') return;
      const el = performance.now() - this.phaseStart;
      if (this.phase === 'eat') {
        this.updateCard();
        if (el >= EAT_MS && !this.deleteDone) {
          this.deleteDone = true;
          this.doDelete();
        }
      } else if (this.phase === 'chew') {
        const n = Math.floor(el / 160);
        if (n !== this.chewTick) {
          this.chewTick = n;
          if (n % 2 === 0) this.play('baji');
        }
        if (n >= 7) {
          this.setPhase('laugh');
          this.setBubble('嗝～真香！\n哇哈哈哈哈哈！', false);
          this.play('laugh');
        }
      } else if (this.phase === 'laugh') {
        if (el >= LAUGH_MS) {
          this.setPhase('spin');
          this.clearBubble();
        }
      } else if (this.phase === 'spin') {
        this.applyCanvasTransform();
        if (el >= SPIN_MS) {
          this.finish();
          return;
        }
      }
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private doDelete(): void {
    this.showCard(false);
    void invoke<RecycleResult>('recycle_files', { paths: this.paths })
      .then((result) => {
        if (result.failed.length > 0) {
          this.setBubble('咬不动它…\n可能没有权限哦。', false);
          window.setTimeout(() => {
            if (this.phase === 'eat') this.finish();
          }, 2200);
        } else {
          this.setPhase('chew');
          this.chewTick = -1;
          this.setBubble('吧唧…吧唧…吧唧…', false);
          this.play('baji');
        }
      })
      .catch(() => {
        this.setBubble('咬不动它…\n可能没有权限哦。', false);
        window.setTimeout(() => {
          if (this.phase === 'eat') this.finish();
        }, 2200);
      });
  }

  private finish(): void {
    cancelAnimationFrame(this.raf);
    this.applyCanvasTransform(true);
    this.teardownDom();
    this.paths = [];
    this.deleteDone = false;
    this.setPhase('idle');
  }

  /** 立即清场（切角色/退出时调用）。 */
  public reset(): void {
    if (this.phase === 'idle') return;
    cancelAnimationFrame(this.raf);
    this.teardownDom();
    this.paths = [];
    this.setPhase('idle');
  }

  // ---------- DOM ----------
  private ensureDom(): void {
    const host = document.body;
    this.overlay = document.createElement('div');
    this.overlay.className = 'eat-fx-overlay';
    this.bubble = document.createElement('div');
    this.bubble.className = 'eat-fx-bubble';
    this.card = document.createElement('div');
    this.card.className = 'eat-fx-card';
    this.card.innerHTML = '<span class="eat-fx-card-icon">📄</span><span class="eat-fx-card-name">文件</span>';
    this.overlay.append(this.bubble, this.card);
    host.appendChild(this.overlay);
    this.canvases = Array.from(document.querySelectorAll<HTMLElement>('#pet-canvas, #pet-canvas-3d'));
  }

  private teardownDom(): void {
    this.overlay?.remove();
    this.overlay = null;
    this.bubble = null;
    this.card = null;
    this.canvases = [];
  }

  private setBubble(text: string, withButtons: boolean): void {
    if (!this.bubble) return;
    const lines = text.split('\n');
    this.bubble.innerHTML = '';
    for (const line of lines) {
      const div = document.createElement('div');
      div.textContent = line;
      this.bubble.appendChild(div);
    }
    this.bubble.querySelector('.eat-fx-actions')?.remove();
    if (withButtons) {
      const row = document.createElement('div');
      row.className = 'eat-fx-actions';
      const yes = document.createElement('button');
      yes.type = 'button';
      yes.className = 'eat-fx-btn primary';
      yes.textContent = '吃掉！';
      yes.addEventListener('click', (e) => {
        e.stopPropagation();
        this.confirm();
      });
      const no = document.createElement('button');
      no.type = 'button';
      no.className = 'eat-fx-btn';
      no.textContent = '算了';
      no.addEventListener('click', (e) => {
        e.stopPropagation();
        this.cancel();
      });
      row.append(yes, no);
      this.bubble.appendChild(row);
    }
    this.bubble.classList.remove('hidden');
  }

  private clearBubble(): void {
    this.bubble?.classList.add('hidden');
  }

  private showCard(show: boolean): void {
    if (!this.card) return;
    this.card.classList.toggle('hidden', !show);
    if (show) {
      this.card.style.transform = 'translate(-50%, -50%) translateY(-160px) scale(1.4)';
      this.card.style.opacity = '0';
    }
  }

  private updateCard(): void {
    if (!this.card) return;
    const t = this.progress();
    const y = -160 * (1 - t * t);
    const s = 1.4 - 1.28 * t;
    this.card.style.transform = `translate(-50%, -50%) translateY(${y}px) scale(${s})`;
    this.card.style.opacity = String(Math.min(1, t * 3));
  }

  private applyCanvasTransform(reset = false): void {
    const spin = reset ? 0 : this.getSpinDeg();
    const off = reset ? { x: 0, y: 0 } : this.getThrowOffset();
    for (const c of this.canvases) {
      c.style.transform = reset
        ? ''
        : `translate(${off.x}px, ${off.y}px) rotate(${spin}deg) scale(${1 - this.progress() * 0.3})`;
      c.style.opacity = reset ? '' : String(Math.max(0, 1 - this.progress() * 0.8));
    }
  }

  private play(kind: 'baji' | 'gulp' | 'laugh', delay = 0): void {
    window.setTimeout(() => {
      try {
        if (!this.audio[kind]) {
          const url = kind === 'baji' ? bajiUrl : kind === 'gulp' ? gulpUrl : laughUrl;
          this.audio[kind] = new Audio(url);
        }
        const a = this.audio[kind]!;
        a.currentTime = 0;
        void a.play().catch(() => {});
      } catch {
        /* 音效失败不影响主流程 */
      }
    }, delay);
  }

  private shortName(path: string): string {
    const parts = path.replace(/[\\/]+$/, '').split(/[\\/]/);
    let n = parts[parts.length - 1] || path;
    if (n.length > 16) n = `${n.slice(0, 14)}…`;
    return n;
  }
}

export const fileEaterFx = new FileEaterFx();
