/** Which marking scheme goes beside which paper on a subject's all-years page -- pure, no database. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { groupPapersByYear, openableCounterpart } from "./subject-years";
import type { ArtifactType } from "@/types/domain";

const paper = (year: number, artifactType: ArtifactType, paperNumber: string | null = null) => ({
  year,
  artifactType,
  paperNumber,
});

/** Each year's lines as short text, e.g. "question_paper:1 + marking_scheme:1". */
function lines(papers: ReturnType<typeof paper>[]): Record<string, string[]> {
  const name = (p: ReturnType<typeof paper>) => `${p.artifactType}:${p.paperNumber ?? "none"}`;
  return Object.fromEntries(
    groupPapersByYear(papers).map(({ year, rows }) => [
      year,
      rows.map((r) => (r.markingScheme ? `${name(r.paper)} + ${name(r.markingScheme)}` : name(r.paper))),
    ])
  );
}

test("years are listed newest first, whatever order the papers come in", () => {
  const years = groupPapersByYear([
    paper(2019, "question_paper"),
    paper(2024, "question_paper"),
    paper(2016, "question_paper"),
    paper(2024, "marking_scheme"),
  ]).map((g) => g.year);
  assert.deepEqual(years, [2024, 2019, 2016]);
  assert.deepEqual(groupPapersByYear([]), []);
});

test("a marking scheme goes beside the paper with the same year and number", () => {
  assert.deepEqual(
    lines([
      paper(2019, "marking_scheme", "1"),
      paper(2019, "marking_scheme", "2"),
      paper(2019, "question_paper", "1"),
      paper(2019, "question_paper", "2"),
      paper(2020, "marking_scheme"),
      paper(2020, "question_paper"),
    ]),
    {
      2019: ["question_paper:1 + marking_scheme:1", "question_paper:2 + marking_scheme:2"],
      2020: ["question_paper:none + marking_scheme:none"],
    }
  );
});

test("a marking scheme is never matched to another year's paper", () => {
  assert.deepEqual(lines([paper(2019, "question_paper", "1"), paper(2020, "marking_scheme", "1")]), {
    2019: ["question_paper:1"],
    2020: ["marking_scheme:1"],
  });
});

test("streams: Design Technology's two papers each get their own scheme", () => {
  assert.deepEqual(
    lines([
      paper(2025, "marking_scheme", "foodclothing"),
      paper(2025, "marking_scheme", "woodmetal"),
      paper(2025, "question_paper", "foodclothing"),
      paper(2025, "question_paper", "woodmetal"),
    ]),
    {
      2025: [
        "question_paper:foodclothing + marking_scheme:foodclothing",
        "question_paper:woodmetal + marking_scheme:woodmetal",
      ],
    }
  );
});

test("streams: the CAT scheme goes with the CAT paper, and the plain scheme with the plain paper", () => {
  // Industrial Arts 2017, plus the drawing sheet of 2020.
  assert.deepEqual(
    lines([
      paper(2017, "marking_scheme"),
      paper(2017, "marking_scheme", "cat"),
      paper(2017, "practical_paper", "cat"),
      paper(2017, "practical_paper", "drawingsheet"),
      paper(2017, "question_paper"),
    ]),
    {
      2017: [
        "question_paper:none + marking_scheme:none",
        "practical_paper:cat + marking_scheme:cat",
        "practical_paper:drawingsheet",
      ],
    }
  );
});

test("a CAT scheme with no CAT paper is listed by itself, not beside the question paper", () => {
  // Industrial Arts 2025.
  assert.deepEqual(
    lines([paper(2025, "marking_scheme"), paper(2025, "marking_scheme", "cat"), paper(2025, "question_paper")]),
    { 2025: ["question_paper:none + marking_scheme:none", "marking_scheme:cat"] }
  );
});

test("fallback: a year's only question paper and only scheme go together when the scheme has no number", () => {
  assert.deepEqual(lines([paper(2023, "marking_scheme"), paper(2023, "question_paper", "1")]), {
    2023: ["question_paper:1 + marking_scheme:none"],
  });
  // Other types, and other years' papers, make no difference.
  assert.deepEqual(
    lines([
      paper(2023, "listening_comprehension", "1"),
      paper(2023, "marking_scheme"),
      paper(2023, "question_paper", "1"),
      paper(2022, "question_paper", "2"),
    ]),
    { 2023: ["question_paper:1 + marking_scheme:none", "listening_comprehension:1"], 2022: ["question_paper:2"] }
  );
});

test("no fallback with two question papers: the scheme may be for either, or both", () => {
  assert.deepEqual(
    lines([paper(2023, "marking_scheme"), paper(2023, "question_paper", "1"), paper(2023, "question_paper", "2")]),
    { 2023: ["question_paper:1", "question_paper:2", "marking_scheme:none"] }
  );
});

test("no fallback for a scheme with a different number or stream", () => {
  assert.deepEqual(
    lines([
      paper(2023, "marking_scheme", "2"),
      paper(2023, "question_paper", "1"),
      paper(2022, "marking_scheme", "1"),
      paper(2022, "question_paper"),
      paper(2021, "marking_scheme", "cat"),
      paper(2021, "question_paper", "1"),
      paper(2020, "marking_scheme", "woodmetal"),
      paper(2020, "question_paper", "foodclothing"),
    ]),
    {
      2023: ["question_paper:1", "marking_scheme:2"],
      2022: ["question_paper:none", "marking_scheme:1"],
      2021: ["question_paper:1", "marking_scheme:cat"],
      2020: ["question_paper:foodclothing", "marking_scheme:woodmetal"],
    }
  );
});

test("no fallback with two schemes, or with only a practical paper", () => {
  assert.deepEqual(
    lines([
      paper(2023, "marking_scheme"),
      paper(2023, "marking_scheme", "cat"),
      paper(2023, "question_paper", "1"),
      paper(2022, "marking_scheme"),
      paper(2022, "practical_paper", "cat"),
    ]),
    {
      2023: ["question_paper:1", "marking_scheme:none", "marking_scheme:cat"],
      2022: ["practical_paper:cat", "marking_scheme:none"],
    }
  );
});

test("an exact match wins over the fallback: an unnumbered practical paper keeps its own scheme", () => {
  assert.deepEqual(
    lines([paper(2023, "marking_scheme"), paper(2023, "practical_paper"), paper(2023, "question_paper", "1")]),
    { 2023: ["question_paper:1", "practical_paper:none + marking_scheme:none"] }
  );
});

test("when two papers or two schemes share a number, none is matched", () => {
  assert.deepEqual(
    lines([paper(2021, "marking_scheme"), paper(2021, "practical_paper"), paper(2021, "question_paper")]),
    { 2021: ["question_paper:none", "practical_paper:none", "marking_scheme:none"] }
  );
  assert.deepEqual(
    lines([paper(2021, "marking_scheme"), paper(2021, "marking_scheme"), paper(2021, "question_paper")]),
    { 2021: ["question_paper:none", "marking_scheme:none", "marking_scheme:none"] }
  );
});

test("other types, such as listening, get lines of their own and never take a scheme", () => {
  assert.deepEqual(
    lines([
      paper(2023, "examiner_report"),
      paper(2023, "listening_comprehension", "1"),
      paper(2023, "marking_scheme", "1"),
      paper(2023, "other"),
      paper(2023, "question_paper", "2"),
    ]),
    {
      2023: [
        "question_paper:2",
        "listening_comprehension:1",
        "examiner_report:none",
        "other:none",
        "marking_scheme:1",
      ],
    }
  );
});

// --- The extra button on a paper's own page (openableCounterpart) ---

/** A paper as listSubjectArtifacts gives it: an id, and whether it can be opened. */
const listed = (id: string, p: ReturnType<typeof paper>, openable = true) => ({ id, ...p, openable });

/** The id of the paper each page's extra button opens; undefined means no button. */
const buttons = (papers: ReturnType<typeof listed>[]) =>
  Object.fromEntries(papers.map((p) => [p.id, openableCounterpart(papers, p.id)?.id]));

test("button: a paper's page opens its matching scheme, and the scheme's page opens the paper", () => {
  assert.deepEqual(
    buttons([
      listed("scheme 1", paper(2019, "marking_scheme", "1")),
      listed("scheme 2", paper(2019, "marking_scheme", "2")),
      listed("paper 1", paper(2019, "question_paper", "1")),
      listed("paper 2", paper(2019, "question_paper", "2")),
      // The fallback: a year's only paper and only, unnumbered, scheme.
      listed("2020 scheme", paper(2020, "marking_scheme")),
      listed("2020 paper", paper(2020, "question_paper", "1")),
    ]),
    {
      "paper 1": "scheme 1",
      "scheme 1": "paper 1",
      "paper 2": "scheme 2",
      "scheme 2": "paper 2",
      "2020 paper": "2020 scheme",
      "2020 scheme": "2020 paper",
    }
  );
});

test("button: none when nothing matches, or when the paper isn't in the list", () => {
  const papers = [
    listed("paper", paper(2019, "question_paper", "1")),
    listed("other number", paper(2019, "marking_scheme", "2")),
    listed("other year", paper(2020, "marking_scheme", "1")),
    listed("listening", paper(2019, "listening_comprehension", "1")),
  ];
  assert.deepEqual(buttons(papers), {
    paper: undefined,
    "other number": undefined,
    "other year": undefined,
    listening: undefined,
  });
  assert.equal(openableCounterpart(papers, "not in the list"), undefined);
});

test('button: none for a "not yet recovered" scheme or paper, on the other one\'s page', () => {
  assert.equal(
    buttons([
      listed("paper", paper(2018, "question_paper", "1")),
      listed("scheme", paper(2018, "marking_scheme"), false),
    ]).paper,
    undefined
  );
  assert.equal(
    buttons([
      listed("paper", paper(2018, "question_paper", "1"), false),
      listed("scheme", paper(2018, "marking_scheme")),
    ]).scheme,
    undefined
  );
});

test("button: a placeholder still counts in the matching, so a known second paper leaves the scheme with no button", () => {
  assert.deepEqual(
    buttons([
      listed("scheme", paper(2023, "marking_scheme")),
      listed("paper 1", paper(2023, "question_paper", "1")),
      listed("paper 2", paper(2023, "question_paper", "2"), false),
    ]),
    { scheme: undefined, "paper 1": undefined, "paper 2": undefined }
  );
});

test("button: CAT and practical papers only ever open their own scheme", () => {
  // Industrial Arts 2017, plus the drawing sheet of 2020.
  assert.deepEqual(
    buttons([
      listed("scheme", paper(2017, "marking_scheme")),
      listed("CAT scheme", paper(2017, "marking_scheme", "cat")),
      listed("CAT paper", paper(2017, "practical_paper", "cat")),
      listed("drawing sheet", paper(2017, "practical_paper", "drawingsheet")),
      listed("paper", paper(2017, "question_paper")),
    ]),
    { scheme: "paper", "CAT scheme": "CAT paper", "CAT paper": "CAT scheme", "drawing sheet": undefined, paper: "scheme" }
  );
  // A CAT paper whose own scheme is missing doesn't borrow the plain one.
  assert.deepEqual(
    buttons([
      listed("scheme", paper(2024, "marking_scheme")),
      listed("CAT paper", paper(2024, "practical_paper", "cat")),
      listed("paper", paper(2024, "question_paper")),
    ]),
    { scheme: "paper", "CAT paper": undefined, paper: "scheme" }
  );
});
