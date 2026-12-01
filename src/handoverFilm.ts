/**
 * DesktopPet 交接动画（handover film）。
 *
 * 机制移植自上游 KuroCat v5.1.x 的 CastHandover / HandoverStage：
 *   - pending → playing → ended/failed 状态机 + 准备超时
 *   - 140ms 连点合并（见 createHandoverController）
 *   - 中断保护（隐私模式 / 拖拽 / 喂食）
 *   - 同一目标去重
 *
 * 画面完全换成我们自己的动物：用 renderSpecies2d 把“旧动物起身退出 + 新动物
 * 从右进入坐下”画在独立覆盖 canvas 上，不依赖官方 6 只猫的 webp 素材，
 * 也不触碰 3D 引擎内部（IndependentSpecies3D 是单实例，无法双模型同屏）。
 */
import type { CatSkinConfig } from './catSkins';
import { resolveCustomSkin } from './catSkins';
import { renderSpecies2d } from './speciesRenderer2d';

/** 动画总时长（秒），与官方 castDuration 一致。 */
export const HANDOVER_DURATION = 5;
/** 准备阶段超时（毫秒）：素材/字体异常时降级为直接换肤，不卡住用户。 */
const PREPARE_TIMEOUT_MS = 15_000;
/** 目标帧率。 */
const TARGET_FPS = 50;

export type HandoverState = 'pending' | 'playing' | 'ended' | 'failed';

export interface HandoverPaintHost {
  /** 当前是否处于应中断动画的状态（隐私模式 / 拖拽 / 喂食等）。 */
  isInterrupted(): boolean;
  /** 动画结束后把引擎切换到目标皮肤。 */
  finish(skin: CatSkinConfig): void;
  /** 音效：交接开始的轻微叫声。 */
  playVoice?(species: string): void;
}

/** 一次交接的播放器：自带 RAF，按帧把两个动物画进覆盖 canvas。 */
export class HandoverFilm {
  public state: HandoverState = 'pending';
  private readonly requestedAt = performance.now();
  private startedAt: number | null = null;
  private drawnTime = 0;
  private lastFrame = -1;
  private rafId: number | null = null;
  private disposed = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly from: CatSkinConfig,
    private readonly to: CatSkinConfig,
    private readonly host: HandoverPaintHost,
  ) {
    // 与官方一致：先做轻量准备（解析皮肤调色板），失败则立即降级。
    try {
      resolveCustomSkin(from);
      resolveCustomSkin(to);
      this.state = 'playing';
      this.rafId = requestAnimationFrame(this.frame);
    } catch (err) {
      console.warn('[DesktopPet] 交接动画准备失败，直接换肤：', err);
      this.state = 'failed';
    }
  }

  public get currentTime(): number {
    return this.drawnTime;
  }

  private readonly frame = (now: number): void => {
    if (this.disposed || this.state === 'failed' || this.state === 'ended') return;
    if (this.host.isInterrupted()) {
      this.finish(false);
      return;
    }
    if (this.state === 'pending') {
      if (performance.now() - this.requestedAt > PREPARE_TIMEOUT_MS) {
        this.finish(false);
      }
      return;
    }

    this.startedAt ??= now;
    const time = (now - this.startedAt) / 1000;
    if (time >= HANDOVER_DURATION) {
      this.drawnTime = HANDOVER_DURATION;
      this.finish(true);
      return;
    }
    const frame = Math.floor(time * TARGET_FPS);
    if (frame !== this.lastFrame) {
      this.lastFrame = frame;
      this.drawnTime = frame / TARGET_FPS;
      try {
        this.paint(this.drawnTime / HANDOVER_DURATION);
      } catch (err) {
        console.warn('[DesktopPet] 交接动画绘制失败，直接换肤：', err);
        this.finish(false);
        return;
      }
    }
    this.rafId = requestAnimationFrame(this.frame);
  };

  /** 旧动物（左移淡出）→ 新动物（从右进入淡入坐下）。 */
  private paint(progress: number): void {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const pw = Math.max(1, Math.round(w * dpr));
    const ph = Math.max(1, Math.round(h * dpr));
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // 两段式：0~0.55 旧动物退场，0.3~1 新动物入场（中间有交叠，像接力）。
    const outT = Math.min(1, progress / 0.55);
    const inT = Math.max(0, Math.min(1, (progress - 0.3) / 0.7));
    const smooth = (t: number) => t * t * (3 - 2 * t);
    // 位移用相对窗口的小比例，保证动物始终留在画面内（小窗口也不出画）。
    const slide = w * 0.26;

    const drawOne = (
      skin: CatSkinConfig,
      alpha: number,
      shiftX: number,
      scale: number,
      time: number,
    ) => {
      if (alpha <= 0.001) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      // renderSpecies2d 内部按 w/h 自行居中（baseX = w/2, baseY = h*0.97-370k），
      // 所以这里传全视口尺寸，用 transform 做位移/缩放，不再额外 translate 到中心。
      ctx.translate(shiftX, 0);
      if (scale !== 1) {
        ctx.translate(w / 2, h / 2);
        ctx.scale(scale, scale);
        ctx.translate(-w / 2, -h / 2);
      }
      renderSpecies2d(ctx, {
        skin: resolveCustomSkin(skin),
        w,
        h,
        time,
        breath: 0,
        blink: 0,
        sleep: 0,
        squint: 0,
        mood: 'idle',
        moodAmt: 0,
        typing: 0,
        handReach: 0,
      });
      ctx.restore();
    };

    // 旧动物：向左退场 + 缩小 + 淡出
    drawOne(this.from, 1 - smooth(outT), -slide * smooth(outT), 1 - 0.2 * smooth(outT), progress * 2);
    // 新动物：从右侧进入 + 放大到位 + 淡入
    drawOne(this.to, smooth(inT), slide * (1 - smooth(inT)), 0.82 + 0.18 * smooth(inT), progress * 3);
  }

  private finish(completed: boolean): void {
    if (this.disposed) return;
    this.disposed = true;
    this.state = completed ? 'ended' : 'failed';
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    const ctx = this.canvas.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.host.finish(this.to);
    if (completed) this.host.playVoice?.(this.to.species || 'cat');
  }

  /** 立即中断（用户操作 / 换肤），按官方语义回到目标皮肤。 */
  public abort(): void {
    if (this.disposed) return;
    this.finish(false);
  }
}

export interface HandoverController {
  /** 换肤入口：相同目标去重，140ms 内连点合并为最后一个目标。 */
  transitionTo(next: CatSkinConfig, current: CatSkinConfig | null): void;
  /** 当前是否有动画在播放（用于外部跳过渲染等）。 */
  isPlaying(): boolean;
  /** 立即结束当前动画并换到目标皮肤。 */
  abort(): void;
}

/**
 * 创建换肤控制器：封装去重 + 140ms 连点合并，语义对齐官方 transitionToSkin。
 */
export function createHandoverController(
  canvas: HTMLCanvasElement,
  host: HandoverPaintHost,
  getCurrent: () => CatSkinConfig | null,
): HandoverController {
  let film: HandoverFilm | null = null;
  let coalesceTimer: number | null = null;
  let pendingNext: CatSkinConfig | null = null;
  const COALESCE_MS = 140;

  const launch = (from: CatSkinConfig, to: CatSkinConfig) => {
    film?.abort();
    film = new HandoverFilm(canvas, from, to, host);
    if (film.state === 'failed') {
      film = null;
      host.finish(to);
    }
  };

  return {
    transitionTo(next, current) {
      const from = current ?? getCurrent();
      if (from && from.id === next.id) return; // 同皮肤去重
      if (film || coalesceTimer !== null) {
        // 快速连点：缓存最后一个目标，140ms 后只播一次（官方 coalesce 语义）
        pendingNext = next;
        if (coalesceTimer !== null) window.clearTimeout(coalesceTimer);
        coalesceTimer = window.setTimeout(() => {
          coalesceTimer = null;
          const target = pendingNext;
          pendingNext = null;
          if (!target) return;
          film?.abort();
          film = null;
          const origin = getCurrent() ?? from;
          if (origin && origin.id !== target.id) launch(origin, target);
          else host.finish(target);
        }, COALESCE_MS);
        return;
      }
      if (from) launch(from, next);
      else host.finish(next);
    },
    isPlaying() {
      return film !== null && film.state === 'playing';
    },
    abort() {
      if (coalesceTimer !== null) {
        window.clearTimeout(coalesceTimer);
        coalesceTimer = null;
        pendingNext = null;
      }
      film?.abort();
      film = null;
    },
  };
}
