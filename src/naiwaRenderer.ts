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
  /**
   * 双手待机贴在身体两侧，打字时平滑伸到键盘，按键时对应手短促下压。
   * reach 由 typingEnergy 驱动（只管位置过渡，平滑不抖），
   * tap 由真实按键时间驱动（每次按键下压再回位，停手归位）。
   */
  public renderArms(
    ctx: CanvasRenderingContext2D,
    layout: NaiwaLayout,
    breath: number,
    typingEnergy: number,
    now: number,
    keyTimes: readonly number[],
  ): void {
    const ready = this.ensureSprites();
    const arm = this.armSprite;
    if (!ready || !arm || !arm.complete || arm.naturalWidth === 0) return;

    const size = 250 * layout.scale * (1 + breath * 0.012);
    // reach: 0=收手贴身侧, 1=伸手到键盘。typingEnergy 本身已平滑，停手自动收回。
    // 手的长度固定，不随打字速度变长；打字时只把整只手平移到键盘上。
    // reach 用 typingEnergy*4 让一开始打字手就直接到位，停手才收回身侧。
    // 待机时旋转更大、起点更贴身体两侧，让渐隐段藏进身体轮廓、不竖在肚子前。
    const reach = Math.max(0, Math.min(1, typingEnergy * 4));
    const armH = size * 0.50;
    const armW = armH * (arm.naturalWidth / arm.naturalHeight);
    // 起点更靠身体中心(0.18)让渐隐段藏进身体，配合外张角 0.30 手正好落在身体两侧、稍往内弯。
    const anchorX = 0.18 + 0.10 * reach;
    const anchorY = 0.52 - 0.10 * reach;
    // 待机外张 0.30 手贴身体两侧；打字收成 0.09 手落到键盘上。
    const rot = 0.30 - 0.21 * reach;

    // 最近的按键交给最近使用的手：偶数次索引给左手，奇数次给右手，形成交替。
    let leftTap = 0;
    let rightTap = 0;
    for (let i = keyTimes.length - 1, k = 0; i >= 0 && k < 4; i--, k++) {
      const since = now - keyTimes[i];
      if (since < 0 || since > 260) continue;
      // 0-55ms 快速下压，55-260ms 缓慢回位（按下快、收回慢，连续打字不会抖）。
      const tap = since < 55 ? since / 55 : Math.max(0, 1 - (since - 55) / 205);
      if (k % 2 === 0) leftTap = Math.max(leftTap, tap);
      else rightTap = Math.max(rightTap, tap);
    }

    for (const side of [-1, 1] as const) {
      const tap = reach * (side === -1 ? leftTap : rightTap);
      ctx.save();
      ctx.translate(layout.cx + side * size * anchorX, layout.baseY - size * anchorY + tap * 11);
      ctx.scale(side, 1);
      // 注意：scale(side,1) 后局部 +x 对左右手都指向身体外侧，旋转统一用 -rot。
      // 之前用 -side*rot 会把左手转向内侧、压在肚子前，这是手不对称的根因。
      ctx.rotate(-rot - tap * 0.06);
      ctx.drawImage(arm, -armW / 2, 0, armW, armH);
      ctx.restore();
    }
  }
}

export const naiwaRenderer = new NaiwaRenderer();
