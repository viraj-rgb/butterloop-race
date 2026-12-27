import { troubleText } from '../net/config.ts';
import type { PostState, Times } from '../net/times.ts';
import { h } from './dom.ts';
import { ordinal } from './format.ts';
import { CopyLink, NameForm, suggestName } from './ghost-parts.ts';
import { btn, reveal } from './kit.ts';

/** Under the results: what became of a new record on the leaderboard, and the link to send to a friend. */
export class PostPanel {
  readonly el = h('section', { class: 'dp-post', 'aria-label': 'Leaderboard', 'aria-live': 'polite', hidden: true });
  private readonly text = h('p', 'dp-post__text'); private readonly form: NameForm; private readonly copy = new CopyLink();
  private readonly again: HTMLButtonElement; private readonly board: HTMLButtonElement; private readonly ask: HTMLButtonElement;
  private asking = false; private readonly times: Times; private link: () => Promise<string | null> = async () => null; private asked = 0;

  constructor(times: Times, onBoard: () => void) {
    this.times = times;
    this.form = new NameForm('dp-post-name', 'Post', 'Not now', (n) => { this.asking = false; void times.rename(n); this.render(times.state); reveal(this.board.offsetParent ? this.board : null); }, () => { this.asking = false; if (times.player.shouldAsk) times.player.skip(); this.render(times.state); reveal(this.ask); });
    this.again = btn('Try again', () => void times.retry(), 'dp-btn'); this.board = btn('Leaderboard', onBoard, 'dp-btn'); this.ask = btn('Post it', () => { this.asking = true; this.form.open(suggestName()); this.render(times.state); this.form.input.focus(); this.form.input.select(); }, 'dp-btn');
    this.el.append(h('span', { class: 'dp-post__k', text: 'Leaderboard' }), this.text, this.form.el, h('div', 'dp-post__row', this.ask, this.again, this.board, this.copy.el));
    times.onState = (s) => this.render(s);
  }

  /** New results are on screen. `link` finds the link to this lap. */
  show(link: () => Promise<string | null>): void { this.link = link; this.asking = this.times.player.shouldAsk; if (this.asking) this.form.open(suggestName()); this.copy.set(null); this.render(this.times.state); }

  private render(s: PostState): void {
    const asking = s.kind === 'name' && this.asking;
    this.el.hidden = s.kind === 'none';
    this.form.el.hidden = !asking; this.ask.hidden = s.kind !== 'name' || asking; this.again.hidden = s.kind !== 'failed'; this.board.hidden = s.kind !== 'posted';
    this.text.textContent = s.kind === 'name' ? (asking ? 'Put your best lap on the leaderboard?' : 'This lap is only on this device.')
      : s.kind === 'sending' ? 'Sending your lap.' : s.kind === 'reset' ? 'This lap had a reset in it, so it stays off the leaderboard. It still counts here.'
      : s.kind === 'posted' ? `${ordinal(s.rank)} of ${s.total}` : s.kind === 'failed' ? `${troubleText(s.error)}${s.error === 'bad_lap' ? '' : ' Your lap is safe on this device.'}`
      : s.kind === 'off' ? 'Send this lap to a friend. The link holds the whole lap, and they race it as a ghost.' : '';
    this.text.classList.toggle('is-rank', s.kind === 'posted');
    this.el.firstElementChild!.textContent = s.kind === 'off' ? 'Share' : 'Leaderboard';
    if (s.kind === 'none' || s.kind === 'sending') { this.copy.set(null); return; }
    const turn = ++this.asked; void this.link().then((l) => { if (turn === this.asked) this.copy.set(l); });
  }
}
