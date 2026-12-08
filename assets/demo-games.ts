import { HACHIWARE } from '../vendor/kurocat/src/catSkins';
import { FeatherWand } from '../vendor/kurocat/src/featherWand';
import { FeatherWandScene3D } from '../vendor/kurocat/src/featherWand3d';
import { FISH_SPECIES, FishingLoop } from '../vendor/kurocat/src/fishing';
import { FishingScene3D } from '../vendor/kurocat/src/fishingScene3d';

export function createWandPreview(canvas: HTMLCanvasElement) {
  const game = new FeatherWand();
  const scene = new FeatherWandScene3D(canvas);

  return {
    resize(width: number, height: number) {
      game.resize(width, height);
      game.setAppearance(HACHIWARE.id, Math.min(width / 490, height / 330), { x: .60, y: .77 });
      scene.resize(width, height, Math.min(devicePixelRatio, 1.5), game);
    },
    move(x: number, y: number, inside = true) {
      game.movePointer(x, y, inside);
    },
    draw(dt: number) {
      for (let remaining = dt; remaining > 0; remaining -= 1 / 120) {
        game.step(Math.min(remaining, 1 / 120));
      }
      scene.draw(game);
    },
  };
}

export function createFishingPreview(canvas: HTMLCanvasElement, onCatch: (message: string) => void) {
  const scene = new FishingScene3D(canvas);
  scene.anchor = [.50, .64];
  let loop = new FishingLoop();

  return {
    resize(width: number, height: number) {
      const settings = { catBreed: HACHIWARE.id, scale: Math.min(width / 495, height / 375) };
      scene.setAppearance(settings);
      scene.resize(width, height, [0, 0, 0, 0], settings);
      scene.draw(loop, 0);
    },
    start() {
      loop = new FishingLoop();
      // Use the desktop loop's typing threshold to preview a catch on the first cast.
      loop.type(200);
    },
    draw(dt: number) {
      const fish = loop.step(dt);
      if (fish) onCatch(`小八钓到了${FISH_SPECIES[fish].name}！再点「钓鱼」可以重试。`);
      scene.draw(loop, dt);
      return loop.phase !== 'rest' || loop.age < 3;
    },
  };
}
