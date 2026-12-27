import sizes from 'virtual:asset-sizes';
import type { Game } from './game/game.ts';
import { useServer } from './net/config.ts';
import { readRoomLink } from './net/live-room.ts';
import { readLink } from './net/share.ts';

const canvas = document.getElementById('view') as HTMLCanvasElement, root = document.getElementById('app') as HTMLElement;

/** Plain message for browsers that cannot run the game at all, before any game code loads. */
function sorry(title: string, detail: string): void {
  const box = document.getElementById('sorry')!; box.querySelector('h1')!.textContent = title; box.querySelector('p')!.textContent = detail; box.hidden = false; document.getElementById('boot')?.remove();
}
function supported(): boolean {
  try { const gl = document.createElement('canvas').getContext('webgl2'); if (!gl) return false; const ok = gl.getExtension('EXT_color_buffer_float') !== null || gl.getExtension('EXT_color_buffer_half_float') !== null; gl.getExtension('WEBGL_lose_context')?.loseContext(); return ok; } catch { return false; }
}

async function start(): Promise<void> {
  if (!supported()) { sorry('This browser cannot draw the race', 'Dragon Pass needs WebGL 2. Update your browser, or turn on hardware acceleration in its settings, then reload this page.'); return; }
  let game: Game | null = null;
  try {
    const { Game: GameClass } = await import('./game/game.ts');
    const debug = import.meta.env.DEV || new URLSearchParams(location.search).has('debug'), server = new URLSearchParams(location.search).get('api');
    if (debug && server && /^http:\/\/localhost:\d+$/.test(server)) useServer(server); // before the screens are built
    game = new GameClass({ canvas, root, base: import.meta.env.BASE_URL, sizes });
    document.getElementById('boot')?.remove();
    if (debug) Object.assign(window, { game });
    const link = () => readLink(location.pathname, location.hash, import.meta.env.BASE_URL);
    game.ui.online.openLink(link()); game.ui.rooms.invite(readRoomLink(location.pathname, import.meta.env.BASE_URL)); window.addEventListener('hashchange', () => { if (link()) location.reload(); });
    await game.load();
  } catch (e) {
    console.error(e);
    const text = 'Something did not load. Check your connection and reload the page.';
    if (game) game.ui.showError('The race could not start', text); else sorry('The race could not start', text);
  }
}
void start();
