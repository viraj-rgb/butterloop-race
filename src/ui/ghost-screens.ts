import { type CarId } from '../core/cars.ts';
import { fitConditions } from '../core/conditions.ts';
import type { MapId } from '../core/modes.ts';
import type { RaceState } from '../core/types.ts';
import { fetchGhost, type FoundGhost } from '../net/boards.ts';
import { isOnlineBuild, troubleText } from '../net/config.ts';
import { type GhostChoice, ghostKeyFor } from '../net/player.ts';
import type { LapLink } from '../net/share.ts';
import type { Times } from '../net/times.ts';
import { BoardsScreen } from './boards.ts';
import type { SetupConfig } from './flow.ts';
import { LinkScreen } from './ghost-link.ts';
import { PostPanel } from './ghost-post.ts';
import { buildOnlineGroup } from './ghost-settings.ts';
import { ShareList } from './ghost-share.ts';
import type { Sound } from './kit.ts';

export interface OnlineCtx {
  sound(k: Sound): void; tint(m: MapId): void; notify(text: string): void; back(): void;
  openBoards(): void; race(cfg: Partial<SetupConfig>): void; config(): SetupConfig; state(): RaceState | null; course(m: MapId): number | null;
}
const ROOT = (import.meta.env?.BASE_URL as string | undefined) ?? '/';

/** Everything in the interface that knows about ghosts and leaderboards, in one place. */
export class OnlineScreens {
  readonly boards: BoardsScreen; readonly link: LinkScreen; readonly post: PostPanel; readonly share: ShareList; readonly settings: ReturnType<typeof buildOnlineGroup>;
  /** For the setup screen. */
  readonly setup: { get(): GhostChoice; set(g: GhostChoice): void; rival(cfg: SetupConfig): Promise<string | null>; online: boolean };
  private pending: LapLink | null = null; private readonly times: Times; private readonly ctx: OnlineCtx;

  constructor(times: Times, ctx: OnlineCtx) {
    this.times = times; this.ctx = ctx;
    const linkFor = (key: string): Promise<string | null> => times.linkFor(key, location.origin, ROOT);
    this.boards = new BoardsScreen({ sound: ctx.sound, tint: ctx.tint, back: ctx.back, player: times.player, race: async (row) => {
      const r = await fetchGhost(row.id); if (!r.ok) { ctx.notify(troubleText(r.error)); return; }
      if (this.stale(r.data)) { ctx.notify('The road has changed since that lap, so it can no longer be raced.'); return; }
      await this.race(r.data);
    } });
    this.link = new LinkScreen((g) => void this.race(g), () => { ctx.sound('select'); this.look(); }, ctx.back);
    this.share = new ShareList(times, linkFor); this.settings = buildOnlineGroup(times, ctx.sound);
    this.post = new PostPanel(times, () => ctx.openBoards());
    this.setup = { get: () => times.player.ghost, set: (g) => { times.player.ghost = g; }, rival: async (cfg) => (await times.store.get('rival', ghostKeyFor({ ...cfg, ...fitConditions(cfg.map, cfg.time, cfg.weather) })))?.name ?? null, online: isOnlineBuild() };
    this.results = (state) => { const c = state.config; this.post.show(async () => (c.mode === 'trial' ? linkFor(ghostKeyFor(c)) : null)); };
  }
  readonly results: (state: RaceState) => void;

  get hasLink(): boolean { return this.pending !== null; }
  /** The page was opened with a link to a lap. */
  openLink(link: LapLink | null): void { this.pending = link; if (link) this.look(); }
  private look(): void {
    const l = this.pending; if (!l) return;
    if (l.kind === 'broken') { this.link.fail('broken'); return; } if (l.kind === 'packed') { this.link.show(l.ghost, this.stale(l.ghost)); return; }
    this.link.wait(); void fetchGhost(l.id).then((r) => { if (this.pending !== l) return; const had = this.link.el.contains(document.activeElement); if (r.ok) this.link.show(r.data, this.stale(r.data)); else this.link.fail(r.error); if (had) this.link.focusTarget().focus({ preventScroll: true }); });
  }
  private stale(g: FoundGhost): boolean { const now = this.ctx.course(g.ghost.meta.place); return now !== null && now !== g.ghost.meta.course; }

  private async race(g: FoundGhost): Promise<void> {
    await this.times.keepRival(g); const { place, car, time, weather } = g.ghost.meta;
    this.ctx.race({ mode: 'trial', map: place, car, time, weather });
  }

  openBoards(afterRace: boolean): void {
    const c = afterRace ? this.ctx.state()?.config : this.ctx.config(); if (!c) return;
    this.boards.open({ place: c.map, car: c.car as CarId, weather: fitConditions(c.map, c.time, c.weather).weather });
  }

  /** Another screen is shown. Leaving the link also takes it out of the address, or a reload would bring it back. */
  moved(to: string): void {
    if (to !== 'boards') this.boards.close(); if (to === 'settings') this.settings.refresh();
    if (this.pending && to !== 'link' && to !== 'title' && to !== 'loading') { this.pending = null; try { history.replaceState(null, '', ROOT + location.search); } catch { /* a sandboxed frame keeps its address */ } }
  }
}
