/**
 * Tests deriveMissingPaperRows: the filter that turns the coverage matrix
 * into the public /missing page's list. This is a plain function over
 * plain data (no database involved), so the input here is a small,
 * hand-built CoverageCell[] fixture rather than anything read from the
 * real archive -- see missing-papers.ts's own comment for why the
 * relevance filtering exists at all.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { deriveMissingPaperRows } from "./missing-papers";
import type { CoverageCell } from "./db/queries";

function cell(partial: Partial<CoverageCell> & Pick<CoverageCell, "examSeriesCode" | "year" | "subjectSlug" | "byType">): CoverageCell {
  return {
    examSeriesName: partial.examSeriesCode,
    subjectName: partial.subjectSlug,
    status: "missing",
    ...partial,
  };
}

test("a not_yet_recovered cell shows up in the derived rows", () => {
  const cells: CoverageCell[] = [
    // Establishes that sisc-l1 genuinely offers home-economics (a published
    // question paper) and tracks marking_scheme for it, so the gap year
    // below counts as relevant.
    cell({
      examSeriesCode: "sisc-l1",
      year: 2020,
      subjectSlug: "home-economics",
      byType: [
        { type: "question_paper", status: "published" },
        { type: "marking_scheme", status: "published" },
      ],
    }),
    cell({
      examSeriesCode: "sisc-l1",
      year: 2021,
      subjectSlug: "home-economics",
      byType: [{ type: "marking_scheme", status: "not_yet_recovered" }],
    }),
  ];

  const rows = deriveMissingPaperRows(cells);
  const row = rows.find((r) => r.examSeriesCode === "sisc-l1" && r.year === 2021 && r.subjectSlug === "home-economics");
  assert.ok(row, "the not_yet_recovered 2021 cell should appear in the derived rows");
  assert.deepEqual(row!.missingTypes, ["Marking scheme"]);

  // The 2020 cell is fully published -- it must not appear at all.
  assert.ok(!rows.some((r) => r.year === 2020), "a fully-published cell should not be listed as missing");
});

test("a genuinely missing type (never ingested for that series/subject at all) still shows up", () => {
  const cells: CoverageCell[] = [
    cell({
      examSeriesCode: "sisc-l2-sinf6",
      year: 2016,
      subjectSlug: "chemistry",
      byType: [{ type: "question_paper", status: "published" }],
    }),
    cell({
      examSeriesCode: "sisc-l2-sinf6",
      year: 2015,
      subjectSlug: "chemistry",
      byType: [{ type: "question_paper", status: "missing" }],
    }),
  ];

  const rows = deriveMissingPaperRows(cells);
  const row = rows.find((r) => r.year === 2015 && r.subjectSlug === "chemistry");
  assert.ok(row, "a genuinely missing type should still be listed, not just not_yet_recovered ones");
  assert.deepEqual(row!.missingTypes, ["Question paper"]);
});

test("a subject never offered by a series is excluded, even though byType lists it as missing", () => {
  const cells: CoverageCell[] = [
    // Accounting is a real subject for sisc-l2-sinf6...
    cell({
      examSeriesCode: "sisc-l2-sinf6",
      year: 2020,
      subjectSlug: "accounting",
      byType: [{ type: "question_paper", status: "published" }],
    }),
    // ...but sif3-sijsc has never tracked it at all -- every cell for it
    // is 'missing' with nothing ever published/not_yet_recovered anywhere.
    // getCoverageMatrix() would still list "question_paper" here (since
    // typesBySubject is computed per-subject across ALL series), but it
    // isn't a real gap: the exam just never offered this subject.
    cell({
      examSeriesCode: "sif3-sijsc",
      year: 2020,
      subjectSlug: "accounting",
      byType: [{ type: "question_paper", status: "missing" }],
    }),
  ];

  const rows = deriveMissingPaperRows(cells);
  assert.ok(
    !rows.some((r) => r.examSeriesCode === "sif3-sijsc" && r.subjectSlug === "accounting"),
    "a subject the series has never once tracked should not be listed as a gap"
  );
  assert.ok(
    rows.some((r) => r.examSeriesCode === "sisc-l2-sinf6" && r.subjectSlug === "accounting" && r.year === 2020) === false,
    "the sisc-l2-sinf6 cell used here is fully published, so it shouldn't appear either"
  );
});

test("a type never offered by a series is excluded even when the subject itself is real for that series", () => {
  const cells: CoverageCell[] = [
    // English question papers are real for sisc-l1...
    cell({
      examSeriesCode: "sisc-l1",
      year: 2020,
      subjectSlug: "english",
      byType: [
        { type: "question_paper", status: "published" },
        // ...but listening_comprehension is only ever tracked for
        // sif3-sijsc -- never published, pending, or not_yet_recovered
        // for sisc-l1, anywhere. byType still lists it (since it's
        // computed per subject globally), so without the extra
        // per-type check this would wrongly show up as a gap.
        { type: "listening_comprehension", status: "missing" },
      ],
    }),
    cell({
      examSeriesCode: "sif3-sijsc",
      year: 2020,
      subjectSlug: "english",
      byType: [{ type: "listening_comprehension", status: "published" }],
    }),
  ];

  const rows = deriveMissingPaperRows(cells);
  const sisc1Row = rows.find((r) => r.examSeriesCode === "sisc-l1" && r.subjectSlug === "english");
  assert.ok(!sisc1Row, "listening_comprehension isn't a real sisc-l1 gap, so the whole cell has nothing genuinely missing");
});

test("a series/year with literally zero artifacts ever ingested still appears, not just years with partial data", () => {
  const cells: CoverageCell[] = [
    // Establishes mathematics as a real sif3-sijsc subject (a year where
    // it's genuinely published), same as the relevance-check tests above.
    cell({
      examSeriesCode: "sif3-sijsc",
      year: 2016,
      subjectSlug: "mathematics",
      byType: [{ type: "question_paper", status: "published" }],
    }),
    // A synthetic cell for a year with zero exam_instances row at all --
    // this is what getCoverageMatrix() now produces for a (series, year)
    // combo that's never had anything ingested (e.g. sif3-sijsc 2015/2025
    // before this fix, they didn't appear in the matrix at all, not even
    // as "missing"). Every type reads "missing" here, the same shape
    // getCoverageMatrix() synthesizes for a virtual instance.
    cell({
      examSeriesCode: "sif3-sijsc",
      year: 2015,
      subjectSlug: "mathematics",
      byType: [{ type: "question_paper", status: "missing" }],
    }),
  ];

  const rows = deriveMissingPaperRows(cells);
  const row = rows.find((r) => r.examSeriesCode === "sif3-sijsc" && r.year === 2015 && r.subjectSlug === "mathematics");
  assert.ok(row, "a year with zero real data should still appear as a gap, not be silently absent");
  assert.deepEqual(row!.missingTypes, ["Question paper"]);
});

test("returns an empty list when there are no gaps at all", () => {
  const cells: CoverageCell[] = [
    cell({
      examSeriesCode: "sisc-l1",
      year: 2020,
      subjectSlug: "mathematics",
      byType: [{ type: "question_paper", status: "published" }],
    }),
  ];
  assert.deepEqual(deriveMissingPaperRows(cells), []);
});

test("a subject with only a marking scheme at a level gives no rows", () => {
  const cells: CoverageCell[] = [
    // The real case: one stray Design Technology marking scheme at SISC
    // Level 1, which does Industrial Arts instead.
    cell({
      examSeriesCode: "sisc-l1",
      year: 2017,
      subjectSlug: "design-technology",
      byType: [
        { type: "question_paper", status: "missing" },
        { type: "marking_scheme", status: "published" },
      ],
    }),
    cell({
      examSeriesCode: "sisc-l1",
      year: 2018,
      subjectSlug: "design-technology",
      byType: [
        { type: "question_paper", status: "missing" },
        { type: "marking_scheme", status: "missing" },
      ],
    }),
    // Level 2 really does offer it. Its question paper must only make the
    // subject expected at Level 2, not at Level 1 as well.
    cell({
      examSeriesCode: "sisc-l2-sinf6",
      year: 2018,
      subjectSlug: "design-technology",
      byType: [
        { type: "question_paper", status: "published" },
        { type: "marking_scheme", status: "published" },
      ],
    }),
  ];
  assert.deepEqual(deriveMissingPaperRows(cells), []);
});

test("a question paper that isn't published doesn't make a subject expected", () => {
  for (const status of ["not_yet_recovered", "verified_pending_rights"] as const) {
    const cells: CoverageCell[] = [
      cell({
        examSeriesCode: "sisc-l1",
        year: 2017,
        subjectSlug: "design-technology",
        byType: [{ type: "question_paper", status }],
      }),
      cell({
        examSeriesCode: "sisc-l1",
        year: 2018,
        subjectSlug: "design-technology",
        byType: [{ type: "question_paper", status: "missing" }],
      }),
    ];
    assert.deepEqual(deriveMissingPaperRows(cells), [], status);
  }
});

test("a missing practical/CAT paper gives no row (drawing sheets are the same type)", () => {
  const cells: CoverageCell[] = [
    // The practical paper is published here, so the per-level type check
    // alone would let it through -- it's the list of allowed types that
    // stops it. "other" stands in for any type not on that list.
    cell({
      examSeriesCode: "sisc-l1",
      year: 2017,
      subjectSlug: "industrial-arts",
      byType: [
        { type: "question_paper", status: "published" },
        { type: "practical_paper", status: "published" },
        { type: "other", status: "published" },
      ],
    }),
    cell({
      examSeriesCode: "sisc-l1",
      year: 2018,
      subjectSlug: "industrial-arts",
      byType: [
        { type: "question_paper", status: "published" },
        { type: "practical_paper", status: "missing" },
        { type: "other", status: "not_yet_recovered" },
      ],
    }),
  ];
  assert.deepEqual(deriveMissingPaperRows(cells), []);
});

test("a real missing question paper, marking scheme and listening paper all show, without the practical paper", () => {
  const cells: CoverageCell[] = [
    // The gap year comes first, so this also checks that the order of the
    // cells doesn't matter.
    cell({
      examSeriesCode: "sif3-sijsc",
      year: 2015,
      subjectSlug: "english",
      byType: [
        { type: "question_paper", status: "missing" },
        { type: "marking_scheme", status: "missing" },
        { type: "listening_comprehension", status: "missing" },
        { type: "practical_paper", status: "missing" },
      ],
    }),
    cell({
      examSeriesCode: "sif3-sijsc",
      year: 2016,
      subjectSlug: "english",
      byType: [
        { type: "question_paper", status: "published" },
        { type: "marking_scheme", status: "published" },
        { type: "listening_comprehension", status: "published" },
        { type: "practical_paper", status: "published" },
      ],
    }),
  ];

  const rows = deriveMissingPaperRows(cells);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].year, 2015);
  assert.deepEqual(rows[0].missingArtifactTypes, ["question_paper", "marking_scheme", "listening_comprehension"]);
});
