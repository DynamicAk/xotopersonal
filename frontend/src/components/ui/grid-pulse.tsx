"use client";

import * as React from "react";

export type GridPulseProps = Omit<
  React.ComponentPropsWithoutRef<"div">,
  "children"
> & {
  /** Cell size in px. The hairlines and the lit cells share it. */
  cell?: number;
  /** How far from the pointer a cell can still catch light, in cells. */
  reach?: number;
  /** How many cells light on their own each beat, so the grid is never dead. */
  ambient?: number;
  /** A lid, so a fast sweep cannot light the whole field at once. */
  maxLit?: number;
  /**
   * Elements whose lines of text the light holds back from, looked up
   * inside the grid's parent.
   */
  avoid?: string;
};

/** How far a cell's hue may stray from the field's hue at that spot, in degrees either way. */
const STRAY = 80;
/**
 * Each cell takes one of these lightnesses, so a sweep reads as a field of
 * tints rather than one flat colour. On a dark ground the pale end of the
 * ladder would fade through grey, so it starts deeper there.
 */
const TINTS = [64, 58, 54, 50, 46];
const TINTS_DARK = [68, 62, 58, 54, 50];
/** How faint a cell goes right behind a line of text. */
const FAINT = 0.13;
/** How many cells it takes to come back up to full strength. */
const FADE = 2.2;
/** Clearing kept around each line of text, in px. */
const PAD = 5;
/** A click's wave: how fast it spreads (px per ms), how long it lasts (ms), how thick each ring is (px) and how far apart the rings trail (px). */
const WAVE_SPEED = 0.6;
const WAVE_LIFE = 1900;
const WAVE_WIDTH = 42;
const WAVE_GAP = 95;
const WAVE_RINGS = 3;
const FADE_IN = 160;
const FADE_OUT = 750;

type Cell = {
  col: number;
  row: number;
  colour: string;
  /** How much of its colour the cell is allowed, 0 to 1. */
  dim: number;
  born: number;
  /** When it starts to fade out. */
  until: number;
};

const easeOut = (t: number) => 1 - (1 - t) ** 2;
const easeIn = (t: number) => t * t;

/**
 * A fine yellow grid that takes vivid colour where the pointer passes and
 * lets it go a moment later, with a few cells lighting on their own. Every
 * hue of the wheel is in play across the field, and a single sweep shows a
 * spread of them.
 *
 * Place it inside a positioned container, under the content. It is
 * decoration only: hidden from assistive tech, transparent to the pointer,
 * drawn on one canvas that sleeps whenever nothing is lit, paused off screen,
 * and still for readers who ask for reduced motion.
 */
export function GridPulse({
  cell = 24,
  reach = 3.4,
  ambient = 2,
  maxLit = 320,
  avoid = "[data-grid-avoid]",
  className,
  style,
  ...props
}: GridPulseProps) {
  const box = React.useRef<HTMLDivElement>(null);
  const canvas = React.useRef<HTMLCanvasElement>(null);

  React.useEffect(() => {
    const el = box.current;
    const paper = canvas.current;
    const ctx = paper?.getContext("2d");
    if (!el || !paper || !ctx) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let cols = 1;
    let rows = 1;
    let width = 0;
    let height = 0;
    let clear: DOMRect[] = [];
    let tints = TINTS;
    const cells = new Map<string, Cell>();
    const waves: { x: number; y: number; born: number }[] = [];

    // Light or dark ground, read from the text colour the grid inherits,
    // so it follows any theme switch: a class, an attribute or the system.
    // Resolved through a pixel, since computed colours may be oklch.
    const probe = document.createElement("canvas").getContext("2d", {
      willReadFrequently: true,
    });
    const readTheme = () => {
      if (!probe) return;
      probe.clearRect(0, 0, 1, 1);
      probe.fillStyle = getComputedStyle(el).color;
      probe.fillRect(0, 0, 1, 1);
      const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
      const light = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.5;
      tints = light ? TINTS_DARK : TINTS;
    };

    // Protect the lines of text, not the boxes that hold them: a paragraph
    // set to a measure keeps that width on its short last line too, and the
    // box would hold a band of cells dark where there is nothing to read.
    const measureText = () => {
      const bounds = el.getBoundingClientRect();
      const scope = el.parentElement ?? document;
      clear = [...scope.querySelectorAll(avoid)].flatMap((node) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        const lines = [...range.getClientRects()].filter(
          (r) => r.width > 0 && r.height > 0,
        );
        const boxes = lines.length > 0 ? lines : [node.getBoundingClientRect()];
        return boxes.map(
          (r) =>
            new DOMRect(
              r.left - bounds.left - PAD,
              r.top - bounds.top - PAD,
              r.width + PAD * 2,
              r.height + PAD * 2,
            ),
        );
      });
    };

    const measure = () => {
      width = el.clientWidth;
      height = el.clientHeight;
      cols = Math.max(1, Math.ceil(width / cell));
      rows = Math.max(1, Math.ceil(height / cell));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      paper.width = Math.round(width * dpr);
      paper.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      readTheme();
      measureText();
      wake();
    };

    /**
     * How bright a cell may be, by its distance from the nearest line of
     * text. Cells behind the words go faint rather than dark: a hole cut in
     * the grid reads as a fault, a dip in brightness reads as depth.
     */
    const brightness = (col: number, row: number) => {
      const x = col * cell + cell / 2;
      const y = row * cell + cell / 2;
      let nearest = Number.POSITIVE_INFINITY;
      for (const r of clear) {
        const dx = Math.max(r.left - x, 0, x - r.right);
        const dy = Math.max(r.top - y, 0, y - r.bottom);
        nearest = Math.min(nearest, Math.hypot(dx, dy));
        if (nearest === 0) break;
      }
      if (nearest === Number.POSITIVE_INFINITY) return 1;
      return FAINT + (1 - FAINT) * Math.min(1, nearest / (FADE * cell));
    };

    // The field turns through the whole colour wheel, corner to corner, and
    // each cell strays up to STRAY degrees from it, so one sweep shows a
    // spread of vivid colours and the whole page shows every hue.
    const ink = (col: number, row: number) => {
      const t = (col / Math.max(1, cols - 1)) * 0.5 + (row / Math.max(1, rows - 1)) * 0.5;
      const hue = ((t * 360 + (Math.random() * 2 - 1) * STRAY) % 360 + 360) % 360;
      const tint = tints[Math.floor(Math.random() * tints.length)];
      return `hsl(${Math.round(hue)} 100% ${tint}%)`;
    };

    // One loop draws every cell; it runs only while something is lit.
    let frame = 0;
    const draw = (now: number) => {
      frame = 0;
      ctx.clearRect(0, 0, width, height);
      for (const [key, c] of cells) {
        let alpha: number;
        if (now < c.until) {
          alpha = easeOut(Math.min(1, (now - c.born) / FADE_IN));
        } else {
          const t = (now - c.until) / FADE_OUT;
          if (t >= 1) {
            cells.delete(key);
            continue;
          }
          alpha = 1 - easeIn(t);
        }
        ctx.globalAlpha = alpha * c.dim;
        ctx.fillStyle = c.colour;
        // Inset by the hairline, so the grid still shows between lit cells.
        ctx.fillRect(c.col * cell + 1, c.row * cell + 1, cell - 1, cell - 1);
      }
      // A click sends rings out from where it landed, like a stone in water:
      // the lead ring is the strongest, the ones behind it trail and weaken,
      // and the whole wave settles as it spreads.
      for (let w = waves.length - 1; w >= 0; w--) {
        const wave = waves[w];
        const age = (now - wave.born) / WAVE_LIFE;
        if (age >= 1) {
          waves.splice(w, 1);
          continue;
        }
        const radius = (now - wave.born) * WAVE_SPEED;
        const settle = (1 - age) ** 1.6;
        const reachPx = radius + WAVE_WIDTH;
        const c0 = Math.max(0, Math.floor((wave.x - reachPx) / cell));
        const c1 = Math.min(cols - 1, Math.floor((wave.x + reachPx) / cell));
        const r0 = Math.max(0, Math.floor((wave.y - reachPx) / cell));
        const r1 = Math.min(rows - 1, Math.floor((wave.y + reachPx) / cell));
        for (let row = r0; row <= r1; row++) {
          for (let col = c0; col <= c1; col++) {
            const dist = Math.hypot((col + 0.5) * cell - wave.x, (row + 0.5) * cell - wave.y);
            let strength = 0;
            let hue = 0;
            for (let k = 0; k < WAVE_RINGS; k++) {
              const ring = radius - k * WAVE_GAP;
              if (ring < 0) break;
              const near = 1 - Math.abs(dist - ring) / WAVE_WIDTH;
              const power = near * (1 - k * 0.3);
              if (power > strength) {
                strength = power;
                hue = ring * 0.45 + k * 50;
              }
            }
            if (strength <= 0.04) continue;
            // The square root fattens the ring's soft edge, so the wave reads as vivid as the trail.
            ctx.globalAlpha = Math.min(1, Math.sqrt(strength)) * settle * brightness(col, row);
            ctx.fillStyle = `hsl(${Math.round(hue) % 360} 100% ${tints[2]}%)`;
            ctx.fillRect(col * cell + 1, row * cell + 1, cell - 1, cell - 1);
          }
        }
      }
      ctx.globalAlpha = 1;
      if (cells.size > 0 || waves.length > 0) frame = requestAnimationFrame(draw);
    };
    const wake = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };

    /** Lights one cell, unless it is off the grid or already lit. */
    const light = (col: number, row: number, hold: number) => {
      if (col < 0 || row < 0 || col >= cols || row >= rows) return;
      if (cells.size >= maxLit) return;
      const key = `${col},${row}`;
      const now = performance.now();
      const lit = cells.get(key);
      if (lit && now < lit.until) return;
      // A cell caught again while fading picks up from where it had got to,
      // instead of blinking out and back in.
      let born = now;
      if (lit) {
        const faded = 1 - easeIn(Math.min(1, (now - lit.until) / FADE_OUT));
        born = now - (1 - Math.sqrt(1 - faded)) * FADE_IN;
      }
      cells.set(key, {
        col,
        row,
        colour: lit?.colour ?? ink(col, row),
        dim: brightness(col, row),
        born,
        until: now + hold,
      });
      wake();
    };

    // The pointer paints. Cells further from it catch light less often, so
    // the edge of the trail breaks up instead of moving as a block. A quick
    // flick jumps many cells between two pointer events, so the paint walks
    // the path from the last spot to this one and lights along all of it.
    let pending = 0;
    let at: { x: number; y: number } | null = null;
    let from: { x: number; y: number } | null = null;
    const splash = (x: number, y: number) => {
      const cx = Math.floor(x / cell);
      const cy = Math.floor(y / cell);
      const span = Math.ceil(reach);
      for (let dy = -span; dy <= span; dy++) {
        for (let dx = -span; dx <= span; dx++) {
          const away = Math.hypot(dx, dy);
          if (away > reach) continue;
          if (Math.random() > 1 - away / (reach + 2)) continue;
          light(cx + dx, cy + dy, 320 + Math.random() * 1000);
        }
      }
    };
    const paint = () => {
      pending = 0;
      if (!at) return;
      const start = from ?? at;
      const steps = Math.min(40, Math.max(1, Math.ceil(Math.hypot(at.x - start.x, at.y - start.y) / (cell * 0.75))));
      for (let i = 1; i <= steps; i++) {
        splash(start.x + ((at.x - start.x) * i) / steps, start.y + ((at.y - start.y) * i) / steps);
      }
      from = at;
    };
    // Listened for on the window, because the grid sits under the content
    // and never receives the pointer itself.
    const onMove = (event: PointerEvent) => {
      const bounds = el.getBoundingClientRect();
      at = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
      // A pointer that left the field and came back starts a fresh path, not a streak across it.
      if (!from || Math.hypot(at.x - from.x, at.y - from.y) > cell * 40) from = at;
      if (!pending) pending = requestAnimationFrame(paint);
    };

    // A click or tap on the field sets off a wave. Heard on the window like
    // the pointer, since the grid sits under the content; a few at a time.
    const onDown = (event: PointerEvent) => {
      if (!visible) return;
      const bounds = el.getBoundingClientRect();
      const x = event.clientX - bounds.left;
      const y = event.clientY - bounds.top;
      if (x < 0 || y < 0 || x > bounds.width || y > bounds.height) return;
      if (waves.length >= 4) waves.shift();
      waves.push({ x, y, born: performance.now() });
      wake();
    };

    // A few cells find their own way on, so the grid is alive on arrival and
    // on a screen with no pointer at all. Paused while out of sight.
    let visible = true;
    let beat = 0;
    const drift = () => {
      beat = window.setTimeout(drift, 1400 + Math.random() * 1800);
      if (!visible || document.hidden) return;
      for (let i = 0; i < ambient; i++) {
        light(
          Math.floor(Math.random() * cols),
          Math.floor(Math.random() * rows),
          900 + Math.random() * 1600,
        );
      }
    };
    beat = window.setTimeout(drift, 500);

    const sight = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? true;
    });
    sight.observe(el);
    const resize = new ResizeObserver(measure);
    resize.observe(el);
    // Text added, removed or rewritten moves the lines to hold back from.
    let recheck = 0;
    const copy = new MutationObserver(() => {
      if (!recheck) {
        recheck = requestAnimationFrame(() => {
          recheck = 0;
          measureText();
        });
      }
    });
    copy.observe(el.parentElement ?? document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    const theme = new MutationObserver(readTheme);
    theme.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style", "data-theme"],
    });
    const scheme = window.matchMedia("(prefers-color-scheme: dark)");
    scheme.addEventListener("change", readTheme);
    measure();
    // Lines of text move once the web fonts arrive.
    document.fonts?.ready.then(measureText).catch(() => {});
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });

    return () => {
      sight.disconnect();
      resize.disconnect();
      copy.disconnect();
      cancelAnimationFrame(recheck);
      theme.disconnect();
      scheme.removeEventListener("change", readTheme);
      cancelAnimationFrame(frame);
      cancelAnimationFrame(pending);
      clearTimeout(beat);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [cell, reach, ambient, maxLit, avoid]);

  return (
    <div
      ref={box}
      aria-hidden
      data-slot="grid-pulse"
      className={[
        "pointer-events-none absolute inset-0 overflow-hidden",
        // The hairlines, yellow by default so the lit cells keep full ink.
        // Override with --grid-pulse-line.
        "[--grid-pulse-line:color-mix(in_oklab,var(--color-pop-sun)_45%,transparent)]",
        // Fades out at the bottom, so whatever follows can climb over it.
        "[mask-image:linear-gradient(to_bottom,#000_92%,transparent)]",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      style={
        {
          "--grid-pulse-cell": `${cell}px`,
          backgroundImage:
            "linear-gradient(to right, var(--grid-pulse-line) 1px, transparent 1px), linear-gradient(to bottom, var(--grid-pulse-line) 1px, transparent 1px)",
          backgroundSize: "var(--grid-pulse-cell) var(--grid-pulse-cell)",
          ...style,
        } as React.CSSProperties
      }
      {...props}
    >
      <canvas ref={canvas} className="absolute inset-0 size-full" />
    </div>
  );
}
