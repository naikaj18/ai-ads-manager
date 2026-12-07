/** Ploy's own brand pieces, from ploy.ai: the wordmark, the inflatables and the inflatable footer. */

export function PloyMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 65 24" fill="currentColor" aria-hidden className={className}>
      <path d="M12.8046 4.90723C24.2214 4.73166 24.2187 19.2689 12.8046 19.0928C6.05132 18.9304 5.26692 15.2347 5.26175 15.21H5.02791L5.48491 24H0V5.33301H5.48491C5.48002 5.3759 5.01708 8.79697 5.02015 8.79004H5.26175C5.26015 8.78125 6.04293 5.0646 12.8046 4.90723Z" />
      <path d="M54.9888 12.8008L58.9019 5.33301H65L55.1751 24H49.1041L52.0596 18.374L44.8709 5.33301H51.0486L54.9888 12.8008Z" />
      <path d="M37.6376 4.90723C42.7763 4.90724 46.1836 7.73329 46.1836 12C46.1836 16.2667 42.7763 19.0928 37.6376 19.0928C32.4988 19.0928 29.0905 16.2666 29.0905 12C29.0905 7.73347 32.4988 4.90723 37.6376 4.90723Z" />
      <path d="M27.9097 18.667H22.5315V0H27.9097V18.667Z" />
    </svg>
  );
}

/** The green one wobbles (WebM with alpha, HEVC for Safari), still for reduced motion; the others are stills. */
export function Inflatable({ color, className = "" }: { color: "green" | "pink" | "yellow" | "blue"; className?: string }) {
  const still = <img src={`/ploy/${color}.webp`} alt="" aria-hidden className={color === "green" ? `hidden motion-reduce:block ${className}` : className} />;
  if (color !== "green") return still;
  return (
    <>
      <video autoPlay muted loop playsInline poster="/ploy/green.webp" aria-hidden className={`motion-reduce:hidden ${className}`}>
        <source src="/ploy/green.mov" type='video/mp4; codecs="hvc1"' />
        <source src="/ploy/green.webm" type="video/webm" />
      </video>
      {still}
    </>
  );
}

export function PloyFooter() {
  return (
    <footer className="flex flex-col items-center gap-3 px-6 pt-16 pb-8">
      <img src="/ploy/wordmark.webp" alt="ploy" width={600} height={214} className="w-full max-w-md" />
      <p className="text-xs text-subtle">A take-home concept for Ploy, not an official Ploy product.</p>
    </footer>
  );
}
