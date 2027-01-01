import type { MetadataRoute } from "next";
import { listExamSeries, searchPublicArtifacts } from "@/lib/db/queries";
import { listBrowseYears } from "@/lib/browse-years";
import { buildSitemapEntries } from "@/lib/sitemap-entries";

// The list of pages only changes when new papers get published through
// the command-line tool, so it's fine to only rebuild this sitemap once
// an hour — matching the same refresh interval used by the browse pages
// themselves.
//
// This is the only timer: the queries below aren't cached themselves. A
// cached query with a shorter time would pull the whole sitemap down to
// that time, and one with the same time could make it up to two hours old.
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [examSeries, records] = await Promise.all([
    listExamSeries(),
    // Every public paper, no filters. A search engine re-fetching the
    // sitemap gets the stored copy, not a fresh read of every paper.
    searchPublicArtifacts({}),
  ]);
  return buildSitemapEntries(examSeries, records, listBrowseYears());
}
