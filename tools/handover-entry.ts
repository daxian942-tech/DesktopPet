/**
 * 交接动画离线验收入口（tools/handover-preview.html 使用）。
 *
 * 流程与主窗口一致：旧皮肤渲染 → 抓真帧 → 换皮（可隐藏 canvas，验证 display:none 也能抓）→
 * 抓新皮肤真帧 → 用 paintHandoverFrame 在指定进度上定格，便于逐帧核对。
 * 无头 Chrome 的虚拟时间不产生 RAF，这里直接驱动 renderFrame 一帧，让抓帧逻辑确定性地跑通。
 */
import { KuroCatEngine3D } from '../src/catEngine3d';
import { DEFAULT_BUILTIN_CATS, type CatSkinConfig } from '../src/catSkins';
import { paintHandoverFrame } from '../src/handoverFilm';

const petCanvas = document.getElementById('pet') as HTMLCanvasElement;
const overlay = document.getElementById('overlay') as HTMLCanvasElement;

const engine = new KuroCatEngine3D(petCanvas, { embedded: true });
engine.resize();
engine.start();

function skinOf(id: string): CatSkinConfig {
  const skin = DEFAULT_BUILTIN_CATS.find((c) => c.id === id);
  if (!skin) throw new Error(`Unknown pet: ${id}`);
  return skin;
}

function mark(stage: string): void {
  document.title = 'stage:' + stage;
}

/** 手动推进一帧（仅测试用；TS private 在运行时是普通属性）。 */
function driveFrame(): void {
  (engine as unknown as { renderFrame: (t: number) => void }).renderFrame(performance.now());
}

async function grab(skinId: string, hidden: boolean): Promise<HTMLCanvasElement | null> {
  engine.setCatSkin(skinOf(skinId));
  if (hidden) petCanvas.style.display = 'none';
  driveFrame(); // 把新皮肤渲染出来
  const pending = engine.capturePetFrame();
  driveFrame(); // 下一帧里 pendingPetCapture 被消费，真帧被拷进离屏 canvas
  const frame = await pending;
  if (hidden) petCanvas.style.display = '';
  return frame;
}

(window as unknown as {
  runHandover: (
    fromId: string,
    toId: string,
    progress: number,
    hideDuringCapture: boolean,
  ) => Promise<{ from: number[] | null; to: number[] | null }>;
}).runHandover = async (fromId, toId, progress, hideDuringCapture) => {
  mark('from');
  const fromFrame = await grab(fromId, false);
  mark('to');
  const toFrame = await grab(toId, hideDuringCapture);
  mark('paint');
  // 真实应用里过场期间底层 canvas 是隐藏的，验收时也藏起来只看过场层。
  petCanvas.style.display = 'none';
  paintHandoverFrame(overlay, skinOf(fromId), skinOf(toId), fromFrame, toFrame, progress);
  const size = (c: HTMLCanvasElement | null) => (c ? [c.width, c.height] : null);
  return { from: size(fromFrame), to: size(toFrame) };
};
