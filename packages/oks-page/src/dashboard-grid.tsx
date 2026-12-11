"use client";
// The dashboard's cards in the person's own order and widths, and Edit dashboard mode (dashboard-edit.html and
// dashboard-cards.html, approved 11 Dec 2026). Cards move only after pressing Edit dashboard: each card gets a dashed outline and
// a small strip on its top edge (drag handle, wider or narrower, hide); on a phone, up and down arrows in place of the handle.
// Moving works with a pointer, a finger or the keyboard (oks-ui Sortable). "Add a card" lists the hidden cards to put back,
// the shown ones, and cards from plugins (none can offer one yet). The layout is saved for the person as they go.
import {
  arrangeDashboard,
  fillRows,
  moveDashboardCard,
  type DashboardCardSpec,
  type DashboardLayout,
  type DashboardSpan,
} from "@oks-page/core/dashboard-layout";
import { Button, Drawer, Sortable } from "oks-ui";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { announce, notify } from "./admin-notes";
import { request } from "./admin-request";

export interface DashboardItem extends DashboardCardSpec {
  title: string;
  /** One line about the card, in the Add a card panel. */
  about: string;
  icon: ReactNode;
  node: ReactNode;
}

const PATHS = {
  up: "M12 19V5 M6 11l6-6 6 6",
  down: "M12 5v14 M6 13l6 6 6-6",
  width: "M3 12h18 M7 8l-4 4 4 4 M17 8l4 4-4 4",
  hide: "M3 3l18 18 M10.6 10.6a2 2 0 0 0 2.8 2.8 M9.4 5.2A9.8 9.8 0 0 1 12 5c5 0 9 4.5 10 7a13 13 0 0 1-3 4.2 M6.4 6.4C4.3 7.8 2.8 9.9 2 12c1 2.5 5 7 10 7a9.6 9.6 0 0 0 5.6-1.6",
  grip: "M9 5h.01 M9 12h.01 M9 19h.01 M15 5h.01 M15 12h.01 M15 19h.01",
  plus: "M12 5v14 M5 12h14",
  check: "M5 12l5 5 9-10",
  puzzle: "M4 7h3a2 2 0 1 0 4 0h3v3a2 2 0 1 1 0 4v3h-3a2 2 0 1 0-4 0H4v-3a2 2 0 1 0 0-4z",
} as const;

function Glyph({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg viewBox="0 0 24 24" className="oks-d-btn-icon" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} />
    </svg>
  );
}

const WIDTH_WORDS: Record<DashboardSpan, string> = {
  3: "a quarter",
  4: "a third",
  6: "half",
  8: "two thirds",
  12: "the full width",
};

/** Whether the screen is phone-sized, where cards stack and move with arrows. */
function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 760px)");
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return narrow;
}

export function DashboardGrid({
  items,
  layout,
  editing,
  onLayout,
}: {
  items: DashboardItem[];
  layout: DashboardLayout;
  editing: boolean;
  onLayout: (next: DashboardLayout) => void;
}) {
  const known = new Map(items.map((i) => [i.key, i]));
  const { order, shown } = arrangeDashboard(items, layout);
  const shownKeys = shown.map((c) => c.key);
  const title = (key: string) => known.get(key)?.title ?? key;
  // The widths below 1280 px (small tiles two to a row) and below 1100 px (the other cards take the whole row), each row filled.
  const small = shown.map((c) => known.get(c.key)!.small === true);
  const mid = fillRows(shown.map((c, i) => (small[i] ? Math.max(6, c.span) : c.span)));
  const narrow = fillRows(shown.map((c, i) => (small[i] && c.span < 12 ? 6 : 12)));
  const fills = (i: number) => ({
    "data-fill": shown[i]!.fill,
    "data-fill-mid": mid[i],
    "data-fill-narrow": narrow[i],
  });

  const move = (key: string, to: number) =>
    onLayout(moveDashboardCard(layout, shownKeys, order, key, to));
  const hide = (key: string) => {
    onLayout({ ...layout, hidden: [...layout.hidden, key] });
    announce(`${title(key)} is hidden. Add a card puts it back.`);
  };
  const widen = (key: string, span: DashboardSpan) => {
    const spans = known.get(key)!.spans;
    const next = spans[(spans.indexOf(span) + 1) % spans.length]!;
    onLayout({ ...layout, span: { ...layout.span, [key]: next } });
    announce(`${title(key)} now takes ${WIDTH_WORDS[next]} of the row.`);
  };

  if (!editing)
    return (
      <div className="oks-d-grid">
        {shown.map((c, i) => (
          <div key={c.key} className="oks-d-cell" {...fills(i)}>
            {known.get(c.key)!.node}
          </div>
        ))}
      </div>
    );

  return (
    <Sortable
      layout="grid"
      aria-label="Your dashboard's cards"
      className="oks-d-grid"
      classNames={{ item: "oks-d-cell", handle: "oks-d-handle", content: "oks-d-cell-in" }}
      items={shown}
      getKey={(c) => c.key}
      getLabel={(c) => title(c.key)}
      labels={{ handle: (name) => `Move ${name}` }}
      onReorder={(_, m) => move(m.key, m.to)}
      renderItem={(c, state) => {
        const item = known.get(c.key)!;
        return (
          <div
            className="oks-d-editable"
            {...fills(state.index)}
            data-moving={state.isDragging || state.isLifted ? "true" : undefined}
          >
            <span className="oks-d-tools" role="group" aria-label={`${item.title}: change`}>
              <Button
                isIconOnly
                size="sm"
                variant="ghost"
                className="oks-d-phone-only"
                aria-label={`Move ${item.title} up`}
                isDisabled={state.index === 0}
                onPress={() => move(c.key, state.index - 1)}
              >
                <Glyph name="up" />
              </Button>
              <Button
                isIconOnly
                size="sm"
                variant="ghost"
                className="oks-d-phone-only"
                aria-label={`Move ${item.title} down`}
                isDisabled={state.index === shown.length - 1}
                onPress={() => move(c.key, state.index + 1)}
              >
                <Glyph name="down" />
              </Button>
              {item.spans.length > 1 ? (
                <Button
                  isIconOnly
                  size="sm"
                  variant="ghost"
                  className="oks-d-wide-only"
                  aria-label={`Make ${item.title} wider or narrower (now ${WIDTH_WORDS[c.span]})`}
                  onPress={() => widen(c.key, c.span)}
                >
                  <Glyph name="width" />
                </Button>
              ) : null}
              <Button
                isIconOnly
                size="sm"
                variant="ghost"
                aria-label={`Hide ${item.title}`}
                onPress={() => hide(c.key)}
              >
                <Glyph name="hide" />
              </Button>
            </span>
            {/* While editing, the card itself is only a picture: its links and buttons cannot be pressed or reached. */}
            <div className="oks-d-editable-card" inert>
              {item.node}
            </div>
          </div>
        );
      }}
    />
  );
}

/** "Add a card": a panel on the right (a sheet from the bottom on a phone) with the hidden cards to put back. */
export function AddCardPanel({
  isOpen,
  onClose,
  items,
  layout,
  onLayout,
}: {
  isOpen: boolean;
  onClose: () => void;
  items: DashboardItem[];
  layout: DashboardLayout;
  onLayout: (next: DashboardLayout) => void;
}) {
  const narrow = useNarrow();
  // Inside the admin, as the menu's drawer is, so the admin's look and type reach it.
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const findRoot = useCallback((mark: HTMLSpanElement | null) => {
    if (mark) setRoot(mark.closest<HTMLElement>(".oks-shell"));
  }, []);
  const { order, hidden } = arrangeDashboard(items, layout);
  const known = new Map(items.map((i) => [i.key, i]));
  // The shown list names the cards; the quick actions and the small numbers at the top are not repeated there.
  const shown = order.filter(
    (k) => !hidden.includes(k) && k !== "quick" && known.get(k)!.small !== true,
  );
  const put = (key: string) => {
    // Back at the end of the dashboard.
    onLayout({
      ...layout,
      order: [...order.filter((k) => k !== key), key],
      hidden: layout.hidden.filter((k) => k !== key),
    });
    announce(`${known.get(key)!.title} is back, at the end of your dashboard.`);
  };
  const row = (key: string, end: ReactNode) => {
    const item = known.get(key)!;
    return (
      <li key={key}>
        <span className="oks-d-tile">{item.icon}</span>
        <span className="oks-ac-words">
          <b>{item.title}</b>
          <small>{item.about}</small>
        </span>
        {end}
      </li>
    );
  };
  return (
    <>
      <span ref={findRoot} hidden />
      <Drawer
        isOpen={isOpen}
        onClose={onClose}
        title="Add a card"
        {...(root ? { container: root } : {})}
        position={narrow ? "bottom" : "end"}
        width={420}
        height="88vh"
        classNames={{ base: "oks-ac" }}
        actions={
          <p className="oks-ac-foot">
            Your layout is saved for you only. Reset to default puts every card back.
          </p>
        }
      >
        <div className="oks-ac-body">
          <p className="oks-ac-intro">
            Cards you hid, and later cards from your plugins. Press Add and the card goes to the end
            of your dashboard.
          </p>
          <h3 id="ac-hidden">Hidden cards</h3>
          {hidden.length === 0 ? (
            <p className="oks-ac-empty">
              No hidden cards. Hide one in Edit dashboard and it waits here.
            </p>
          ) : (
            <ul className="oks-ac-list" aria-labelledby="ac-hidden">
              {hidden.map((k) =>
                row(
                  k,
                  <Button
                    size="sm"
                    color="primary"
                    aria-label={`Add ${known.get(k)!.title}`}
                    startContent={<Glyph name="plus" />}
                    onPress={() => put(k)}
                  >
                    Add
                  </Button>,
                ),
              )}
            </ul>
          )}
          <h3 id="ac-shown">On your dashboard</h3>
          <ul className="oks-ac-list" aria-labelledby="ac-shown">
            {shown.map((k) =>
              row(
                k,
                <span className="oks-ac-on">
                  <Glyph name="check" />
                  Shown
                </span>,
              ),
            )}
          </ul>
          <h3 id="ac-plugins">From plugins</h3>
          <p className="oks-ac-empty oks-ac-plugins">
            <Glyph name="puzzle" />
            <span>
              <b>No plugin offers a card yet.</b> When a plugin you add has a card, such as orders
              or bookings, it shows here under the plugin&apos;s name.{" "}
              <a className="oks-d-link" href="/admin/plugins">
                See plugins
              </a>
            </span>
          </p>
        </div>
      </Drawer>
    </>
  );
}

/** Keeps the person's layout and saves each change as it is made. */
export function useDashboardLayout(first: DashboardLayout) {
  const [layout, setLayout] = useState(first);
  // One save after another, so a quick second change is never overwritten by the first one arriving late.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const send = (options: Parameters<typeof request>[1]) => {
    const next = queue.current.then(() => request("/api/admin/dashboard-layout", options));
    queue.current = next;
    return next;
  };
  const change = (next: DashboardLayout) => {
    setLayout(next);
    void send({ method: "PUT", json: next, fallback: "Your dashboard could not be saved." }).then(
      (answer) => {
        if (!answer.ok) notify(answer.message, "danger");
      },
    );
  };
  const reset = async () => {
    const answer = await send({
      method: "DELETE",
      fallback: "Your dashboard could not be reset.",
    });
    if (!answer.ok) {
      notify(answer.message, "danger");
      return;
    }
    setLayout({ order: [], hidden: [], span: {} });
    announce("Every card is back in its own place.");
  };
  return { layout, change, reset };
}
