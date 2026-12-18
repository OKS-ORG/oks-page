"use client";
// Themes › Menus as the approved board (themes-menus.html, themes-new-menu.html): every menu as a chip with how many
// items it has, the chosen menu with its items (drag to change the order, the pencil to change one, the cross to take
// it out with Undo), and a card to add pages, posts, categories and links. Every change is saved by itself; a save from
// an old version is refused by the server and the person is told. New menu opens a window: a name, where it shows, and
// whether it starts empty or as a copy.
import type { MenuChoices, MenuItem, MenuSummary, MenuView } from "@oks-page/core";
import { Modal, ScreenHead } from "@oks-page/admin";
import {
  Alert,
  Button,
  Checkbox,
  Chip,
  EmptyState,
  RadioGroupField,
  SegmentedControl,
  SwitchField,
  Tab,
  Tabs,
  TextField,
  Tooltip,
} from "oks-ui";
import { useMemo, useRef, useState, type DragEvent, type FormEvent, type ReactNode } from "react";
import { adminMove, adminReload, useLeaveGuard } from "./admin-navigation";
import { request } from "./admin-request";
import { EditorIcon, type EditorIconName } from "./editor-icons";
import {
  addItem,
  canIndent,
  canMoveDown,
  canMoveUp,
  canOutdent,
  countItems,
  indent,
  moveDown,
  moveTo,
  moveUp,
  outdent,
  patchItem,
  pointedAt,
  removeItem,
  type DropSpot,
} from "./menu-tree";
import { navIcon } from "./nav-icons";

const newId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 20);
const ADDRESS = /^(\/(?!\/)\S*|https?:\/\/\S+|mailto:\S+|tel:[+0-9 ()-]+)$/i;
const SHOWN_IN_ALREADY = 3;

interface Place {
  key: string;
  where: string;
  shows: string;
}
type AddTab = "page" | "post" | "term" | "link";
type SaveState = "saved" | "waiting" | "saving" | "problem";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const placeIcon = (shows: string | null): EditorIconName =>
  shows === "primary" ? "top" : shows === "footer" ? "bottom" : "hidden";

export function MenusScreen({
  menus,
  menu,
  choices,
  places,
  themeName,
  siteName,
}: {
  menus: MenuSummary[];
  menu: MenuView | null;
  choices: MenuChoices;
  places: Place[];
  themeName: string;
  siteName: string;
}) {
  const key = menu?.place ?? "";
  const [items, setItems] = useState<MenuItem[]>(menu?.items ?? []);
  const [save, setSave] = useState<SaveState>("saved");
  const [problem, setProblem] = useState<{ text: string; conflict: boolean } | null>(null);
  const [removed, setRemoved] = useState<{
    label: string;
    stays: string;
    before: MenuItem[];
  } | null>(null);
  const [justRemoved, setJustRemoved] = useState<string[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ id: string; where: DropSpot } | null>(null);
  const dragging = useRef<string | null>(null);

  const latest = useRef(items);
  const version = useRef(menu?.updatedAt ?? 0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const busy = useRef(false);
  const again = useRef(false);

  // Leaving before the last change is saved asks first.
  useLeaveGuard(save !== "saved");

  const entryById = useMemo(() => new Map(choices.entries.map((e) => [e.id, e])), [choices]);
  const termById = useMemo(() => new Map(choices.terms.map((t) => [t.id, t])), [choices]);
  const place = places.find((p) => p.key === menu?.shows) ?? null;
  const count = countItems(items);

  async function flush() {
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    setSave("saving");
    setProblem(null);
    const answer = await request<{ updatedAt?: number }>(`/api/admin/menus/${key}`, {
      method: "PUT",
      json: { items: latest.current, updatedAt: version.current },
      fallback: "It could not be saved.",
    });
    busy.current = false;
    if (!answer.ok) {
      again.current = false;
      setSave("problem");
      setProblem({ text: answer.message, conflict: answer.status === 409 });
      return;
    }
    version.current = answer.body?.updatedAt ?? version.current;
    if (again.current) {
      again.current = false;
      return flush();
    }
    setSave("saved");
  }

  const edit = (next: MenuItem[], keepUndo = false) => {
    setItems(next);
    latest.current = next;
    if (!keepUndo) setRemoved(null);
    setSave("waiting");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 500);
  };

  const aim = (item: MenuItem): { icon: EditorIconName; text: string } => {
    if (item.kind === "entry") {
      const entry = entryById.get(item.entryId ?? "");
      if (!entry) return { icon: "page", text: "Not published, so visitors do not see it" };
      if (entry.slug === "home") return { icon: "home", text: "Home page" };
      return { icon: "page", text: `${entry.type === "post" ? "Post" : "Page"} · /${entry.slug}` };
    }
    if (item.kind === "term") {
      const term = termById.get(item.termId ?? "");
      return term
        ? {
            icon: "tag",
            text: `${term.kind === "tag" ? "Tag" : "Category"} · /${term.kind}/${term.slug}`,
          }
        : { icon: "tag", text: "A category that was deleted" };
    }
    if (item.url === "/") return { icon: "home", text: "Home page" };
    return { icon: "external", text: `Link · ${(item.url ?? "").replace(/^https?:\/\//, "")}` };
  };

  const staysWhere = (item: MenuItem): string => {
    if (item.kind === "entry")
      return entryById.get(item.entryId ?? "")?.type === "post"
        ? "The post is still in Posts."
        : "The page is still in Pages.";
    if (item.kind === "term") return "It is still in Categories and tags.";
    return "";
  };

  function remove(item: MenuItem) {
    const before = latest.current;
    edit(removeItem(before, item.id));
    setRemoved({ label: item.label, stays: staysWhere(item), before });
    const pointed = item.entryId ?? item.termId;
    if (pointed) setJustRemoved((list) => [pointed, ...list.filter((id) => id !== pointed)]);
    if (editing === item.id) setEditing(null);
  }

  // ----- drag to change the order; to the right of the middle of a row puts the item under it

  const onDragStart = (event: DragEvent, id: string) => {
    dragging.current = id;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", id);
  };
  const onDragOver = (event: DragEvent<HTMLDivElement>, id: string) => {
    if (!dragging.current || dragging.current === id) return;
    event.preventDefault();
    const box = event.currentTarget.getBoundingClientRect();
    const lower = event.clientY > box.top + box.height / 2;
    const where: DropSpot =
      lower && event.clientX > box.left + 72 ? "inside" : lower ? "after" : "before";
    if (drop?.id !== id || drop.where !== where) setDrop({ id, where });
  };
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    const id = dragging.current;
    if (id && drop) {
      const next = moveTo(latest.current, id, drop.id, drop.where);
      if (next !== latest.current) edit(next);
    }
    dragging.current = null;
    setDrop(null);
  };
  const onDragEnd = () => {
    dragging.current = null;
    setDrop(null);
  };

  const editPanel = (item: MenuItem) => (
    <div className="oks-mn-edit">
      <TextField
        label="Label"
        value={item.label}
        maxLength={80}
        onChange={(next) => edit(patchItem(latest.current, item.id, { label: next }))}
      />
      {item.kind === "url" ? (
        <>
          <TextField
            label="Address"
            value={item.url ?? ""}
            maxLength={500}
            onChange={(next) => edit(patchItem(latest.current, item.id, { url: next.trim() }))}
          />
          <SwitchField
            label="Opens in a new tab"
            labelPlacement="right"
            checked={item.newTab === true}
            onChange={(on) => edit(patchItem(latest.current, item.id, { newTab: on }))}
          />
        </>
      ) : null}
      <div className="oks-mn-edit-moves">
        <Button
          size="sm"
          variant="bordered"
          aria-label={`Move up: ${item.label}`}
          isDisabled={!canMoveUp(items, item.id)}
          onPress={() => edit(moveUp(latest.current, item.id))}
        >
          Up
        </Button>
        <Button
          size="sm"
          variant="bordered"
          aria-label={`Move down: ${item.label}`}
          isDisabled={!canMoveDown(items, item.id)}
          onPress={() => edit(moveDown(latest.current, item.id))}
        >
          Down
        </Button>
        <Button
          size="sm"
          variant="bordered"
          aria-label={`Make a sub-item: ${item.label}`}
          isDisabled={!canIndent(items, item.id)}
          onPress={() => edit(indent(latest.current, item.id))}
        >
          Under the one above
        </Button>
        <Button
          size="sm"
          variant="bordered"
          aria-label={`Move out: ${item.label}`}
          isDisabled={!canOutdent(items, item.id)}
          onPress={() => edit(outdent(latest.current, item.id))}
        >
          Move out
        </Button>
      </div>
      <div className="oks-mn-edit-end">
        <Button size="sm" variant="ghost" color="danger" onPress={() => remove(item)}>
          Remove from menu
        </Button>
        <Button size="sm" color="primary" onPress={() => setEditing(null)}>
          Done
        </Button>
      </div>
    </div>
  );

  const rows = (level: MenuItem[], depth: number): ReactNode => (
    <ul className="oks-mn-list" data-depth={depth}>
      {level.map((item) => {
        const target = aim(item);
        return (
          <li key={item.id}>
            <div
              className={`oks-mn-row${drop?.id === item.id ? ` is-drop-${drop.where}` : ""}${editing === item.id ? " is-editing" : ""}`}
              onDragOver={(event) => onDragOver(event, item.id)}
              onDrop={onDrop}
            >
              <span
                className="oks-mn-grip"
                draggable
                onDragStart={(event) => onDragStart(event, item.id)}
                onDragEnd={onDragEnd}
                title="Drag to move"
              >
                <EditorIcon name="grip" />
              </span>
              <span className="oks-mn-text">
                <strong>{item.label}</strong>
                <span className="oks-mn-aim">
                  <EditorIcon name={target.icon} />
                  <span>{target.text}</span>
                </span>
              </span>
              {item.kind === "url" && item.newTab ? (
                <Chip size="sm" variant="soft" className="oks-mn-newtab">
                  Opens in a new tab
                </Chip>
              ) : null}
              <span className="oks-mn-actions">
                <Button
                  isIconOnly
                  size="sm"
                  variant="ghost"
                  aria-label={`Change: ${item.label}`}
                  aria-expanded={editing === item.id}
                  onPress={() => setEditing(editing === item.id ? null : item.id)}
                >
                  <EditorIcon name="pencil" />
                </Button>
                <Tooltip
                  content={
                    <span className="oks-mn-tip">
                      <strong>Remove from menu</strong>
                      {item.kind === "url" ? null : (
                        <span>
                          {item.kind === "term"
                            ? "It stays on your website"
                            : `The ${entryById.get(item.entryId ?? "")?.type === "post" ? "post" : "page"} stays on your website`}
                        </span>
                      )}
                    </span>
                  }
                >
                  <Button
                    isIconOnly
                    size="sm"
                    variant="ghost"
                    className="oks-mn-remove"
                    aria-label={`Remove: ${item.label}`}
                    onPress={() => remove(item)}
                  >
                    <EditorIcon name="close" />
                  </Button>
                </Tooltip>
              </span>
            </div>
            {editing === item.id ? editPanel(item) : null}
            {item.children.length > 0 ? rows(item.children, depth + 1) : null}
          </li>
        );
      })}
    </ul>
  );

  // ----- the windows

  const [making, setMaking] = useState(false);
  const [changing, setChanging] = useState(false);
  const [deleting, setDeleting] = useState(false);

  return (
    <div className="oks-themes oks-mn">
      <ScreenHead
        title="Themes"
        subtitle="How your website looks to visitors. Changing theme keeps all your pages, posts and pictures."
      />
      <Tabs
        aria-label="Website"
        variant="underlined"
        color="primary"
        selectedKey="menus"
        className="oks-themes-tabs"
      >
        <Tab
          key="themes"
          href="/admin/themes"
          titleValue="Themes"
          title={
            <span className="oks-themes-tab">
              {navIcon("themes")}
              Themes
            </span>
          }
        />
        <Tab
          key="menus"
          titleValue="Menus"
          title={
            <span className="oks-themes-tab">
              {navIcon("menus")}
              Menus
            </span>
          }
        />
      </Tabs>

      <nav className="oks-mn-chips" aria-label="Menus">
        {menus.map((m) => (
          <Button
            key={m.key}
            href={`/admin/menus?menu=${m.key}`}
            variant="bordered"
            color={m.key === key ? "primary" : "default"}
            aria-current={m.key === key ? "page" : undefined}
            className={m.key === key ? "oks-mn-chip is-current" : "oks-mn-chip"}
            startContent={<EditorIcon name={placeIcon(m.shows)} />}
          >
            {m.label}
            <span className="oks-mn-chip-count">{m.key === key ? count : m.count}</span>
          </Button>
        ))}
        <Button
          variant="bordered"
          className="oks-mn-chip oks-mn-new"
          startContent={<EditorIcon name="plus" />}
          onPress={() => setMaking(true)}
        >
          New menu
        </Button>
      </nav>

      {menu ? (
        <div className="oks-mn-body">
          <section className="oks-mn-card oks-mn-main" aria-labelledby="mn-title">
            <div className="oks-mn-head">
              <div>
                <h2 id="mn-title">{menu.label}</h2>
                <p className="oks-mn-where">
                  <EditorIcon name={place ? "pin" : "hidden"} />
                  {place ? `Shows ${place.shows} in ${themeName}` : "Not on the website yet"}
                </p>
              </div>
              <div className="oks-mn-head-actions">
                <Button
                  size="sm"
                  variant="bordered"
                  aria-label="Change the name and place"
                  startContent={<EditorIcon name="pencil" />}
                  onPress={() => setChanging(true)}
                >
                  Change
                </Button>
                {place ? (
                  <span className="oks-mn-preview">
                    <Button
                      href="/"
                      target="_blank"
                      rel="noopener"
                      size="sm"
                      variant="bordered"
                      startContent={<EditorIcon name="eye" />}
                    >
                      Preview
                    </Button>
                  </span>
                ) : null}
              </div>
            </div>

            {items.length > 0 ? (
              <div className="oks-mn-strip" aria-hidden="true">
                <span className="oks-mn-strip-site">{siteName}</span>
                <span className="oks-mn-strip-links">
                  {items.map((item) => (
                    <span key={item.id}>
                      {item.label}
                      {item.children.length > 0 ? <EditorIcon name="down" /> : null}
                    </span>
                  ))}
                </span>
              </div>
            ) : null}

            {problem ? (
              <Alert
                color="danger"
                title={problem.conflict ? "Not saved" : "This change was not saved"}
                description={problem.text}
                endContent={
                  problem.conflict ? (
                    <Button size="sm" variant="bordered" onPress={() => adminReload()}>
                      Reload the menu
                    </Button>
                  ) : undefined
                }
              />
            ) : null}

            {items.length === 0 ? (
              <EmptyState
                title="This menu is empty."
                description="Tick pages in Add to the menu, or add a link."
              />
            ) : (
              <div className="oks-mn-tree" onDragLeave={() => setDrop(null)}>
                {rows(items, 1)}
                <p className="oks-mn-hint">
                  <EditorIcon name="grip" />
                  Drag to change the order. Drag to the right to put an item under another one.
                </p>
              </div>
            )}

            {removed ? (
              <div className="oks-mn-undo" role="status">
                <EditorIcon name="ok" />
                <p>
                  <strong>{`“${removed.label}” removed from the menu.`}</strong>
                  {removed.stays ? ` ${removed.stays}` : ""}
                </p>
                <Button
                  size="sm"
                  variant="link"
                  onPress={() => {
                    edit(removed.before);
                    setRemoved(null);
                  }}
                >
                  Undo
                </Button>
              </div>
            ) : null}

            <div className="oks-mn-foot">
              <span className={`oks-mn-state is-${save}`} role="status">
                {save === "saved" ? <EditorIcon name="ok" /> : null}
                {save === "saved"
                  ? "Saved"
                  : save === "problem"
                    ? "Not saved"
                    : save === "saving"
                      ? "Saving…"
                      : "Changes not saved yet"}
              </span>
              <Button
                size="sm"
                variant="ghost"
                color="danger"
                startContent={<EditorIcon name="trash" />}
                onPress={() => setDeleting(true)}
              >
                Delete this menu
              </Button>
            </div>
          </section>

          <AddCard
            items={items}
            choices={choices}
            justRemoved={justRemoved}
            onAdd={(more) => edit(more.reduce((list, item) => addItem(list, item), latest.current))}
          />
        </div>
      ) : (
        <section className="oks-mn-card">
          <EmptyState
            title="There are no menus."
            description="Choose New menu above, then choose where it shows on your website."
          />
        </section>
      )}

      <MenuWindow
        isOpen={making}
        onClose={() => setMaking(false)}
        menus={menus}
        places={places}
        themeName={themeName}
        current={menu ? { key: menu.place, label: menu.label, count } : null}
      />
      {menu ? (
        <MenuWindow
          isOpen={changing}
          onClose={() => setChanging(false)}
          menus={menus}
          places={places}
          themeName={themeName}
          editing={{ key: menu.place, label: menu.label, shows: menu.shows }}
          current={null}
        />
      ) : null}
      {menu ? (
        <DeleteWindow
          isOpen={deleting}
          onClose={() => setDeleting(false)}
          menuKey={menu.place}
          label={menu.label}
          place={place}
        />
      ) : null}
    </div>
  );
}

// ----- Add to the menu

function AddCard({
  items,
  choices,
  justRemoved,
  onAdd,
}: {
  items: MenuItem[];
  choices: MenuChoices;
  justRemoved: string[];
  onAdd: (items: MenuItem[]) => void;
}) {
  const [tab, setTab] = useState<AddTab>("page");
  const [search, setSearch] = useState("");
  const [ticked, setTicked] = useState<string[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [linkLabel, setLinkLabel] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [linkNewTab, setLinkNewTab] = useState(false);
  const [problem, setProblem] = useState("");

  const inMenu = pointedAt(items);
  const words = { page: "pages", post: "posts", term: "categories and tags", link: "links" };
  const options = useMemo(() => {
    if (tab === "term")
      return choices.terms.map((t) => ({
        id: t.id,
        title: t.name,
        address: `/${t.kind}/${t.slug}`,
        kind: "term" as const,
      }));
    return choices.entries
      .filter((e) => (tab === "post" ? e.type === "post" : e.type !== "post"))
      .map((e) => ({
        id: e.id,
        title: e.title,
        address: e.slug === "home" ? "/" : `/${e.slug}`,
        kind: "entry" as const,
      }));
  }, [choices, tab]);
  const query = search.trim().toLowerCase();
  const found = options.filter(
    (o) => !query || o.title.toLowerCase().includes(query) || o.address.includes(query),
  );
  const notIn = found
    .filter((o) => !inMenu.has(o.id))
    .sort(
      (a, b) =>
        Number(justRemoved.includes(b.id)) - Number(justRemoved.includes(a.id)) ||
        a.title.localeCompare(b.title),
    );
  const already = found.filter((o) => inMenu.has(o.id));
  const chosen = ticked.filter((id) => notIn.some((o) => o.id === id));
  const noun =
    tab === "page" ? ["page", "pages"] : tab === "post" ? ["post", "posts"] : ["item", "items"];

  const choose = (next: AddTab) => {
    setTab(next);
    setTicked([]);
    setSearch("");
    setProblem("");
  };

  function addTicked() {
    if (countItems(items) + chosen.length > 100)
      return setProblem("A menu may have at most 100 items.");
    onAdd(
      chosen.map((id) => {
        const option = options.find((o) => o.id === id)!;
        return option.kind === "term"
          ? { id: newId(), label: option.title, kind: "term", termId: id, children: [] }
          : { id: newId(), label: option.title, kind: "entry", entryId: id, children: [] };
      }),
    );
    setTicked([]);
  }

  function addLink(event: FormEvent) {
    event.preventDefault();
    setProblem("");
    if (!linkLabel.trim()) return setProblem("Give the link a label.");
    if (!ADDRESS.test(linkUrl.trim()))
      return setProblem("The address must start with /, https://, http://, mailto: or tel:.");
    if (countItems(items) >= 100) return setProblem("A menu may have at most 100 items.");
    onAdd([
      {
        id: newId(),
        label: linkLabel.trim(),
        kind: "url",
        url: linkUrl.trim(),
        ...(linkNewTab ? { newTab: true } : {}),
        children: [],
      },
    ]);
    setLinkLabel("");
    setLinkUrl("");
    setLinkNewTab(false);
  }

  return (
    <section className="oks-mn-card oks-mn-add" aria-labelledby="mn-add-title">
      <h2 id="mn-add-title">Add to the menu</h2>
      <SegmentedControl
        aria-label="What to add"
        className="oks-mn-kinds"
        options={[
          { value: "page", label: "Pages" },
          { value: "post", label: "Posts" },
          { value: "term", label: "Categories" },
          { value: "link", label: "Link" },
        ]}
        value={tab}
        onChange={(value) => choose(value as AddTab)}
      />
      {tab === "link" ? (
        <form className="oks-mn-link" aria-label="Add a link" onSubmit={addLink}>
          <TextField
            label="Label of the link"
            value={linkLabel}
            maxLength={80}
            onChange={setLinkLabel}
          />
          <TextField
            label="Address of the link"
            placeholder="https://"
            value={linkUrl}
            maxLength={500}
            onChange={setLinkUrl}
          />
          <SwitchField
            label="Opens in a new tab"
            labelPlacement="right"
            checked={linkNewTab}
            onChange={setLinkNewTab}
          />
          {problem ? <Alert color="danger" description={problem} /> : null}
          <Button type="submit" color="primary" fullWidth startContent={<EditorIcon name="plus" />}>
            Add link
          </Button>
        </form>
      ) : (
        <>
          <TextField
            aria-label={`Search ${words[tab]}`}
            placeholder={`Search ${words[tab]}…`}
            startIcon={<EditorIcon name="search" />}
            value={search}
            onChange={setSearch}
          />
          <h3 className="oks-mn-group">
            Not in this menu <span className="oks-mn-count">{notIn.length}</span>
          </h3>
          {notIn.length === 0 ? (
            <p className="oks-mn-none">
              {query ? "Nothing found." : `All your ${words[tab]} are in this menu.`}
            </p>
          ) : (
            <ul className="oks-mn-picks">
              {notIn.map((o) => (
                <li key={o.id}>
                  <Checkbox
                    label={
                      <span className="oks-mn-pick">
                        <span className="oks-mn-pick-title">{o.title}</span>
                        {justRemoved.includes(o.id) ? (
                          <span className="oks-mn-just">Just removed</span>
                        ) : (
                          <span className="oks-mn-pick-address">{o.address}</span>
                        )}
                      </span>
                    }
                    checked={ticked.includes(o.id)}
                    onChange={(on) =>
                      setTicked((list) => (on ? [...list, o.id] : list.filter((id) => id !== o.id)))
                    }
                  />
                </li>
              ))}
            </ul>
          )}
          {already.length > 0 ? (
            <>
              <div className="oks-mn-group oks-mn-group-row">
                <h3>
                  Already in this menu <span className="oks-mn-count">{already.length}</span>
                </h3>
                {already.length > SHOWN_IN_ALREADY ? (
                  <Button
                    isIconOnly
                    size="sm"
                    variant="ghost"
                    aria-label={showAll ? "Show fewer" : "Show all"}
                    aria-expanded={showAll}
                    className={showAll ? "oks-mn-more is-open" : "oks-mn-more"}
                    onPress={() => setShowAll(!showAll)}
                  >
                    <EditorIcon name="down" />
                  </Button>
                ) : null}
              </div>
              <ul className="oks-mn-picks is-in">
                {(showAll ? already : already.slice(0, SHOWN_IN_ALREADY)).map((o, i, list) => (
                  <li key={o.id}>
                    <Checkbox
                      label={
                        <span className="oks-mn-pick">
                          <span className="oks-mn-pick-title">{o.title}</span>
                          {!showAll && i === list.length - 1 && already.length > list.length ? (
                            <span className="oks-mn-pick-address">{`+ ${already.length - list.length} more`}</span>
                          ) : null}
                        </span>
                      }
                      checked
                      disabled
                    />
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {problem ? <Alert color="danger" description={problem} /> : null}
          <Button
            color="primary"
            fullWidth
            isDisabled={chosen.length === 0}
            startContent={<EditorIcon name="plus" />}
            onPress={addTicked}
          >
            {chosen.length === 0
              ? `Tick ${noun[1]} to add`
              : `Add ${plural(chosen.length, noun[0]!, noun[1]!)}`}
          </Button>
        </>
      )}
      <p className="oks-mn-note">
        <EditorIcon name="info" />
        {tab === "link"
          ? "A link can go to another website, to an email address (mailto:) or to a phone number (tel:)."
          : `New ${words[tab]} are never added to a menu by themselves. You choose here which ${words[tab]} people see in the menu.`}
      </p>
    </section>
  );
}

// ----- New menu, and Name and place

function MenuWindow({
  isOpen,
  onClose,
  menus,
  places,
  themeName,
  current,
  editing,
}: {
  isOpen: boolean;
  onClose: () => void;
  menus: MenuSummary[];
  places: Place[];
  themeName: string;
  /** For New menu: the menu on screen, offered as "A copy of". */
  current: { key: string; label: string; count: number } | null;
  /** For Name and place: the menu being changed. */
  editing?: { key: string; label: string; shows: string | null };
}) {
  const [name, setName] = useState(editing?.label ?? "");
  const [where, setWhere] = useState(editing?.shows ?? "");
  const [start, setStart] = useState("empty");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  const nowIn = (placeKey: string) =>
    menus.find((m) => m.shows === placeKey && m.key !== editing?.key);
  const close = () => {
    setProblem("");
    onClose();
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    setProblem("");
    if (!name.trim()) return setProblem("Give the menu a name.");
    setBusy(true);
    const answer = editing
      ? await request(`/api/admin/menus/${editing.key}`, {
          method: "PATCH",
          json: { name: name.trim(), place: where || null },
          fallback: "It could not be saved.",
        })
      : await request<{ key?: string }>("/api/admin/menus", {
          method: "POST",
          json: {
            name: name.trim(),
            place: where || null,
            ...(start === "copy" && current ? { copyOf: current.key } : {}),
          },
          fallback: "The menu could not be made.",
        });
    setBusy(false);
    if (!answer.ok) return setProblem(answer.message);
    onClose();
    if (editing) adminReload();
    else adminMove(`/admin/menus?menu=${(answer.body as { key?: string } | undefined)?.key ?? ""}`);
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={close}
      title={editing ? "Name and place" : "New menu"}
      actions={
        <>
          <Button variant="bordered" onPress={close}>
            Cancel
          </Button>
          <Button type="submit" form="oks-menu-form" color="primary" isDisabled={busy}>
            {editing ? "Save" : "Create menu"}
          </Button>
        </>
      }
    >
      <form id="oks-menu-form" className="oks-mn-window" onSubmit={submit}>
        {editing ? null : (
          <p className="oks-mn-window-intro">
            Make a list of links, then choose where visitors see it.
          </p>
        )}
        <TextField
          label="Menu name"
          description="Only you see this name. Visitors see the links."
          value={name}
          maxLength={60}
          autoFocus
          onChange={setName}
        />
        <RadioGroupField
          label="Where it shows"
          name="mn-where"
          className="oks-mn-places"
          value={where}
          onChange={setWhere}
          description={`The places your theme, ${themeName}, has. Picking a used place swaps the menus; the one taken off is kept with all its links.`}
          options={[
            {
              value: "",
              label: (
                <span className="oks-mn-place">
                  <EditorIcon name="hidden" />
                  <span>
                    <strong>Not on the website yet</strong>
                    <small>Keep it ready and put it in a place later</small>
                  </span>
                </span>
              ),
            },
            ...places.map((p) => {
              const there = nowIn(p.key);
              return {
                value: p.key,
                label: (
                  <span className="oks-mn-place">
                    <EditorIcon name={placeIcon(p.key)} />
                    <span>
                      <strong>{p.where}</strong>
                      <small>{there ? `${there.label} is here now` : "No menu here now"}</small>
                    </span>
                  </span>
                ),
              };
            }),
          ]}
        />
        {!editing && current ? (
          <RadioGroupField
            label="Start with"
            name="mn-start"
            className="oks-mn-starts"
            value={start}
            onChange={setStart}
            options={[
              {
                value: "empty",
                label: (
                  <span className="oks-mn-place">
                    <span>
                      <strong>An empty menu</strong>
                      <small>Add links next</small>
                    </span>
                  </span>
                ),
              },
              {
                value: "copy",
                label: (
                  <span className="oks-mn-place">
                    <span>
                      <strong>{`A copy of ${current.label}`}</strong>
                      <small>{`Its ${plural(current.count, "link", "links")}, to change`}</small>
                    </span>
                  </span>
                ),
              },
            ]}
          />
        ) : null}
        {problem ? <Alert color="danger" description={problem} /> : null}
      </form>
    </Modal>
  );
}

function DeleteWindow({
  isOpen,
  onClose,
  menuKey,
  label,
  place,
}: {
  isOpen: boolean;
  onClose: () => void;
  menuKey: string;
  label: string;
  place: Place | null;
}) {
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  async function remove() {
    setBusy(true);
    const answer = await request(`/api/admin/menus/${menuKey}`, {
      method: "DELETE",
      fallback: "The menu could not be deleted.",
    });
    setBusy(false);
    if (!answer.ok) return setProblem(answer.message);
    onClose();
    adminMove("/admin/menus");
  }
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Delete ${label}?`}
      actions={
        <>
          <Button variant="bordered" onPress={onClose}>
            Keep it
          </Button>
          <Button color="danger" isDisabled={busy} onPress={() => void remove()}>
            Delete menu
          </Button>
        </>
      }
    >
      <div className="oks-mn-window">
        <p>
          {`Its links go away. Your pages, posts and categories stay on your website.${place ? ` Visitors no longer see a menu ${place.shows}.` : ""}`}
        </p>
        {problem ? <Alert color="danger" description={problem} /> : null}
      </div>
    </Modal>
  );
}
