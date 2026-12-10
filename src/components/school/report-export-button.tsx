"use client";

import { Download } from "lucide-react";

import { Button } from "@/components/ui/button";

type ReportExportRow = {
  name: string;
  email: string;
  average: number | null;
  attendanceRate: number | null;
  present: number;
  counted: number;
  excused: number;
  markedItems: number;
  totalItems: number;
  comment: string | null;
};

function csvCell(value: string | number | null): string {
  if (value === null) return "";
  const text = String(value);
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function safeSegment(value: string): string {
  return value
    .replace(/[\\/:*?"<>|]/g, "")
    .trim()
    .replace(/\s+/g, "-");
}

/** Downloads the term's class report card as a CSV file. */
export function ReportExportButton({
  courseName,
  termName,
  rows,
}: {
  courseName: string;
  termName: string;
  rows: ReportExportRow[];
}) {
  function exportCsv() {
    const header = [
      "Student",
      "Email",
      "Average %",
      "Attendance %",
      "Present",
      "Recorded",
      "Excused",
      "Items marked",
      "Items total",
      "Comment",
    ];

    const body = rows.map((row) => [
      row.name,
      row.email,
      row.average,
      row.attendanceRate,
      row.present,
      row.counted,
      row.excused,
      row.markedItems,
      row.totalItems,
      row.comment,
    ]);

    const csv = [header, ...body]
      .map((row) => row.map(csvCell).join(","))
      .join("\r\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${safeSegment(courseName)}-${safeSegment(termName)}-reports.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <Button type="button" variant="outline" size="sm" onClick={exportCsv}>
      <Download strokeWidth={1.75} />
      Export CSV
    </Button>
  );
}
