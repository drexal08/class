import type { ReportCard } from "@/lib/school/report-card";
import { REPORT_COLUMNS, subjectAverage } from "@/lib/school/report-card";

/**
 * The printed report card.
 *
 * The sheet follows the school's own template (Cornerstone Leadership
 * Academy, Rwanda): a landscape page with the two crests, the contact block,
 * the student's details, one row per subject with the six assessment columns
 * and the average, the grading scale, the signature box and the legend.
 *
 * Every measurement below is in points and was taken from the template
 * itself, so the page is the size of the paper when it is printed: 792 by
 * 612 points, which is letter paper turned on its side. The styles are inline
 * on purpose: a printed sheet is a drawing, and the class names of the
 * application would change its measurements the next time the theme moves.
 */

const PAGE_WIDTH = 792;
const PAGE_HEIGHT = 612;

/** The ink of the template. */
const INK = "#404040";
/** The fill of the header row and of the total, average and position rows. */
const ROW_FILL = "#dfe2ed";
/** The fill of the group rows — the core subjects and the subsidiaries. */
const GROUP_FILL = "#e7f6fa";
/** The weight of an ordinary rule. */
const RULE = 0.75;
/** The weight of the frame around the table. */
const FRAME = 2.16;
/** The weight of the frame around the grading scale. */
const SCALE_FRAME = 1.44;

const serif = "'Times New Roman', Times, Georgia, serif";

/** The outer edge of the marks table. */
const TABLE_LEFT = 34.44;
const TABLE_TOP = 215.64;
const TABLE_WIDTH = 723.96;
/**
 * The frame of the table is drawn over the grid, half of it outside the
 * rules: the template's border straddles the first and the last column.
 */
const TABLE_INSET = FRAME / 2;

/**
 * The edges of the thirteen columns of the marks table.
 *
 * Subject, the six assessment columns, the average, the grade, the credits,
 * the score, the class average and the teacher.
 */
const COLUMN_EDGES = [
  35.52, 223.2, 259.32, 295.44, 331.44, 367.56, 403.68, 439.68, 475.8, 533.58,
  591.36, 649.02, 685.2, 757.32,
];

const COLUMNS = COLUMN_EDGES.slice(1).map((edge, index) => edge - COLUMN_EDGES[index]);

const COLUMN_TEMPLATE = COLUMNS.map((width) => `${width}pt`).join(" ");

/** The height of the header row, of a group row and of a subject row. */
const HEADER_HEIGHT = 22.32;
const GROUP_HEIGHT = 12.12;
const SUBJECT_HEIGHT = 12.24;
/** The heights of the three rows under the subjects. */
const TOTAL_HEIGHT = 12.12;
const AVERAGE_HEIGHT = 12.36;
const POSITION_HEIGHT = 12.12;

/** The grading scale, below the table and to the left of the stamp. */
const SCALE_LEFT = 34.08;
const SCALE_TOP = 433.8;
const SCALE_WIDTH = 576.48;
const SCALE_HEIGHT = 43.68;
/** The width of the column that carries the title of the scale. */
const SCALE_TITLE_WIDTH = 68.4;
/** The width of the column that names each row of the scale. */
const SCALE_ROW_LABEL_WIDTH = 103.44;
/** The width of one band of the scale. */
const SCALE_BAND_WIDTH = 57.48;
/** The heights of the four rows of the scale. */
const SCALE_ROW_HEIGHTS = [9.84, 10.44, 10.56, 9.96];

/** The legend of the abbreviations, under the scale. */
const LEGEND_TOP = 491.7;
const LEGEND_ROW_HEIGHT = 10.4;

/**
 * Places a piece of text by its baseline.
 *
 * Times New Roman puts its baseline 0.837em below the top of a line box that
 * is one em high, so the top of the box is the baseline minus that distance.
 */
function baselineStyle(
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

/** The band of a percentage, written the way the template writes it. */
function percentLabel(min: number, max: number): string {
  const low = min < 10 ? `0${min}` : `${min}`;
  const high = max < 10 ? `0${max}` : `${max}`;
  return `${low} - ${high}`;
}

export function ReportCardSheet({
  card,
  className,
}: {
  card: ReportCard;
  className?: string;
}) {
  const { settings, student } = card;

  return (
    <article
      className={className}
      style={{
        width: `${PAGE_WIDTH}pt`,
        minHeight: `${PAGE_HEIGHT}pt`,
        position: "relative",
        margin: "0 auto",
        background: "#ffffff",
        color: INK,
        fontFamily: serif,
        boxSizing: "border-box",
      }}
    >
      <Header settings={settings} />
      <Identity student={student} />
      <MarksTable card={card} />
      <Footer settings={settings} />
      {card.showDraftNotice ? (
        <p
          style={{
            ...baselineStyle(531, 7),
            left: 0,
            right: 0,
            textAlign: "center",
            fontStyle: "italic",
          }}
        >
          {settings.draftNotice}
        </p>
      ) : null}
    </article>
  );
}

/** The crest, the emblem, the school name and the contact block. */
function Header({ settings }: { settings: ReportCard["settings"] }) {
  return (
    <>
      <Image
        src={settings.crestUrl}
        alt=""
        left={34.08}
        top={98.88}
        width={92.28}
        height={70.8}
      />
      <Image
        src={settings.emblemUrl}
        alt=""
        left={579.72}
        top={98.88}
        width={90.72}
        height={70.8}
      />

      <h1
        style={{
          ...baselineStyle(77.7, 14),
          left: 0,
          right: 0,
          textAlign: "center",
          fontWeight: 700,
          letterSpacing: "0.2pt",
        }}
      >
        {settings.schoolName}
      </h1>

      <ContactLine settings={settings} baseline={103.2}>
        {settings.poBox ? `P.O. Box:${settings.poBox}` : null}
      </ContactLine>
      <ContactLine settings={settings} baseline={114.5}>
        {settings.phone ? `Tel : ${settings.phone}` : null}
      </ContactLine>
      <ContactLine settings={settings} baseline={127.7}>
        {settings.website ? `Website : ${settings.website}` : null}
      </ContactLine>
      <ContactLine settings={settings} baseline={138.6}>
        {settings.email ? `E-mail :${settings.email}` : null}
      </ContactLine>

      <h2
        style={{
          ...baselineStyle(161, 12),
          left: 0,
          right: 0,
          textAlign: "center",
          fontWeight: 700,
          letterSpacing: "0.3pt",
        }}
      >
        {settings.title}
      </h2>
    </>
  );
}

/** One line of the contact block. */
function ContactLine({
  settings,
  baseline,
  children,
}: {
  settings: ReportCard["settings"];
  baseline: number;
  children: React.ReactNode;
}) {
  if (!children) return null;
  void settings;
  return (
    <p
      style={{
        ...baselineStyle(baseline, 9.1),
        left: 0,
        right: 0,
        textAlign: "center",
      }}
    >
      {children}
    </p>
  );
}

/** The picture in the template: the crests and the stamp. */
function Image({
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
  if (!src) {
    return (
      <div
        style={{
          position: "absolute",
          left: `${left}pt`,
          top: `${top}pt`,
          width: `${width}pt`,
          height: `${height}pt`,
          border: `${RULE}pt solid ${INK}`,
        }}
      />
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      style={{
        position: "absolute",
        left: `${left}pt`,
        top: `${top}pt`,
        width: `${width}pt`,
        height: `${height}pt`,
        objectFit: "contain",
        border: `${RULE}pt solid ${INK}`,
        boxSizing: "border-box",
      }}
    />
  );
}

/** The name, the registration number, the class and the year. */
function Identity({ student }: { student: ReportCard["student"] }) {
  return (
    <>
      <p style={{ ...baselineStyle(192, 8.5), left: `${36.1}pt` }}>
        NAME: <strong>{student.name}</strong>
      </p>
      <p style={{ ...baselineStyle(192, 8.5), left: `${400.6}pt` }}>
        CLASS: <strong>{student.className}</strong>
      </p>
      <p style={{ ...baselineStyle(204.7, 8.5), left: `${36.4}pt` }}>
        REG. NO.: <strong>{student.registrationNumber}</strong>
      </p>
      <p style={{ ...baselineStyle(204.7, 8.5), left: `${397.5}pt` }}>
        YEAR : <strong>{student.year}</strong>
      </p>
    </>
  );
}

/** One cell of the marks table. */
function Cell({
  children,
  column,
  align = "left",
  width = 1,
  bold,
  italic,
  size = 8.5,
  fill,
  border = true,
  padding = "0 1.75pt 0 3.7pt",
}: {
  children?: React.ReactNode;
  column: number;
  align?: "left" | "right" | "center";
  /** How many columns the cell spans. */
  width?: number;
  bold?: boolean;
  italic?: boolean;
  size?: number;
  fill?: string;
  border?: boolean;
  padding?: string;
}) {
  return (
    <div
      style={{
        gridColumn: `${column} / ${column + width}`,
        borderRight: border ? `${RULE}pt solid ${INK}` : undefined,
        padding,
        display: "grid",
        alignContent: "center",
        justifyItems:
          align === "center" ? "center" : align === "right" ? "end" : "start",
        textAlign: align,
        fontSize: `${size}pt`,
        lineHeight: "1.2",
        fontWeight: bold ? 700 : undefined,
        fontStyle: italic ? "italic" : undefined,
        background: fill,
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

/** One row of the marks table. */
function Row({
  children,
  height,
  fill,
}: {
  children: React.ReactNode;
  height?: number;
  fill?: string;
}) {
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: COLUMN_TEMPLATE,
        alignItems: "stretch",
        minHeight: height ? `${height}pt` : undefined,
        borderBottom: `${RULE}pt solid ${INK}`,
        background: fill,
      }}
    >
      {children}
    </div>
  );
}

/** The marks table: one row per subject, with the totals underneath. */
function MarksTable({ card }: { card: ReportCard }) {
  const { subjects, totals } = card;

  const rows: React.ReactNode[] = [];

  // The header row: the name of the assessment and what it is out of.
  rows.push(
    <Row key="head" height={HEADER_HEIGHT} fill={ROW_FILL}>
      <Cell column={1} align="center" bold padding="0 1.75pt">
        Subject
      </Cell>
      {REPORT_COLUMNS.map((column, index) => (
        <Cell key={column.key} column={2 + index} align="center" bold padding="0 1pt">
          <div>{column.key}</div>
          <div>/{column.max}</div>
        </Cell>
      ))}
      <Cell column={8} align="center" bold padding="0 1pt">
        <div>AV</div>
        <div>/100</div>
      </Cell>
      <Cell column={9} align="center" bold padding="0 1.75pt">
        GRADE
      </Cell>
      <Cell column={10} align="center" bold padding="0 1.75pt">
        CREDITS
      </Cell>
      <Cell column={11} align="center" bold padding="0 1.75pt">
        SCORE
      </Cell>
      <Cell column={12} align="center" bold padding="0 1.75pt">
        CA
      </Cell>
      <Cell column={13} align="center" bold border={false} padding="0 1.75pt">
        TEACHER
      </Cell>
    </Row>,
  );

  // The subjects, grouped as the bridge groups them.
  let group = "";
  for (const subject of subjects) {
    if (subject.group !== group) {
      group = subject.group;
      rows.push(
        <Row key={`group-${group}`} height={GROUP_HEIGHT} fill={GROUP_FILL}>
          <Cell
            column={1}
            width={13}
            italic
            bold
            fill={GROUP_FILL}
            border={false}
            padding="0 1.75pt 0 9.3pt"
          >
            {group}
          </Cell>
        </Row>,
      );
    }
    const average = subject.average ?? subjectAverage(subject.columns);
    rows.push(
      <Row key={`${subject.group}-${subject.name}`} height={SUBJECT_HEIGHT}>
        <Cell column={1}>{subject.name}</Cell>
        {REPORT_COLUMNS.map((column, index) => (
          <Cell key={column.key} column={2 + index} align="right">
            {subject.columns[column.key] ?? ""}
          </Cell>
        ))}
        <Cell column={8} align="right">
          {average === null ? "" : Math.round(average)}
        </Cell>
        <Cell column={9} align="center">
          {average === null ? "" : gradeOf(average, card)}
        </Cell>
        <Cell column={10} align="center">
          {average === null ? "" : subject.credits}
        </Cell>
        <Cell column={11} align="center">
          {average === null ? "" : Math.round(average * subject.credits)}
        </Cell>
        <Cell column={12} align="center">
          {subject.classAverage === null
            ? ""
            : Math.round(subject.classAverage)}
        </Cell>
        <Cell column={13} border={false} padding="0 1.75pt 0 1.6pt">
          {subject.teacher}
        </Cell>
      </Row>,
    );
  }

  // The totals: the credits and the score sit in their own columns, and the
  // average and the position are centred across the marks.
  rows.push(
    <Row key="total" height={TOTAL_HEIGHT} fill={ROW_FILL}>
      <Cell column={1} bold fill={ROW_FILL}>
        TOTAL
      </Cell>
      <Cell column={2} width={8} fill={ROW_FILL} border={false} />
      <Cell column={10} align="center" bold fill={ROW_FILL}>
        {totals.credits || ""}
      </Cell>
      <Cell column={11} align="center" bold fill={ROW_FILL}>
        {totals.score || ""}
      </Cell>
      <Cell column={12} width={2} fill={ROW_FILL} border={false} />
    </Row>,
  );
  rows.push(
    <Row key="average" height={AVERAGE_HEIGHT} fill={ROW_FILL}>
      <Cell column={1} bold fill={ROW_FILL}>
        AVERAGE
      </Cell>
      <Cell column={2} width={10} align="center" bold fill={ROW_FILL}>
        {totals.average === null ? "" : `${totals.average}%`}
      </Cell>
      <Cell column={12} width={2} fill={ROW_FILL} border={false} />
    </Row>,
  );
  rows.push(
    <Row key="position" height={POSITION_HEIGHT} fill={ROW_FILL}>
      <Cell column={1} bold fill={ROW_FILL}>
        POSITION
      </Cell>
      <Cell column={2} width={10} align="center" bold fill={ROW_FILL}>
        {totals.position ?? ""}
      </Cell>
      <Cell column={12} width={2} fill={ROW_FILL} border={false} />
    </Row>,
  );

  return (
    <div
      style={{
        position: "absolute",
        left: `${TABLE_LEFT}pt`,
        top: `${TABLE_TOP}pt`,
        width: `${TABLE_WIDTH}pt`,
        padding: `${TABLE_INSET}pt`,
        boxSizing: "border-box",
      }}
    >
      <div>{rows}</div>
      {/* The frame is painted over the grid, as the template draws it. */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          border: `${FRAME}pt solid ${INK}`,
          boxSizing: "border-box",
          pointerEvents: "none",
        }}
      />
    </div>
  );
}

/** The letter a percentage earns. */
function gradeOf(
  percentage: number,
  card: ReportCard,
): string {
  const band = card.settings.gradingScale.find(
    (entry) => percentage >= entry.min && percentage <= entry.max,
  );
  if (band) return band.label;
  const fallback = card.settings.gradingScale.find((entry) => percentage >= entry.min);
  return fallback?.label ?? "";
}

/** The grading scale, the stamp and the legend of the abbreviations. */
function Footer({ settings }: { settings: ReportCard["settings"] }) {
  return (
    <>
      <p
        style={{
          ...baselineStyle(430.9, 7.5),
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

      <GradingScale settings={settings} />

      <Image
        src={settings.stampUrl}
        alt="School stamp"
        left={616.2}
        top={431.64}
        width={100.32}
        height={70.8}
      />

      <p
        style={{
          ...baselineStyle(486.8, 7),
          left: `${SCALE_LEFT}pt`,
          width: `${SCALE_WIDTH}pt`,
          textAlign: "center",
          fontWeight: 700,
          letterSpacing: "0.4pt",
        }}
      >
        ABBREVIATIONS
      </p>

      <Legend showClassAverage={settings.showClassAverage} />
    </>
  );
}

/** The grading scale: the bands of the school and what they are worth. */
function GradingScale({ settings }: { settings: ReportCard["settings"] }) {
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
      values: bands.map((band) => band.corePoints),
      ruled: false,
    },
  ];

  return (
    <div
      style={{
        position: "absolute",
        left: `${SCALE_LEFT}pt`,
        top: `${SCALE_TOP}pt`,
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
          borderRight: `${RULE}pt solid ${INK}`,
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
        {rows.map((row, index) => (
          <div
            key={row.label}
            style={{
              display: "grid",
              gridTemplateColumns: `${SCALE_ROW_LABEL_WIDTH}pt repeat(${bands.length}, ${SCALE_BAND_WIDTH}pt)`,
              borderBottom: `${RULE}pt solid ${INK}`,
              fontSize: "7pt",
              lineHeight: "1.15",
            }}
          >
            <ScaleCell>{row.label}</ScaleCell>
            {row.values.map((value, position) => (
              <ScaleCell key={`${row.label}-${position}`} ruled={row.ruled && position > 0}>
                {value}
              </ScaleCell>
            ))}
          </div>
        ))}

        {/* The note under the scale: what a student scores below the bands. */}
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

      {/* The frame is painted over the grid, as the template draws it. */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          border: `${SCALE_FRAME}pt solid ${INK}`,
          boxSizing: "border-box",
          pointerEvents: "none",
        }}
      />
    </div>
  );
}

/** One cell of the grading scale. */
function ScaleCell({
  children,
  ruled = false,
}: {
  children?: React.ReactNode;
  /** Whether a rule stands between this cell and the one before it. */
  ruled?: boolean;
}) {
  return (
    <div
      style={{
        borderLeft: ruled ? `${RULE}pt solid ${INK}` : undefined,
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

/** The legend of the abbreviations, in four columns. */
function Legend({ showClassAverage }: { showClassAverage: boolean }) {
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
        top: `${LEGEND_TOP}pt`,
        width: `${SCALE_WIDTH}pt`,
        display: "grid",
        gridTemplateColumns: "repeat(4, 1fr)",
        gridAutoRows: `${LEGEND_ROW_HEIGHT}pt`,
        fontSize: "7pt",
        lineHeight: "1.15",
      }}
    >
      {rows.map((row, index) =>
        row.map((line, column) => (
          <div
            key={`${index}-${column}`}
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
