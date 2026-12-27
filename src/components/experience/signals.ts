/** Values the page writes and the 3D scene reads on every frame, kept outside React state. */
export type StorySignals = {
  /** 0 is the whole line, 1 to 5 are the stages. */
  progress: number;
  /** Pointer position across the window, -1 to 1. */
  pointerX: number;
  pointerY: number;
  /** How fast the page is scrolling, -1 (up) to 1 (down); the camera leans with it. */
  velocity: number;
  /** Pixels at the bottom of the canvas that the sheet's ruler and title block cover. */
  inset: number;
  /** Counts choices made in the cut explorer, so the cutting hall can answer them. */
  picks: number;
  /** True while the camera is still on its way to a stage (set by the scene, under reduced motion). */
  travelling: boolean;
  /** Asks the scene for frames. Only does something when it renders on demand. */
  wake: () => void;
};

export const noop = () => {};

/** Sent by the cut explorer when a meat or a cut is chosen. */
export const PICK_EVENT = 'humura:pick';
