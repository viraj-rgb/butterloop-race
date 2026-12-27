/** Makes the dragon's small sounds away from the game, so that no frame waits for them. */
import { dragonEmbers, dragonIgnite, dragonRush } from './synth-dragon.ts';
import type { Channels } from './synth-sfx.ts';

export interface SoundOrder { readonly keys: readonly string[]; readonly sampleRate: number }
export interface SoundMade { readonly key: string; readonly channels: Channels }

const MAKERS: Readonly<Record<string, (sr: number) => Channels>> = { dragonRush, dragonEmbers, dragonIgnite };
const post = self.postMessage.bind(self) as (message: SoundMade, transfer: Transferable[]) => void;

self.onmessage = (e: MessageEvent<SoundOrder>): void => {
  for (const key of e.data.keys) {
    const channels = MAKERS[key]?.(e.data.sampleRate); if (channels) post({ key, channels }, channels.map((c) => c.buffer as ArrayBuffer));
  }
};
