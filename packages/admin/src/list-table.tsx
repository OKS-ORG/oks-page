// A list screen's table (spec 07, section 6): 50 rows a page, sortable columns, selectable rows, scrolls inside its own box.
// On a phone (board 7) the rows are cards: the screen can say what a card shows (`phoneCard`); without that, the first
// column is the card's title and the other columns are lines under it, each with its name.
import { Button, Card, CardBody, Pagination, SelectField, Table, type TableColumn } from "oks-ui";
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { useFrame } from "./frame-context.js";

export const PAGE_SIZE = 50;
/** The sizes offered under a list whose screen lets people pick (core, LIST_PAGE_SIZES). */
export const PAGE_SIZES = [10, 25, 50];

type Key = string | number;
export type ListSort = { column: string; direction: "ascending" | "descending" };

/** What one card of a list shows on a phone (board 7): the title (a link), a line under it, and a mark at the end. */
export interface PhoneCard {
  title: ReactNode;
  meta?: ReactNode;
  end?: ReactNode;
}

export interface ListTableProps<Row extends Record<string, unknown>> {
  label: string;
  columns: TableColumn<Row>[];
  rows: Row[];
  getRowKey: (row: Row) => Key;
  onSelectionChange?: (keys: Set<Key>) => void;
  /** Set `sort` to let the screen own the order (a "sort by" box beside the table); the column buttons then change it too. */
  sort?: ListSort | null;
  onSortChange?: (next: ListSort | null) => void;
  /** Whether rows can be ticked (they can unless a list has nothing to do with ticked rows). */
  selectable?: boolean;
  /**
   * Set it when the server finds the rows: `rows` is then one page, already in order, out of `total`, and the screen loads
   * another page or order itself (`onPageChange`, `onSortChange`).
   */
  paged?: {
    total: number;
    page: number;
    onPageChange: (page: number) => void;
    /** Rows on a page (50 if not set); with `onPageSizeChange` the foot offers 10, 25 or 50. */
    pageSize?: number;
    onPageSizeChange?: (size: number) => void;
  };
  /** What the rows are, for the foot ("Showing 1–10 of 12 pages"). */
  unit?: string;
  /** What each card shows on a phone. */
  phoneCard?: (row: Row) => PhoneCard;
  /** The cards and the Previous / Page / Next row at every width, not only on a phone (content-cakes.html). */
  cards?: boolean;
}

const PREVIOUS = "M15 6l-6 6 6 6";
const NEXT = "M9 6l6 6-6 6";
const icon = (d: string) => (
  <svg viewBox="0 0 24 24" focusable="false" aria-hidden="true" className="oks-list-arrow">
    <path d={d} />
  </svg>
);

const compare = (a: unknown, b: unknown): number => {
  if (a == null) return b == null ? 0 : 1;
  if (b == null) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true });
};

export function ListTable<Row extends Record<string, unknown>>({
  label,
  columns,
  rows,
  getRowKey,
  onSelectionChange,
  sort: givenSort,
  onSortChange,
  selectable = true,
  paged,
  unit,
  phoneCard,
  cards = false,
}: ListTableProps<Row>) {
  const size = paged?.pageSize ?? PAGE_SIZE;
  const phone = Boolean(useFrame()?.phone) || cards;
  const [ownPage, setOwnPage] = useState(1);
  const [ownSort, setOwnSort] = useState<ListSort | null>(null);
  const sort = givenSort !== undefined ? givenSort : ownSort;
  const sorted = useMemo(() => {
    if (!sort || paged) return rows;
    const column = columns.find((c) => c.key === sort.column);
    const value = (row: Row) => (column?.sortValue ? column.sortValue(row) : row[sort.column]);
    const sign = sort.direction === "ascending" ? 1 : -1;
    return [...rows].sort((a, b) => sign * compare(value(a), value(b)));
  }, [rows, columns, sort, paged]);
  const total = paged ? paged.total : sorted.length;
  const pages = Math.max(1, Math.ceil(total / size));
  // A search can leave fewer pages than the one being looked at.
  const current = Math.min(paged ? paged.page : ownPage, pages);
  const setPage = paged ? paged.onPageChange : setOwnPage;
  const shown = paged ? rows : sorted.slice((current - 1) * size, current * size);
  const first = shown.length === 0 ? 0 : (current - 1) * size + 1;
  const last = shown.length === 0 ? 0 : first + shown.length - 1;
  return (
    <div className="oks-list" data-cards={cards ? "" : undefined}>
      {phone ? (
        <ul className="oks-phone-cards" aria-label={label}>
          {shown.map((row, rowIndex) => (
            <li key={getRowKey(row)}>
              <PhoneRow
                card={phoneCard ? phoneCard(row) : undefined}
                columns={columns}
                row={row}
                rowIndex={rowIndex}
              />
            </li>
          ))}
        </ul>
      ) : null}
      <div className="oks-list-scroll" hidden={phone}>
        <Table
          aria-label={label}
          columns={columns}
          rows={shown}
          getRowKey={getRowKey}
          sortDescriptor={sort}
          onSortChange={(next) => {
            setOwnSort(next);
            onSortChange?.(next);
            if (!paged) setOwnPage(1);
          }}
          selectionMode={selectable ? "multiple" : "none"}
          // The card around the list is the box: the table brings no second one.
          removeWrapper
          {...(onSelectionChange ? { onSelectionChange } : {})}
        />
      </div>
      {phone ? (
        // On a phone every list ends with one row: "‹ Previous · Page 1 of 6 · Next ›" (founder's rule), never numbers.
        <div className="oks-list-foot" data-phone="true">
          <Button
            size="sm"
            variant={cards ? "ghost" : "bordered"}
            isDisabled={current <= 1}
            onPress={() => setPage(current - 1)}
            startContent={icon(PREVIOUS)}
          >
            Previous
          </Button>
          <p className="oks-list-count" role="status">{`Page ${current} of ${pages}`}</p>
          <Button
            size="sm"
            variant={cards ? "ghost" : "bordered"}
            color={cards ? "primary" : "default"}
            isDisabled={current >= pages}
            onPress={() => setPage(current + 1)}
            endContent={icon(NEXT)}
          >
            Next
          </Button>
        </div>
      ) : (
        <div className="oks-list-foot">
          {/* Always on the screen, so a screen reader says the new count after a search, a filter, an order or a page. */}
          <div className="oks-list-count-row">
            <p className="oks-list-count" role="status">
              Showing{" "}
              <b>
                {first}–{last}
              </b>{" "}
              of {total}
              {unit ? ` ${unit}` : ""}
            </p>
            {paged?.onPageSizeChange ? (
              <SelectField
                native
                placeholderOption={null}
                aria-label="Rows on a page"
                className="oks-list-per"
                value={String(size)}
                onChange={(value) => paged.onPageSizeChange?.(Number(value))}
                options={PAGE_SIZES.map((n) => ({ value: String(n), label: `${n} per page` }))}
              />
            ) : null}
          </div>
          {/* The approved board: arrows at both ends (greyed there), the page numbers between them once there are two. */}
          <div className="oks-list-pages">
            <Button
              size="sm"
              variant="bordered"
              isIconOnly
              aria-label="Previous page"
              isDisabled={current <= 1}
              onPress={() => setPage(current - 1)}
            >
              {icon(PREVIOUS)}
            </Button>
            {pages >= 2 ? (
              <Pagination
                aria-label={`${label} pages`}
                // oks-ui counts the pages itself from the rows and the page size.
                total={total}
                pageSize={size}
                page={current}
                onChange={setPage}
                hideNavigation
              />
            ) : null}
            <Button
              size="sm"
              variant="bordered"
              isIconOnly
              aria-label="Next page"
              isDisabled={current >= pages}
              onPress={() => setPage(current + 1)}
            >
              {icon(NEXT)}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** One row as a card. Without the screen's own card, the first column is the title and the rest are named lines. */
function PhoneRow<Row extends Record<string, unknown>>({
  card,
  columns,
  row,
  rowIndex,
}: {
  card: PhoneCard | undefined;
  columns: TableColumn<Row>[];
  row: Row;
  rowIndex: number;
}) {
  const cell = (column: TableColumn<Row>) =>
    column.render ? column.render(row, { rowIndex }) : String(row[column.key] ?? "");
  if (card)
    return (
      <Card className="oks-phone-card">
        <CardBody>
          <span className="oks-phone-card-text">
            <span className="oks-phone-card-title">{card.title}</span>
            {card.meta ? <span className="oks-phone-card-meta">{card.meta}</span> : null}
          </span>
          {card.end ? <span className="oks-phone-card-end">{card.end}</span> : null}
        </CardBody>
      </Card>
    );
  const [first, ...rest] = columns;
  // A column with no heading, or the "Actions" (or "Action") one, holds buttons: they sit at the foot of the card with no label.
  const isAction = (column: TableColumn<Row>) =>
    !column.header || column.header === "Actions" || column.header === "Action";
  // An empty value says nothing on a small card, so its line is left out.
  const filled = rest
    .map((column) => ({ column, value: cell(column) }))
    .filter(
      ({ value }) => value !== null && value !== undefined && value !== false && value !== "",
    );
  const lines = filled.filter(({ column }) => !isAction(column));
  const actions = filled.filter(({ column }) => isAction(column));
  return (
    <Card className="oks-phone-card" data-plain="">
      <CardBody>
        {first ? <span className="oks-phone-card-title">{cell(first)}</span> : null}
        {lines.length > 0 ? (
          <dl className="oks-phone-card-lines">
            {lines.map(({ column, value }) => (
              <Fragment key={column.key}>
                <dt>{typeof column.header === "string" ? column.header : column.key}</dt>
                <dd>{value}</dd>
              </Fragment>
            ))}
          </dl>
        ) : null}
        {actions.map(({ column, value }) => (
          <div key={column.key} className="oks-phone-card-actions">
            {value}
          </div>
        ))}
      </CardBody>
    </Card>
  );
}
