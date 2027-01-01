import type { Metadata } from "next";
import Link from "next/link";
import {
  countUnrecoveredMatchesCached,
  listSearchFilterOptionsCached,
  searchPublicArtifactsPageCached,
} from "@/lib/db/queries";
import { artifactTypeLabel, paperVariantLabel } from "@/lib/artifact-naming";
import { formatBytes, seriesDisplayLabel } from "@/lib/format";
import { paperPath } from "@/lib/page-links";
import { AutoSubmitSelect } from "@/components/AutoSubmitSelect";

export const metadata: Metadata = {
  title: "Search",
  description: "Search past Solomon Islands national exam papers by keyword, exam level, year, or subject.",
  // We ask search engines not to index this search-results page.
  // Filtered/keyword search results are near-duplicates of each other and
  // of the browse pages' own listings, so indexing them would just add
  // noise, without surfacing anything a search engine couldn't already
  // find through the browse pages or an individual paper's own page.
  // This matches standard advice for site-search results pages in general.
  robots: { index: false, follow: true },
};

// This page reads its filters straight out of the page's own URL (the
// search text, exam level, year, subject, page number). Next.js always
// treats a page like that as needing to render fresh every time — it
// can't use the simple whole-page caching that other public pages use.
// Instead, the caching happens one level down, on the database queries
// themselves: 60 seconds for a search (searchPublicArtifactsPageCached) and
// an hour for the dropdowns' choices (listSearchFilterOptionsCached), both
// in src/lib/db/queries.ts.
export const dynamic = "force-dynamic";

// "searchParams" are the bits of a web address after the `?`, e.g. in
// `/results?q=maths&year=2019`, searchParams would be `{ q: "maths", year:
// "2019" }`. Next.js automatically reads these from the address bar and
// hands them to the page -- nothing here has to parse the URL by hand.
// Each field ending in `?` (like `q?: string`) is "optional": the visitor
// might not have included that particular one in the address, so its
// value might be missing entirely rather than just an empty string.
// `searchParams` itself is wrapped in a `Promise<...>` because Next.js
// makes it available slightly asynchronously -- see the `await` below.
interface ResultsPageProps {
  searchParams: Promise<{
    q?: string;
    series?: string;
    year?: string;
    subject?: string;
    page?: string;
    limit?: string;
  }>;
}

/**
 * Builds a link to the search results page that keeps the current filters
 * (and any custom page size that was explicitly set) while switching to a
 * different page number.
 */
function buildPageHref(
  filters: { q?: string; series?: string; year?: string; subject?: string; limit?: string },
  page: number
): string {
  // `URLSearchParams` is a built-in JavaScript helper for building the
  // "?key=value&key2=value2" part of a web address correctly (handling
  // spaces and special characters the right way), instead of gluing text
  // together by hand.
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.series) params.set("series", filters.series);
  if (filters.year) params.set("year", filters.year);
  if (filters.subject) params.set("subject", filters.subject);
  if (filters.limit) params.set("limit", filters.limit);
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return qs ? `/results?${qs}` : "/results";
}

// `{ searchParams }: ResultsPageProps` destructures Next.js's page-props
// object right in the function's parameter list, pulling out just the one
// field this page needs -- the same destructuring idea as before, just
// written directly in the parameter list instead of on its own line
// inside the function body.
export default async function ResultsPage({ searchParams }: ResultsPageProps) {
  const filters = await searchParams;
  const pageParam = filters.page ? Number(filters.page) : undefined;
  const limitParam = filters.limit ? Number(filters.limit) : undefined;

  // These don't depend on each other (the page's own search results, plus
  // the option lists for the three filter dropdowns), so we fetch them
  // both at once instead of one after another.
  //
  // This combines both destructuring styles at once: the outer square
  // brackets unpack Promise.all's list of two results (array
  // destructuring, as on the homepage), and the curly braces inside
  // additionally unpack each result's fields by name (object
  // destructuring, as in artifact-naming.ts) -- all in one statement.
  const [{ records, total, page, limit, totalPages }, { examSeries, subjects, years }] = await Promise.all([
    searchPublicArtifactsPageCached(filters, { page: pageParam, limit: limitParam }),
    listSearchFilterOptionsCached(),
  ]);

  // `Boolean(x)` converts any value to a plain true/false. Here, the result
  // is true if at least one filter has a real (non-empty) value -- `||`
  // means "or," so this reads as "q is set OR series is set OR ...".
  const hasFilters = Boolean(filters.q || filters.series || filters.year || filters.subject);
  const rangeStart = total === 0 ? 0 : (page - 1) * limit + 1;
  const rangeEnd = Math.min(page * limit, total);

  // Only when nothing at all can be offered: how many "not yet recovered"
  // placeholders match, so the student knows the paper isn't just hidden by
  // their wording. One extra query, and only in this case.
  const unrecovered =
    total === 0
      ? await countUnrecoveredMatchesCached({
          q: filters.q,
          series: filters.series,
          year: filters.year,
          subject: filters.subject,
        })
      : 0;

  return (
    <>
      <h1 className="visually-hidden">Search papers</h1>

      <form
        method="get"
        action="/results"
        aria-label="Search the archive"
        className="search-form search-form--inline"
      >
        <div className="search-form__row field">
          <div style={{ flex: "1 1 auto" }}>
            <label htmlFor="q" className="visually-hidden">
              Search
            </label>
            <input type="search" id="q" name="q" defaultValue={filters.q ?? ""} placeholder="e.g. Year 11 maths 2018" />
          </div>
          <button type="submit">Search</button>
        </div>

        <p id="filter-hint" className="visually-hidden">
          Choosing a filter updates the results. With a keyboard, press Enter to apply it.
        </p>
        <div className="search-form__filters field">
          <div>
            <label htmlFor="series" className="visually-hidden">
              Exam level
            </label>
            <AutoSubmitSelect id="series" name="series" defaultValue={filters.series ?? ""} aria-describedby="filter-hint">
              <option value="">Any exam level</option>
              {examSeries.map((s) => (
                <option key={s.code} value={s.code}>
                  {seriesDisplayLabel(s.code)}
                </option>
              ))}
            </AutoSubmitSelect>
          </div>
          <div>
            <label htmlFor="year" className="visually-hidden">
              Year
            </label>
            <AutoSubmitSelect id="year" name="year" defaultValue={filters.year ?? ""} aria-describedby="filter-hint">
              <option value="">Any year</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </AutoSubmitSelect>
          </div>
          <div>
            <label htmlFor="subject" className="visually-hidden">
              Subject
            </label>
            <AutoSubmitSelect id="subject" name="subject" defaultValue={filters.subject ?? ""} aria-describedby="filter-hint">
              <option value="">Any subject</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.subjectCode ?? s.id}>
                  {s.canonicalName}
                </option>
              ))}
            </AutoSubmitSelect>
          </div>
        </div>
      </form>

      {total > 0 && (
        <p className="lede" style={{ margin: "1rem 0" }}>
          {hasFilters
            ? `Showing ${rangeStart}–${rangeEnd} of ${total} result${total === 1 ? "" : "s"}${filters.q ? ` for "${filters.q}"` : ""}.`
            : `Showing ${rangeStart}–${rangeEnd} of ${total} published papers.`}
        </p>
      )}

      {/* Ternaries (see src/lib/artifact-naming.ts) can be chained: this reads
          as "if total is 0, show this; otherwise, if records is empty, show
          that; otherwise, show the real results below" -- an if/else-if/else
          written as one expression instead of separate statements, which
          JSX requires since you can't write a plain `if` inside {...}. */}
      {total === 0 ? (
        <>
          <p className="empty-state">
            No published papers match those filters yet. Try clearing a filter
            or <Link prefetch={false} href="/browse">browse what&apos;s available</Link>.
          </p>
          {unrecovered > 0 && (
            <p className="hint">
              {unrecovered} matching paper{unrecovered === 1 ? " hasn't" : "s haven't"} been recovered yet —{" "}
              <Link prefetch={false} href="/missing">see what&apos;s missing</Link>.
            </p>
          )}
        </>
      ) : records.length === 0 ? (
        // There ARE matching results overall, but this specific page has
        // none — meaning someone requested a page number past the last
        // real page (e.g. an old bookmarked or hand-typed "?page=" link).
        // That's different from "no matches at all", so it gets its own,
        // more specific message.
        <p className="empty-state">
          That page doesn&apos;t exist.{" "}
          <Link href={buildPageHref(filters, 1)}>Go to the first page</Link>.
        </p>
      ) : (
        <>
          <p className="hint">
            Open PDF opens a paper in your browser. To keep a copy, use your browser&apos;s download or share button.
          </p>
          <div className="data-table table-scroll">
            <table>
              <caption className="visually-hidden">Matching exam papers</caption>
              <thead>
                <tr>
                  <th scope="col">Year</th>
                  <th scope="col">Subject</th>
                  <th scope="col">Type</th>
                  <th scope="col">Exam level</th>
                  <th scope="col">
                    <span className="visually-hidden">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {/* Arrow functions can also have a `{ ... }` "block body" with a
                    real `return` statement, instead of the shorter one-line form
                    used elsewhere in this project (`(s) => <option>...</option>`,
                    with no `{}` or `return` needed) -- useful here because a
                    variable (`href`) needs to be worked out first, before the JSX
                    that uses it. */}
                {records.map((r) => {
                  const href = paperPath(r);
                  const variant = paperVariantLabel(r.paperNumber);
                  const typeLabel = variant
                    ? `${artifactTypeLabel(r.artifactType)} (${variant})`
                    : artifactTypeLabel(r.artifactType);
                  // Every row has a "View" and an "Open PDF": the hidden
                  // text names the paper, so a screen reader's list of
                  // links tells them apart.
                  const paperName = `${r.subject} ${r.year} ${typeLabel}, ${seriesDisplayLabel(r.examSeriesCode)}`;
                  return (
                    <tr key={r.id}>
                      <td data-label="Year">{r.year}</td>
                      <td data-label="Subject">{r.subject}</td>
                      <td data-label="Type">{typeLabel}</td>
                      <td data-label="Exam level">{seriesDisplayLabel(r.examSeriesCode)}</td>
                      <td>
                        <div className="row-actions">
                          {/* No prefetching: a page of results is up to 25 of these. */}
                          <Link href={href} className="table-action" prefetch={false}>
                            View<span className="visually-hidden"> {paperName}</span>
                          </Link>
                          {r.file && (
                            <a href={`/api/files/${r.file.id}`} className="table-action">
                              Open PDF ({formatBytes(r.file.bytes)})
                              <span className="visually-hidden"> {paperName}</span>
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <nav aria-label="Pagination" className="form-actions" style={{ justifyContent: "space-between", alignItems: "center" }}>
              {page > 1 ? (
                <Link href={buildPageHref(filters, page - 1)} className="button secondary">
                  ‹ Previous
                </Link>
              ) : (
                <span />
              )}
              <span className="hint">
                Page {page} of {totalPages}
              </span>
              {page < totalPages ? (
                <Link href={buildPageHref(filters, page + 1)} className="button secondary">
                  Next ›
                </Link>
              ) : (
                <span />
              )}
            </nav>
          )}
        </>
      )}
    </>
  );
}
