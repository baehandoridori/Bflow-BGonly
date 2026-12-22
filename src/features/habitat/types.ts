import type { LucideIcon } from 'lucide-react';
import type { HabitatKind } from '../../shared/habitat.ts';
import type { FishPainting } from './aquarium/painting.ts';
import type { TankCamera } from './aquarium/camera.ts';
import type { TankLight } from './aquarium/illumination.ts';
import type { TankTheme } from './aquarium/themes.ts';
import type { FloorCell, FloorRow } from './aquarium/floor.ts';

export type Kind = HabitatKind;
export type Action = {
  tool: string; x?: number; y?: number; id?: number; value?: number;
  cell?: FloorCell; expected?: string;
  name?: string; art?: FishPainting; artist?: string; artistId?: string;
};
export type Tool = {
  id: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  /** Buttons without immediate select a canvas tool. */
  immediate?: boolean;
  active?: boolean;
  disabled?: boolean;
};
export type Stat = { label: string; value: string; tone?: 'good' | 'warn' | 'bad' };
export type Preset = { id: string; label: string; hint: string };
export interface Model<S> {
  presets: Preset[]; // first is default
  create(seed: number, preset: string): S;
  valid(input: unknown): input is S;
  tick(state: S): void; // mutable, one step = 100 ms
  act(state: S, action: Action): string; // mutable, returns Korean feedback
  tools(state: S): Tool[]; // first tool selected by default
  stats(state: S): Stat[];
  status(state: S): string; // short one-line event, goal or advice
  describe(state: S): unknown; // for render_game_to_text
}
export interface Frame {
  tankCamera?: TankCamera;
  tankLight?: TankLight;
  tankTheme?: TankTheme;
  floorRow?: FloorRow;
  floorLevel?: number;
  floorCell?: FloorCell;
  greetings?: {id:number;x:number;y:number;face:number;greeting:boolean;heart:number}[];
  resting?: boolean;
  tool: string;
  pixel: number; // 1 = fine, 2 = standard, 3 = coarse physical CSS px per dot
  speed: number; // 0, 1, 4, 16
  time: number; // simulated seconds
  now: number; // real seconds (performance.now/1000)
}
export type StageFactory<S> = (
  canvas: HTMLCanvasElement,
  dispatch: (action: Action) => void,
  inform: (text: string) => void, // one-line temporary feedback, e.g. inspection
) => {
  draw(state: S, frame: Frame): void; // called from host RAF, owns resizing
  dispose(): void;
  resetView?(): void;
};
