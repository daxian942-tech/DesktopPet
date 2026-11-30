import idleUrl from './assets/naiwa/idle.png';
import mouthUrl from './assets/naiwa/mouth.png';
import chewUrl from './assets/naiwa/chew.png';
import laughUrl from './assets/naiwa/laugh.png';
import blinkUrl from './assets/naiwa/blink.png';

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
    }
    return false;
  }

  public releaseSprites(): void {
    this.sprites = null;
    this.blinkSprite = null;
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
}

export const naiwaRenderer = new NaiwaRenderer();
