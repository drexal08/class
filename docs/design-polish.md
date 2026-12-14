# Design polish pass

**Started:** 2026-12-14
**Mode:** Operate — the visitor completes a task
**Scope:** student + teacher dashboard, then the school console, then the
platform console

Polish is refinement, never concealed redesign. The incumbent visual world —
slate shadcn tokens, Inter at 15px, hairline borders, `micro-label` /
`section-title`, the `.console-ui` squared scope — is preserved throughout.
Nothing here introduces a second palette or a new typeface.

---

## How the findings were gathered

Measured in the browser against the live database, not by reading the code:

- **Contrast** — every text run's computed foreground composited over its real
  (translucent-aware) background, then checked against WCAG AA.
- **Layout** — computed boxes, gaps and grid tracks for every region.
- **States** — the dashboard was walked signed in as a student and as a
  teacher, with real cohort data.

---

## Series 1 — Student and teacher dashboard

### What already holds

| Check | Result |
|---|---|
| Contrast, all text runs | ✅ 0 failures. Lowest is `muted-foreground` at 4.55:1 against AA's 4.5. |
| Card elevation | ✅ border only, no shadow. `Card` is a bordered panel by design. |
| Card radius | ✅ 7.5px (`rounded-lg` on a 0.5rem radius). |
| Focus ring | ✅ one visible style, `2px solid var(--ring)`, 2px offset. |
| Motion | ✅ micro-interactions only, and `prefers-reduced-motion` is honoured. |
| Icons | ✅ lucide-react, one stroke weight (1.75), no emoji or glyph substitutes. |
| Dark mode | ✅ full token set, not an inversion. |
| Accent ladder | ✅ six neutral tones, used only as a thin rule or small chip. |
| Type scale | ✅ 22.5 / 16.9 / 15 / 13.1 / 11.3 / 10.3px. A clear scale with real steps. |
| Nav hierarchy | ✅ main destinations full weight, look-up pages a step smaller. |

### Findings

#### P1 — Two empty-state panels carry a third of the viewport each

The "Today" and "Term 1" blocks sit side by side in a two-column grid. With
nothing to show, each occupies **51,906 px²** to hold one line of text. They
are the loudest thing on the page after the greeting, and they say nothing.

Worse, the two columns are **not** the same kind of thing: "Today" is a
schedule, "Term 1" is a summary. When the schedule is empty but the term has
marks, the grid silently leaves a hole.

#### P2 — The enrolled-classes grid is 13 identical cards

Every student class card is the same size and carries the same four things:
a name, a subject line, a teacher, and a role badge. The grid is the page's
whole lower half — **1.56M px²** on the teacher dashboard — and all of it is
the same shape. The craft floor refuses *"same-size icon+heading+text card
grids as page structure"*.

The class list is genuinely a list, and a list should read as a list: rows,
scannable, with the varying information (work waiting, class code, people)
present only where it differs.

#### P3 — A rule down one side of every class card

The accent identity is drawn as a 3.75px bar down the left edge of a rounded
box. The craft floor refuses this shape outright — *"a bar down one side of a
rounded box (one-sided border, inset shadow, or pseudo-element), any colour or
state"* — and offers the alternatives: a full border, a tint, or a leading
icon/label.

The accent ladder itself is sound and well documented. Only the *shape* it
is drawn in needs to change.

#### P4 — The role badge says nothing

Every card carries a "Student" or "Teacher" badge. On the dashboard the
section is already titled "Teaching" or "Enrolled", so the badge repeats the
section heading inside every card. It is the same defect as the "Elsewhere"
rail: a label that restates where it is.

#### P5 — The teacher's own name repeats on every card

A student's card shows the teacher's name because that is genuinely useful —
the student may have several teachers. On the **teacher's own** dashboard,
every one of the 18 cards says "Cla Admin", which is the person reading the
page. It is 18 repetitions of the reader's own name.

#### P6 — Empty-state copy is duplicated

"Your work / Nothing is waiting for you." is followed immediately by a panel
saying "You're caught up. New work will appear here." The same message twice,
in two different boxes.

#### P7 — `--muted-foreground` has almost no headroom

`#64748b` on the canvas measures **4.55:1** against AA's 4.5. Every muted
label in the product — the micro-labels, the hints, the card sub-text — sits
one hair above the threshold. On a dim classroom screen this is the first
thing to fail.

### What changed

1. The two-column "Today / Term" grid became **one context strip**; an empty
   day no longer draws a heading, and the term line appears only when there is
   a number in it.
2. The class list became a **list of rows** (`CourseRow`), not a grid of cards.
   `CourseCard` is gone — its only two callers both moved to rows.
3. The accent moved from a side bar to a **leading dot** inside the row.
4. The role badge went — the section heading already says it.
5. A teacher's own name is not repeated on their own rows.
6. The empty state says it **once**: the heading carries the state and the
   panel is dropped when there is nothing to list.
7. `--muted-foreground` darkened one step in both themes: light `slate-500`
   (4.55:1) → `slate-600` (7.24:1); dark `slate-400` → `slate-300`, because
   `slate-400` measured **4.04:1** on the secondary surface, under AA.
8. The "Class code" label was dropped at the small size it is rendered at in a
   row — it repeated once per class.
9. A subtitle that only repeated the class name (`Biology` · `Biology`) was
   dropped; the class now carries its stream instead.
10. The class-code block hides below `sm`, so a phone row is the class, not the
    way into it.
11. The header rail gained a right-edge fade below `md`: it scrolls, and a
    clipped row of icons with no edge treatment reads as the end of the list.

**Measured after:** student dashboard 1,300+ → **857px** tall with zero named
links missing; teacher dashboard 1,876 → **1,426px**; 18 identical 201px cards
became 18 rows at 50px; contrast failures **0** at every size.

---

## Series 2 — School console

### What already held

| Check | Result |
|---|---|
| Header | ✅ one pattern on every tab: micro-label, `h1`, description |
| Tab in the URL | ✅ a tab can be linked to, not only clicked |
| Sidebar on desktop | ✅ sticky column, collapsible, out of the content's width |

### Findings

#### S1 — The console is ten equal icons on a phone

Below `md` the sidebar is a **64px sticky rail of unlabelled icons**. Ten of
them — Teachers, Cohorts, Disputes, Imports, Subjects, Join Codes, Terms,
Promotion, Report Cards, Settings — with no names, taking 16% of a 390px
screen. This is the same defect the dashboard's navigation was fixed for: an
icon alone asks the person to remember what "Promotion" looks like.

#### S2 — A deep link loses its tab

`/admin?tab=disputes` redirected to `/admin?school=…`, dropping `tab`, so the
link landed on Teachers. The redirect kept only the `school` parameter.

#### S3 — Nothing says what needs the admin

The console opens on **Teachers** whatever the state of the school. There is no
signal that a teacher is waiting for approval or that a dispute is open, so an
admin has to visit each of ten panels to find out.

### What changed

1. Below `md` the rail becomes a **horizontal strip of named tabs** pinned
   under the header; the content gets the full width.
2. The redirect **keeps the whole query**, so a deep link lands where it points.
3. The pending-teacher count and the open-dispute count are **badged in the
   rail**, so the two queue-carrying panels say so from anywhere in the console.
4. The strip fades at its right edge and reserves trailing room, so a tab
   clipped by the viewport reads as "more to the right" rather than as a
   truncated label.
5. A deep link to a panel that sits past the right edge scrolls the **strip
   only** to the active tab. The page itself never jumps.

---

## Series 3 — Platform console

### What already held

| Check | Result |
|---|---|
| Header and sidebar | ✅ shared with the school console; one fix served both |
| Health panel | ✅ service-by-service, with a real re-check |

### Findings

#### P8 — Seven count tiles, and "Active 1" beside "Schools 1"

The front page opened on a grid of seven equal numbers. `Active 1` did not say
what was active, and none of the seven suggested anything to do.

#### P9 — The front page repeated its own sidebar

"Quick actions" listed Schools, Imports, Audit, Search, Account merge, Data and
Migration — the seven entries in the rail immediately to its left, with the same
names. This is the "Elsewhere rail" the dashboard already had removed.

#### P10 — The platform console's panel was not in the URL

The school console can be linked to a panel (`?tab=disputes`), but the platform
console kept its panel in component state: `/platform?tab=imports` opened
Overview, and there was no way to send someone to a panel.

### What changed

1. The seven tiles became **one line of inventory**.
2. The quick-action list was **deleted**. The rail is the navigation.
3. "Needs attention" took its place, computed by
   `src/lib/platform/attention.ts` from data the page already loads:
   schools with no active admin (a warning — nobody there can approve a teacher
   or set a term), schools switched off, students in no school or cohort, and
   addresses on more than one account. Each row opens the panel that fixes it.
4. The same counts badge the rail.
5. The panel lives in the URL, like the school console's tabs, so
   `/platform?tab=imports` opens Imports.

A first version of the attention rule called every student "not in a school",
because it counted only staff memberships (`SchoolMember`). Students belong to a
school through cohort membership, so the rule now checks both; the report read
**15** unplaced students and a direct query returned the same 15.

**Verified against the database:** the panel reported "15 student accounts are
in no school or cohort" and a direct query returned exactly 15.

