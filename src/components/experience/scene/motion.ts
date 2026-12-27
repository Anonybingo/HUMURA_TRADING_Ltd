'use client';

/**
 * Reduced motion inside the scene: whatever would loop on its own (belt, fans, trolleys, mist) holds
 * one pose, while the camera and answers to a tap still move.
 */
import { useFrame } from '@react-three/fiber';
import { createContext, use } from 'react';

export const StillContext = createContext(false);

/** The moment the loops freeze at: the weighbridge has settled and shows its weight. */
const STILL_TIME = 5;

export function useStill() {
  return use(StillContext);
}

/** `useFrame` for things that move on their own, with the time and the step since the last frame. */
export function useLoop(step: (time: number, delta: number) => void) {
  const still = useStill();
  useFrame(({ clock }, delta) => {
    if (still) step(STILL_TIME, 0);
    else step(clock.elapsedTime, Math.min(delta, 0.1));
  });
}
