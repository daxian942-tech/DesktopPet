/**
 * DesktopPet 交接动画（handover film）。
 *
 * 机制移植自上游 KuroCat v5.1.x 的 CastHandover / HandoverStage：
 *   - pending → playing → ended/failed 状态机 + 准备超时
 *   - 140ms 连点合并（见 createHandoverController）
 *   - 中断保护（隐私模式 / 拖拽 / 喂食）
 *   - 同一目标去重
 *
 * 画面不重画动物，而是直接用桌面上的真实渲染：
 *   - 3D 模式：由 catEngine3d 在下一帧渲染完成后抓一张透明底真帧（隐藏键盘），
 *     旧动物和新动物各一张，动画只搬这两张真帧，形象与桌面完全一致；
 *   - 2D 模式：canvas 本身就是 2D 形象，用 renderSpecies2d 重绘同样一致。
 * 这样不依赖官方 6 只猫的 webp 素材，也不需要在 3D 引擎里同时放两个模型。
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
  /** 过场层接管画面：藏起底层引擎的 canvas，露出覆盖层（必须幂等）。 */
  beginCover(): void;
  /** 动画结束：收掉覆盖层，把画面交回底层引擎。 */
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
    /** 3D 模式下的真实渲染帧（旧动物）；2D 模式为 null，改用 2D 重绘。 */
    private readonly fromFrame: HTMLCanvasElement | null = null,
    /** 3D 模式下的真实渲染帧（新动物）；2D 模式为 null。 */
    private readonly toFrame: HTMLCanvasElement | null = null,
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
    paintHandoverFrame(this.canvas, this.from, this.to, this.fromFrame, this.toFrame, progress);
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

/**
 * 把两个动物按进度画到覆盖层上。
 * frame 非空时直接摊开真帧（3D 抓帧，与桌面逐像素一致）；为空时用 renderSpecies2d 重绘（2D 同源渲染）。
 * 独立导出便于离线逐帧验收（tools/handover-preview）。
 */
export function paintHandoverFrame(
  canvas: HTMLCanvasElement,
  from: CatSkinConfig,
  to: CatSkinConfig,
  fromFrame: HTMLCanvasElement | null,
  toFrame: HTMLCanvasElement | null,
  progress: number,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth || window.innerWidth;
  const h = canvas.clientHeight || window.innerHeight;
  const pw = Math.max(1, Math.round(w * dpr));
  const ph = Math.max(1, Math.round(h * dpr));
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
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
    frame: HTMLCanvasElement | null,
    alpha: number,
    shiftX: number,
    scale: number,
    time: number,
  ) => {
    if (alpha <= 0.001) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(shiftX, 0);
    if (scale !== 1) {
      ctx.translate(w / 2, h / 2);
      ctx.scale(scale, scale);
      ctx.translate(-w / 2, -h / 2);
    }
    if (frame) {
      // 3D 模式：直接搬引擎抓到的真帧，与桌面上看到的动物逐像素一致。
      ctx.drawImage(frame, 0, 0, w, h);
    } else {
      // 2D 模式：renderSpecies2d 内部按 w/h 自行居中，重绘出来就是桌面上的 2D 形象。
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
    }
    ctx.restore();
  };

  // 旧动物：向左退场 + 缩小 + 淡出
  drawOne(from, fromFrame, 1 - smooth(outT), -slide * smooth(outT), 1 - 0.2 * smooth(outT), progress * 2);
  // 新动物：从右侧进入 + 放大到位 + 淡入
  drawOne(to, toFrame, smooth(inT), slide * (1 - smooth(inT)), 0.82 + 0.18 * smooth(inT), progress * 3);
}

/** 3D 模式的两张真实渲染帧；2D 模式不传，交由 renderSpecies2d 重绘。 */
export interface HandoverFrames {
  fromFrame: HTMLCanvasElement | null;
  toFrame: HTMLCanvasElement | null;
}

export interface HandoverController {
  /** 换肤入口：相同目标去重，140ms 内连点合并为最后一个目标。 */
  transitionTo(next: CatSkinConfig, current: CatSkinConfig | null, frames?: HandoverFrames): void;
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
  let pendingNext: { next: CatSkinConfig; frames?: HandoverFrames } | null = null;
  const COALESCE_MS = 140;

  const launch = (from: CatSkinConfig, to: CatSkinConfig, frames?: HandoverFrames) => {
    // abort() 会收尾把画面交回引擎，重播前必须在同一个任务里重新接管，避免闪回旧画面。
    film?.abort();
    host.beginCover();
    film = new HandoverFilm(
      canvas,
      from,
      to,
      host,
      frames?.fromFrame ?? null,
      frames?.toFrame ?? null,
    );
    if (film.state === 'failed') {
      film = null;
      host.finish(to);
    }
  };

  return {
    transitionTo(next, current, frames) {
      const from = current ?? getCurrent();
      if (from && from.id === next.id) return; // 同皮肤去重
      if (film || coalesceTimer !== null) {
        // 快速连点：缓存最后一个目标，140ms 后只播一次（官方 coalesce 语义）
        pendingNext = { next, frames };
        if (coalesceTimer !== null) window.clearTimeout(coalesceTimer);
        coalesceTimer = window.setTimeout(() => {
          coalesceTimer = null;
          const pending = pendingNext;
          pendingNext = null;
          if (!pending) return;
          film?.abort();
          film = null;
          const origin = getCurrent() ?? from;
          if (origin && origin.id !== pending.next.id) launch(origin, pending.next, pending.frames);
          else host.finish(pending.next);
        }, COALESCE_MS);
        return;
      }
      if (from) launch(from, next, frames);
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
