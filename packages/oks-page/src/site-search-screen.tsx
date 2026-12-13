"use client";
// Settings › Site search (the approved board): where visitors search, the words they searched for most with a bar for
// each, and the words that found nothing. Each word opens the site's own search for it.
import type { SearchStats } from "@oks-page/core";
import { Alert } from "oks-ui";
import { useEffect, useRef } from "react";
import { ListRow, PagedList, SettingsCard } from "./settings-rows";

const searchLink = (term: string) => `/search?q=${encodeURIComponent(term)}&exact=1`;
const times = (n: number) => (n === 1 ? "1 search" : `${n} searches`);
const NONE = (
  <svg viewBox="0 0 24 24">
    <path d="M3 3l18 18M5.6 5.6A7 7 0 0 0 15.4 15.4M17 10a7 7 0 0 0-7-7a7 7 0 0 0-2.3.4M15.5 15.5L21 21" />
  </svg>
);

/** A thin bar as long as its share; the length is set on the element, not written into the page. */
function Bar({ share }: { share: number }) {
  const bar = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    bar.current?.style.setProperty("--oks-search-share", `${Math.round(share * 100)}%`);
  }, [share]);
  return (
    <span className="oks-search-bar" aria-hidden="true" ref={bar}>
      <span />
    </span>
  );
}

export function SiteSearchScreen({
  stats,
  days,
  host,
}: {
  stats: SearchStats;
  days: number;
  host: string;
}) {
  const most = Math.max(1, ...stats.popular.map((r) => r.searches));
  return (
    <div className="oks-set-form oks-site-search">
      <Alert
        color="primary"
        variant="soft"
        title={`Visitors search at ${host}/search`}
        description="Only the words, the day and the counts are kept, so nothing here points to a person. Searches that look like an email address, a phone number or a long number are not kept at all."
      />
      <SettingsCard title="Popular searches" line={`The last ${days} days: ${times(stats.total)}.`}>
        {stats.popular.length === 0 ? (
          <p className="oks-set-empty">
            No searches yet. Visitors search at /search, or with a search box your theme shows.
          </p>
        ) : (
          <PagedList items={stats.popular} label="Popular searches">
            {(shown) =>
              shown.map((r) => (
                <ListRow
                  key={r.term}
                  name={<a href={searchLink(r.term)}>{r.term}</a>}
                  line={times(r.searches)}
                  end={<Bar share={r.searches / most} />}
                />
              ))
            }
          </PagedList>
        )}
      </SettingsCard>
      <SettingsCard
        title="Searches with no results"
        line="Words people looked for and did not find. A page about them, or the word in a page you have, may help."
      >
        {stats.noResults.length === 0 ? (
          <p className="oks-set-empty">Every search found something.</p>
        ) : (
          <PagedList items={stats.noResults} label="Searches with no results">
            {(shown) =>
              shown.map((r) => (
                <ListRow
                  key={r.term}
                  mark={NONE}
                  tone="warning"
                  name={<a href={searchLink(r.term)}>{r.term}</a>}
                  line={times(r.noResults)}
                />
              ))
            }
          </PagedList>
        )}
      </SettingsCard>
    </div>
  );
}
