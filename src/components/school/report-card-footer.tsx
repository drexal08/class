import type { ReportCard } from "@/lib/school/report-card";
import {
  REPORT_NEXT_TERM_BASELINE,
  REPORT_NEXT_TERM_FONT_SIZE,
  REPORT_SCALE_TOP,
} from "@/lib/school/report-card-layout";
import {
  baselineStyle,
  ReportCardFrame,
  ReportCardImage,
} from "./report-card-primitives";

const RULE = 0.75;
const SCALE_FRAME = 1.44;
export const REPORT_LEGEND_TOP = 491.7;
export const REPORT_LEGEND_ROW_HEIGHT = 10.4;
export const REPORT_LEGEND_HEIGHT = REPORT_LEGEND_ROW_HEIGHT * 4;
const SCALE_LEFT = 34.08;
const SCALE_WIDTH = 576.48;
const SCALE_HEIGHT = 43.68;
const SCALE_TITLE_WIDTH = 68.4;
const SCALE_ROW_LABEL_WIDTH = 103.44;
const SCALE_BAND_WIDTH = 57.48;
const SCALE_ROW_HEIGHTS = [9.84, 10.44, 10.56, 9.96];

function formatDay(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function percentLabel(min: number, max: number): string {
  const roundedMin = Math.round(min);
  const roundedMax = Math.round(max);
  const low = roundedMin < 10 ? `0${roundedMin}` : String(roundedMin);
  const high = roundedMax < 10 ? `0${roundedMax}` : String(roundedMax);
  return low + " - " + high;
}

function pointsLabel(value: string): string {
  const points = Number(value);
  return Number.isFinite(points) ? String(Math.round(points)) : value;
}

export function ReportCardFooter({
  settings,
  offset,
}: {
  settings: ReportCard["settings"];
  offset: number;
}) {
  return (
    <>
      <p
        style={{
          ...baselineStyle(REPORT_NEXT_TERM_BASELINE + offset, REPORT_NEXT_TERM_FONT_SIZE),
          left: `${SCALE_LEFT}pt`,
          width: `${SCALE_WIDTH}pt`,
          textAlign: "center",
          fontWeight: 700,
        }}
      >
        {settings.nextTermLabel
          ? `${settings.nextTermLabel} begins on ${formatDay(settings.nextTermStartsOn)}.`
          : formatDay(settings.nextTermStartsOn)}
      </p>

      <GradingScale settings={settings} offset={offset} />

      <ReportCardImage
        src={settings.stampUrl}
        alt="School stamp"
        left={616.2}
        top={431.64 + offset}
        width={100.32}
        height={70.8}
      />

      <p
        style={{
          ...baselineStyle(486.8 + offset, 7),
          left: `${SCALE_LEFT}pt`,
          width: `${SCALE_WIDTH}pt`,
          textAlign: "center",
          fontWeight: 700,
          letterSpacing: "0.4pt",
        }}
      >
        ABBREVIATIONS
      </p>

      <Legend showClassAverage={settings.showClassAverage} offset={offset} />
    </>
  );
}

function GradingScale({
  settings,
  offset,
}: {
  settings: ReportCard["settings"];
  offset: number;
}) {
  const bands = settings.gradingScale;
  const rows: Array<{ label: string; values: string[]; ruled: boolean }> = [
    {
      label: "Percentage",
      values: bands.map((band) => percentLabel(band.min, band.max)),
      ruled: true,
    },
    { label: "Grade", values: bands.map((band) => band.label), ruled: true },
    {
      label: "Points",
      values: bands.map((band) => pointsLabel(band.corePoints)),
      ruled: false,
    },
  ];

  return (
    <div
      style={{
        position: "absolute",
        left: `${SCALE_LEFT}pt`,
        top: `${REPORT_SCALE_TOP + offset}pt`,
        width: `${SCALE_WIDTH}pt`,
        height: `${SCALE_HEIGHT}pt`,
        padding: `${SCALE_FRAME}pt 0.72pt ${SCALE_FRAME}pt ${SCALE_FRAME}pt`,
        boxSizing: "border-box",
        display: "grid",
        gridTemplateColumns: `${SCALE_TITLE_WIDTH}pt 1fr`,
      }}
    >
      <div
        style={{
          borderRight: `${RULE}pt solid #000000`,
          display: "grid",
          alignContent: "center",
          paddingLeft: "7pt",
          fontSize: "7pt",
          boxSizing: "border-box",
        }}
      >
        Grading Scale
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateRows: SCALE_ROW_HEIGHTS.map((height) => `${height}pt`).join(" "),
        }}
      >
        {rows.map((row) => (
          <div
            key={row.label}
            style={{
              display: "grid",
              gridTemplateColumns: `${SCALE_ROW_LABEL_WIDTH}pt repeat(${bands.length}, ${SCALE_BAND_WIDTH}pt)`,
              borderBottom: `${RULE}pt solid #000000`,
              fontSize: "7pt",
              lineHeight: "1.15",
            }}
          >
            <ScaleCell>{row.label}</ScaleCell>
            {row.values.map((value, position) => (
              <ScaleCell key={row.label + position} ruled={row.ruled && position > 0}>
                {value}
              </ScaleCell>
            ))}
          </div>
        ))}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: `${SCALE_ROW_LABEL_WIDTH}pt 201.24pt 201.24pt`,
            fontSize: "7pt",
            lineHeight: "1.15",
          }}
        >
          <ScaleCell>{settings.gradingNoteLabel}</ScaleCell>
          <ScaleCell>{settings.gradingNoteLeft}</ScaleCell>
          <ScaleCell ruled>{settings.gradingNoteRight}</ScaleCell>
        </div>
      </div>

      <ReportCardFrame weight={SCALE_FRAME} />
    </div>
  );
}

function ScaleCell({
  children,
  ruled = false,
}: {
  children?: React.ReactNode;
  ruled?: boolean;
}) {
  return (
    <div
      style={{
        borderLeft: ruled ? `${RULE}pt solid #000000` : undefined,
        padding: "0 2pt 0 7.4pt",
        display: "grid",
        alignContent: "center",
        fontSize: "7pt",
        lineHeight: "1.15",
        boxSizing: "border-box",
        minWidth: 0,
        overflow: "hidden",
        overflowWrap: "anywhere",
      }}
    >
      {children}
    </div>
  );
}

function Legend({
  showClassAverage,
  offset,
}: {
  showClassAverage: boolean;
  offset: number;
}) {
  const rows = [
    [
      "BOT: Beginning Of Term",
      "CAT: Continuous Assessment",
      "GW: Group Work",
      "EUA: End of Unit Assessment",
    ],
    ["MT: Mid Term", "EOT: End Of Term", "AV: Average", "CA: Class Average"],
    [
      "Subject's SCORE = Percentage X Credits",
      "",
      "Student's AVERAGE = Total Score / Total Credits",
      "",
    ],
  ];

  return (
    <div
      style={{
        position: "absolute",
        left: `${SCALE_LEFT}pt`,
        top: `${REPORT_LEGEND_TOP + offset}pt`,
        width: `${SCALE_WIDTH}pt`,
        display: "grid",
        gridTemplateColumns: "repeat(4, 1fr)",
        gridTemplateRows: `${REPORT_LEGEND_ROW_HEIGHT}pt ${REPORT_LEGEND_ROW_HEIGHT}pt ${REPORT_LEGEND_ROW_HEIGHT * 2}pt`,
        fontSize: "7pt",
        lineHeight: "1.15",
      }}
    >
      {rows.map((row, index) =>
        row.map((line, column) => (
          <div
            key={index + "-" + column}
            style={{
              padding: "0 3pt",
              boxSizing: "border-box",
              alignContent: "start",
              display: "grid",
            }}
          >
            {column === 3 && !showClassAverage && index === 1 ? "" : line}
          </div>
        )),
      )}
    </div>
  );
}
