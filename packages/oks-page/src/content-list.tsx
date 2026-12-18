"use client";
// The list of pages or posts, with a box to add a new one.
import { PersonAvatar } from "./person-face";
import { ListTable, type ListSort, Modal, ScreenHead, useFrame } from "@oks-page/admin";
import {
  Accordion,
  AccordionItem,
  Alert,
  Button,
  Chip,
  EmptyState,
  FileField,
  Progress,
  SelectField,
  Tab,
  Tabs,
  TextField,
  type TableColumn,
} from "oks-ui";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { announceAfterLoad } from "./admin-notes";
import { request } from "./admin-request";
import { ListFilter, type FilterChoice } from "./list-filter";
import { RowMenu } from "./row-menu";
import { listWhen, postDate, postMoment, waitingLine } from "./list-words";
import { useInBrowser, useWhen } from "./time-format";
import type { ListedEntry, TrashedEntry } from "@oks-page/core";
import { adminMove } from "./admin-navigation";
import type { ListExtra } from "./list-extras";

/** An entry's title for a sentence: “About”, or "The entry with no title". */
const quoted = (title: string) => (title.trim() ? `“${title.trim()}”` : "The entry with no title");

export interface ContentListProps {
  /** The screen's title ("Pages"). */
  title: string;
  /** The content type ("page", "post") and the word for its screen ("pages", "posts"). */
  type: string;
  segment: string;
  singular: string;
  /** The word for many of them ("cakes"), where it is not the screen's address ("content/cakes"). */
  plural?: string;
  /** A type the site made: what comes before its entries' names ("shop/"). */
  prefix?: string;
  /** One page of the list, found by the server in the order asked for. */
  entries: ListedEntry[];
  /** How many match the view, the search and the filters, and which page this is. */
  total: number;
  page: number;
  /** How many there are in each status, for the views. */
  counts: Record<string, number>;
  /** What the posts' filters offer: what the entries themselves have. */
  choices: { categories: string[]; authors: string[]; months: FilterChoice[] };
  /** What the address asks for. */
  address: ListAddress;
  /** What is in the trash, for the Trash view. */
  trashed: TrashedEntry[];
  view: "all" | "trash";
  canAdd: boolean;
  /** The site time zone, or null for the browser own. */
  timeZone?: string | null;
  /** The address of each featured picture, by its id in the library. */
  pictures?: Record<string, string>;
  /** The comments that wait for this person to decide on them. */
  waiting?: number;
  /** Whether the screen offers the way to categories and tags. */
  canManageTerms?: boolean;
  /** The extra columns of each row shown (visits, menus, home page or blog, first tag), by entry id. */
  extras?: Record<string, ListExtra>;
  /** Whether the Visits column is drawn: the person sees the statistics and counting is on. */
  statsOn?: boolean;
  /** Pages only: the page templates offered for a new page (Site parts). */
  templates?: { name: string; title: string; from: "you" | "theme" }[];
}

/** A list's view, search, filters, order and page, as the address holds them ("" when not chosen). */
export interface ListAddress {
  status: string;
  q: string;
  category: string;
  author: string;
  month: string;
  /** A column the server orders by (core, EntrySortColumn), and "asc" for A to Z or oldest first. */
  sort: string;
  dir: string;
  page: string;
  /** Rows on a page when not 50: "10" or "25". */
  per: string;
}

interface ImportReply {
  created: number;
  published: number;
  keptAsDrafts: number;
  skipped: number;
  items: {
    row: number;
    name?: string;
    title: string;
    outcome: string;
    status?: string;
    note?: string;
  }[];
}

/** An entry as the table takes it. */
type Row = ListedEntry & Record<string, unknown>;

/** The words for a status, and the tab each one counts in. */
const STATUS_WORDS: Record<string, string> = {
  published: "Published",
  draft: "Draft",
  scheduled: "Scheduled",
  pending: "Waiting for review",
  private: "Private",
};
/** The colour of a status label. */
const STATUS_COLOURS: Record<string, "success" | "warning" | "primary" | "default"> = {
  published: "success",
  scheduled: "primary",
  draft: "default",
  pending: "warning",
  private: "default",
};
const FILTERS: { key: string; label: string }[] = [
  { key: "published", label: "Published" },
  { key: "draft", label: "Drafts" },
  { key: "scheduled", label: "Scheduled" },
  { key: "pending", label: "Waiting for review" },
  { key: "private", label: "Private" },
];
const SORTS: { key: string; label: string; sort: ListSort }[] = [
  {
    key: "changed-desc",
    label: "Last edited",
    sort: { column: "updated", direction: "descending" },
  },
  {
    key: "changed-asc",
    label: "First edited",
    sort: { column: "updated", direction: "ascending" },
  },
  { key: "title-asc", label: "Title A to Z", sort: { column: "title", direction: "ascending" } },
  { key: "title-desc", label: "Title Z to A", sort: { column: "title", direction: "descending" } },
];

/** What an import did: the counts, and a line for each one that needs a word. */
function ImportOutcome({
  problem,
  report,
  segment,
}: {
  problem: string | null;
  report: ImportReply | null;
  segment: string;
}) {
  return (
    <>
      {problem ? <Alert color="danger" title="Not imported" description={problem} /> : null}
      {report ? (
        <section aria-label="Import report">
          <p role="status">
            {`${report.created} added (${report.published} published, ${report.created - report.published} drafts), ${report.skipped} skipped.`}{" "}
            <a href={`/admin/${segment}`}>See the list</a>
          </p>
          <ul>
            {report.items
              .filter((item) => item.note || item.outcome === "skipped")
              .map((item) => (
                <li key={item.row}>
                  {`${item.name ? `File ${item.name}` : `Row ${item.row}`}${item.title && !item.name ? ` (${item.title})` : ""}: ${item.note ?? ""}`}
                </li>
              ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

const plusIcon = (
  <svg
    viewBox="0 0 24 24"
    width="16"
    height="16"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    focusable="false"
    aria-hidden="true"
  >
    <path d="M12 5v14M5 12h14" />
  </svg>
);

/** A small line icon of the lists (24 grid, drawn with the text colour). */
/** The filter and sort buttons' small icons (the approved board). */
/** The mark of a type the site made: the shape of its menu line. */
const OWN_MARK =
  "M4 8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM7 3h10M8 11h8M8 15h5";
const FILTER_ICONS = {
  category: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  author: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  date: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  sort: "M7 4v16M4 7l3-3 3 3M17 20V4M14 17l3 3 3-3",
};
/** Each person keeps one soft colour, from their name (the board: Omkar orange, Priya green). */
const PERSON_COLOURS = ["warning", "success", "info", "secondary", "primary"] as const;
const colourOf = (name: string) =>
  PERSON_COLOURS[[...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % PERSON_COLOURS.length]!;

function LineIcon({ d, className = "oks-l-svg" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} focusable="false" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
const ICONS = {
  page: "M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5",
  home: "M4 11l8-7 8 7M6 10v10h12V10M10 20v-6h4v6",
  blog: "M5 4h14v16H5zM8 8h8M8 12h8M8 16h5",
  open: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6",
  comment: "M4 5h16v11H9l-5 4z",
  import: "M12 4v11M7 10l5 5 5-5M5 20h14",
  tag: "M3 12V4h8l10 10-8 8zM7.5 7.5h.01",
  idea: "M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.6 1 2.5h6c0-.9.2-1.7 1-2.5A6 6 0 0 0 12 3",
  menu: "M4 6h16M4 12h16M4 18h16",
  share: "M6 12a2 2 0 1 0 0 .01M18 6a2 2 0 1 0 0 .01M18 18a2 2 0 1 0 0 .01M8 11l8-4M8 13l8 4",
  plan: "M4 6h16v14H4zM4 10h16M9 3v4M15 3v4",
} as const;

/** The three notes under a list (the board): what the screen is for, and where the next thing is done. */
const TIPS: Record<"page" | "post", { icon: keyof typeof ICONS; title: string; text: string }[]> = {
  page: [
    {
      icon: "idea",
      title: "Pages or posts?",
      text: "Pages stay the same (About, Contact). Posts are news and articles listed on your Blog.",
    },
    {
      icon: "menu",
      title: "Show a page in your menu",
      text: "Go to Themes › Menus and add the page to the header or the footer menu.",
    },
    {
      icon: "share",
      title: "Sharing on social media",
      text: "Pages use your Settings › Social media sharing defaults until you change them.",
    },
  ],
  post: [
    {
      icon: "plan",
      title: "Plan ahead",
      text: "Pick a date in the editor and the post goes live on its own.",
    },
    {
      icon: "comment",
      title: "Comments",
      text: "New comments wait in the Inbox until you approve them.",
    },
    {
      icon: "share",
      title: "Sharing on social media",
      text: "Posts get a picture made from the cover, using your Settings › Social media sharing defaults.",
    },
  ],
};

const searchIcon = (
  <svg
    viewBox="0 0 24 24"
    width="20"
    height="20"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    focusable="false"
    aria-hidden="true"
  >
    <path d="M11 5a6 6 0 1 0 0 12a6 6 0 0 0 0-12M16 16l4 4" />
  </svg>
);

export function ContentList({
  title: screenTitle,
  type,
  segment,
  singular,
  plural,
  prefix = "",
  entries,
  total,
  page,
  counts,
  choices,
  address,
  trashed,
  view,
  canAdd,
  timeZone = null,
  pictures = {},
  waiting = 0,
  canManageTerms = false,
  extras = {},
  statsOn = false,
  templates = [],
}: ContentListProps) {
  // A type the site made (content-cakes.html): simple rows, its own words, no author or date filters.
  const own = type !== "page" && type !== "post";
  const many = plural ?? segment;
  const when = useWhen(timeZone);
  // Posts have their own columns and filters (the Posts board); every other kind is listed as pages are.
  const posts = type === "post";
  const inBrowser = useInBrowser();
  const zone = timeZone ?? undefined;
  // A phone (board 7): chips for the views, cards for the rows, and "New" in the top bar.
  const phone = Boolean(useFrame()?.phone);
  const router = useRouter();
  const [, startLoading] = useTransition();
  const [title, setTitle] = useState("");
  const [editor, setEditor] = useState("writing");
  const [template, setTemplate] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<TrashedEntry | null>(null);
  const [trashing, setTrashing] = useState<ListedEntry | null>(null);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [importProblem, setImportProblem] = useState<string | null>(null);
  const [importReport, setImportReport] = useState<ImportReply | null>(null);
  const [markdownFiles, setMarkdownFiles] = useState<File[]>([]);
  const [adding, setAdding] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const filter = address.status || "all";
  const [search, setSearch] = useState(address.q);
  const { category, author, month } = address;
  // The server orders the list. A post's Date column is its own date ("moment"); every other column is itself.
  const sort: ListSort = address.sort
    ? {
        column: address.sort === "moment" ? "updated" : address.sort,
        direction: address.dir === "asc" ? "ascending" : "descending",
      }
    : SORTS[0]!.sort;
  const named = (names: string[]): FilterChoice[] =>
    names.map((name) => ({ value: name, label: name }));
  const allCount = Object.values(counts).reduce((sum, n) => sum + n, 0);

  /** Loads the list again with some choices changed; any change but the page itself starts again on page 1. */
  function go(change: Partial<ListAddress>) {
    const next: ListAddress = { ...address, page: "", ...change };
    const query = new URLSearchParams(
      Object.entries(next).filter(([, value]) => value !== "" && value !== "all"),
    ).toString();
    startLoading(() =>
      router.replace(`/admin/${segment}${query ? `?${query}` : ""}`, { scroll: false }),
    );
  }
  function setSort(next: ListSort | null) {
    if (!next) return go({ sort: "", dir: "" });
    const column = posts && next.column === "updated" ? "moment" : next.column;
    const newest = column === "updated" || column === "moment";
    const plain = newest && next.direction === "descending";
    go(
      plain
        ? { sort: "", dir: "" }
        : { sort: column, dir: next.direction === "ascending" ? "asc" : "" },
    );
  }
  // Words typed in the search box are asked for once the typing stops.
  useEffect(() => {
    if (search.trim() === address.q.trim()) return;
    const later = setTimeout(() => go({ q: search.trim() }), 300);
    return () => clearTimeout(later);
  }, [search, address.q]);
  /** Posts are ordered by their date: "Newest" and "Oldest" say it the board's way. */
  const sortWords = (s: (typeof SORTS)[number]) =>
    posts && s.key === "changed-desc"
      ? "Newest"
      : posts && s.key === "changed-asc"
        ? "Oldest"
        : s.label;
  const sortKey = SORTS.find(
    (s) => s.sort.column === sort?.column && s.sort.direction === sort?.direction,
  )?.key;

  async function runImport(data: FormData) {
    setImporting(true);
    setImportProblem(null);
    setImportReport(null);
    data.append("type", type);
    const answer = await request<ImportReply>("/api/admin/import/pages", {
      body: data,
      fallback: "The file could not be imported.",
    });
    if (answer.ok && answer.body) setImportReport(answer.body);
    else setImportProblem(answer.message);
    setImporting(false);
  }

  async function importCsv() {
    if (!importFile) {
      setImportProblem("Choose a CSV file first.");
      setImportReport(null);
      return;
    }
    const data = new FormData();
    data.append("file", importFile);
    await runImport(data);
  }

  async function importMarkdown() {
    if (markdownFiles.length === 0) {
      setImportProblem("Choose one or more Markdown files first.");
      setImportReport(null);
      return;
    }
    const data = new FormData();
    for (const file of markdownFiles) data.append("files", file);
    await runImport(data);
  }

  /** Restores or deletes one trashed entry, then shows the list again. */
  async function inTrash(entry: TrashedEntry, what: "restore" | "forever") {
    setProblem(null);
    const fallback = "It did not work. Try again.";
    const answer =
      what === "restore"
        ? await request(`/api/admin/entries/${entry.id}`, {
            method: "PATCH",
            json: { action: "restore" },
            fallback,
          })
        : await request(`/api/admin/entries/${entry.id}?forever=1`, { method: "DELETE", fallback });
    if (answer.ok) {
      announceAfterLoad(
        what === "restore"
          ? `${quoted(entry.title)} is back from the trash, as a draft.`
          : `${quoted(entry.title)} is deleted for good.`,
      );
      adminMove(`/admin/${segment}?view=trash`);
      return;
    }
    setProblem(answer.message);
    setDeleting(null);
  }

  /** Copies an entry, or moves it to the trash, then shows the list again. */
  async function onRow(entry: ListedEntry, what: "duplicate" | "trash") {
    setProblem(null);
    const fallback = "It did not work. Try again.";
    const answer =
      what === "duplicate"
        ? await request(`/api/admin/entries/${entry.id}`, {
            method: "PATCH",
            json: { action: "duplicate" },
            fallback,
          })
        : await request(`/api/admin/entries/${entry.id}`, { method: "DELETE", fallback });
    if (answer.ok) {
      announceAfterLoad(
        what === "duplicate"
          ? `${quoted(entry.title)} is copied. The copy is a draft.`
          : `${quoted(entry.title)} is in the trash. You can restore it from there for 30 days.`,
      );
      adminMove(`/admin/${segment}`);
      return;
    }
    setProblem(answer.message);
    setTrashing(null);
  }

  // The bar over the list when rows are ticked (the approved board): the same change for each, one after the other, then the
  // list again with one line that says what happened.
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  // Raised after each change, so the table forgets its ticks together with the bar.
  const [ticks, setTicks] = useState(0);
  async function onTicked(what: "published" | "draft" | "trash") {
    const chosen = (entries as Row[]).filter((row) => ticked.has(row.id));
    if (chosen.length === 0) return;
    setProblem(null);
    setBulkBusy(true);
    const failed: string[] = [];
    for (const row of chosen) {
      const fallback = "It did not work.";
      const answer =
        what === "trash"
          ? await request(`/api/admin/entries/${row.id}`, { method: "DELETE", fallback })
          : await request(`/api/admin/entries/${row.id}`, {
              method: "PATCH",
              json: { action: "status", status: what },
              fallback,
            });
      if (!answer.ok) failed.push(`${quoted(row.title)}: ${answer.message}`);
    }
    const done = chosen.length - failed.length;
    const name = (n: number) => `${n} ${n === 1 ? singular : many}`;
    const said =
      what === "trash"
        ? `${name(done)} moved to the trash. You can restore ${done === 1 ? "it" : "them"} from there for 30 days.`
        : what === "published"
          ? `${name(done)} published.`
          : `${name(done)} switched to draft.`;
    setBulkBusy(false);
    setTicked(new Set());
    setTicks((n) => n + 1);
    if (failed.length > 0) {
      // A problem stays on the screen (spec 07, section 9): the list takes the new statuses in place, the words stay.
      setProblem(`${done > 0 ? said + " " : ""}Not done: ${failed.join(" ")}`);
      router.refresh();
      return;
    }
    announceAfterLoad(said);
    adminMove(`/admin/${segment}`);
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    setBusy(true);
    const answer = await request<{ id?: string }>("/api/admin/entries", {
      json: { type, title, editor, ...(template ? { layout: template } : {}) },
      fallback: "It could not be added. Try again.",
    });
    if (answer.ok && answer.body?.id) {
      adminMove(`/admin/${segment}/${answer.body.id}`);
      return;
    }
    setProblem(answer.message);
    setBusy(false);
  }

  const inTrashView = view === "trash";
  const purpose =
    type === "page"
      ? "The fixed parts of your site, such as Home, About and Contact."
      : type === "post"
        ? "News and articles for your blog, newest first."
        : `${allCount} ${allCount === 1 ? singular : many}, shown on your site under /${prefix}. A content type you made in Settings › Content types.`;
  const summary = [purpose, waitingLine(waiting)].filter(Boolean).join(" ");
  const selected = inTrashView ? "trash" : filter;
  const views = [
    { key: "all", label: "All", count: allCount },
    // "Waiting for review" and "Private" are offered only when something is in them; on a type the site made, Scheduled too.
    ...FILTERS.filter(
      (f) =>
        (f.key !== "pending" && f.key !== "private" && (f.key !== "scheduled" || !own)) ||
        counts[f.key] ||
        filter === f.key,
    ).map((f) => ({
      ...f,
      ...(own && f.key === "pending" ? { label: "Review" } : {}),
      count: counts[f.key] ?? 0,
    })),
    { key: "trash", label: "Trash", count: trashed.length },
  ];

  /** Shows one view. The trash is a page of its own, so going into it or out of it loads the screen again. */
  function show(key: string) {
    if (key === "trash") {
      if (!inTrashView) adminMove(`/admin/${segment}?view=trash`);
    } else if (inTrashView) adminMove(`/admin/${segment}`);
    else go({ status: key === "all" ? "" : key });
  }

  const trashList: ReactNode =
    trashed.length === 0 ? (
      <EmptyState title="The trash is empty." />
    ) : (
      <>
        <p className="oks-list-note">Things in the trash are deleted for good after 30 days.</p>
        <ListTable
          label={`${many} in the trash`}
          rows={trashed.map((e) => ({ ...e, deleted: when(e.trashedAt) }))}
          getRowKey={(row) => row.id}
          columns={[
            { key: "title", header: "Title", sortable: true },
            {
              key: "deleted",
              header: "Deleted",
              sortValue: (row) => row.trashedAt,
            },
            {
              key: "daysLeft",
              header: "Days left",
              render: (row) => `${row.daysLeft}`,
            },
            {
              key: "actions",
              header: "Actions",
              render: (row) => (
                <span className="oks-row-actions">
                  <Button size="sm" onPress={() => void inTrash(row, "restore")}>
                    Restore
                  </Button>
                  <Button size="sm" color="danger" onPress={() => setDeleting(row)}>
                    Delete forever
                  </Button>
                </span>
              ),
            },
          ]}
        />
      </>
    );

  /** A date of the list: short words once the browser knows what time it is. */
  const dated = (iso: string, words: (now: number) => string) => (
    <time dateTime={iso} title={when(iso)}>
      {inBrowser ? words(Date.now()) : ""}
    </time>
  );
  const extra = (row: Row): ListExtra =>
    extras[row.id] ?? { visits: null, menus: [], role: null, tag: "" };
  /** Its address on the site: "/" for the home page. */
  const siteAddress = (row: Row) => (extra(row).role === "home" ? "/" : `/${row.slug}`);
  const titleWords = (row: Row) => {
    const role = extra(row).role;
    return (
      <span className="oks-l-words">
        <span className="oks-l-name">
          <a className="oks-list-title" href={`/admin/${segment}/${row.id}`}>
            {row.title}
          </a>
          {role ? (
            <Chip size="sm" variant="soft" color="primary">
              {role === "home" ? "Home page" : "Posts page"}
            </Chip>
          ) : null}
        </span>
        <span className="oks-list-path">{siteAddress(row)}</span>
      </span>
    );
  };
  const titleMark = (row: Row) =>
    posts ? (
      pictures[row.picture] ? (
        // The title beside it names the post: the picture is not read out.
        <img className="oks-list-thumb" src={pictures[row.picture]} alt="" loading="lazy" />
      ) : (
        <span className="oks-list-thumb" aria-hidden="true" />
      )
    ) : (
      <span className="oks-l-mark" data-role={extra(row).role ?? undefined} aria-hidden="true">
        <LineIcon
          d={
            extra(row).role === "home"
              ? ICONS.home
              : extra(row).role === "posts"
                ? ICONS.blog
                : ICONS.page
          }
        />
      </span>
    );
  const titleColumn: TableColumn<Row> = {
    key: "title",
    header: "Title",
    render: (row) => (
      <span className="oks-l-title">
        {titleMark(row)}
        {titleWords(row)}
      </span>
    ),
  };
  const statusColumn: TableColumn<Row> = {
    key: "status",
    header: "Status",
    render: (row) => (
      <span className="oks-l-status">
        <Chip
          size="sm"
          variant="soft"
          color={STATUS_COLOURS[row.status] ?? "primary"}
          startContent={<span className="oks-l-dot" aria-hidden="true" />}
        >
          {STATUS_WORDS[row.status] ?? row.status}
        </Chip>
        {row.status === "scheduled" && row.scheduledAt ? (
          <time className="oks-l-small" dateTime={row.scheduledAt} title={when(row.scheduledAt)}>
            {when(row.scheduledAt)}
          </time>
        ) : null}
      </span>
    ),
  };
  const none = (
    <>
      <span aria-hidden="true">–</span>
      <span className="oks-sr-only">None</span>
    </>
  );
  const authorColumn: TableColumn<Row> = {
    key: "authorName",
    header: "Author",
    render: (row) =>
      row.authorName ? (
        <span className="oks-l-person">
          <PersonAvatar
            size="sm"
            color={colourOf(row.authorName)}
            colorDepth={100}
            name={row.authorName}
            className="oks-l-avatar"
          />
          {row.authorName.split(" ")[0]}
        </span>
      ) : (
        none
      ),
  };
  const most = Math.max(1, ...entries.map((e) => extras[e.id]?.visits ?? 0));
  const visitsColumn: TableColumn<Row> = {
    key: "visits",
    header: (
      <span>
        Visits <small className="oks-l-head-small">30 days</small>
      </span>
    ),
    ariaLabel: "Visits in the last 30 days",
    align: "end",
    render: (row) => {
      const n = extra(row).visits ?? 0;
      return n === 0 ? (
        none
      ) : (
        <span className="oks-l-visits">
          <b>{n.toLocaleString("en-GB")}</b>
          <Progress
            className="oks-l-bar"
            size="sm"
            aria-label={`${row.title || "(no title)"}: ${n.toLocaleString("en-GB")} visits in 30 days`}
            value={Math.max(n, most / 25)}
            maxValue={most}
          />
        </span>
      );
    },
  };
  const menusColumn: TableColumn<Row> = {
    key: "menus",
    header: "In menus",
    render: (row) =>
      extra(row).menus.length > 0 ? (
        extra(row).menus.join(", ")
      ) : (
        <span className="oks-l-muted">Not in a menu</span>
      ),
  };
  const menuColumn: TableColumn<Row> = {
    key: "menu",
    header: "",
    ariaLabel: "Actions",
    align: "end",
    render: (row) => (
      <span className="oks-row-end">
        <Button
          size="sm"
          variant="bordered"
          className="oks-l-hover"
          href={`/admin/${segment}/${row.id}`}
        >
          Edit
        </Button>
        {row.status === "published" ? (
          <Button
            size="sm"
            variant="bordered"
            isIconOnly
            className="oks-l-hover"
            href={siteAddress(row)}
            target="_blank"
            rel="noopener"
            aria-label={`View ${row.title || "it"} on the site (opens in a new tab)`}
          >
            <LineIcon d={ICONS.open} />
          </Button>
        ) : null}
        <RowMenu
          title={row.title}
          upright={false}
          editHref={`/admin/${segment}/${row.id}`}
          {...(row.status === "published"
            ? { view: { label: "View", href: siteAddress(row) } }
            : { view: { label: "Preview", href: `/preview/${row.id}` } })}
          {...(canAdd ? { onDuplicate: () => void onRow(row, "duplicate") } : {})}
          onTrash={() => setTrashing(row)}
        />
      </span>
    ),
  };
  /** A post's date, or a page's last change: short words, and the full time on them. */
  const dateCell = (row: Row) =>
    posts ? (
      <span className="oks-l-date">
        {dated(postMoment(row), (now) => postDate(row, now, zone))}
        {row.authorName ? <small>{`by ${row.authorName.split(" ")[0]}`}</small> : null}
      </span>
    ) : (
      dated(row.updatedAt, (now) => listWhen(Date.parse(row.updatedAt), now, zone))
    );
  const columns: TableColumn<Row>[] = posts
    ? [
        titleColumn,
        statusColumn,
        {
          key: "categories",
          header: "Category",
          // Below 1280 px the column gives way (posts-list-1180.png).
          headerClassName: "oks-col-wide-only",
          cellClassName: "oks-col-wide-only",
          render: (row) =>
            row.categories.length === 0 && !extra(row).tag ? (
              none
            ) : (
              <span className="oks-l-category">
                {row.categories[0] ? (
                  <Chip size="sm" variant="soft">
                    {row.categories[0]}
                  </Chip>
                ) : null}
                {extra(row).tag ? <small>{`#${extra(row).tag}`}</small> : null}
              </span>
            ),
        },
        {
          key: "comments",
          header: "Comments",
          // Below 1280 px the column gives way (posts-list-1180.png).
          headerClassName: "oks-col-wide-only",
          cellClassName: "oks-col-wide-only",
          render: (row) =>
            row.comments === 0 ? (
              none
            ) : (
              <span className="oks-l-comments">
                <LineIcon d={ICONS.comment} />
                {row.comments}
              </span>
            ),
        },
        ...(statsOn ? [visitsColumn] : []),
        {
          key: "updated",
          header: "Date",
          sortValue: (row) => postMoment(row),
          render: dateCell,
        },
        menuColumn,
      ]
    : [
        titleColumn,
        statusColumn,
        authorColumn,
        menusColumn,
        ...(statsOn ? [visitsColumn] : []),
        {
          key: "updated",
          header: "Last edited",
          sortValue: (row) => row.updatedAt,
          render: dateCell,
        },
        menuColumn,
      ];

  const ownCard = (row: Row) => ({
    title: (
      <span className="oks-l-phone">
        <span className="oks-l-mark" data-own="" aria-hidden="true">
          <LineIcon d={OWN_MARK} />
        </span>
        <span className="oks-l-phone-words">
          <a className="oks-list-title" href={`/admin/${segment}/${row.id}`}>
            {row.title || "(no title)"}
          </a>
          <span className="oks-l-small">
            {STATUS_WORDS[row.status] ?? row.status}
            {" · "}
            {dated(row.updatedAt, (now) => listWhen(Date.parse(row.updatedAt), now, zone))}
            {row.authorName ? ` · ${row.authorName.split(" ")[0]}` : ""}
          </span>
        </span>
      </span>
    ),
    end: (
      <span className="oks-l-own-end">
        {statusColumn.render?.(row, { rowIndex: 0 })}
        <RowMenu
          title={row.title}
          upright={false}
          editHref={`/admin/${segment}/${row.id}`}
          {...(row.status === "published"
            ? { view: { label: "View", href: siteAddress(row) } }
            : { view: { label: "Preview", href: `/preview/${row.id}` } })}
          {...(canAdd ? { onDuplicate: () => void onRow(row, "duplicate") } : {})}
          onTrash={() => setTrashing(row)}
        />
      </span>
    ),
  });

  const liveList: ReactNode =
    allCount === 0 ? (
      <EmptyState
        title="Nothing here yet."
        description="Choose New above to write the first one."
      />
    ) : (
      <>
        {ticked.size > 0 ? (
          <div className="oks-list-bulk" role="region" aria-label="Selected">
            <p>
              <span className="oks-l-tick" aria-hidden="true" />
              {`${ticked.size} ${ticked.size === 1 ? singular : many} selected`}
            </p>
            <span className="oks-row-actions">
              <Button
                size="sm"
                variant="bordered"
                isDisabled={bulkBusy}
                onPress={() => void onTicked("published")}
              >
                Publish
              </Button>
              <Button
                size="sm"
                variant="bordered"
                isDisabled={bulkBusy}
                onPress={() => void onTicked("draft")}
              >
                Unpublish
              </Button>
              <Button
                size="sm"
                variant="bordered"
                color="danger"
                isDisabled={bulkBusy}
                onPress={() => void onTicked("trash")}
              >
                Move to Trash
              </Button>
            </span>
            <Button
              size="sm"
              variant="ghost"
              className="oks-l-clear"
              onPress={() => {
                setTicked(new Set());
                setTicks((n) => n + 1);
              }}
            >
              Clear selection
            </Button>
          </div>
        ) : null}
        <ListTable
          key={ticks}
          label={many}
          onSelectionChange={(keys) => setTicked(new Set([...keys].map(String)))}
          rows={entries as Row[]}
          getRowKey={(row) => row.id}
          sort={sort}
          onSortChange={setSort}
          columns={columns}
          paged={{
            total,
            page,
            onPageChange: (next) => go({ page: String(next) }),
            pageSize: Number(address.per) || 50,
            onPageSizeChange: (size) => go({ per: size === 50 ? "" : String(size) }),
          }}
          unit={total === 1 ? singular : many}
          cards={own}
          phoneCard={(row) =>
            own
              ? ownCard(row)
              : {
                  title: (
                    <span className="oks-l-phone">
                      {titleMark(row)}
                      <span className="oks-l-phone-words">
                        {titleWords(row)}
                        {statusColumn.render?.(row, { rowIndex: 0 })}
                        <span className="oks-l-small">
                          {posts
                            ? dated(postMoment(row), (now) => postDate(row, now, zone))
                            : dated(row.updatedAt, (now) =>
                                listWhen(Date.parse(row.updatedAt), now, zone),
                              )}
                          {row.authorName ? ` by ${row.authorName.split(" ")[0]}` : ""}
                        </span>
                      </span>
                    </span>
                  ),
                  end: (
                    <RowMenu
                      title={row.title}
                      upright={false}
                      editHref={`/admin/${segment}/${row.id}`}
                      {...(row.status === "published"
                        ? { view: { label: "View", href: siteAddress(row) } }
                        : { view: { label: "Preview", href: `/preview/${row.id}` } })}
                      {...(canAdd ? { onDuplicate: () => void onRow(row, "duplicate") } : {})}
                      onTrash={() => setTrashing(row)}
                    />
                  ),
                }
          }
        />
        {/* Always there (empty and hidden while something matches): a status that appears with its words is often not read. */}
        <p role="status" className={total === 0 ? undefined : "oks-sr-only"}>
          {total === 0 ? `No ${many} match that.` : ""}
        </p>
      </>
    );

  const find = (
    <TextField
      type="search"
      className="oks-list-search"
      aria-label={`Search ${many}`}
      placeholder={own ? `Find a ${singular}` : `Search ${many}`}
      startIcon={searchIcon}
      value={search}
      onChange={setSearch}
    />
  );

  return (
    <>
      <ScreenHead
        title={screenTitle}
        subtitle={summary}
        {...(canAdd && !inTrashView && !own
          ? {
              phoneAction: (
                <Button
                  color="primary"
                  size="sm"
                  aria-label={`New ${singular}`}
                  onPress={() => setAdding(true)}
                >
                  New
                </Button>
              ),
            }
          : {})}
        actions={
          canAdd && !inTrashView ? (
            <>
              {canManageTerms ? (
                <Button
                  variant="bordered"
                  href="/admin/categories"
                  startContent={<LineIcon d={ICONS.tag} />}
                >
                  Categories and tags
                </Button>
              ) : null}
              <Button
                variant="bordered"
                startContent={<LineIcon d={ICONS.import} />}
                onPress={() => setImportOpen(true)}
              >
                Import
              </Button>
              <Button color="primary" startContent={plusIcon} onPress={() => setAdding(true)}>
                {`New ${singular}`}
              </Button>
            </>
          ) : undefined
        }
      />
      {problem && !adding ? <Alert color="danger" title="Not done" description={problem} /> : null}
      <Modal
        isOpen={trashing !== null}
        onClose={() => setTrashing(null)}
        role="alertdialog"
        title="Move to trash?"
        actions={
          <>
            <Button variant="bordered" onPress={() => setTrashing(null)}>
              Cancel
            </Button>
            <Button color="danger" onPress={() => trashing && void onRow(trashing, "trash")}>
              Move to trash
            </Button>
          </>
        }
      >
        <p>
          {trashing?.title} moves to the trash and stays there for 30 days, where you can restore
          it.
        </p>
      </Modal>
      <div
        className="oks-list-filter"
        data-kind={own ? "own" : posts ? "posts" : "pages"}
        data-view={inTrashView ? "trash" : "live"}
      >
        {
          <Tabs
            aria-label={`${many} views`}
            variant="underlined"
            color="primary"
            keyboardActivation="manual"
            shouldSelectOnPressUp
            selectedKey={selected}
            onSelectionChange={(key) => show(String(key))}
          >
            {views.map((v) => (
              <Tab
                key={v.key}
                titleValue={`${v.label} ${v.count}`}
                title={
                  <span className="oks-tab-name">
                    {v.label}
                    <Chip
                      size="sm"
                      variant="soft"
                      color={selected === v.key ? "primary" : "default"}
                    >
                      {v.count}
                    </Chip>
                  </span>
                }
              >
                {/* Only the view in use holds the list. */}
                {selected !== v.key ? null : inTrashView ? trashList : liveList}
              </Tab>
            ))}
          </Tabs>
        }
        {inTrashView || (phone && !own) ? null : (
          <div className="oks-list-find">
            {find}
            <div className="oks-list-sort" hidden={phone}>
              <ListFilter
                label="Sort"
                all={sortWords(SORTS[0]!)}
                sayAll
                end
                icon={<LineIcon d={FILTER_ICONS.sort} className="oks-list-icon" />}
                choices={SORTS.slice(1).map((s) => ({ value: s.key, label: sortWords(s) }))}
                value={sortKey && sortKey !== SORTS[0]!.key ? sortKey : ""}
                onChange={(value) => setSort(SORTS.find((s) => s.key === value)?.sort ?? null)}
              />
            </div>
          </div>
        )}
        {inTrashView || phone || own ? null : (
          <div className="oks-list-choosers">
            {posts ? (
              <ListFilter
                label="Category"
                icon={<LineIcon d={FILTER_ICONS.category} className="oks-list-icon" />}
                all="All categories"
                choices={named(choices.categories)}
                value={category}
                onChange={(value) => go({ category: value })}
              />
            ) : null}
            <ListFilter
              label="Author"
              icon={<LineIcon d={FILTER_ICONS.author} className="oks-list-icon" />}
              all="All authors"
              choices={named(choices.authors)}
              value={author}
              onChange={(value) => go({ author: value })}
            />
            <ListFilter
              label="Date"
              icon={<LineIcon d={FILTER_ICONS.date} className="oks-list-icon" />}
              all="Any date"
              choices={choices.months}
              value={month}
              onChange={(value) => go({ month: value })}
            />
          </div>
        )}
      </div>
      {inTrashView || (type !== "page" && type !== "post") ? null : (
        <ul className="oks-l-tips" aria-label="Good to know">
          {TIPS[type].map((tip) => (
            <li key={tip.title}>
              <span className="oks-l-tip-mark" aria-hidden="true">
                <LineIcon d={ICONS[tip.icon]} />
              </span>
              <span>
                <b>{tip.title}</b>
                <span>{tip.text}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <Modal
        isOpen={importOpen && canAdd && !inTrashView}
        onClose={() => setImportOpen(false)}
        title={`Import ${many}`}
      >
        <Accordion selectionMode="single">
          <AccordionItem itemKey="csv" title="Import from a CSV file">
            <div className="oks-imports">
              <p>
                The first row names the columns. Use <code>title</code> (needed), and if you like{" "}
                <code>slug</code>, <code>type</code> (page or post), <code>status</code> (draft or
                published) and <code>content</code> (a blank line starts a new paragraph). A row
                that asks to be published is checked first: if it has no content or a picture with
                no description, it is kept as a draft and the report says why.
              </p>
              <FileField
                id="import-file"
                label="CSV file"
                accept=".csv,text/csv"
                onChange={(files) => setImportFile(files[0] ?? null)}
              />
              <Button onPress={() => void importCsv()} isDisabled={importing}>
                Import the file
              </Button>
              <ImportOutcome problem={importProblem} report={importReport} segment={segment} />
            </div>
          </AccordionItem>
          <AccordionItem itemKey="markdown" title="Import from Markdown files">
            <div className="oks-imports">
              <p>
                One file is one {singular}. A block of lines between two <code>---</code> lines at
                the top may give <code>title</code>, <code>slug</code>, <code>type</code> and{" "}
                <code>status</code>; without a title, the first heading or the file name is used.
                Headings, lists, quotes, code, pictures, bold, italic and links are kept. Pictures
                are not downloaded, and a picture with no description keeps a {singular} from going
                live.
              </p>
              <FileField
                id="import-md"
                label="Markdown files"
                multiple
                accept=".md,.markdown,text/markdown"
                onChange={setMarkdownFiles}
              />
              <Button onPress={() => void importMarkdown()} isDisabled={importing}>
                Import the files
              </Button>
              <ImportOutcome problem={importProblem} report={importReport} segment={segment} />
            </div>
          </AccordionItem>
        </Accordion>
      </Modal>
      <Modal
        isOpen={deleting !== null}
        onClose={() => setDeleting(null)}
        role="alertdialog"
        title="Delete for good?"
        actions={
          <>
            <Button variant="bordered" onPress={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button color="danger" onPress={() => deleting && void inTrash(deleting, "forever")}>
              Delete forever
            </Button>
          </>
        }
      >
        <p>{deleting?.title} and its earlier copies will be removed. This cannot be undone.</p>
      </Modal>
      <Modal
        isOpen={adding && canAdd && !inTrashView}
        onClose={() => setAdding(false)}
        title={`New ${singular}`}
        actions={
          <>
            <Button variant="bordered" onPress={() => setAdding(false)}>
              Cancel
            </Button>
            <Button type="submit" form="oks-new-entry" color="primary" isDisabled={busy}>
              Add new
            </Button>
          </>
        }
      >
        <form id="oks-new-entry" onSubmit={add} aria-label={`Add a ${singular}`}>
          {problem ? <Alert color="danger" title="Not added" description={problem} /> : null}
          <TextField
            name="title"
            label={`Title of the new ${singular}`}
            required
            value={title}
            onChange={setTitle}
          />
          {type === "page" ? (
            <SelectField
              native
              placeholderOption={null}
              label="Start in"
              value={editor}
              onChange={(value) => setEditor(String(value))}
              options={[
                { value: "writing", label: "Writing editor (words and pictures)" },
                { value: "layout", label: "Layout editor (sections, columns, buttons)" },
              ]}
            />
          ) : null}
          {type === "page" && templates.length > 0 ? (
            <SelectField
              native
              placeholderOption={null}
              label="Page template"
              value={template}
              onChange={(value) => setTemplate(String(value))}
              options={[
                { value: "", label: "None: the usual page layout" },
                ...templates.map((t) => ({
                  value: t.name,
                  label: `${t.title} (${t.from === "you" ? "made by you" : "from your theme"})`,
                })),
              ]}
            />
          ) : null}
        </form>
      </Modal>
    </>
  );
}
