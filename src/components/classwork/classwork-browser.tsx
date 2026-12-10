"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import {
  ClassworkGroup,
  ClassworkList,
} from "@/components/classwork/classwork-list";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { publishDraftsAction } from "@/lib/actions/classwork-actions";
import type { ClassworkItem } from "@/lib/data/classwork";

type FilterKey =
  | "all"
  | "drafts"
  | "published"
  | "todo"
  | "done"
  | "materials";

type Filter = {
  key: FilterKey;
  label: string;
  match: (item: ClassworkItem) => boolean;
};

function isToDo(item: ClassworkItem): boolean {
  return (
    item.type !== "MATERIAL" &&
    (!item.mySubmission || item.mySubmission.status === "ASSIGNED")
  );
}

function isDone(item: ClassworkItem): boolean {
  return (
    item.type !== "MATERIAL" &&
    !!item.mySubmission &&
    item.mySubmission.status !== "ASSIGNED"
  );
}

export function ClassworkBrowser({
  items,
  topics,
  courseId,
  isTeacher,
  totalStudents,
}: {
  items: ClassworkItem[];
  topics: { id: string; name: string }[];
  courseId: string;
  isTeacher: boolean;
  totalStudents: number;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<FilterKey>("all");
  const router = useRouter();
  const [publishing, startPublishing] = useTransition();

  const filters = useMemo<Filter[]>(
    () =>
      isTeacher
        ? [
            { key: "all", label: "All", match: () => true },
            { key: "drafts", label: "Drafts", match: (item) => !item.published },
            {
              key: "published",
              label: "Published",
              match: (item) => item.published,
            },
          ]
        : [
            { key: "all", label: "All", match: () => true },
            { key: "todo", label: "To do", match: isToDo },
            { key: "done", label: "Done", match: isDone },
            {
              key: "materials",
              label: "Materials",
              match: (item) => item.type === "MATERIAL",
            },
          ],
    [isTeacher],
  );

  const counts = useMemo(
    () => filters.map((filter) => items.filter(filter.match).length),
    [filters, items],
  );

  const groups = useMemo(() => {
    const term = query.trim().toLowerCase();
    const filter = filters.find((entry) => entry.key === active) ?? filters[0];
    const visible = items.filter(
      (item) =>
        filter.match(item) &&
        (term === "" || item.title.toLowerCase().includes(term)),
    );

    const ungrouped = visible.filter((item) => !item.topicId);
    const byTopic = topics
      .map((topic) => ({
        topic,
        items: visible.filter((item) => item.topicId === topic.id),
      }))
      .filter((group) => group.items.length > 0);

    return { ungrouped, byTopic, total: visible.length };
  }, [items, topics, query, active, filters]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search classwork"
          aria-label="Search classwork"
          className="max-w-xs"
        />

        <div className="flex flex-wrap items-center gap-1">
          {filters.map((filter, index) => (
            <Button
              key={filter.key}
              type="button"
              size="sm"
              variant={filter.key === active ? "secondary" : "ghost"}
              onClick={() => setActive(filter.key)}
            >
              {filter.label} ({counts[index]})
            </Button>
          ))}
        </div>

        {isTeacher && items.some((item) => !item.published) && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="ml-auto"
            disabled={publishing}
            onClick={() =>
              startPublishing(async () => {
                const result = await publishDraftsAction(courseId);
                if (result.error) {
                  toast.error(result.error);
                  return;
                }
                toast.success("Drafts published");
                router.refresh();
              })
            }
          >
            {publishing ? "Publishing…" : "Publish all drafts"}
          </Button>
        )}
      </div>

      {groups.total === 0 ? (
        <p className="text-sm text-muted-foreground">
          No work matches your search.
        </p>
      ) : (
        <>
          {groups.ungrouped.length > 0 && (
            <ClassworkGroup>
              <ClassworkList
                items={groups.ungrouped}
                courseId={courseId}
                isTeacher={isTeacher}
                totalStudents={totalStudents}
              />
            </ClassworkGroup>
          )}

          {groups.byTopic.map((group) => (
            <ClassworkGroup key={group.topic.id} title={group.topic.name}>
              <ClassworkList
                items={group.items}
                courseId={courseId}
                isTeacher={isTeacher}
                totalStudents={totalStudents}
              />
            </ClassworkGroup>
          ))}
        </>
      )}
    </div>
  );
}
