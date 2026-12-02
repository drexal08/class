import type { ReportCard } from "@/lib/school/report-card";

export function baselineStyle(
  baseline: number,
  size: number,
  extra: React.CSSProperties = {},
): React.CSSProperties {
  return {
    position: "absolute",
    top: `${baseline - 0.837 * size}pt`,
    fontSize: `${size}pt`,
    lineHeight: `${size}pt`,
    margin: 0,
    ...extra,
  };
}

export function ReportCardImage({
  src,
  alt,
  left,
  top,
  width,
  height,
}: {
  src: string | null;
  alt: string;
  left: number;
  top: number;
  width: number;
  height: number;
}) {
  const style: React.CSSProperties = {
    position: "absolute",
    left: `${left}pt`,
    top: `${top}pt`,
    width: `${width}pt`,
    height: `${height}pt`,
    objectFit: "contain",
  };
  if (!src) return <div style={style} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} style={style} />
  );
}

export function ReportCardFrame({ weight }: { weight: number }) {
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        border: `${weight}pt solid #000000`,
        boxSizing: "border-box",
        pointerEvents: "none",
      }}
    />
  );
}
