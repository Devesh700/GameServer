'use client';

import { useEffect, useRef } from 'react';

export interface GameCanvasProps {
  /**
   * Called once when the canvas container mounts.
   * Should initialize Phaser/Three.js inside `container` and return a cleanup function.
   * Never store 60 FPS game state in React state.
   */
  onMount: (container: HTMLDivElement) => (() => void) | void;
  className?: string;
}

export function GameCanvas({ onMount, className = '' }: GameCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onMountRef = useRef(onMount);
  onMountRef.current = onMount;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const cleanup = onMountRef.current(el);
    return () => {
      if (typeof cleanup === 'function') {
        cleanup();
      }
      el.innerHTML = '';
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className={`relative h-full w-full overflow-hidden bg-slate-950 ${className}`}
    />
  );
}
