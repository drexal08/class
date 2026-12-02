import type { ReportCard } from "@/lib/school/report-card";
import { REPORT_COLUMNS, subjectAverage } from "@/lib/school/report-card";
import {
  layoutReportCardTable,
  reportCardFooterOffset,
  reportCardScale,
  reportCardTopReclaim,
  REPORT_TABLE_COLUMN_TEMPLATE,
  REPORT_TABLE_FONT_SIZES,
  REPORT_TABLE_ROW_HEIGHTS,
  type ReportCardTableLayout,
} from "@/lib/school/report-card-layout";
import {
  REPORT_LEGEND_HEIGHT,
  REPORT_LEGEND_TOP,
  ReportCardFooter,
} from "./report-card-footer";
import {
  baselineStyle,
  ReportCardFrame,
  ReportCardImage,
} from "./report-card-primitives";

/**
 * The printed report card.
 *
 * The sheet follows the school's own template: a landscape page with its two
 * crests, contact block, student details, assessment columns, grading scale,
 * signature box and legend.
 *
 * Every measurement below is in points and was taken from the template
 * itself, so the page is the size of the paper when it is printed: 792 by
 * 612 points, which is letter paper turned on its side. The styles are inline
 * on purpose: a printed sheet is a drawing, and the class names of the
 * application would change its measurements the next time the theme moves.
 */

const PAGE_WIDTH = 792;
const PAGE_HEIGHT = 612;

/** The text ink of the template. */
const INK = "#404040";
/** Rules in the source form are black; the softer ink is used for text only. */
const RULE_INK = "#000000";
/** The fill of the header row and of the total, average and position rows. */
const ROW_FILL = "#dfe3ee";
/** The fill of the group rows — the core subjects and the subsidiaries. */
const GROUP_FILL = "#e7f6fb";
/** The weight of an ordinary rule. */
const RULE = 0.75;
/** The weight of the frame around the table. */
const FRAME = 2.16;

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

export function ReportCardSheet({
  card,
  className,
}: {
  card: ReportCard;
  className?: string;
}) {
  const { settings, student } = card;
  const layout = layoutReportCardTable(card.subjects, {
    top: TABLE_TOP,
    inset: TABLE_INSET,
  });
  /**
   * Wrapped subject or teacher names make the table taller; everything below it
   * — the grading scale, the stamp, the legend — moves down by exactly that
   * much so nothing can overlap.
   */
  const footerOffset = reportCardFooterOffset(layout);
  /**
   * The legend's note column wraps onto a second line at the printed width, so
   * the block is four row-heights tall, not three. Undercounting it left a tall
   * card with almost no margin once it was fitted to the page.
   */
  const sheetHeight = Math.max(
    PAGE_HEIGHT,
    REPORT_LEGEND_TOP + footerOffset + REPORT_LEGEND_HEIGHT + 12,
  );
  /**
   * A class with many subjects makes the sheet taller than the paper. Scaling
   * the drawing keeps the card on one page; an ordinary card gets exactly 1.
   */
  const topReclaim = reportCardTopReclaim(sheetHeight);
  const remainingHeight = sheetHeight - topReclaim;
  const scale = reportCardScale(remainingHeight);
  const adjusted = topReclaim > 0 || scale < 1;

  return (
    <article
      className={className}
      style={{
        width: `${PAGE_WIDTH}pt`,
        height: adjusted ? `${PAGE_HEIGHT}pt` : undefined,
        minHeight: adjusted ? undefined : `${sheetHeight}pt`,
        overflow: adjusted ? "hidden" : undefined,
        position: "relative",
        margin: "0 auto",
        background: "#ffffff",
        color: INK,
        fontFamily: serif,
        boxSizing: "border-box",
      }}
    >
      <div
        style={{
          position: "relative",
          width: `${PAGE_WIDTH}pt`,
          height: `${sheetHeight}pt`,
          transform: adjusted
            ? `translateY(-${topReclaim * scale}pt) scale(${scale})`
            : undefined,
          transformOrigin: "top center",
        }}
      >
        {card.showUnofficialWatermark ? (
          <div
            aria-label="Unofficial report preview"
            style={{
              position: "absolute",
              inset: 0,
              display: "grid",
              placeItems: "center",
              zIndex: 0,
              pointerEvents: "none",
              overflow: "hidden",
            }}
          >
            <span
              style={{
                transform: "rotate(-38deg)",
                color: "rgba(80, 80, 80, 0.11)",
                fontFamily: "Arial, sans-serif",
                fontSize: "144pt",
                fontWeight: 700,
                letterSpacing: "12pt",
                whiteSpace: "nowrap",
                width: "max-content",
              }}
            >
              UNOFFICIAL
            </span>
          </div>
        ) : null}
        <div style={{ position: "absolute", inset: 0, zIndex: 1 }}>
          <Header settings={settings} />
          <Identity student={student} />
          <MarksTable card={card} layout={layout} />
          <ReportCardFooter settings={settings} offset={footerOffset} />
        </div>
      </div>
    </article>
  );
}

/** The crest, the emblem, the school name and the contact block. */
function Header({ settings }: { settings: ReportCard["settings"] }) {
  return (
    <>
      <ReportCardImage
        src={settings.crestUrl}
        alt=""
        left={34.08}
        top={98.88}
        width={92.28}
        height={70.8}
      />
      <ReportCardImage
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
        position: "relative",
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
        overflowWrap: "anywhere",
      }}
    >
      {children}
      {border ? (
        <span
          aria-hidden
          style={{
            position: "absolute",
            zIndex: 1,
            top: 0,
            right: `${-RULE / 2}pt`,
            bottom: 0,
            width: `${RULE}pt`,
            background: RULE_INK,
            pointerEvents: "none",
          }}
        />
      ) : null}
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
        gridTemplateColumns: REPORT_TABLE_COLUMN_TEMPLATE,
        alignItems: "stretch",
        position: "relative",
        height: height ? `${height}pt` : undefined,
        boxSizing: "border-box",
        background: fill,
      }}
    >
      {children}
      <span
        aria-hidden
        style={{
          position: "absolute",
          zIndex: 1,
          left: 0,
          right: 0,
          bottom: `${-RULE / 2}pt`,
          height: `${RULE}pt`,
          background: RULE_INK,
          pointerEvents: "none",
        }}
      />
    </div>
  );
}

/** The marks table: one row per subject, with the totals underneath. */
function WrappedLabel({ lines }: { lines: string[] }) {
  return (
    <div>
      {lines.map((line, index) => (
        <div key={`${index}-${line}`}>
          {line || " "}
        </div>
      ))}
    </div>
  );
}

function MarksTable({ card, layout }: { card: ReportCard; layout: ReportCardTableLayout }) {
  const { subjects, totals } = card;

  const rows: React.ReactNode[] = [];

  // The header row: the name of the assessment and what it is out of.
  rows.push(
    <Row key="head" height={REPORT_TABLE_ROW_HEIGHTS.header} fill={ROW_FILL}>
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
  for (const [subjectIndex, subject] of subjects.entries()) {
    if (subject.group !== group) {
      group = subject.group;
      rows.push(
        <Row key={`group-${group}`} height={REPORT_TABLE_ROW_HEIGHTS.group} fill={GROUP_FILL}>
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
    const rawAverage = subject.average ?? subjectAverage(subject.columns);
    const average = rawAverage === null ? null : Math.round(rawAverage);
    const subjectRow = layout.subjectRows[subjectIndex];
    rows.push(
      <Row key={`${subject.group}-${subject.name}-${subjectIndex}`} height={subjectRow.height}>
        <Cell column={1}>
          <WrappedLabel lines={subjectRow.nameLines} />
        </Cell>
        {REPORT_COLUMNS.map((column, index) => {
          const mark = subject.columns[column.key];
          return (
            <Cell key={column.key} column={2 + index} align="right">
              {mark == null ? "" : Math.round(mark)}
            </Cell>
          );
        })}
        <Cell column={8} align="right">
          {average === null ? "-" : Math.round(average)}
        </Cell>
        <Cell column={9} align="center">
          {average === null ? "" : gradeOf(average, card)}
        </Cell>
        <Cell column={10} align="center">
          {average === null ? "" : Math.round(subject.credits)}
        </Cell>
        <Cell column={11} align="center">
          {average === null ? "" : Math.round(average * Math.round(subject.credits))}
        </Cell>
        <Cell column={12} align="center">
          {subject.classAverage === null
            ? ""
            : Math.round(subject.classAverage)}
        </Cell>
        <Cell column={13} border={false} size={REPORT_TABLE_FONT_SIZES.teacher} padding="0 1.75pt 0 1.6pt">
          <WrappedLabel lines={subjectRow.teacherLines} />
        </Cell>
      </Row>,
    );
  }

  // The totals: the credits and the score sit in their own columns, and the
  // average and the position are centred across the marks.
  rows.push(
    <Row key="total" height={REPORT_TABLE_ROW_HEIGHTS.total} fill={ROW_FILL}>
      <Cell column={1} bold fill={ROW_FILL}>
        TOTAL
      </Cell>
      <Cell column={2} width={8} fill={ROW_FILL} border={false} />
      <Cell column={10} align="center" bold fill={ROW_FILL}>
        {totals.credits ? Math.round(totals.credits) : ""}
      </Cell>
      <Cell column={11} align="center" bold fill={ROW_FILL}>
        {totals.score ? Math.round(totals.score) : ""}
      </Cell>
      <Cell column={12} width={2} fill={ROW_FILL} border={false} />
    </Row>,
  );
  rows.push(
    <Row key="average" height={REPORT_TABLE_ROW_HEIGHTS.average} fill={ROW_FILL}>
      <Cell column={1} bold fill={ROW_FILL}>
        AVERAGE
      </Cell>
      <Cell column={2} width={10} align="center" bold fill={ROW_FILL}>
        {totals.average === null ? "" : `${Math.round(totals.average)}%`}
      </Cell>
      <Cell column={12} width={2} fill={ROW_FILL} border={false} />
    </Row>,
  );
  rows.push(
    <Row key="position" height={REPORT_TABLE_ROW_HEIGHTS.position} fill={ROW_FILL}>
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
      <ReportCardFrame weight={FRAME} />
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
