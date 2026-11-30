import idleUrl from './assets/naiwa/idle.png';
import mouthUrl from './assets/naiwa/mouth.png';
import chewUrl from './assets/naiwa/chew.png';
import laughUrl from './assets/naiwa/laugh.png';
import blinkUrl from './assets/naiwa/blink.png';
import forearmUrl from './assets/naiwa/forearm.png';
import forearmFrontUrl from './assets/naiwa/forearmFront.png';
import handUrl from './assets/naiwa/hand.png';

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
  private forearmSprite: HTMLImageElement | null = null;
  private forearmFrontSprite: HTMLImageElement | null = null;
  private handSprite: HTMLImageElement | null = null;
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
      this.forearmSprite = new Image();
      this.forearmSprite.src = forearmUrl;
      this.forearmFrontSprite = new Image();
      this.forearmFrontSprite.src = forearmFrontUrl;
      this.handSprite = new Image();
      this.handSprite.src = handUrl;
    }
    return false;
  }

  public releaseSprites(): void {
    this.sprites = null;
    this.blinkSprite = null;
    this.forearmSprite = null;
    this.forearmFrontSprite = null;
    this.handSprite = null;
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
   * 奶娃手臂分两层绘制：
   * - forearm：在 renderBody 之前画，肩部根部被身体盖住，连接处不会穿模。
   * - hand：在 renderBody 之后画，先补一段顶端渐隐的前臂，再画手掌；
   *   这样整条手臂都压在身体/脚之上，不会出现「手跑到脚后面」的观感。
   *
   * 连接点固定不动；打字时只把「连接点 → 手掌」之间的前臂直接拉长，
   * 手掌尺寸始终不变，也不做慢速插值。
   */
  public renderArms(
    ctx: CanvasRenderingContext2D,
    layout: NaiwaLayout,
    breath: number,
    typingEnergy: number,
    now: number,
    keyTimes: readonly number[],
    layer: 'forearm' | 'hand',
  ): void {
    void typingEnergy; // 伸手状态改由真实按键时间直接判定，不再使用平滑能量。
    const ready = this.ensureSprites();
    const forearm = this.forearmSprite;
    const forearmFront = this.forearmFrontSprite;
    const hand = this.handSprite;
    if (
      !ready ||
      !forearm ||
      !forearmFront ||
      !hand ||
      !forearm.complete ||
      !forearmFront.complete ||
      !hand.complete ||
      forearm.naturalWidth === 0 ||
      forearmFront.naturalWidth === 0 ||
      hand.naturalWidth === 0
    ) {
      return;
    }

    const size = 250 * layout.scale * (1 + breath * 0.012);
    // 以原 0.30*size 的待机臂长为基准，保持横向宽度不变，只纵向拉伸前臂。
    const unit = (size * 0.30) / 345;
    const drawW = 176 * unit;
    const handH = 167 * unit;
    const forearmRestH = 178 * unit;
    const forearmTypingH = size * 0.50 - handH;
    // 素材接缝在第 178 行，横向中心约 96.5px；两段必须用同一个偏移才能严丝合缝。
    const seamX = 96.5 * unit;
    // 前置前臂取原图 y=50..178，顶端 30px 已做渐隐，避免压在身体上出现硬边。
    const frontSrcTop = 50;
    const frontSrcH = 128;

    // 有真实按键就立刻伸长；停键 900ms 后才收回，慢速打字也不会在两次按键间抖动。
    let lastKeyAt = -Infinity;
    for (const t of keyTimes) if (t > lastKeyAt) lastKeyAt = t;
    const typing = now - lastKeyAt >= 0 && now - lastKeyAt < 900;

    // 最近按键交替分配给左右手：按下快、回位慢，停手后 tap 归零。
    let leftTap = 0;
    let rightTap = 0;
    for (let i = keyTimes.length - 1, k = 0; i >= 0 && k < 4; i--, k++) {
      const since = now - keyTimes[i];
      if (since < 0 || since > 260) continue;
      const tap = since < 55 ? since / 55 : Math.max(0, 1 - (since - 55) / 205);
      if (k % 2 === 0) leftTap = Math.max(leftTap, tap);
      else rightTap = Math.max(rightTap, tap);
    }

    // 肩锚点固定；typing/tap 都不移动连接点。
    const anchorX = 0.28;
    const anchorY = 0.42;
    const rot = 0.055;

    for (const side of [-1, 1] as const) {
      const tap = typing ? (side === -1 ? leftTap : rightTap) : 0;
      const forearmH = typing ? forearmTypingH + tap * 4 : forearmRestH;

      ctx.save();
      ctx.translate(layout.cx + side * size * anchorX, layout.baseY - size * anchorY);
      ctx.scale(side, 1);
      // 镜像后使用同一旋转方向，双手才会分别向身体左右两侧外撇。
      ctx.rotate(-rot - tap * 0.045);

      if (layer === 'forearm') {
        ctx.drawImage(forearm, -seamX, 0, drawW, forearmH);
      } else {
        ctx.drawImage(
          forearmFront,
          -seamX,
          (forearmH * frontSrcTop) / 178 - 0.5,
          drawW,
          (forearmH * frontSrcH) / 178,
        );
        ctx.drawImage(hand, -seamX, forearmH - 0.5, drawW, handH);
      }
      ctx.restore();
    }
  }
}

export const naiwaRenderer = new NaiwaRenderer();
