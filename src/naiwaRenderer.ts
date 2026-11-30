import idleUrl from './assets/naiwa/idle.png';
import mouthUrl from './assets/naiwa/mouth.png';
import chewUrl from './assets/naiwa/chew.png';
import laughUrl from './assets/naiwa/laugh.png';
import blinkUrl from './assets/naiwa/blink.png';
import armUrl from './assets/naiwa/arm.png';

/**
 * 奶娃（奶蛙）四帧精灵渲染器。
 * 素材来自 MIT 项目 wang125394/naiwa-file-deleter，四帧同一只青蛙：
 * 待机 / 张嘴 / 鼓腮咀嚼 / 大笑。这里保留原始形象，仅按桌宠画布坐标重排。
 */
export type NaiwaFrame = 'idle' | 'mouth' | 'chew' | 'laugh';

export interface NaiwaLayout {
  logicalW: number;
  logicalH: number;
  cx: number;
  baseY: number;
  scale: number;
}

const FRAME_URLS: Record<NaiwaFrame, string> = {
  idle: idleUrl,
  mouth: mouthUrl,
  chew: chewUrl,
  laugh: laughUrl,
};

export class NaiwaRenderer {
  private sprites: Record<NaiwaFrame, HTMLImageElement> | null = null;
  private blinkSprite: HTMLImageElement | null = null;
  private armSprite: HTMLImageElement | null = null;
  private lazyLoaded = false;

  private ensureSprites(): boolean {
    if (this.sprites) {
      return Object.values(this.sprites).every((img) => img.complete && img.naturalWidth > 0);
    }
    if (!this.lazyLoaded) {
      this.lazyLoaded = true;
      this.sprites = {} as Record<NaiwaFrame, HTMLImageElement>;
      for (const key of Object.keys(FRAME_URLS) as NaiwaFrame[]) {
        const img = new Image();
        img.src = FRAME_URLS[key];
        this.sprites[key] = img;
      }
      this.blinkSprite = new Image();
      this.blinkSprite.src = blinkUrl;
      this.armSprite = new Image();
      this.armSprite.src = armUrl;
    }
    return false;
  }

  public releaseSprites(): void {
    this.sprites = null;
    this.blinkSprite = null;
    this.armSprite = null;
    this.lazyLoaded = false;
  }

  /** 四帧奶娃本体，坐标以桌宠逻辑画布为准。 */
  public renderBody(
    ctx: CanvasRenderingContext2D,
    layout: NaiwaLayout,
    frame: NaiwaFrame,
    breath: number,
    spinDeg = 0,
  ): void {
    const ready = this.ensureSprites();
    if (!ready) return;

    // 奶娃脚底对齐猫的站立基线，宽度约为画布的 58%。
    const size = 250 * layout.scale * (1 + breath * 0.012);
    const x = layout.cx - size / 2;
    const y = layout.baseY - size;

    ctx.save();
    if (Math.abs(spinDeg) > 0.01) {
      ctx.translate(layout.cx, layout.baseY - size / 2);
      ctx.rotate((spinDeg * Math.PI) / 180);
      ctx.translate(-layout.cx, -(layout.baseY - size / 2));
    }
    // 待机时每 4.6 秒眨一次眼：官方分层素材里的 blink-v2 单独作为一帧。
    const blinking = frame === 'idle' && performance.now() % 4600 < 140;
    const blinkReady = this.blinkSprite?.complete && this.blinkSprite.naturalWidth > 0;
    const img = blinking && blinkReady ? this.blinkSprite! : this.sprites![frame];
    if (img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, x, y, size, size);
    }
    ctx.restore();
  }

  /**
   * 双手从身体两侧下方伸出落在键盘上；打字时左右交替敲击。
   * 必须在 renderBody 之前调用，肩部切口会被身体自然遮住。
   */
  public renderArms(
    ctx: CanvasRenderingContext2D,
    layout: NaiwaLayout,
    breath: number,
    typingEnergy: number,
    now: number,
  ): void {
    const ready = this.ensureSprites();
    const arm = this.armSprite;
    if (!ready || !arm || !arm.complete || arm.naturalWidth === 0) return;

    const size = 250 * layout.scale * (1 + breath * 0.012);
    // 只保留官方手臂素材的下半段（前臂 + 手），顶端做透明渐隐，肩部完全藏进身体里。
    const armH = size * 0.55;
    const armW = armH * (arm.naturalWidth / arm.naturalHeight);
    const shoulderY = layout.baseY - size * 0.28;
    const energy = Math.max(0, Math.min(1, typingEnergy));
    const tapAmp = energy > 0.02 ? 3 + energy * 9 : 0;
    const phase = (now / 1000) * (7 + energy * 11);

    for (const side of [-1, 1] as const) {
      // 左右手相位差 π：一只落下时另一只抬起，连续打字时形成交替敲击。
      const tap = tapAmp > 0 ? Math.max(0, Math.sin(phase + (side === 1 ? Math.PI : 0))) : 0;
      ctx.save();
      ctx.translate(layout.cx + side * size * 0.16, shoulderY + tap * tapAmp);
      ctx.scale(side, 1);
      if (tap > 0) ctx.rotate(tap * 0.06 * energy);
      ctx.drawImage(arm, -armW / 2, 0, armW, armH);
      ctx.restore();
    }
  }
}

export const naiwaRenderer = new NaiwaRenderer();
