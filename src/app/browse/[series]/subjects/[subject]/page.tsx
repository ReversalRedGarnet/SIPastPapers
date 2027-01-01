import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getExamContentAvailability, listExamSeries, listSubjectArtifacts, type SubjectPaper } from "@/lib/db/queries";
import { BrowseSidebar } from "@/components/BrowseSidebar";
import { Badge } from "@/components/Badge";
import { artifactVariantListLabel } from "@/lib/artifact-naming";
import { formatBytes, seriesDisplayLabel, statusLabel, statusTone } from "@/lib/format";
import { paperPath, subjectAllYearsPath } from "@/lib/page-links";
import { groupPapersByYear } from "@/lib/subject-years";

// Every year's papers for one exam level and subject, on one page. The
// folder is named plain "subjects" (no square brackets), so it only ever
// matches that exact word -- Next.js prefers it over the neighbouring
// [year] folder, which takes anything else in that position.
interface SubjectAllYearsPageProps {
  params: Promise<{ series: string; subject: string }>;
}

export async function generateMetadata({ params }: SubjectAllYearsPageProps): Promise<Metadata> {
  const { series, subject: subjectSlug } = await params;
  // Same query as the page itself (React's cache() shares the result).
  const papers = await listSubjectArtifacts(series, subjectSlug);
  if (papers.length === 0) return { title: "Not found" };
  const name = `${seriesDisplayLabel(series)} ${papers[0].subject}`;
  const title = `${name} past papers`;
  const description = `Every ${name} past exam paper and marking scheme in the Solomon Islands national exam archive, by year.`;
  const path = subjectAllYearsPath(series, subjectSlug);
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title, description, type: "website", url: path },
    // Only "not yet recovered" placeholders: a thin page, kept out of search
    // results (and out of the sitemap), links still followed.
    ...(!papers.some((p) => p.openable) && { robots: { index: false, follow: true } }),
  };
}

// The same caching as the paper pages: built on the first visit, then
// refreshed at most once an hour (see
// src/app/exams/[series]/[year]/[subject]/[artifact]/page.tsx).
export const revalidate = 3600;

// Empty, so no page is built ahead of time -- but it has to exist for
// Next.js to cache pages for addresses it only finds out about while
// running. Made-up addresses never get this far: src/proxy.ts answers them
// with a 404 first.
export async function generateStaticParams() {
  return [];
}

/** One paper's link: its name, then its file size, or its badge when there's no file. */
function PaperLink({ paper }: { paper: SubjectPaper }) {
  return (
    <Link prefetch={false} href={paperPath(paper)} className="list-row">
      <span className="list-row__label">
        {artifactVariantListLabel(paper.artifactType, paper.paperNumber)}
        {/* So a screen reader's list of links tells the years apart. */}
        <span className="visually-hidden"> {paper.year}</span>
      </span>
      {paper.file ? (
        <span className="list-row__meta">{formatBytes(paper.file.bytes)}</span>
      ) : (
        <Badge tone={statusTone(paper.status)}>{statusLabel(paper.status)}</Badge>
      )}
      <span className="list-row__chevron" aria-hidden="true">
        ›
      </span>
    </Link>
  );
}

export default async function SubjectAllYearsPage({ params }: SubjectAllYearsPageProps) {
  const { series: seriesCode, subject: subjectSlug } = await params;
  // These don't depend on each other, so we fetch them all at once. The
  // last two are only for the sidebar.
  const [papers, examSeries, availability] = await Promise.all([
    listSubjectArtifacts(seriesCode, subjectSlug),
    listExamSeries(),
    getExamContentAvailability(),
  ]);
  // Nothing public for this level and subject -- which also covers a level
  // or subject that doesn't exist.
  if (papers.length === 0) notFound();

  return (
    <div className="browse-layout">
      <BrowseSidebar examSeries={examSeries} activeSeriesCode={seriesCode} availability={availability} />

      <div className="browse-content">
        <nav aria-label="Breadcrumb" className="breadcrumb">
          <Link prefetch={false} href="/browse">Browse</Link> ›{" "}
          <Link prefetch={false} href={`/browse/${seriesCode}`}>{seriesDisplayLabel(seriesCode)}</Link> › {papers[0].subject}
        </nav>

        <h1>
          {seriesDisplayLabel(seriesCode)} {papers[0].subject}
        </h1>

        {groupPapersByYear(papers).map(({ year, rows }) => (
          <section key={year}>
            <h2>{year}</h2>
            <ul className="list-rows">
              {rows.map(({ paper, markingScheme }) => (
                <li key={paper.id} className={markingScheme && "paper-pair"}>
                  <PaperLink paper={paper} />
                  {markingScheme && <PaperLink paper={markingScheme} />}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
