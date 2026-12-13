/** "Xoto" with the two o's as eyes: sky and tangerine discs, two of the four mood colours, each with an ink pupil. */
export function Wordmark({ className = "" }: { className?: string }) {
  const disc = "disc size-[0.58em] rounded-full";
  const pupil = <span className="pupil absolute inset-0 m-auto size-[40%] rounded-full bg-pop-ink" />;
  return (
    <span className={`wordmark display inline-flex items-baseline gap-[0.04em] font-extrabold tracking-tight ${className}`}>
      <span className="sr-only">Xoto</span>
      <span aria-hidden>X</span>
      <span aria-hidden className={`${disc} bg-pop-sky`}>{pupil}</span>
      <span aria-hidden>t</span>
      <span aria-hidden className={`${disc} bg-pop-tangerine`}>{pupil}</span>
    </span>
  );
}
