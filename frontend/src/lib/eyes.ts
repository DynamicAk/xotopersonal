/** Where the pupils look until a pointer moves, in degrees: down and to the right, toward the page. */
const REST = 45;

/** The angle toward the pointer, reached from `from` the short way round, so the pupils travel the rim and never cross the middle. */
export function turn(from: number, dx: number, dy: number) {
  if (!dx && !dy) return from;
  const to = (Math.atan2(dy, dx) * 180) / Math.PI;
  return from + ((((to - from) % 360) + 540) % 360) - 180;
}

/** Every wordmark's eyes follow the pointer. CSS decides whether they may move (globals.css). */
export function watchEyes() {
  let frame = 0;
  const onMove = ({ clientX, clientY, pointerType }: PointerEvent) => {
    if (pointerType !== "mouse") return; // a finger dragging the deck must not pay for eyes that stay put
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const marks = [...document.querySelectorAll<HTMLElement>(".wordmark")];
      // Read every box before writing any angle, so the page restyles once.
      const boxes = marks.map((mark) => mark.getBoundingClientRect());
      marks.forEach((mark, i) => {
        const from = parseFloat(mark.style.getPropertyValue("--look") || `${REST}`);
        const angle = turn(from, clientX - (boxes[i].left + boxes[i].width / 2), clientY - (boxes[i].top + boxes[i].height / 2));
        mark.style.setProperty("--look", `${angle.toFixed(1)}deg`);
      });
    });
  };
  window.addEventListener("pointermove", onMove, { passive: true });
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("pointermove", onMove);
  };
}

/** One blink for a completed step. It waits for the next screen, so a wordmark that arrives with it blinks too. */
export function blink() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  setTimeout(() => {
    document.querySelectorAll(".wordmark .pupil").forEach((pupil) => pupil.animate({ scale: ["1 1", "1 0.12", "1 1"] }, 240));
  }, 350);
}
