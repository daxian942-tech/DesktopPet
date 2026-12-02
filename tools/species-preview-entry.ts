import { renderSpecies2d, renderSpeciesPreview2d, type PetMood } from '../src/speciesRenderer2d';
import { resolveCustomSkin, DEFAULT_BUILTIN_CATS, type CatSkinConfig } from '../src/catSkins';

// 2D 验收页按 id 取内置皮肤。
(window as unknown as { __skins: Record<string, CatSkinConfig> }).__skins =
  Object.fromEntries(DEFAULT_BUILTIN_CATS.map((s) => [s.id, s]));

interface PreviewApi {
  render: (ctx: CanvasRenderingContext2D, skin: CatSkinConfig, w: number, h: number) => void;
  renderWith: (
    ctx: CanvasRenderingContext2D,
    skin: CatSkinConfig,
    w: number,
    h: number,
    time: number,
    mood: PetMood,
    typing: number,
    handReach?: number,
  ) => void;
}

(window as unknown as { KuroSpecies2D: PreviewApi }).KuroSpecies2D = {
  render: renderSpeciesPreview2d,
  renderWith: (ctx, skin, w, h, time, mood, typing, handReach) => renderSpecies2d(ctx, {
    skin: resolveCustomSkin(skin),
    w,
    h,
    time,
    breath: 0,
    blink: 0,
    sleep: 0,
    squint: 0,
    mood,
    moodAmt: mood === 'idle' ? 0 : 1,
    typing,
    handReach,
  }),
};
