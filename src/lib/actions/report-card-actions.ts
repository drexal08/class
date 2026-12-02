"use server";

import { revalidatePath } from "next/cache";

import { runAction } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { requireSchoolAdmin } from "@/lib/sdms/access";
import {
  DEFAULT_GRADING_SCALE,
  isCornerstoneLeadershipSchool,
  readReportCardSettings,
  readSchoolReportCardSettings,
  type GradingBand,
  type ReportCardPublication,
} from "@/lib/school/report-card";
import type { ActionState } from "@/lib/types";

/**
 * The report card template of a school.
 *
 * Everything the printed sheet shows is stored here: the contact block, the
 * crests, the stamp, the grading scale and the notes under the table. The
 * form is deliberately wide — a school that prints its own report card wants
 * to change the wording of every part of it.
 *
 * The settings that the form does not own — the published report cards — are
 * carried over, so saving the template never withdraws a card a student can
 * already open.
 */

function scaleFromForm(formData: FormData): GradingBand[] {
  const mins = formData.getAll("scaleMin").map(String);
  const maxes = formData.getAll("scaleMax").map(String);
  const labels = formData.getAll("scaleLabel").map(String);
  const cores = formData.getAll("scaleCore").map(String);

  const bands: GradingBand[] = [];
  for (let index = 0; index < labels.length; index += 1) {
    const label = labels[index]?.trim() ?? "";
    const min = Number(mins[index]);
    const max = Number(maxes[index]);
    if (!label || !Number.isFinite(min) || !Number.isFinite(max)) continue;
    bands.push({
      min,
      max,
      label,
      corePoints: cores[index]?.trim() ?? "",
    });
  }
  return bands.length > 0 ? bands : DEFAULT_GRADING_SCALE;
}

export async function saveReportCardSettingsAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const schoolId = String(formData.get("schoolId") ?? "");
    if (!schoolId) return { error: "A school is required" };
    await requireSchoolAdmin(schoolId);

    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { name: true, reportCardSettings: true },
    });
    const schoolName = String(formData.get("schoolName") ?? "").trim();
    if (
      !isCornerstoneLeadershipSchool(school?.name) &&
      isCornerstoneLeadershipSchool(schoolName)
    ) {
      return {
        error:
          "The Cornerstone Leadership Academy template is only available to Cornerstone Leadership Academy schools.",
      };
    }
    const current = readSchoolReportCardSettings(
      school?.reportCardSettings,
      school?.name,
    );

    const settings = {
      ...current,
      schoolName,
      poBox: String(formData.get("poBox") ?? "").trim(),
      phone: String(formData.get("phone") ?? "").trim(),
      website: String(formData.get("website") ?? "").trim(),
      email: String(formData.get("email") ?? "").trim(),
      title: String(formData.get("title") ?? "").trim() || current.title,
      crestUrl: String(formData.get("crestUrl") ?? "").trim() || null,
      crestKey: String(formData.get("crestKey") ?? "").trim() || null,
      emblemUrl: String(formData.get("emblemUrl") ?? "").trim() || null,
      emblemKey: String(formData.get("emblemKey") ?? "").trim() || null,
      stampUrl: String(formData.get("stampUrl") ?? "").trim() || null,
      stampKey: String(formData.get("stampKey") ?? "").trim() || null,
      nextTermLabel: String(formData.get("nextTermLabel") ?? "").trim(),
      nextTermStartsOn:
        String(formData.get("nextTermStartsOn") ?? "").trim() || null,
      gradingScale: scaleFromForm(formData),
      gradingNoteLabel:
        String(formData.get("gradingNoteLabel") ?? "").trim() ||
        current.gradingNoteLabel,
      gradingNoteLeft: String(formData.get("gradingNoteLeft") ?? "").trim(),
      gradingNoteRight: String(formData.get("gradingNoteRight") ?? "").trim(),
      extraNotes: String(formData.get("extraNotes") ?? "")
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.length > 0),
      showClassAverage: formData.get("showClassAverage") === "true",
      draftNotice: String(formData.get("draftNotice") ?? "").trim(),
    };

    await prisma.school.update({
      where: { id: schoolId },
      data: { reportCardSettings: settings },
    });

    revalidatePath(`/admin?school=${schoolId}`);
    revalidatePath("/reports");
    return { success: true };
  });
}

/**
 * Publishes or withdraws the report cards of one cohort for one term.
 *
 * A report card is the student's own record of a term, so it stays closed
 * until the school says it is ready. Withdrawing a published card closes it
 * again for everybody.
 */
export async function publishReportCardsAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const schoolId = String(formData.get("schoolId") ?? "");
    const cohortId = String(formData.get("cohortId") ?? "");
    const termId = String(formData.get("termId") ?? "");
    if (!schoolId || !cohortId || !termId) {
      return { error: "A school, a cohort and a term are required" };
    }
    await requireSchoolAdmin(schoolId);

    const cohort = await prisma.cohort.findFirst({
      where: { id: cohortId, schoolId },
      select: { id: true },
    });
    const term = await prisma.term.findFirst({
      where: { id: termId, schoolId },
      select: { id: true },
    });
    if (!cohort || !term) return { error: "That cohort or term is not yours" };

    const published = formData.get("published") === "true";

    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { reportCardSettings: true },
    });
    const settings = readReportCardSettings(school?.reportCardSettings);

    const entries: ReportCardPublication[] = settings.published.filter(
      (entry) =>
        !(entry.cohortId === cohortId && entry.termId === termId),
    );
    if (published) entries.push({ cohortId, termId });

    await prisma.school.update({
      where: { id: schoolId },
      data: {
        reportCardSettings: { ...settings, published: entries },
      },
    });

    revalidatePath(`/admin?school=${schoolId}`);
    revalidatePath("/reports");
    return { success: true };
  });
}
