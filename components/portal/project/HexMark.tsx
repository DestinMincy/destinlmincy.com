import type { HexTone } from "./format";

/**
 * The outlined hex marker from the portal boards (18x20 grid). Colors come
 * from portal-a.css so dark mode re-points them through the role tokens.
 */
export function HexMark({ tone, size = "md" }: { tone: HexTone; size?: "sm" | "md" }) {
  const [width, height] = size === "sm" ? [16, 18] : [18, 20];
  return (
    <svg
      aria-hidden="true"
      className={`pp-hex pp-hex--${tone}`}
      width={width}
      height={height}
      viewBox="0 0 18 20"
    >
      <path d="M9 1 17 5.5 17 14.5 9 19 1 14.5 1 5.5Z" strokeWidth="1.4" />
    </svg>
  );
}
