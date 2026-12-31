import './style.css';
import { MotionTracker } from './physics/tracker';
import { SpaceApp } from './scene/app';
import { Hud } from './ui/hud';

const canvas = document.getElementById('space') as HTMLCanvasElement;
const hudRoot = document.getElementById('hud') as HTMLElement;

const tracker = new MotionTracker({ latitudeDeg: 0, longitudeDeg: 0 });
const app = new SpaceApp(canvas, tracker);

// Optional deep link: ?view=rotation|orbit|galaxy|cmb
const order = ['rotation', 'orbit', 'galaxy', 'cmb'] as const;
const requested = new URLSearchParams(location.search).get('view');
const initialView = (order as readonly string[]).includes(requested ?? '') ? (requested as (typeof order)[number]) : 'orbit';
app.setView(initialView, true);
if (new URLSearchParams(location.search).get('follow') === '1') app.setFollow(true);
const hud = new Hud(hudRoot, {
  onSelect: (id) => {
    app.setView(id);
    hud.setActive(id);
  },
  onObserverChange: (obs) => {
    tracker.observer = obs;
  },
  onReset: () => tracker.reset(),
  onResetCamera: () => app.resetCamera(),
  onWarpChange: (mode) => {
    app.warpMode = mode;
  },
  onFollowChange: (on) => app.setFollow(on),
  onConstellationsChange: (on) => {
    app.constellations = on;
  },
});

hud.setActive(initialView);

let lastHudMs = 0;
function loop(): void {
  tracker.tick();
  app.frame();
  const now = performance.now();
  if (now - lastHudMs > 100) {
    hud.update(tracker, {
      warp: app.warp,
      warpMode: app.warpMode,
      scaleNote: app.active.scaleNote,
      canFollow: app.canFollow,
      following: app.following,
      followLabel: app.active.followLabel,
      constellations: app.constellations,
    });
    lastHudMs = now;
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// Keyboard: 1-4 switch frames, R resets camera.
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  const n = Number(e.key);
  if (n >= 1 && n <= 4) {
    app.setView(order[n - 1]);
    hud.setActive(order[n - 1]);
  } else if (e.key.toLowerCase() === 'r') {
    app.resetCamera();
  } else if (e.key.toLowerCase() === 'f') {
    app.setFollow(!app.following);
  } else if (e.key.toLowerCase() === 'c') {
    app.constellations = !app.constellations;
  }
});
