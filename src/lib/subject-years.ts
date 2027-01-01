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

/** One line on the page: a paper, and its marking scheme when one is matched to it. */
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
// ones left to list on a line of their own are those with no match.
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
 * ("1", "cat", "woodmetal", or none at all on both). If two papers (or two
 * schemes) share a number, none of them is matched.
 *
 * There is one fallback, for a scheme that no paper matches exactly: when
 * the year has exactly one question paper and exactly one marking scheme,
 * and the scheme has no number or stream, they go together (e.g. "Paper 1"
 * and a plain "Marking scheme"). "Not yet recovered" placeholders count as
 * papers here, so a known second paper rules the fallback out.
 *
 * Any other scheme gets a line of its own under its year.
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

  // The fallback described above. `[onlyPaper]` takes the first item out of
  // the list, which is the only one once the lengths have been checked.
  const questionPapers = papers.filter((p) => p.artifactType === "question_paper");
  const [onlyPaper] = questionPapers;
  const [onlyScheme] = schemes;
  if (
    questionPapers.length === 1 &&
    schemes.length === 1 &&
    onlyScheme.paperNumber === null &&
    !examPapers.some((p) => p.paperNumber === null) // no exact match, or a tie for one
  ) {
    schemeFor.set(onlyPaper, onlyScheme);
  }

  const matched = new Set(schemeFor.values());
  return papers
    .filter((p) => !matched.has(p))
    .sort((a, b) => TYPE_ORDER.indexOf(a.artifactType) - TYPE_ORDER.indexOf(b.artifactType))
    .map((paper) => ({ paper, markingScheme: schemeFor.get(paper) }));
}
