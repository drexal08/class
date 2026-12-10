"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, MoreHorizontal } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { duplicateAssignmentAction } from "@/lib/actions/classwork-actions";

export function ClassworkItemMenu({
  courseId,
  assignmentId,
  title,
}: {
  courseId: string;
  assignmentId: string;
  title: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="size-8 px-0"
          aria-label={`Actions for ${title}`}
          disabled={pending}
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          onSelect={() =>
            startTransition(async () => {
              const result = await duplicateAssignmentAction(
                courseId,
                assignmentId,
              );
              if (result.error) {
                toast.error(result.error);
                return;
              }
              toast.success("Assignment duplicated");
              router.refresh();
            })
          }
        >
          <Copy />
          Duplicate
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
