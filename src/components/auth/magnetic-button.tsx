'use client';

import { motion, useMotionValue, useReducedMotion, useSpring } from 'motion/react';
import type { ComponentProps, PointerEvent } from 'react';
import { Button } from '@/components/ui/button';

const clamp = (value: number) => Math.max(-6, Math.min(6, value));

/** The main call to action leans a few pixels towards a mouse pointer. Still for touch and reduced motion. */
export function MagneticButton({ children, ...props }: ComponentProps<typeof Button>) {
  const reduced = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const spring = { stiffness: 300, damping: 20, mass: 0.4 };
  const sx = useSpring(x, spring);
  const sy = useSpring(y, spring);

  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (reduced || event.pointerType !== 'mouse') return;
    const box = event.currentTarget.getBoundingClientRect();
    x.set(clamp((event.clientX - box.left - box.width / 2) * 0.15));
    y.set(clamp((event.clientY - box.top - box.height / 2) * 0.3));
  };
  const rest = () => {
    x.set(0);
    y.set(0);
  };

  return (
    <div onPointerMove={move} onPointerLeave={rest}>
      <motion.div style={{ x: sx, y: sy }}>
        <Button size="lg" {...props}>
          {children}
        </Button>
      </motion.div>
    </div>
  );
}
