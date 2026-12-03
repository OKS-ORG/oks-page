"use client";
// The list of pages or posts, with a box to add a new one.
import { ListTable, type ListSort, Modal, ScreenHead } from "@oks-page/admin";
import {
  Accordion,
  AccordionItem,
  Alert,
  Avatar,
  Button,
  Chip,
  EmptyState,
  FileField,
  SelectField,
  Tab,
  Tabs,
  TextField,
  type TableColumn,
} from "oks-ui";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { announceAfterLoad } from "./admin-notes";
import { ListFilter, type FilterChoice } from "./list-filter";
import { RowMenu } from "./row-menu";
import { listWhen, postDate, postMoment, waitingLine, wordsLine } from "./list-words";
import { useInBrowser, useWhen } from "./time-format";
import type { ListedEntry, TrashedEntry } from "@oks-page/core";

/** An entry's title for a sentence: “About”, or "The entry with no title". */
const quoted = (title: string) => (title.trim() ? `“${title.trim()}”` : "The entry with no title");

export interface ContentListProps {
  /** The screen's title ("Pages"). */
  title: string;
  /** The content type ("page", "post") and the word for its screen ("pages", "posts"). */
  type: string;
  segment: string;
  singular: string;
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
const STATUS_COLOURS: Record<string, "success" | "warning" | "primary"> = {
  published: "success",
  draft: "warning",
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
    label: "Newest changes",
    sort: { column: "updated", direction: "descending" },
  },
  {
    key: "changed-asc",
    label: "Oldest changes",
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
}: ContentListProps) {
  const when = useWhen(timeZone);
  // Posts have their own columns and filters (the Posts board); every other kind is listed as pages are.
  const posts = type === "post";
  const inBrowser = useInBrowser();
  const zone = timeZone ?? undefined;
  const router = useRouter();
  const [, startLoading] = useTransition();
  const [title, setTitle] = useState("");
  const [editor, setEditor] = useState("layout");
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
  const sortKey = SORTS.find(
    (s) => s.sort.column === sort?.column && s.sort.direction === sort?.direction,
  )?.key;

  async function runImport(data: FormData) {
    setImporting(true);
    setImportProblem(null);
    setImportReport(null);
    data.append("type", type);
    try {
      const response = await fetch("/api/admin/import/pages", { method: "POST", body: data });
      const body = (await response.json()) as ImportReply & { error?: { message: string } };
      if (response.ok) setImportReport(body);
      else setImportProblem(body.error?.message ?? "The file could not be imported.");
    } catch {
      setImportProblem("The site could not be reached. Check your connection and try again.");
    }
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
    try {
      const response =
        what === "restore"
          ? await fetch(`/api/admin/entries/${entry.id}`, {
              method: "PATCH",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ action: "restore" }),
            })
          : await fetch(`/api/admin/entries/${entry.id}?forever=1`, { method: "DELETE" });
      if (response.ok) {
        announceAfterLoad(
          what === "restore"
            ? `${quoted(entry.title)} is back from the trash, as a draft.`
            : `${quoted(entry.title)} is deleted for good.`,
        );
        window.location.assign(`/admin/${segment}?view=trash`);
        return;
      }
      const body = (await response.json()) as { error?: { message: string } };
      setProblem(body.error?.message ?? "It did not work. Try again.");
    } catch {
      setProblem("The site could not be reached. Check your connection and try again.");
    }
    setDeleting(null);
  }

  /** Copies an entry, or moves it to the trash, then shows the list again. */
  async function onRow(entry: ListedEntry, what: "duplicate" | "trash") {
    setProblem(null);
    try {
      const response =
        what === "duplicate"
          ? await fetch(`/api/admin/entries/${entry.id}`, {
              method: "PATCH",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ action: "duplicate" }),
            })
          : await fetch(`/api/admin/entries/${entry.id}`, { method: "DELETE" });
      if (response.ok) {
        announceAfterLoad(
          what === "duplicate"
            ? `${quoted(entry.title)} is copied. The copy is a draft.`
            : `${quoted(entry.title)} is in the trash. You can restore it from there for 30 days.`,
        );
        window.location.assign(`/admin/${segment}`);
        return;
      }
      const body = (await response.json()) as { error?: { message: string } };
      setProblem(body.error?.message ?? "It did not work. Try again.");
    } catch {
      setProblem("The site could not be reached. Check your connection and try again.");
    }
    setTrashing(null);
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    setBusy(true);
    try {
      const response = await fetch("/api/admin/entries", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type, title, editor }),
      });
      const body = (await response.json()) as { id?: string; error?: { message: string } };
      if (response.ok && body.id) {
        window.location.assign(`/admin/${segment}/${body.id}`);
        return;
      }
      setProblem(body.error?.message ?? "It could not be added. Try again.");
    } catch {
      setProblem("The site could not be reached. Check your connection and try again.");
    }
    setBusy(false);
  }

  const inTrashView = view === "trash";
  const counted =
    allCount === 0
      ? `No ${segment} yet.`
      : `${allCount} ${allCount === 1 ? singular : segment}: ${
          FILTERS.filter((f) => counts[f.key])
            .map((f) => {
              const words =
                f.key === "draft" && counts[f.key] === 1 ? "draft" : f.label.toLowerCase();
              return `${counts[f.key]} ${words}`;
            })
            .join(", ") || "none shown"
        }.`;
  const summary = [counted, waitingLine(waiting)].filter(Boolean).join(" ");
  const selected = inTrashView ? "trash" : filter;
  const views = [
    { key: "all", label: "All", count: allCount },
    // "Waiting for review" and "Private" are offered only when something is in them.
    ...FILTERS.filter(
      (f) => (f.key !== "pending" && f.key !== "private") || counts[f.key] || filter === f.key,
    ).map((f) => ({
      ...f,
      count: counts[f.key] ?? 0,
    })),
    { key: "trash", label: "Trash", count: trashed.length },
  ];

  /** Shows one view. The trash is a page of its own, so going into it or out of it loads the screen again. */
  function show(key: string) {
    if (key === "trash") {
      if (!inTrashView) window.location.assign(`/admin/${segment}?view=trash`);
    } else if (inTrashView) window.location.assign(`/admin/${segment}`);
    else go({ status: key === "all" ? "" : key });
  }

  const trashList: ReactNode =
    trashed.length === 0 ? (
      <EmptyState title="The trash is empty." />
    ) : (
      <>
        <p className="oks-list-note">Things in the trash are deleted for good after 30 days.</p>
        <ListTable
          label={`${segment} in the trash`}
          rows={trashed.map((e) => ({ ...e, deleted: when(e.trashedAt) }))}
          getRowKey={(row) => row.id}
          columns={[
            { key: "title", header: "Title", sortable: true },
            {
              key: "deleted",
              header: "Deleted",
              sortValue: (row) => row.trashedAt,
              sortable: true,
            },
            {
              key: "daysLeft",
              header: "Days left",
              sortable: true,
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
  const titleColumn: TableColumn<Row> = {
    key: "title",
    header: "Title",
    sortable: true,
    render: (row) => {
      const words = (
        <span>
          <a className="oks-list-title" href={`/admin/${segment}/${row.id}`}>
            {row.title}
          </a>
          <span className="oks-list-path">{posts ? wordsLine(row.words) : `/${row.slug}`}</span>
        </span>
      );
      if (!posts) return words;
      return (
        <span className="oks-post-cell">
          {pictures[row.picture] ? (
            // The title beside it names the post: the picture is not read out.
            <img className="oks-list-thumb" src={pictures[row.picture]} alt="" loading="lazy" />
          ) : (
            <span className="oks-list-thumb" aria-hidden="true" />
          )}
          {words}
        </span>
      );
    },
  };
  const statusColumn: TableColumn<Row> = {
    key: "status",
    header: "Status",
    sortable: true,
    render: (row) => (
      <Chip size="sm" variant="soft" color={STATUS_COLOURS[row.status] ?? "primary"}>
        {STATUS_WORDS[row.status] ?? row.status}
      </Chip>
    ),
  };
  const authorColumn: TableColumn<Row> = {
    key: "authorName",
    header: "Author",
    sortable: true,
    render: (row) => (
      <span className="oks-person">
        {/* The name beside it says who: the picture is not read out. */}
        <span aria-hidden="true">
          <Avatar size="sm" color="primary" name={row.authorName || "?"} />
        </span>
        {row.authorName}
      </span>
    ),
  };
  const none = (
    <>
      <span aria-hidden="true">–</span>
      <span className="oks-sr-only">None</span>
    </>
  );
  const menuColumn: TableColumn<Row> = {
    key: "menu",
    header: "",
    ariaLabel: "Actions",
    align: "end",
    render: (row) => (
      <span className="oks-row-end">
        <Button size="sm" variant="ghost" href={`/admin/${segment}/${row.id}`}>
          Edit
        </Button>
        <RowMenu
          title={row.title}
          // The Pages board draws the three dots one above the other, the Posts board side by side.
          upright={!posts}
          editHref={`/admin/${segment}/${row.id}`}
          {...(row.status === "published"
            ? { view: { label: "View", href: `/${row.slug}` } }
            : { view: { label: "Preview", href: `/preview/${row.id}` } })}
          {...(canAdd ? { onDuplicate: () => void onRow(row, "duplicate") } : {})}
          onTrash={() => setTrashing(row)}
        />
      </span>
    ),
  };
  const columns: TableColumn<Row>[] = posts
    ? [
        titleColumn,
        authorColumn,
        {
          key: "categories",
          header: "Categories",
          sortable: true,
          sortValue: (row) => row.categories.join(", "),
          render: (row) =>
            row.categories.length === 0 ? (
              none
            ) : (
              <span className="oks-list-labels">
                {row.categories.map((name) => (
                  <Chip key={name} size="sm" variant="soft">
                    {name}
                  </Chip>
                ))}
              </span>
            ),
        },
        {
          key: "comments",
          header: "Comments",
          sortable: true,
          render: (row) => (row.comments === 0 ? none : `${row.comments}`),
        },
        statusColumn,
        {
          key: "updated",
          header: "Date",
          sortable: true,
          sortValue: (row) => postMoment(row),
          render: (row) => dated(postMoment(row), (now) => postDate(row, now, zone)),
        },
        menuColumn,
      ]
    : [
        titleColumn,
        statusColumn,
        authorColumn,
        {
          key: "updated",
          header: "Changed",
          sortable: true,
          sortValue: (row) => row.updatedAt,
          render: (row) =>
            dated(row.updatedAt, (now) => listWhen(Date.parse(row.updatedAt), now, zone)),
        },
        menuColumn,
      ];

  const liveList: ReactNode =
    allCount === 0 ? (
      <EmptyState title="Nothing here yet." />
    ) : (
      <>
        <ListTable
          label={segment}
          rows={entries as Row[]}
          getRowKey={(row) => row.id}
          sort={sort}
          onSortChange={setSort}
          columns={columns}
          paged={{ total, page, onPageChange: (next) => go({ page: String(next) }) }}
        />
        {/* Always there (empty and hidden while something matches): a status that appears with its words is often not read. */}
        <p role="status" className={total === 0 ? undefined : "oks-sr-only"}>
          {total === 0 ? `No ${segment} match that.` : ""}
        </p>
      </>
    );

  const find = (
    <TextField
      type="search"
      aria-label={`Search ${segment}`}
      placeholder={`Search ${segment}`}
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
        actions={
          canAdd && !inTrashView ? (
            <>
              {canManageTerms ? (
                <Button variant="bordered" href="/admin/categories">
                  Categories and tags
                </Button>
              ) : null}
              <Button onPress={() => setImportOpen(true)}>Import</Button>
              <Button color="primary" onPress={() => setAdding(true)}>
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
            <Button onPress={() => setTrashing(null)}>Cancel</Button>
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
        data-kind={posts ? "posts" : "pages"}
        data-view={inTrashView ? "trash" : "live"}
      >
        <Tabs
          aria-label={`${segment} views`}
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
                  <Chip size="sm" variant="soft" color={selected === v.key ? "primary" : "default"}>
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
        {inTrashView ? null : (
          <div className="oks-list-find">
            {find}
            {posts ? null : (
              <SelectField
                native
                placeholderOption={null}
                aria-label={`Sort ${segment}`}
                value={sortKey ?? ""}
                onChange={(value) => setSort(SORTS.find((s) => s.key === value)?.sort ?? null)}
                options={[
                  ...(sortKey ? [] : [{ value: "", label: "Sorted by a column" }]),
                  ...SORTS.map((s) => ({ value: s.key, label: s.label })),
                ]}
              />
            )}
          </div>
        )}
        {inTrashView || !posts ? null : (
          <div className="oks-list-choosers">
            <ListFilter
              label="Category"
              all="All categories"
              choices={named(choices.categories)}
              value={category}
              onChange={(value) => go({ category: value })}
            />
            <ListFilter
              label="Author"
              all="All authors"
              choices={named(choices.authors)}
              value={author}
              onChange={(value) => go({ author: value })}
            />
            <ListFilter
              label="Date"
              all="Any date"
              choices={choices.months}
              value={month}
              onChange={(value) => go({ month: value })}
            />
          </div>
        )}
      </div>
      <Modal
        isOpen={importOpen && canAdd && !inTrashView}
        onClose={() => setImportOpen(false)}
        title={`Import ${segment}`}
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
            <Button onPress={() => setDeleting(null)}>Cancel</Button>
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
      >
        <form onSubmit={add} aria-label={`Add a ${singular}`}>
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
                { value: "layout", label: "Layout editor (sections, columns, buttons)" },
                { value: "writing", label: "Writing editor (words and pictures)" },
              ]}
            />
          ) : null}
          <Button type="submit" color="primary" isDisabled={busy}>
            Add new
          </Button>
        </form>
      </Modal>
    </>
  );
}
