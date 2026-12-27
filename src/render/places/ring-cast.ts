import { Color, type Matrix4, Vector3 } from 'three';
import type { Person, Pose } from './ring-people.ts';

/** Ten invented teams: overalls and car, second colour, and which sponsor pays. */
export const TEAMS = [
  { main: '#a3240f', trim: '#ece6da', sponsor: 0 }, { main: '#1d4f8f', trim: '#e9edf0', sponsor: 1 }, { main: '#17252b', trim: '#d9b53a', sponsor: 2 }, { main: '#d9a520', trim: '#1b1a17', sponsor: 3 }, { main: '#1c2f52', trim: '#ffd27a', sponsor: 4 },
  { main: '#d8d4ca', trim: '#a8200d', sponsor: 6 }, { main: '#2f6148', trim: '#f3ecd6', sponsor: 9 }, { main: '#4d2569', trim: '#ffd84a', sponsor: 11 }, { main: '#c44d70', trim: '#fff6ee', sponsor: 10 }, { main: '#d65514', trim: '#17191c', sponsor: 13 },
] as const;
export const MARSHAL = new Color('#e2560f');
const v = new Vector3();

/** Collects people placed in local frames. */
export class Cast {
  readonly list: Person[] = [];
  add(m: Matrix4, x: number, y: number, z: number, yaw: number, pose: Pose, look: Partial<Pick<Person, 'shirt' | 'legs' | 'dark' | 'roof'>> = {}): void {
    v.set(x, y, z).applyMatrix4(m); const e = m.elements;
    this.list.push({ x: v.x, y: v.y, z: v.z, yaw: Math.atan2(e[8]!, e[10]!) + yaw, pose, ...look });
  }
}
/** Team overalls with a dark helmet or cap. */
export const overalls = (team: number, dark = 9): Partial<Person> => ({ shirt: new Color(TEAMS[team % TEAMS.length]!.main), legs: 'same', dark });
export const marshalSuit: Partial<Person> = { shirt: MARSHAL, legs: 'same', dark: 6 };
