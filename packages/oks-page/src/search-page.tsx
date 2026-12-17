// /search?q=...: the site's search page. Not indexed by search engines; results are never cached.
import { readableDay } from "./site-blocks-more";
import { getSiteMenu, getThemeLayouts } from "@data";
import { extractOf, loadSearchTexts, planLayout, recordSearch, search } from "@oks-page/core";
import type { Metadata } from "next";
import { after, connection } from "next/server";
import { getRunner, getSiteId } from "./db";
import { PublicFrame } from "./public-frame";
import { ThemedPage } from "./theme-layout";
import { getSearchIndex } from "./search-index";

export const metadata: Metadata = { title: "Search", robots: { index: false, follow: true } };

const PER_PAGE = 10;
const MOST_QUERY = 200;
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

type Props = { searchParams: Promise<{ q?: string; page?: string; exact?: string }> };

const href = (q: string, page: number, exact: boolean) =>
  `/search?q=${encodeURIComponent(q)}${exact ? "&exact=1" : ""}${page > 1 ? `&page=${page}` : ""}`;

export default async function SearchPage({ searchParams }: Props) {
  await connection();
  const params = await searchParams;
  const q = (typeof params.q === "string" ? params.q : "").slice(0, MOST_QUERY);
  const exact = params.exact === "1";
  const asked = Number.parseInt(typeof params.page === "string" ? params.page : "1", 10);
  const searched = q.trim().length > 0;
  const index = searched ? await getSearchIndex() : null;
  const result = index ? search(index, q, exact) : null;
  const total = result?.hits.length ?? 0;
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const page = Number.isFinite(asked) ? Math.min(Math.max(asked, 1), pages) : 1;
  const shown = result?.hits.slice((page - 1) * PER_PAGE, page * PER_PAGE) ?? [];
  const usedWords = result?.corrected ?? result?.words ?? [];
  // The index keeps no texts: the extracts of the results shown are read here.
  const texts = await loadSearchTexts(
    getRunner(),
    await getSiteId(),
    shown.map((hit) => hit.row.id),
  );
  // The search statistics (spec 08, section 16.3): the words and whether anything was found, counted once per search
  // (not again for the next result pages or for "search as typed"), after the page is sent.
  if (searched && !(asked > 1) && !exact) {
    const found = total > 0;
    after(async () => {
      try {
        await recordSearch(getRunner(), await getSiteId(), q, found);
      } catch (error) {
        console.error("[oks] A search could not be counted:", error);
      }
    });
  }

  const body = (
    <>
      <form role="search" action="/search" method="get">
        <label htmlFor="search-q">Search this site</label>{" "}
        <input id="search-q" type="search" name="q" defaultValue={q} maxLength={MOST_QUERY} />{" "}
        <button type="submit">Search</button>
      </form>
      {!searched ? (
        <p>Type a word or two to find pages and posts.</p>
      ) : total === 0 ? (
        <div>
          <p>
            No results for <strong>{q}</strong>.
          </p>
          <ul>
            <li>Check the spelling, or try fewer words.</li>
            <li>Try a more general word, for example “bread” instead of “sourdough loaf”.</li>
          </ul>
        </div>
      ) : (
        <>
          {result?.corrected ? (
            <p>
              Showing results for <strong>{result.corrected.join(" ")}</strong>.{" "}
              <a href={href(q, 1, true)}>Search for {q} instead</a>
            </p>
          ) : null}
          <p aria-live="polite">{`${total} ${total === 1 ? "result" : "results"}`}</p>
          <ol>
            {shown.map((hit) => (
              <li key={hit.row.id}>
                <h2>
                  <a href={`/${hit.row.slug}`}>{hit.row.title}</a>
                </h2>
                <p>
                  <small>
                    {hit.row.type === "post" ? "Post" : "Page"} ·{" "}
                    <time dateTime={day(hit.row.publishedAt)}>
                      {readableDay(hit.row.publishedAt)}
                    </time>
                  </small>
                </p>
                <p>
                  {extractOf(
                    texts.get(hit.row.id) ?? "",
                    usedWords,
                    160,
                    index?.language ?? "",
                  ).map((segment, i) =>
                    segment.mark ? <mark key={i}>{segment.text}</mark> : segment.text,
                  )}
                </p>
              </li>
            ))}
          </ol>
          {pages > 1 ? (
            <nav aria-label="Search pages">
              {page > 1 ? <a href={href(q, page - 1, exact)}>Previous</a> : null}
              {page > 1 && page < pages ? " | " : null}
              {page < pages ? <a href={href(q, page + 1, exact)}>Next</a> : null}{" "}
              <span>{`Page ${page} of ${pages}`}</span>
            </nav>
          ) : null}
        </>
      )}
    </>
  );
  const layouts = await getThemeLayouts();
  const plan = planLayout(layouts, { kind: "search" });
  if (plan)
    return (
      <ThemedPage
        layout={plan.layout}
        parts={plan.parts}
        page={{ title: "Search", content: body, meta: null, isFront: false }}
      />
    );
  const [header, footer] = await Promise.all([getSiteMenu("primary"), getSiteMenu("footer")]);
  return (
    <PublicFrame header={header} footer={footer}>
      <main>
        <h1>Search</h1>
        {body}
      </main>
    </PublicFrame>
  );
}
