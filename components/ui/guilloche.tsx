"use client";

import { useEffect, useRef } from "react";

type Rgb = readonly [number, number, number];
type Ring = { radius: number; depth: number; petals: number; lines: number; speed: number };

/** Ink colours blend along each ring, like the split-duct inks on a banknote. */
const inks: Record<"dark" | "light", readonly Rgb[]> = {
  dark: [[151, 117, 255], [255, 111, 165], [255, 190, 120], [72, 219, 199]],
  light: [[90, 49, 232], [207, 52, 122], [90, 49, 232], [11, 142, 126]],
};

const rings: readonly Ring[] = [
  { radius: 0.86, depth: 0.13, petals: 22, lines: 14, speed: 0.05 },
  { radius: 0.6, depth: 0.34, petals: 11, lines: 20, speed: -0.07 },
  { radius: 0.3, depth: 0.55, petals: 7, lines: 14, speed: 0.09 },
];

function ink(position: number, tone: "dark" | "light") {
  const palette = inks[tone];
  const scaled = (((position % 1) + 1) % 1) * palette.length;
  const from = palette[Math.floor(scaled) % palette.length];
  const to = palette[(Math.floor(scaled) + 1) % palette.length];
  const mix = scaled - Math.floor(scaled);
  return from.map((channel, index) => Math.round(channel + (to[index] - channel) * mix)).join(",");
}

/** Decorative engraved rosette. It pauses off screen and holds still for reduced motion. */
export function Guilloche({ tone = "dark", opacity = 0.6, className = "" }: {
  tone?: "dark" | "light"; opacity?: number; className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let last = 0;
    let visible = false;

    const draw = (time: number) => {
      const { width, height } = canvas;
      const size = Math.min(width, height) / 2;
      const steps = size > 420 ? 540 : 320;
      context.clearRect(0, 0, width, height);
      context.lineWidth = Math.max(1, width / 1100);
      for (const ring of rings) {
        for (let line = 0; line < ring.lines; line++) {
          const share = line / ring.lines;
          const phase = share * Math.PI * 2 + time * ring.speed * 6;
          const swell = ring.depth * (0.82 + 0.18 * Math.sin(time * 0.4 + share * 6));
          context.strokeStyle = `rgba(${ink(share + time * 0.02 + ring.radius, tone)},${opacity})`;
          context.beginPath();
          for (let step = 0; step <= steps; step++) {
            const angle = (step / steps) * Math.PI * 2;
            const wave = Math.sin(angle * ring.petals + phase) * 0.7 + Math.sin(angle * ring.petals * 2 - phase) * 0.3;
            const distance = size * ring.radius * (1 + swell * wave * 0.8);
            const x = width / 2 + Math.cos(angle) * distance;
            const y = height / 2 + Math.sin(angle) * distance;
            if (step) context.lineTo(x, y); else context.moveTo(x, y);
          }
          context.stroke();
        }
      }
    };

    const loop = (now: number) => {
      frame = window.requestAnimationFrame(loop);
      if (now - last < 32) return;
      last = now;
      draw(now / 1000);
    };
    const resize = () => {
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      const box = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(box.width * scale));
      canvas.height = Math.max(1, Math.round(box.height * scale));
      draw(last / 1000 || 1);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    const visibility = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting === visible) return;
      visible = entry.isIntersecting;
      window.cancelAnimationFrame(frame);
      if (visible && !still) frame = window.requestAnimationFrame(loop);
    });
    visibility.observe(canvas);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      visibility.disconnect();
    };
  }, [opacity, tone]);

  return <canvas ref={ref} className={`guilloche ${className}`} aria-hidden="true" />;
}
