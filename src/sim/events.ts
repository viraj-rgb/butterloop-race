import type { SimEvent } from '../core/types.ts';

/** Bounded event queue: when full, the oldest events are dropped. */
export class EventQueue {
  private items: SimEvent[] = [];
  private readonly limit: number;
  constructor(limit = 256) { this.limit = limit; }

  push(e: SimEvent): void {
    if (this.items.length >= this.limit) this.items.splice(0, this.items.length - this.limit + 1);
    this.items.push(e);
  }

  drain(): SimEvent[] {
    const out = this.items;
    this.items = [];
    return out;
  }

  get size(): number { return this.items.length; }
}
