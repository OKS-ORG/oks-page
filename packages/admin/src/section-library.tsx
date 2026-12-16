// The page builder's section library (board builder-sections) and its "Save to your section library" window (board
// builder-save-section). The library lists the theme's ready sections, the site's saved sections and its synced
// sections, each drawn as a small picture of the page with the site's own style sheets (frames without scripts), and
// puts the one chosen at the place of the blue + that opened it. Saving keeps a section by name for every page; "Keep
// it synced" makes it one section shown in many places (a `linked-section` block), changed once for all of them.
import type { Block } from "@oks-page/content-safety";
import { pageCss, writeBlocks } from "@oks-page/renderer";
import { Button, RadioGroupField, SelectField, TextField } from "oks-ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "./modal.js";

/** A ready section from the theme in use. */
export interface ReadySection {
  key: string;
  name: string;
  group: string;
  blocks: Block[];
}
/** A section the owner saved, as a copy to change on each page, or synced (the same everywhere). */
export interface SavedSectionItem {
  id: string;
  name: string;
  group: string;
  synced: boolean;
  blocks: Block[];
}
export interface SectionLibraryData {
  /** The library's groups, in order, with the names people see. */
  groups: { value: string; label: string }[];
  ready: ReadySection[];
  saved: SavedSectionItem[];
  /** Whether this person may save sections (they belong to the site design). */
  canSave: boolean;
  /** Where a synced section is changed for every page: this, then the section's id. */
  editHref: string;
}
export type LibraryChoice =
  | { kind: "ready"; item: ReadySection }
  | { kind: "copy"; item: SavedSectionItem }
  | { kind: "synced"; item: SavedSectionItem }
  | { kind: "empty" };

/** What the pictures need to look like the page: its style sheets, and the boxes around its content. */
export interface PreviewLook {
  /** The page's style sheets (links and style elements). */
  head: string;
  /** The attributes of the page's html element (its light or dark theme). */
  htmlAttrs: string;
  bodyClass: string;
  /** The boxes the content sits in on the page, outermost first, as opening and closing tags. */
  open: string;
  close: string;
  css: string;
  sizes: readonly string[];
}

const PAGE_WIDTH = 1280;
const escapeAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

const PATHS: Record<string, string> = {
  search: "M3 10a7 7 0 1 0 14 0a7 7 0 1 0-14 0M21 21l-6-6",
  plus: "M12 5v14M5 12h14",
  link: "M9 15l6-6M11 6l.46-.54a5 5 0 0 1 7.07 7.07l-.53.47M13 18l-.4.53a5.07 5.07 0 0 1-7.12 0a4.97 4.97 0 0 1 0-7.07l.52-.46",
  bookmark: "M18 7v14l-6-4l-6 4V7a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4z",
  grid: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
};
function Glyph({ name }: { name: string }) {
  return (
    <svg
      className="oks-lib-glyph"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name] ?? PATHS["grid"]} />
    </svg>
  );
}

/** A section drawn as the page draws it, shrunk to the card: a page 1280 px wide, scaled to fit. */
export function SectionPicture({ blocks, look }: { blocks: Block[]; look: PreviewLook }) {
  const box = useRef<HTMLDivElement>(null);
  const doc = useMemo(() => {
    const html = writeBlocks(blocks).html;
    const css = pageCss(blocks, look.sizes);
    return `<!doctype html><html ${look.htmlAttrs}><head><meta charset="utf-8">${look.head}<style>html,body{margin:0!important;overflow:hidden!important}body{pointer-events:none}${look.css}${css}</style></head><body class="${escapeAttr(look.bodyClass)}">${look.open}<article data-oks-builder-content="">${html}</article>${look.close}</body></html>`;
  }, [blocks, look]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => el.style.setProperty("--oks-lib-k", String(el.clientWidth / PAGE_WIDTH));
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return (
    <div ref={box} className="oks-lib-pic">
      <iframe
        title=""
        aria-hidden="true"
        tabIndex={-1}
        sandbox="allow-same-origin"
        srcDoc={doc}
        loading="lazy"
      />
    </div>
  );
}

interface Item {
  key: string;
  name: string;
  group: string;
  blocks: Block[];
  tag: "" | "Saved" | "Synced";
  choice: LibraryChoice;
}

export function SectionLibrary(props: {
  isOpen: boolean;
  onClose: () => void;
  data: SectionLibraryData;
  /** The name of the section the new one goes below, or null at the top of the page. */
  after: string | null;
  look: PreviewLook;
  onChoose: (choice: LibraryChoice) => void;
}) {
  const { data } = props;
  const [category, setCategory] = useState("all");
  const [query, setQuery] = useState("");
  // The search starts empty the next time the library opens.
  const close = () => {
    setQuery("");
    props.onClose();
  };
  const choose = (choice: LibraryChoice) => {
    setQuery("");
    props.onChoose(choice);
  };
  const items: Item[] = useMemo(
    () => [
      ...data.ready.map((r): Item => ({
        key: `ready:${r.key}`,
        name: r.name,
        group: r.group,
        blocks: r.blocks,
        tag: "",
        choice: { kind: "ready", item: r },
      })),
      ...data.saved.map((s): Item => ({
        key: `saved:${s.id}`,
        name: s.name,
        group: s.group,
        blocks: s.blocks,
        tag: s.synced ? "Synced" : "Saved",
        choice: s.synced ? { kind: "synced", item: s } : { kind: "copy", item: s },
      })),
    ],
    [data],
  );
  const inCategory = (c: string, i: Item) =>
    c === "all" ||
    (c === "mine" ? i.tag === "Saved" : c === "synced" ? i.tag === "Synced" : i.group === c);
  const count = (c: string) => items.filter((i) => inCategory(c, i)).length;
  const groups = data.groups.filter((g) => count(g.value) > 0);
  const wanted = query.trim().toLowerCase();
  const shown = items.filter(
    (i) => inCategory(category, i) && i.name.toLowerCase().includes(wanted),
  );
  const categories: { value: string; label: string; icon?: string }[] = [
    { value: "all", label: "All sections", icon: "grid" },
    ...groups,
    { value: "mine", label: "My saved sections", icon: "bookmark" },
    { value: "synced", label: "Synced sections", icon: "link" },
  ];
  const nameOfCategory = categories.find((c) => c.value === category)?.label ?? "All sections";
  return (
    <Modal
      isOpen={props.isOpen}
      onClose={close}
      title="Add a section"
      closeLabel="Close the section library"
      zIndex={1000}
      classNames={{ base: "oks-lib", body: "oks-lib-body" }}
    >
      <div className="oks-lib-top">
        <p className="oks-lib-where">
          {props.after
            ? `It goes below “${props.after}”, in your site's style.`
            : "It goes at the top of the page, in your site's style."}
        </p>
        <TextField
          aria-label="Search sections"
          size="sm"
          placeholder="Search sections"
          startIcon={<Glyph name="search" />}
          value={query}
          onChange={setQuery}
          className="oks-lib-search"
        />
      </div>
      <div className="oks-lib-main">
        <nav aria-label="Kinds of section" className="oks-lib-nav">
          {categories.map((c) => (
            <Button
              key={c.value}
              variant="ghost"
              size="sm"
              className="oks-lib-cat"
              data-on={category === c.value ? "" : undefined}
              aria-pressed={category === c.value}
              onPress={() => setCategory(c.value)}
            >
              {c.icon ? (
                <Glyph name={c.icon} />
              ) : (
                <span className="oks-lib-dot" aria-hidden="true" />
              )}
              <span className="oks-lib-catname">{c.label}</span>
              <span className="oks-lib-count">{count(c.value)}</span>
            </Button>
          ))}
          <Button
            variant="bordered"
            size="sm"
            className="oks-lib-empty"
            startContent={<Glyph name="plus" />}
            onPress={() => choose({ kind: "empty" })}
          >
            Empty section
          </Button>
        </nav>
        <section aria-label={nameOfCategory} className="oks-lib-cards">
          {shown.length === 0 ? (
            <p className="oks-lib-none">
              {wanted
                ? `No section is called “${query.trim()}”.`
                : category === "mine"
                  ? "No saved sections yet. Choose a section on a page and press Save as my section."
                  : category === "synced"
                    ? "No synced sections yet. Save a section and choose Keep it synced."
                    : "Nothing here yet."}
            </p>
          ) : (
            <ul>
              {shown.map((i) => (
                <li key={i.key} className="oks-lib-card">
                  {props.isOpen ? <SectionPicture blocks={i.blocks} look={props.look} /> : null}
                  <div className="oks-lib-foot">
                    <b>{i.name}</b>
                    {i.tag ? (
                      <span className="oks-lib-tag" data-tag={i.tag}>
                        {i.tag === "Synced" ? <Glyph name="link" /> : <Glyph name="bookmark" />}
                        {i.tag}
                      </span>
                    ) : null}
                  </div>
                  <Button
                    color="primary"
                    size="sm"
                    className="oks-lib-add"
                    aria-label={`Add this section: ${i.name}`}
                    onPress={() => choose(i.choice)}
                  >
                    Add this section
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Modal>
  );
}

/** "Save to your section library": a name, a group, and how it is added to other pages. */
export function SaveSectionWindow(props: {
  block: Block | null;
  /** A name to start from (the section's heading). */
  suggested: string;
  groups: { value: string; label: string }[];
  look: PreviewLook;
  onClose: () => void;
  onSaved: (saved: SavedSectionItem) => void;
}) {
  // A new window for each section (the editor gives it a new key), so it starts fresh.
  const [name, setName] = useState(props.suggested);
  const [group, setGroup] = useState("other");
  const [how, setHow] = useState<"copy" | "synced">("copy");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const open = props.block !== null;
  const save = async () => {
    if (!props.block) return;
    if (!name.trim()) return setProblem("Give the section a name.");
    setBusy(true);
    setProblem("");
    try {
      const r = await fetch("/api/admin/sections", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          group,
          synced: how === "synced",
          blocks: [props.block],
        }),
      });
      const body = (await r.json()) as {
        section?: { id: string; name: string; group: string; synced: boolean };
        error?: { message?: string };
      };
      if (!r.ok || !body.section)
        return setProblem(body.error?.message ?? "The section was not saved. Try again.");
      props.onSaved({ ...body.section, blocks: [props.block] });
    } catch {
      setProblem("The section was not saved. Check the connection and try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      isOpen={open}
      onClose={props.onClose}
      title="Save to your section library"
      zIndex={1000}
      classNames={{ base: "oks-savesec", body: "oks-savesec-body" }}
      actions={
        <>
          <Button variant="bordered" onPress={props.onClose}>
            Cancel
          </Button>
          <Button color="primary" isLoading={busy} onPress={() => void save()}>
            Save section
          </Button>
        </>
      }
    >
      {props.block ? (
        <div className="oks-savesec-pic">
          <SectionPicture blocks={[props.block]} look={props.look} />
        </div>
      ) : null}
      <TextField label="Name" value={name} onChange={setName} maxLength={80} />
      <SelectField
        native
        label="Group"
        placeholderOption={null}
        value={group}
        onChange={(value) => setGroup(String(value))}
        options={props.groups.map((g) => ({ value: g.value, label: g.label }))}
      />
      <RadioGroupField
        label="When you add it to another page"
        value={how}
        onChange={(value) => setHow(value === "synced" ? "synced" : "copy")}
        options={[
          {
            value: "copy",
            label: (
              <span className="oks-savesec-how">
                <b>Add a copy</b>
                <small>Each page can change its own copy freely.</small>
              </span>
            ),
          },
          {
            value: "synced",
            label: (
              <span className="oks-savesec-how">
                <b>Keep it synced</b>
                <small>Change it once and it changes on every page that uses it.</small>
              </span>
            ),
          },
        ]}
      />
      <p className="oks-savesec-note">It shows in Add a section, on every page of the site.</p>
      {problem ? (
        <p role="alert" className="oks-savesec-problem">
          {problem}
        </p>
      ) : null}
    </Modal>
  );
}
