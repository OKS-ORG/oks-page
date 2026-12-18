"use client";
// Site parts (step 337, boards builder-site-parts and builder-post-layout): the page builder working on the parts that
// many pages share. Left: the headers and footers ("Around every page") and the page layouts, each with where it shows.
// Middle: the part or layout drawn by the server in the theme, filled from a real item ("Preview with"); every change is
// kept as a draft a moment later and the canvas is drawn again in place. A card says where it shows: "Show on" and
// "Except" rules, header options, the item it is previewed with, and (for a layout pages may choose) whether new pages
// are offered it. Publish shows all changed parts at once. Opening another part never reloads the page. A popup (step
// 338, board builder-popup) is drawn over a dimmed page; its card says when it opens, where, how often, between which
// dates and whether on phones.
import { Modal } from "@oks-page/admin";
import {
  Button,
  Chip,
  DatePickerField,
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownTrigger,
  RadioGroupField,
  SegmentedControl,
  SelectField,
  SwitchField,
  TextField,
} from "oks-ui";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { request } from "./admin-request";
import { EditorIcon } from "./editor-icons";

const LayoutEditor = dynamic(() =>
  import("@oks-page/admin/layout-editor").then((m) => m.LayoutEditor),
);
type Blocks = ComponentProps<typeof LayoutEditor>["initialBlocks"];

export interface PartRow {
  key: string;
  title: string;
  /** Where it shows when it has no rules ("Whole site", "All posts"). */
  usual: string;
  /** How many published pages use it, when known. */
  count: number | null;
  /** For a part made as a variant: the part it takes the place of. */
  replaces: string | null;
  hasDraft: boolean;
  /** The theme changed this part since the owner changed it (a theme update): keep theirs or use the new one. */
  outdated?: boolean;
  /** A saved section's group in the section library. */
  group?: string;
  /** Made by the owner (not from the theme), so it can be deleted. */
  made?: boolean;
}
export interface RuleChoice {
  value: string;
  label: string;
}
export interface PreviewItem {
  value: string;
  label: string;
  /** The kind of item: "post", "page", a content type, "archive" or "search". */
  type: string;
}
interface Rule {
  kind: string;
  value?: string;
}
interface Place {
  show: Rule[];
  except: Rule[];
  replaces?: string;
  options?: { sticky?: boolean; shrink?: boolean };
  offer?: boolean;
  popup?: Popup;
}
interface Popup {
  on: boolean;
  open: "time" | "scroll" | "leave" | "click";
  seconds: number;
  often: "once" | "day" | "visit";
  from?: string;
  to?: string;
  phone: boolean;
}
const POPUP_START: Popup = { on: false, open: "time", seconds: 8, often: "once", phone: true };
const OPEN_WORDS: Record<Popup["open"], string> = {
  time: "after some time",
  scroll: "half way down",
  leave: "when leaving",
  click: "from a button",
};
interface Props {
  themeId: string;
  themeName: string;
  rows: PartRow[];
  initialKey: string;
  initialBlocks: unknown[];
  initialPlace: Place | null;
  rules: Record<string, Place>;
  /** Every rule the owner may pick, "kind:value" ("category:recipes") with its words ("Category · Recipes"). */
  ruleChoices: RuleChoice[];
  items: PreviewItem[];
  /** The content types without a layout of their own, for New. */
  types: RuleChoice[];
  /** The section library's groups, for renaming a saved section. */
  sectionGroups: RuleChoice[];
  /** The section library in the builder (step 345). */
  sectionLibrary?: ComponentProps<typeof LayoutEditor>["sectionLibrary"];
}

const ruleValue = (r: Rule) => (r.value ? `${r.kind}:${r.value}` : r.kind);
const ruleOf = (value: string): Rule => {
  const at = value.indexOf(":");
  return at < 0 ? { kind: value } : { kind: value.slice(0, at), value: value.slice(at + 1) };
};
const isSection = (key: string) => key.startsWith("sections/");
const sectionId = (key: string) => key.slice("sections/".length);
const sectionUrl = (key: string) => `/api/admin/sections/${encodeURIComponent(sectionId(key))}`;
const frameOf = (key: string, item: string) =>
  isSection(key)
    ? `/admin/builder/frame?section=${encodeURIComponent(sectionId(key))}`
    : `/admin/builder/frame?layout=${encodeURIComponent(key)}${item ? `&with=${encodeURIComponent(item)}` : ""}`;
const nameOf = (key: string) => key.slice(key.indexOf("/") + 1);
const isFooter = (row: PartRow) => (row.replaces ?? nameOf(row.key)).includes("footer");
const isHeader = (row: PartRow) => (row.replaces ?? nameOf(row.key)).includes("header");
const isPopup = (key: string) => key.startsWith("parts/popup-");

/** The kind of item a page layout is filled with (as the frame picks it). */
function itemType(key: string): string {
  const name = nameOf(key);
  if (name === "single" || name.startsWith("single-post")) return "post";
  if (name.startsWith("single-")) return name.slice(7).split("-")[0]!;
  if (name === "archive" || name.startsWith("list-")) return "archive";
  if (name === "search") return "search";
  return "page";
}

export function SitePartsScreen(props: Props) {
  const [key, setKey] = useState(props.initialKey);
  const [blocks, setBlocks] = useState(props.initialBlocks);
  const [rows, setRows] = useState(props.rows);
  const [rules, setRules] = useState(props.rules);
  const [item, setItem] = useState("");
  const [cardOpen, setCardOpenNow] = useState(true);
  // History and the card sit at the same place: opening one closes the other (step 344).
  const [historyShut, setHistoryShut] = useState(0);
  // Bumped when the part's blocks are replaced from outside the builder ("Use the new one").
  const [fresh, setFresh] = useState(0);
  /** "Keep mine" or "Use the new one" after a theme update changed the part. */
  const settleUpdate = async (action: "keep-mine" | "reset") => {
    const answer = await request(`/api/admin/themes/${props.themeId}/layout`, {
      method: "POST",
      json: { action, key },
    });
    if (!answer.ok) {
      setMessage(answer.message);
      return;
    }
    setRows((list) => list.map((r) => (r.key === key ? { ...r, outdated: false } : r)));
    if (action === "keep-mine") {
      setMessage("Your version is kept.");
      return;
    }
    const got = await request<{
      layout: { draft: unknown[] | null; published: unknown[] | null; theme: unknown[] | null };
    }>(`/api/admin/themes/${props.themeId}/layout?key=${encodeURIComponent(key)}`);
    if (got.ok && got.body) {
      const l = got.body.layout;
      const start = l.draft ?? l.published ?? l.theme ?? [];
      lastSaved.current = JSON.stringify(start);
      setBlocks(start);
      setFresh((n) => n + 1);
    }
    setMessage("The theme's new version is used now. Yours is in History.");
  };
  // The pages that use the synced section opened (its card lists them).
  const [uses, setUses] = useState<{ id: string; type: string; title: string }[] | null>(null);
  // How many site parts (headers, footers, page layouts, other sections) link it.
  const [inParts, setInParts] = useState(0);
  useEffect(() => {
    if (!isSection(props.initialKey)) return;
    void request<{ entries: { id: string; type: string; title: string }[]; places: unknown[] }>(
      sectionUrl(props.initialKey),
    ).then((got) => {
      if (got.ok && got.body) {
        setUses(got.body.entries);
        setInParts(got.body.places.length);
      }
    });
  }, [props.initialKey]);
  // A synced section is drawn in the browser (no server slot): each change is kept as a draft a moment later.
  const sectionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const setCardOpen = useCallback((open: boolean) => {
    setCardOpenNow(open);
    if (open) setHistoryShut((n) => n + 1);
  }, []);
  const onHistoryChange = useCallback((open: boolean) => {
    if (open) setCardOpenNow(false);
  }, []);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [making, setMaking] = useState(false);
  // A saved section being renamed, or about to be deleted.
  const [renaming, setRenaming] = useState<{ name: string; group: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [removing, setRemoving] = useState(false);
  /** Deletes a part the owner made; pages that chose it go back to their usual layout. */
  const deleteMade = async () => {
    const answer = await request(`/api/admin/themes/${props.themeId}/layout`, {
      method: "POST",
      json: { action: "delete", key },
    });
    setRemoving(false);
    if (!answer.ok) {
      setMessage(answer.message);
      return;
    }
    const name = row.title;
    const left = rows.filter((r) => r.key !== key);
    setRows(left);
    await open(left.find((r) => r.key === "parts/header")?.key ?? left[0]!.key);
    setMessage(`"${name}" is deleted.`);
  };
  const renameSection = async () => {
    if (!renaming) return;
    const answer = await request(sectionUrl(key), { method: "PATCH", json: renaming });
    if (!answer.ok) {
      setMessage(answer.message);
      return;
    }
    const next = renaming;
    setRows((list) =>
      list.map((r) => (r.key === key ? { ...r, title: next.name, group: next.group } : r)),
    );
    setRenaming(null);
    setMessage("The name is saved.");
  };
  const deleteSection = async () => {
    const answer = await request(sectionUrl(key), { method: "DELETE" });
    setDeleting(false);
    if (!answer.ok) {
      setMessage(answer.message);
      return;
    }
    const name = row.title;
    const left = rows.filter((r) => r.key !== key);
    setRows(left);
    await open(left.find((r) => r.key === "parts/header")?.key ?? left[0]!.key);
    setMessage(`"${name}" is deleted. Every page that used it keeps a copy.`);
  };
  const [barSlot, setBarSlot] = useState<HTMLElement | null>(null);
  const lastSaved = useRef(JSON.stringify(props.initialBlocks));
  const keyRef = useRef(key);
  useEffect(() => {
    keyRef.current = key;
  }, [key]);

  const row = rows.find((r) => r.key === key) ?? rows[0]!;
  const place: Place = rules[key] ?? { show: [], except: [] };
  const frame = frameOf(key, item);
  const draft = rows.some((r) => r.hasDraft);

  /** Keeps the blocks as a draft when they changed. */
  const saveDraft = useCallback(
    async (next: unknown[]) => {
      const text = JSON.stringify(next);
      if (text === lastSaved.current) return true;
      setSaving(true);
      const answer = isSection(keyRef.current)
        ? await request(sectionUrl(keyRef.current), { method: "PUT", json: { blocks: next } })
        : await request(`/api/admin/themes/${props.themeId}/layout`, {
            method: "PUT",
            json: { key: keyRef.current, blocks: next },
          });
      setSaving(false);
      if (!answer.ok) {
        setMessage(answer.message);
        return false;
      }
      lastSaved.current = text;
      setMessage("");
      setRows((list) => list.map((r) => (r.key === keyRef.current ? { ...r, hasDraft: true } : r)));
      return true;
    },
    [props.themeId],
  );

  /** The builder's canvas: the draft saved, then the slot drawn again by the server. */
  const serverDraw = useCallback(
    async (next: unknown[]) => {
      if (!(await saveDraft(next))) return null;
      const { drawnSlot } = await import("@oks-page/admin/layout-editor");
      return drawnSlot(frameOf(keyRef.current, item));
    },
    [saveDraft, item],
  );

  // History (step 344, board builder-history): the part's published versions; one is looked at on the canvas and
  // "Restore this version" puts it back as a change, kept as a draft like every other change.
  const history = useMemo(
    () => ({
      status: "published",
      emptyWords: "Nothing published yet. Each publish adds a version here.",
      footWords: "The last 20 published versions of each part are kept.",
      list: async () => {
        const answer = await request<{
          versions?: { id: string; publishedAt: number; publishedBy: string }[];
        }>(
          isSection(key)
            ? sectionUrl(key)
            : `/api/admin/themes/${props.themeId}/layout?key=${encodeURIComponent(key)}`,
        );
        if (!answer.ok) return null;
        return (answer.body?.versions ?? []).map((v) => ({
          id: v.id,
          createdAt: new Date(v.publishedAt).toISOString(),
          authorName: v.publishedBy,
          status: "published",
          summary: "Published",
        }));
      },
      read: async (id: string) => {
        const answer = await request<{
          version?: { id: string; publishedAt: number; publishedBy: string; blocks: unknown[] };
        }>(
          isSection(key)
            ? `${sectionUrl(key)}?view=${encodeURIComponent(id)}`
            : `/api/admin/themes/${props.themeId}/layout?key=${encodeURIComponent(key)}&view=${encodeURIComponent(id)}`,
        );
        const v = answer.ok ? answer.body?.version : undefined;
        return v
          ? {
              id: v.id,
              createdAt: new Date(v.publishedAt).toISOString(),
              authorName: v.publishedBy,
              status: "published",
              blocks: v.blocks as Blocks,
            }
          : null;
      },
    }),
    [props.themeId, key],
  );

  /** Opens another part: its blocks are read first, so the screen stays until the next one is ready. */
  const open = async (next: string) => {
    if (next === key) return;
    if (isSection(next)) {
      const got = await request<{
        section: { draft: unknown[] | null; published: unknown[] };
        entries: { id: string; type: string; title: string }[];
        places: unknown[];
      }>(sectionUrl(next));
      if (!got.ok || !got.body) {
        setMessage(got.message);
        return;
      }
      const start = got.body.section.draft ?? got.body.section.published;
      lastSaved.current = JSON.stringify(start);
      setUses(got.body.entries);
      setInParts(got.body.places.length);
      setBlocks(start);
      setItem("");
      setKey(next);
      setCardOpen(true);
      window.history.replaceState(null, "", `/admin/site-parts?key=${encodeURIComponent(next)}`);
      return;
    }
    const answer = await request<{
      layout: { draft: unknown[] | null; published: unknown[] | null; theme: unknown[] | null };
      place: Place | null;
    }>(`/api/admin/themes/${props.themeId}/layout?key=${encodeURIComponent(next)}`);
    if (!answer.ok || !answer.body) {
      setMessage(answer.message);
      return;
    }
    const l = answer.body.layout;
    const start = l.draft ?? l.published ?? l.theme ?? [];
    lastSaved.current = JSON.stringify(start);
    setBlocks(start);
    setItem("");
    setKey(next);
    setCardOpen(true);
    window.history.replaceState(null, "", `/admin/site-parts?key=${encodeURIComponent(next)}`);
  };

  const saveRules = async (next: Place) => {
    setRules((all) => ({ ...all, [key]: next }));
    const answer = await request<{ place: Place | null }>(
      `/api/admin/themes/${props.themeId}/layout`,
      { method: "POST", json: { action: "rules", key, place: next } },
    );
    if (!answer.ok) setMessage(answer.message);
  };

  const publish = async () => {
    setSaving(true);
    const answer = await request(`/api/admin/themes/${props.themeId}/layouts`, {
      method: "POST",
      json: { action: "publish" },
    });
    setSaving(false);
    if (!answer.ok) setMessage(answer.message);
    else {
      setRows((list) => list.map((r) => ({ ...r, hasDraft: false })));
      setMessage("Published. Every page that uses these parts shows the changes now.");
    }
  };

  const labelOf = (r: Rule) =>
    props.ruleChoices.find((c) => c.value === ruleValue(r))?.label ?? ruleValue(r);
  /** "Whole site except Home", "All posts · 48 posts". */
  const lineOf = (r: PartRow) => {
    const p = rules[r.key];
    if (isPopup(r.key)) {
      const pop = p?.popup ?? POPUP_START;
      const where = p && p.show.length > 0 ? p.show.map(labelOf).join(", ") : "not shown yet";
      return pop.on
        ? `On · ${pop.open === "time" ? `after ${pop.seconds} s` : OPEN_WORDS[pop.open]} · ${where}`
        : `Off · ${where}`;
    }
    if (!p || p.show.length === 0) return r.replaces ? "Not shown yet: add a rule" : r.usual;
    const shown = p.show.map(labelOf).join(", ");
    const except = p.except.length > 0 ? ` except ${p.except.map(labelOf).join(", ")}` : "";
    return `${shown}${except}`;
  };
  /** Who takes some of this part's places: "Home uses "Header · on the photo" instead." */
  const winners = useMemo(() => {
    const out: string[] = [];
    for (const other of rows) {
      if (other.key === key) continue;
      const p = rules[other.key];
      if (!p || p.show.length === 0) continue;
      const sameFamily = row.key.startsWith("parts/")
        ? other.replaces === (row.replaces ?? nameOf(row.key)) ||
          (row.replaces !== null && nameOf(other.key) === row.replaces)
        : other.key.startsWith("templates/");
      if (!sameFamily) continue;
      const words = p.show.map(labelOf).join(", ");
      out.push(`${words} ${p.show.length > 1 ? "use" : "uses"} "${other.title}".`);
    }
    return out;
  }, [rows, rules, key]); // eslint-disable-line react-hooks/exhaustive-deps

  const choices = (current: string) => [
    ...props.ruleChoices.filter((c) => c.value === current),
    ...props.ruleChoices.filter((c) => c.value !== current),
  ];
  const ruleRow = (list: "show" | "except", rule: Rule, i: number) => (
    <div className="oks-sp-rule" key={`${list}-${i}`}>
      <Chip size="sm" variant="soft" color={list === "show" ? "success" : "danger"}>
        {list === "show" ? "Show on" : "Except"}
      </Chip>
      <SelectField
        native
        aria-label={list === "show" ? "Show on" : "Except"}
        placeholderOption={null}
        value={ruleValue(rule)}
        options={choices(ruleValue(rule))}
        onChange={(value) => {
          const next = {
            ...place,
            [list]: place[list].map((r, j) => (j === i ? ruleOf(String(value)) : r)),
          };
          void saveRules(next);
        }}
      />
      <Button
        isIconOnly
        variant="ghost"
        aria-label={`Remove the rule ${labelOf(rule)}`}
        onPress={() => void saveRules({ ...place, [list]: place[list].filter((_, j) => j !== i) })}
      >
        <EditorIcon name="trash" />
      </Button>
    </div>
  );

  const addRule = (
    <Dropdown placement="bottom">
      <DropdownTrigger>
        <Button variant="bordered" className="oks-sp-add" startContent={<EditorIcon name="plus" />}>
          Add a rule
        </Button>
      </DropdownTrigger>
      <DropdownMenu
        aria-label="Add a rule"
        onAction={(which) => {
          const list = String(which) === "except" ? "except" : "show";
          const first = props.ruleChoices.find((c) => c.value !== "site") ?? props.ruleChoices[0]!;
          const add =
            list === "show" && place.show.length === 0 ? ruleOf("site") : ruleOf(first.value);
          void saveRules({ ...place, [list]: [...place[list], add] });
        }}
      >
        <DropdownItem key="show">Show on…</DropdownItem>
        <DropdownItem key="except">Except…</DropdownItem>
      </DropdownMenu>
    </Dropdown>
  );
  const pop = place.popup ?? POPUP_START;
  const savePopup = (next: Partial<Popup>) => {
    const merged: Popup = { ...pop, ...next };
    if (next.from === "") delete merged.from;
    if (next.to === "") delete merged.to;
    void saveRules({ ...place, popup: merged });
  };
  const link = `#${nameOf(key)}`;
  const popupCard = (
    <section className="oks-sp-card oks-sp-popup" aria-label="Popup settings">
      <header>
        <h2>Popup</h2>
        <Chip size="sm" variant="soft" color={pop.on ? "success" : "default"}>
          {pop.on ? "On" : "Off"}
        </Chip>
        <Button
          isIconOnly
          variant="ghost"
          aria-label="Close Popup settings"
          onPress={() => setCardOpen(false)}
        >
          <EditorIcon name="close" />
        </Button>
      </header>
      <SwitchField
        label="Show this popup"
        labelPlacement="left"
        checked={pop.on}
        onChange={(on) => savePopup({ on })}
      />
      <div className="oks-sp-group">
        <h3>When it opens</h3>
        <RadioGroupField
          aria-label="When it opens"
          value={pop.open}
          onChange={(open) => savePopup({ open: open as Popup["open"] })}
          options={[
            { value: "time", label: "After some time" },
            { value: "scroll", label: "After scrolling half way down the page" },
            { value: "leave", label: "When a visitor is about to leave (computers only)" },
            { value: "click", label: "When a button is clicked" },
          ]}
        />
        {pop.open === "time" ? (
          <SegmentedControl
            aria-label="Seconds after the page opens"
            fullWidth
            value={String(pop.seconds)}
            onChange={(value) => savePopup({ seconds: Number(value) })}
            options={[3, 8, 15, 30].map((n) => ({ value: String(n), label: `${n} s` }))}
          />
        ) : null}
        {pop.open === "click" ? (
          <p className="oks-sp-note">
            Give a button on any page the link <code>{link}</code>. Your other buttons and links to
            it open the popup too.
            <Button
              size="sm"
              variant="bordered"
              onPress={() => void navigator.clipboard?.writeText(link)}
            >
              Copy the link
            </Button>
          </p>
        ) : null}
      </div>
      <div className="oks-sp-group">
        <h3>Where</h3>
        {place.show.length === 0 && place.except.length === 0 ? (
          <p className="oks-sp-usual">Not shown anywhere yet. Add a rule to say where.</p>
        ) : null}
        {place.show.map((r, i) => ruleRow("show", r, i))}
        {place.except.map((r, i) => ruleRow("except", r, i))}
        {addRule}
      </div>
      <div className="oks-sp-group">
        <h3>How often</h3>
        <SegmentedControl
          aria-label="How often"
          fullWidth
          value={pop.often}
          onChange={(often) => savePopup({ often: often as Popup["often"] })}
          options={[
            { value: "once", label: "Once" },
            { value: "day", label: "Once a day" },
            { value: "visit", label: "Every visit" },
          ]}
        />
      </div>
      <div className="oks-sp-group">
        <h3>Dates</h3>
        <DatePickerField
          aria-label="Dates"
          range
          rangeTrigger="dual"
          clearable
          displayFormat="pretty"
          labels={{ start: "First day", end: "Last day" }}
          value={{ start: pop.from ?? "", end: pop.to ?? "" }}
          onChange={(value) => {
            const range = typeof value === "string" ? { start: value, end: "" } : value;
            savePopup({ from: range.start.slice(0, 10), to: range.end.slice(0, 10) });
          }}
          onClear={() => savePopup({ from: "", to: "" })}
        />
      </div>
      <div className="oks-sp-phone">
        <SwitchField
          label="Show on phone"
          labelPlacement="left"
          checked={pop.phone}
          onChange={(phone) => savePopup({ phone })}
        />
      </div>
      <p className="oks-sp-info">
        Visitors can always close it with ×, Esc or a click outside. On phone it opens as a small
        bar at the bottom.
      </p>
      <div className="oks-sp-update-actions">
        <Button size="sm" variant="bordered" color="danger" onPress={() => setRemoving(true)}>
          Delete this popup
        </Button>
      </div>
    </section>
  );

  const sectionCard = (
    <section className="oks-sp-card" aria-label="Where it shows">
      <header>
        <h2>Where it shows</h2>
        <Button
          isIconOnly
          variant="ghost"
          aria-label="Close Where it shows"
          onPress={() => setCardOpen(false)}
        >
          <EditorIcon name="close" />
        </Button>
      </header>
      <p className="oks-sp-usual">
        {row.usual === "Added as a copy" && !uses?.length && inParts === 0
          ? "Pages get a copy of it, so changes here reach new copies only."
          : uses === null
            ? "Reading the pages that use it…"
            : uses.length === 0 && inParts === 0
              ? "No page uses it yet. Add it to a page from the section library (+)."
              : `${[
                  uses.length > 0
                    ? `On ${uses.length === 1 ? "1 page" : `${uses.length} pages`}`
                    : "",
                  inParts > 0
                    ? `${uses.length > 0 ? "in" : "In"} ${inParts === 1 ? "1 site part" : `${inParts} site parts`}`
                    : "",
                ]
                  .filter(Boolean)
                  .join(" and ")}. Publish shows your changes everywhere it is.`}
      </p>
      {uses && uses.length > 0 ? (
        <ul className="oks-sp-uses">
          {uses.slice(0, 8).map((u) => (
            <li key={u.id}>
              <a
                href={`/admin/${u.type === "post" ? "posts" : u.type === "page" ? "pages" : `content/${u.type}`}/${u.id}`}
              >
                {u.title || "(no title)"}
              </a>
            </li>
          ))}
          {uses.length > 8 ? <li>{`and ${uses.length - 8} more`}</li> : null}
        </ul>
      ) : null}
      <div className="oks-sp-update-actions">
        <Button
          size="sm"
          variant="bordered"
          onPress={() => setRenaming({ name: row.title, group: row.group ?? "other" })}
        >
          Rename
        </Button>
        <Button size="sm" variant="bordered" color="danger" onPress={() => setDeleting(true)}>
          Delete
        </Button>
      </div>
    </section>
  );

  const card = !cardOpen ? null : isPopup(key) ? (
    popupCard
  ) : isSection(key) ? (
    sectionCard
  ) : (
    <section className="oks-sp-card" aria-label="Where it shows">
      <header>
        <h2>Where it shows</h2>
        <Button
          isIconOnly
          variant="ghost"
          aria-label="Close Where it shows"
          onPress={() => setCardOpen(false)}
        >
          <EditorIcon name="close" />
        </Button>
      </header>
      {row.outdated ? (
        <div className="oks-sp-update" role="note">
          <p>
            <b>{`${props.themeName} has a new version of this part.`}</b> You changed it before the
            update. Keep yours, or use the new one (yours stays in History).
          </p>
          <div className="oks-sp-update-actions">
            <Button size="sm" variant="bordered" onPress={() => void settleUpdate("keep-mine")}>
              Keep mine
            </Button>
            <Button size="sm" color="primary" onPress={() => void settleUpdate("reset")}>
              Use the new one
            </Button>
          </div>
        </div>
      ) : null}
      {place.show.length === 0 && place.except.length === 0 ? (
        <p className="oks-sp-usual">
          {row.replaces
            ? "Not shown anywhere yet. Add a rule to say where."
            : `${row.usual}. Add a rule to change it.`}
        </p>
      ) : null}
      {place.show.map((r, i) => ruleRow("show", r, i))}
      {place.except.map((r, i) => ruleRow("except", r, i))}
      {addRule}
      {winners.length > 0 ? <p className="oks-sp-note">{winners.join(" ")}</p> : null}
      {key.startsWith("parts/") && isHeader(row) ? (
        <div className="oks-sp-group">
          <h3>Header options</h3>
          <SwitchField
            label="Stick to the top when scrolling"
            labelPlacement="left"
            checked={place.options?.sticky === true}
            onChange={(on) => void saveRules({ ...place, options: on ? { sticky: true } : {} })}
          />
          <SwitchField
            label="Shrink when scrolling"
            labelPlacement="left"
            disabled={place.options?.sticky !== true}
            checked={place.options?.shrink === true}
            onChange={(on) => void saveRules({ ...place, options: { sticky: true, shrink: on } })}
          />
        </div>
      ) : null}
      {key.startsWith("templates/") ? (
        <div className="oks-sp-group">
          <h3>Preview with</h3>
          <SelectField
            native
            aria-label="Preview with"
            placeholderOption={null}
            value={item}
            options={[
              { value: "", label: "The newest one" },
              ...props.items.filter((i) => i.type === itemType(key)),
            ]}
            onChange={(value) => setItem(String(value))}
          />
          {nameOf(key).startsWith("custom-") ? (
            <SwitchField
              label="Offer for new pages"
              labelPlacement="left"
              checked={place.offer !== false}
              onChange={(on) => void saveRules({ ...place, offer: on })}
            />
          ) : null}
        </div>
      ) : null}
      {row.made ? (
        <div className="oks-sp-update-actions">
          <Button size="sm" variant="bordered" color="danger" onPress={() => setRemoving(true)}>
            {`Delete this ${key.startsWith("templates/") ? "layout" : "part"}`}
          </Button>
        </div>
      ) : null}
    </section>
  );

  const listRow = (r: PartRow) => {
    const editing = r.key === key;
    const line = lineOf(r);
    return (
      <li key={r.key}>
        <Button
          variant="ghost"
          className="oks-sp-row"
          data-editing={editing ? "true" : undefined}
          aria-current={editing ? "true" : undefined}
          onPress={() => void open(r.key)}
        >
          <span className="oks-sp-row-in">
            <span className="oks-sp-icon" aria-hidden="true">
              <EditorIcon
                name={
                  isPopup(r.key)
                    ? "popup"
                    : isSection(r.key)
                      ? "block"
                      : r.key.startsWith("parts/")
                        ? isFooter(r)
                          ? "footer"
                          : "header"
                        : "layout"
                }
              />
            </span>
            <span className="oks-sp-words">
              <b>{r.title}</b>
              <small>
                {r.count !== null && r.count > 0
                  ? `${line} · ${r.count} ${r.count === 1 ? "page" : "pages"}`
                  : line}
              </small>
            </span>
            {editing ? (
              <span className="oks-sp-editing">Editing</span>
            ) : r.hasDraft ? (
              <span className="oks-sp-draft">Draft</span>
            ) : null}
          </span>
        </Button>
      </li>
    );
  };

  const side = (
    <nav className="oks-sp-side" aria-label="Site parts">
      <div className="oks-sp-head">
        <span>
          <b>Site parts</b>
          <small>Shared by many pages</small>
        </span>
        <Button
          variant="bordered"
          startContent={<EditorIcon name="plus" />}
          onPress={() => setMaking(true)}
        >
          New
        </Button>
      </div>
      <p className="oks-sp-intro">Change a part once and every page that uses it changes.</p>
      <h3>Around every page</h3>
      <ul>{rows.filter((r) => r.key.startsWith("parts/") && !isPopup(r.key)).map(listRow)}</ul>
      <h3>Page layouts</h3>
      <ul>{rows.filter((r) => r.key.startsWith("templates/")).map(listRow)}</ul>
      <h3>Saved sections</h3>
      {rows.some((r) => isSection(r.key)) ? (
        <ul>{rows.filter((r) => isSection(r.key)).map(listRow)}</ul>
      ) : (
        <p className="oks-sp-none">
          None yet. In a page, a section&apos;s menu › Save as my section.
        </p>
      )}
      <h3>Popups</h3>
      {rows.some((r) => isPopup(r.key)) ? (
        <ul>{rows.filter((r) => isPopup(r.key)).map(listRow)}</ul>
      ) : (
        <p className="oks-sp-none">None yet. New › A popup makes one.</p>
      )}
      <p className="oks-sp-theme">
        {`These come from your theme, ${props.themeName}. Your changes stay when the theme updates.`}
      </p>
    </nav>
  );

  return (
    <div className="oks-editor oks-sp" data-editor="layout" data-panel="closed">
      <header className="oks-editbar">
        <a className="oks-editbar-back" href="/admin/themes" aria-label="Back to Themes">
          <EditorIcon name="back" />
          <span aria-hidden="true">Themes</span>
        </a>
        <span className="oks-editbar-line" aria-hidden="true" />
        <div className="oks-editbar-doc">
          <h1>{`${isPopup(key) ? "Popup" : "Site parts"} · ${row.title}`}</h1>
          <span className="oks-editbar-saved" data-status={draft ? "draft" : "published"}>
            <span className="oks-editbar-dot" aria-hidden="true" />
            <span className="oks-editbar-state">
              {draft ? "Changes not published" : "Published"}
            </span>
            {saving ? " · Saving…" : " · saved"}
          </span>
        </div>
        <div className="oks-editbar-grow" />
        <div className="oks-editbar-tools" ref={setBarSlot} />
        <div className="oks-editbar-grow" />
        {cardOpen ? null : (
          <Button variant="bordered" className="oks-editbar-more" onPress={() => setCardOpen(true)}>
            {isPopup(key) ? "Popup settings" : "Where it shows"}
          </Button>
        )}
        {isSection(key) ? null : (
          <Button
            variant="bordered"
            className="oks-editbar-more"
            href={`/admin/site-editor/preview?theme=${props.themeId}&layout=${encodeURIComponent(key)}`}
            target="_blank"
            startContent={<EditorIcon name="eye" />}
          >
            Preview
          </Button>
        )}
        <Button
          color="primary"
          className="oks-sp-publish"
          isDisabled={saving || !draft}
          onPress={() => void publish()}
        >
          Publish
        </Button>
      </header>
      {message ? (
        <p className="oks-sp-message" role="status">
          {message}
        </p>
      ) : null}
      <div className="oks-edit" data-editor="layout">
        <div className="oks-edit-main">
          <div className="oks-layout-wrap">
            <LayoutEditor
              key={`${key}:${fresh}`}
              label="Site part"
              frameSrc={frame}
              barSlot={barSlot}
              initialBlocks={blocks as Blocks}
              {...(props.sectionLibrary ? { sectionLibrary: props.sectionLibrary } : {})}
              {...(isSection(key)
                ? {
                    onChange: (next: Blocks) => {
                      if (sectionTimer.current) clearTimeout(sectionTimer.current);
                      sectionTimer.current = setTimeout(
                        () => void saveDraft(next as unknown[]),
                        400,
                      );
                    },
                  }
                : { serverDraw: (next: Blocks) => serverDraw(next as unknown[]) })}
              onSave={async (next) => {
                await saveDraft(next as unknown[]);
                return { repairs: [] };
              }}
              side={side}
              sideLabel="Site parts"
              sideFirst
              structureClosed
              history={history}
              onHistoryChange={onHistoryChange}
              historyShut={historyShut}
              // Every change is kept as a draft by itself: no Save button.
              registerSave={() => undefined}
              onPreview={() =>
                window.open(
                  `/admin/site-editor/preview?theme=${props.themeId}&layout=${encodeURIComponent(key)}`,
                  "_blank",
                )
              }
              narrow={
                <div className="oks-lay-narrow-card">
                  <h2>The page builder needs a wider screen</h2>
                  <p>
                    Open this page on a tablet or a computer to change its layout. On your phone you
                    can preview the draft.
                  </p>
                  <Button
                    color="primary"
                    href={`/admin/site-editor/preview?theme=${props.themeId}&layout=${encodeURIComponent(key)}`}
                    target="_blank"
                  >
                    Preview the page
                  </Button>
                  <Button variant="bordered" href="/admin/themes">
                    Back to Themes
                  </Button>
                </div>
              }
            />
          </div>
        </div>
        {card}
      </div>
      <Modal
        isOpen={removing}
        onClose={() => setRemoving(false)}
        title={`Delete "${row.title}"?`}
        actions={
          <>
            <Button variant="bordered" onPress={() => setRemoving(false)}>
              Keep it
            </Button>
            <Button color="danger" onPress={() => void deleteMade()}>
              Delete
            </Button>
          </>
        }
      >
        <p>
          {key.startsWith("templates/") && row.count
            ? `${row.count === 1 ? "1 page uses" : `${row.count} pages use`} it. ${row.count === 1 ? "It goes" : "They go"} back to their usual layout.`
            : "No page changes."}
        </p>
      </Modal>
      <Modal
        isOpen={renaming !== null}
        onClose={() => setRenaming(null)}
        title="Rename the section"
        actions={
          <>
            <Button variant="bordered" onPress={() => setRenaming(null)}>
              Cancel
            </Button>
            <Button
              color="primary"
              type="submit"
              form="oks-rename-section"
              isDisabled={!renaming?.name.trim()}
            >
              Save the name
            </Button>
          </>
        }
      >
        <form
          id="oks-rename-section"
          className="oks-sp-window"
          onSubmit={(event) => {
            event.preventDefault();
            void renameSection();
          }}
        >
          <TextField
            label="Name"
            value={renaming?.name ?? ""}
            maxLength={80}
            onChange={(name) => setRenaming((r) => (r ? { ...r, name } : r))}
          />
          <SelectField
            native
            label="Group in the section library"
            placeholderOption={null}
            value={renaming?.group ?? "other"}
            options={props.sectionGroups}
            onChange={(group) => setRenaming((r) => (r ? { ...r, group: String(group) } : r))}
          />
        </form>
      </Modal>
      <Modal
        isOpen={deleting}
        onClose={() => setDeleting(false)}
        title={`Delete "${row.title}"?`}
        actions={
          <>
            <Button variant="bordered" onPress={() => setDeleting(false)}>
              Keep it
            </Button>
            <Button color="danger" onPress={() => void deleteSection()}>
              Delete
            </Button>
          </>
        }
      >
        <div className="oks-sp-window">
          <p>
            {(uses?.length ?? 0) + inParts > 0
              ? `${
                  uses && uses.length > 0
                    ? `${uses.length === 1 ? "1 page uses" : `${uses.length} pages use`} it`
                    : `It is in ${inParts === 1 ? "1 site part" : `${inParts} site parts`}`
                }. Each place keeps a copy, so nothing changes on the site. The section leaves the library.`
              : "Nothing uses it. It leaves the section library."}
          </p>
        </div>
      </Modal>
      <NewPartWindow
        isOpen={making}
        onClose={() => setMaking(false)}
        rows={rows}
        types={props.types}
        onMake={async (input) => {
          const answer = await request<{ layout: { key: string; title: string } }>(
            `/api/admin/themes/${props.themeId}/layouts`,
            { method: "POST", json: { action: "create", ...input } },
          );
          if (!answer.ok || !answer.body) return answer.message;
          const made = answer.body.layout;
          const base = input.for.startsWith("part:") ? input.for.slice(5) : null;
          const popup = input.for === "popup";
          setRows((list) => [
            ...list,
            {
              key: made.key,
              title: made.title,
              usual:
                base || popup
                  ? "Not shown yet"
                  : input.for === "pages"
                    ? "Pages that choose it"
                    : `All ${made.title}`,
              count: null,
              replaces: base,
              hasDraft: false,
            },
          ]);
          if (base)
            setRules((all) => ({ ...all, [made.key]: { show: [], except: [], replaces: base } }));
          if (popup)
            setRules((all) => ({
              ...all,
              [made.key]: { show: [], except: [], popup: POPUP_START },
            }));
          setMaking(false);
          await open(made.key);
          return "";
        }}
      />
    </div>
  );
}

function NewPartWindow({
  isOpen,
  onClose,
  rows,
  types,
  onMake,
}: {
  isOpen: boolean;
  onClose: () => void;
  rows: PartRow[];
  types: RuleChoice[];
  onMake: (input: { for: string; name: string; from?: string }) => Promise<string>;
}) {
  const bases = rows.filter((r) => r.key.startsWith("parts/") && r.replaces === null);
  const [what, setWhat] = useState("pages");
  const [name, setName] = useState("");
  const [from, setFrom] = useState("blank");
  const [error, setError] = useState("");
  const options = [
    { value: "pages", label: "A page layout pages can choose (a page template)" },
    { value: "popup", label: "A popup" },
    ...bases.map((b) => ({
      value: `part:${nameOf(b.key)}`,
      label: `Another ${b.title.toLowerCase()} for some pages`,
    })),
    ...types.map((t) => ({ value: t.value, label: `The layout of every ${t.label}` })),
  ];
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="New site part"
      actions={
        <>
          <Button variant="bordered" onPress={onClose}>
            Cancel
          </Button>
          <Button color="primary" type="submit" form="oks-new-part">
            Make it
          </Button>
        </>
      }
    >
      <form
        id="oks-new-part"
        className="oks-sp-window"
        onSubmit={(event) => {
          event.preventDefault();
          void onMake({ for: what, name, ...(what === "pages" ? { from } : {}) }).then(setError);
        }}
      >
        <RadioGroupField label="What is it?" value={what} onChange={setWhat} options={options} />
        {what === "pages" || what === "popup" || what.startsWith("part:") ? (
          <TextField label="Name" value={name} maxLength={60} onChange={setName} />
        ) : null}
        {what === "pages" ? (
          <SelectField
            native
            label="Start from"
            placeholderOption={null}
            value={from}
            onChange={(value) => setFrom(String(value))}
            options={[
              { value: "blank", label: "A blank page" },
              ...rows
                .filter((r) => r.key.startsWith("templates/"))
                .map((r) => ({ value: r.key, label: r.title })),
            ]}
          />
        ) : null}
        {error ? (
          <p className="oks-sp-error" role="alert">
            {error}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
