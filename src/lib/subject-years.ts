import type { ArtifactType, PublicExamRecord } from "@/types/domain";

/**
 * Arranges one subject's papers for its all-years page
 * (src/app/browse/[series]/subjects/[subject]/page.tsx): grouped by year,
 * with each marking scheme beside the paper it belongs to.
 *
 * Pure -- no database -- so the matching can be tested on its own.
 */

/** The only fields the matching looks at. */
type MatchablePaper = Pick<PublicExamRecord, "year" | "artifactType" | "paperNumber">;

/** One line on the page: a paper, and its marking scheme when there's an exact match. */
export interface PaperRow<T> {
  paper: T;
  markingScheme?: T;
}

export interface SubjectYear<T> {
  year: number;
  rows: PaperRow<T>[];
}

// The types a student sits, so the ones a marking scheme can be for.
const EXAM_PAPER_TYPES: readonly ArtifactType[] = ["question_paper", "practical_paper"];

// The order of the lines within a year. Marking schemes come last: the only
// ones left to list on a line of their own are those with no exact match.
const TYPE_ORDER: readonly ArtifactType[] = [
  "question_paper",
  "practical_paper",
  "listening_comprehension",
  "examiner_report",
  "other",
  "marking_scheme",
];

/**
 * Groups papers by year, newest year first.
 *
 * A marking scheme goes beside a question or practical paper only when both
 * are from the same year and have exactly the same paper number or stream
 * ("1", "cat", "woodmetal", or none at all on both). Nothing is ever
 * guessed: a scheme with no number is not matched to "Paper 1", even when
 * that's the only paper that year, and if two papers (or two schemes) share
 * a number, none of them is matched. A scheme without a match gets a line
 * of its own under its year.
 *
 * Within a year, papers of the same type keep the order they came in.
 */
// `<T extends MatchablePaper>` makes this a "generic" function: it accepts
// any kind of item that has at least the fields above, and hands back the
// very same kind. The page passes full records; the tests pass tiny ones.
export function groupPapersByYear<T extends MatchablePaper>(papers: readonly T[]): SubjectYear<T>[] {
  const years = Array.from(new Set(papers.map((p) => p.year))).sort((a, b) => b - a);
  return years.map((year) => ({ year, rows: rowsForYear(papers.filter((p) => p.year === year)) }));
}

function rowsForYear<T extends MatchablePaper>(papers: T[]): PaperRow<T>[] {
  const examPapers = papers.filter((p) => EXAM_PAPER_TYPES.includes(p.artifactType));
  const schemes = papers.filter((p) => p.artifactType === "marking_scheme");

  // A `Map` is a lookup table whose keys can be anything, here the papers
  // themselves: from each matched paper to its marking scheme.
  const schemeFor = new Map<T, T>();
  for (const scheme of schemes) {
    const sameNumber = (p: T) => p.paperNumber === scheme.paperNumber;
    const candidates = examPapers.filter(sameNumber);
    if (candidates.length === 1 && schemes.filter(sameNumber).length === 1) {
      schemeFor.set(candidates[0], scheme);
    }
  }

  const matched = new Set(schemeFor.values());
  return papers
    .filter((p) => !matched.has(p))
    .sort((a, b) => TYPE_ORDER.indexOf(a.artifactType) - TYPE_ORDER.indexOf(b.artifactType))
    .map((paper) => ({ paper, markingScheme: schemeFor.get(paper) }));
}
