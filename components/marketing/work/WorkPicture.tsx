/**
 * Work art as AVIF with a JPEG fallback. `base` is a path under `public/`
 * without extension (see `WorkImages` in lib/work.ts). With `portraitBase`,
 * phone widths (767px and below) get the portrait crop instead.
 */
export function WorkPicture({
  base,
  portraitBase,
  alt,
  className,
  width,
  height,
  lazy = false,
}: {
  base: string;
  portraitBase?: string;
  alt: string;
  className?: string;
  width: number;
  height: number;
  /** Defer loading until near the viewport. Off by default: these pages carry few images. */
  lazy?: boolean;
}) {
  const phone = "(max-width: 767px)";
  return (
    <picture>
      {portraitBase ? (
        <>
          <source media={phone} type="image/avif" srcSet={`${portraitBase}.avif`} />
          <source media={phone} type="image/jpeg" srcSet={`${portraitBase}.jpg`} />
        </>
      ) : null}
      <source type="image/avif" srcSet={`${base}.avif`} />
      <img
        className={className}
        src={`${base}.jpg`}
        alt={alt}
        width={width}
        height={height}
        loading={lazy ? "lazy" : "eager"}
      />
    </picture>
  );
}
