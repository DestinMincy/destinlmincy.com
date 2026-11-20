type HexIconProps = {
  /** `gold`: your move. `open`: an outlined step. `ok`: done or sent. */
  tone: "gold" | "open" | "ok";
  width?: number;
  height?: number;
};

/** Small outlined hexagon used as a marker on marketing pages. Decorative. */
export function HexIcon({ tone, width = 18, height = 20 }: HexIconProps) {
  return (
    <svg
      className={`mk-sec-hexicon mk-sec-hexicon--${tone}`}
      aria-hidden="true"
      width={width}
      height={height}
      viewBox="0 0 18 20"
    >
      <path d="M9 1 17 5.5 17 14.5 9 19 1 14.5 1 5.5Z" strokeWidth="1.4" />
    </svg>
  );
}
