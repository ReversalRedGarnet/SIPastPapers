import type { CoverageCell } from "@/lib/db/queries";
import { artifactTypeLabel } from "@/lib/artifact-naming";
import type { ArtifactType } from "@/types/domain";

export interface MissingPaperRow {
  examSeriesCode: string;
  examSeriesName: string;
  year: number;
  subjectSlug: string;
  subjectName: string;
  // Human-readable type labels (e.g. ["Question paper", "Marking scheme"]),
  // already filtered to only the types genuinely relevant to this series --
  // see the big comment below. Used for the mailto subject line, where the
  // full words read better than an abbreviation.
  missingTypes: string[];
  // The same missing types, but as raw ArtifactType values, same order as
  // missingTypes -- lets a caller render its own compact form (e.g. a
  // short badge) instead of always spelling the type out in full.
  missingArtifactTypes: ArtifactType[];
}

// The only types the public list may name. Practical/CAT papers and drawing
// sheets (both stored as "practical_paper") are extras that we can't expect
// every year, so a year without one isn't evidence that a paper is missing.
// This says what IS allowed rather than what isn't, so any type added later
// stays off the list until someone chooses to put it here.
//
// A `Set` is a collection built for quick "is this in it?" checks, and
// `ReadonlySet` means nothing can add to or remove from it later.
const LISTABLE_TYPES: ReadonlySet<ArtifactType> = new Set<ArtifactType>([
  "question_paper",
  "marking_scheme",
  "listening_comprehension",
]);

/**
 * Turns the coverage matrix into a public "help us find these" list.
 *
 * getCoverageMatrix()'s `byType` breakdown lists every artifact type a
 * SUBJECT has ever tracked, ANYWHERE across every series (see its own doc
 * comment) -- that's the right scope for the internal `coverage` report,
 * but wrong for a public list. Taken at face value it would claim, say,
 * "SIF3/SIJSC Accounting" is missing a question paper and a marking
 * scheme, when SIF3/SIJSC (Year 9) has never actually offered Accounting
 * at all -- that type only exists there because Accounting happens to be
 * a real SISC Level 2 subject. The same leak happens one level narrower
 * too: English's `listening_comprehension` type is only ever tracked for
 * SIF3/SIJSC, but without this filter it would also show up as "missing"
 * for SISC Level 1/2's English, which has never had that type at all.
 *
 * This function re-derives relevance itself, using only the cells
 * `getCoverageMatrix()` already returned (no extra database query). A
 * missing type is listed only if it passes all three of these rules:
 *
 *   1. The subject is expected at that exam level: we have at least one
 *      published question paper for it there, in any year. A marking
 *      scheme alone isn't enough. SISC Level 1 has one stray Design
 *      Technology marking scheme, but that level does Industrial Arts
 *      (Design Technology is Level 2), and that one file used to put
 *      Design Technology on the list for every other year.
 *   2. The type is one we ask for at all -- see LISTABLE_TYPES above.
 *   3. The type is real for that level and subject: that exact series has
 *      tracked it as non-missing somewhere, in any year. This is one level
 *      narrower than `byType` -- per (series, subject, type) triple
 *      instead of just per subject.
 *
 * The cost of rule 1: if we have no published question paper at all for a
 * subject a level really does offer, its gaps stay hidden here until the
 * first one is published. The command-line `coverage` report doesn't use
 * this function, so it still shows them.
 */
export function deriveMissingPaperRows(cells: CoverageCell[]): MissingPaperRow[] {
  // Both sets need a full pass over every cell before any row is built,
  // because the year that proves a subject or type is real can come after
  // the year with the gap.
  const expectedSubject = new Set<string>();
  const relevantType = new Set<string>();
  for (const cell of cells) {
    for (const entry of cell.byType) {
      if (entry.type === "question_paper" && entry.status === "published") {
        expectedSubject.add(`${cell.examSeriesCode}:${cell.subjectSlug}`);
      }
      if (entry.status !== "missing") {
        relevantType.add(`${cell.examSeriesCode}:${cell.subjectSlug}:${entry.type}`);
      }
    }
  }

  const rows: MissingPaperRow[] = [];
  for (const cell of cells) {
    if (!expectedSubject.has(`${cell.examSeriesCode}:${cell.subjectSlug}`)) continue;
    const missing = cell.byType.filter(
      (entry) =>
        LISTABLE_TYPES.has(entry.type) &&
        (entry.status === "missing" || entry.status === "not_yet_recovered") &&
        relevantType.has(`${cell.examSeriesCode}:${cell.subjectSlug}:${entry.type}`)
    );
    if (missing.length === 0) continue;
    rows.push({
      examSeriesCode: cell.examSeriesCode,
      examSeriesName: cell.examSeriesName,
      year: cell.year,
      subjectSlug: cell.subjectSlug,
      subjectName: cell.subjectName,
      missingTypes: missing.map((entry) => artifactTypeLabel(entry.type)),
      missingArtifactTypes: missing.map((entry) => entry.type),
    });
  }

  rows.sort((a, b) => {
    if (a.examSeriesCode !== b.examSeriesCode) return a.examSeriesCode.localeCompare(b.examSeriesCode);
    if (a.year !== b.year) return a.year - b.year;
    return a.subjectName.localeCompare(b.subjectName);
  });
  return rows;
}
