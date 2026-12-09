"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import { Plus, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { FormError } from "@/components/shared/form-error";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  saveCategorySetAction,
  seedDefaultCategoriesAction,
} from "@/lib/actions/gradebook-actions";
import {
  categoryPresets,
  presetRows,
  type CategoryPreset,
} from "@/lib/school/category-presets";
import { EMPTY_ACTION_STATE, type ActionState } from "@/lib/types";
import { cn } from "@/lib/utils";

type Row = {
  key: string;
  id?: string;
  name: string;
  weight: string;
  credits?: number;
};

function newRow(weight = "0"): Row {
  return {
    key: typeof crypto !== "undefined" ? crypto.randomUUID() : Math.random().toString(36),
    name: "",
    weight,
  };
}

export function CategoryWeightsForm({
  courseId,
  termId,
  categories,
}: {
  courseId: string;
  termId: string;
  categories: Array<{ id: string; name: string; weight: number; credits: number | null }>;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    saveCategorySetAction,
    EMPTY_ACTION_STATE,
  );
  const [busy, startTransition] = useTransition();
  const [pendingPreset, setPendingPreset] = useState<CategoryPreset | null>(null);

  const [rows, setRows] = useState<Row[]>(() =>
    categories.length > 0
      ? categories.map((category) => ({
          key: category.id,
          id: category.id,
          name: category.name,
          weight: String(category.weight),
          credits: category.credits ?? undefined,
        }))
      : [newRow("40"), newRow("40"), newRow("20")],
  );

  const presets = useMemo(() => categoryPresets(), []);

  /**
   * A row without a name is not a category: it is a row the teacher started
   * and has not finished. It is left out of the total and it does not stop
   * the form from being saved, which is what used to leave the button greyed
   * out with the total sitting at a hundred.
   */
  const namedRows = useMemo(
    () => rows.filter((row) => row.name.trim().length > 0),
    [rows],
  );

  const total = useMemo(
    () => namedRows.reduce((sum, row) => sum + (Number(row.weight) || 0), 0),
    [namedRows],
  );

  const weightsValid = namedRows.every((row) => {
    const value = Number(row.weight);
    return Number.isFinite(value) && Math.round(value * 10) === value * 10 && value >= 0 && value <= 100;
  });

  const roundedTotal = Math.round(total * 10) / 10;
  const valid = namedRows.length > 0 && roundedTotal === 100 && weightsValid;

  function update(key: string, patch: Partial<Row>) {
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  }

  function remove(key: string) {
    setRows((current) => current.filter((row) => row.key !== key));
  }

  function add() {
    setRows((current) => [...current, newRow()]);
  }

  function seedDefaults() {
    startTransition(async () => {
      const result = await seedDefaultCategoriesAction(courseId, termId);
      if (result.error) toast.error(result.error);
      else toast.success("Default categories added");
    });
  }

  /**
   * Fills the form with the report card's assessment scheme.
   *
   * A preset replaces every category and every weight, so it asks first when
   * there is something to lose. The rows are only replaced when the teacher
   * confirms; cancelling leaves the form exactly as it was.
   */
  function applyPreset(preset: CategoryPreset) {
    const filled = presetRows(preset);
    setRows(
      filled.map((row) => ({
        key:
          typeof crypto !== "undefined"
            ? crypto.randomUUID()
            : Math.random().toString(36),
        name: row.name,
        weight: String(row.weight),
        credits: undefined,
      })),
    );
    toast.success(`${preset.label} applied`);
  }

  /**
   * Asks before a preset overwrites the categories already on the form.
   *
   * The warning names what will be lost, because the categories can carry
   * credits and marks that the preset does not have.
   */
  function requestPreset(preset: CategoryPreset) {
    const named = namedRows.length;
    if (named === 0) {
      applyPreset(preset);
      return;
    }
    setPendingPreset(preset);
  }

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="termId" value={termId} />

      <FormError message={state.error} />

      <div className="space-y-2">
        {rows.map((row, index) => (
          <div
            key={row.key}
            className="grid grid-cols-[1fr_7rem_auto] items-center gap-2"
          >
            <input type="hidden" name="categoryId" value={row.id ?? ""} />
            <input
              type="hidden"
              name="categoryCredits"
              value={row.credits ?? ""}
            />
            <Input
              aria-label={`Category ${index + 1} name`}
              name="categoryName"
              placeholder="Coursework"
              value={row.name}
              maxLength={60}
              onChange={(event) => update(row.key, { name: event.target.value })}
            />
            <div className="relative">
              <Input
                aria-label={`Category ${index + 1} weight`}
                name="categoryWeight"
                type="number"
                min={0}
                max={100}
                step={0.1}
                inputMode="numeric"
                value={row.weight}
                onChange={(event) =>
                  update(row.key, { weight: event.target.value })
                }
                className="pr-8 text-right tabular-nums"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                %
              </span>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Remove ${row.name || "category"}`}
              disabled={rows.length === 1}
              onClick={() => remove(row.key)}
            >
              <Trash2 strokeWidth={1.75} />
            </Button>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={add}>
            <Plus strokeWidth={1.75} />
            Add category
          </Button>

          {categories.length === 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={seedDefaults}
            >
              <Sparkles strokeWidth={1.75} />
              Use defaults
            </Button>
          )}

          <PresetPicker presets={presets} onApply={requestPreset} />
        </div>

        <div className="text-right">
          <p
            className={cn(
              "text-sm tabular-nums",
              total === 100 ? "text-success" : "text-warning",
            )}
          >
            Total {Number.isInteger(roundedTotal) ? roundedTotal : roundedTotal.toFixed(1)}%
          </p>
          {!valid ? (
            <p className="text-xs text-muted-foreground">
              {namedRows.length === 0
                ? "Name at least one category."
                : !weightsValid
                  ? "Weights must use up to one decimal place and stay between 0 and 100."
                  : `Weights must add up to 100% — ${roundedTotal < 100 ? `${(100 - roundedTotal).toFixed(1)}% short` : `${(roundedTotal - 100).toFixed(1)}% over`}.`}
            </p>
          ) : null}
        </div>
      </div>

      <Button type="submit" disabled={pending || !valid}>
        {pending ? "Saving…" : "Save weights"}
      </Button>

      <p className="text-xs text-muted-foreground">
        A row without a name is left out when you save, so an unnamed row never
        takes a share of the total. Removing a category is refused while it
        still has grade items.
      </p>

      <Dialog
        open={pendingPreset !== null}
        onOpenChange={(open) => {
          if (!open) setPendingPreset(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Replace the categories?</DialogTitle>
            <DialogDescription>
              {pendingPreset
                ? `“${pendingPreset.label}” replaces all ${namedRows.length} named ${namedRows.length === 1 ? "category" : "categories"} and their weights with ${pendingPreset.categories.length} of its own. Categories that carry credits or marks will lose them.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setPendingPreset(null)}
            >
              Keep mine
            </Button>
            <Button
              type="button"
              onClick={() => {
                if (pendingPreset) applyPreset(pendingPreset);
                setPendingPreset(null);
              }}
            >
              Replace them
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}

/** The schemes the CLA Bridge knows, as a single control. */
function PresetPicker({
  presets,
  onApply,
}: {
  presets: CategoryPreset[];
  onApply: (preset: CategoryPreset) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((current) => !current)}
      >
        <Sparkles strokeWidth={1.75} />
        Scheme
      </Button>

      {open ? (
        <div
          role="menu"
          className="absolute left-0 top-full z-20 mt-1 max-h-72 w-64 overflow-y-auto border border-border bg-card p-1 shadow-md"
        >
          <p className="px-2 py-1.5 text-xs text-muted-foreground">
            Assessment categories and weights matched to report-card marks.
          </p>
          {presets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              role="menuitem"
              className="flex w-full items-center justify-between gap-2 px-2 py-1.5 text-left text-sm hover:bg-secondary"
              onClick={() => {
                onApply(preset);
                setOpen(false);
              }}
            >
              <span>{preset.label}</span>
              <span className="text-xs text-muted-foreground tabular-nums">
                {preset.categories.length}
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
