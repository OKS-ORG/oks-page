// Site styles in the page builder (step 332, board builder-site-styles.html): the site's colours, text styles and spacing
// sizes, set once for every page. The theme brings them; what the owner changes is kept apart, so "Reset to theme" gives
// the theme's values back. A change shows on the page at once and is saved a moment later.
import { kindName } from "./saved-style-picker.js";
import { WEIGHTS } from "./style-panel.js";
import {
  contrastOf,
  hexOf,
  MAX_SAVED_NAME,
  MAX_OWN_COLORS,
  NO_SITE_STYLE_CHANGES,
  SITE_GAP_KEYS,
  type SavedStyle,
  type SiteColor,
  type SiteGapKey,
  type SiteStyleChanges,
  type SiteStyles,
  type SiteText,
  type SiteTextKey,
} from "@oks-page/content-safety";
import { Button, ColorField, SegmentedControl, SelectField, Tab, Tabs, TextField } from "oks-ui";
import { useEffect, useState, type KeyboardEvent } from "react";

export interface SiteStylesData {
  defaults: SiteStyles;
  themeName: string | null;
  changes: SiteStyleChanges;
  styles: SiteStyles;
  /** How many blocks on all pages use each (`c-main`, `t-display`, `gap-m`). */
  uses: Record<string, number>;
  canChange: boolean;
}

export interface SiteStylesPanelProps {
  data: SiteStylesData;
  onChange: (changes: SiteStyleChanges) => void;
  /** Outline on the page the blocks that use this colour or text style (`c-main`, `t-title`), or nothing. */
  onShow: (key: string | null) => void;
  /** How many blocks on this page use it. */
  onPage: (key: string) => number;
  onClose: () => void;
  /** The saved styles (step 332), or null while they load. */
  saved?: {
    list: readonly SavedStyle[];
    placesOf: (id: string) => number;
    canChange: boolean;
    onChange: (list: SavedStyle[]) => void;
  } | null;
}

const GAP_NAMES: Record<SiteGapKey, string> = { s: "S", m: "M", l: "L", xl: "XL" };

const pxOf = (size: string): string => {
  const all = [...size.matchAll(/(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
  return all.length > 0 ? String(Math.max(...all)) : "";
};

export function SiteStylesPanel(props: SiteStylesPanelProps) {
  const { data } = props;
  const [tab, setTab] = useState("colours");
  const [colour, setColour] = useState<string | null>(null);
  const [textKey, setTextKey] = useState<SiteTextKey | null>(null);
  const changes = data.changes;
  const disabled = !data.canChange;
  const changedAnything =
    Object.keys(changes.colors).length +
      changes.own.length +
      Object.keys(changes.text).length +
      Object.keys(changes.gaps).length >
    0;

  const pickColour = (key: string | null) => {
    setColour(key);
    props.onShow(key ? `c-${key}` : null);
  };
  const pickText = (key: SiteTextKey | null) => {
    setTextKey(key);
    props.onShow(key ? `t-${key}` : null);
  };
  const { onShow } = props;
  useEffect(() => () => onShow(null), [onShow]);

  const setColor = (c: SiteColor, side: "light" | "dark", value: string) => {
    if (c.own) {
      props.onChange({
        ...changes,
        own: changes.own.map((o) => (o.key === c.key ? { ...o, [side]: value } : o)),
      });
      return;
    }
    const theme = data.defaults.colors.find((d) => d.key === c.key);
    const now = { ...(changes.colors[c.key] ?? {}) };
    if (theme && (side === "light" ? theme.light : theme.dark) === value) delete now[side];
    else now[side] = value;
    const colors = { ...changes.colors };
    if (Object.keys(now).length > 0) colors[c.key] = now;
    else delete colors[c.key];
    props.onChange({ ...changes, colors });
  };
  const addColour = () => {
    const used = new Set([...data.styles.colors.map((c) => c.key)]);
    let n = 1;
    while (used.has(`own-${n}`)) n++;
    const key = `own-${n}`;
    props.onChange({
      ...changes,
      own: [...changes.own, { key, name: `Colour ${n}`, light: "#7a7a7a" }],
    });
    pickColour(key);
  };
  const removeColour = (key: string) => {
    props.onChange({ ...changes, own: changes.own.filter((o) => o.key !== key) });
    pickColour(null);
  };
  const setText = (
    key: SiteTextKey,
    part: keyof Omit<SiteText, "key" | "name">,
    value: string | boolean,
  ) => {
    const theme = data.defaults.text.find((t) => t.key === key)!;
    const now = { ...(changes.text[key] ?? {}) } as Record<string, unknown>;
    if (theme[part] === value) delete now[part];
    else now[part] = value;
    const text = { ...changes.text };
    if (Object.keys(now).length > 0) text[key] = now;
    else delete text[key];
    props.onChange({ ...changes, text });
  };
  const setGap = (key: SiteGapKey, value: string) => {
    const gaps = { ...changes.gaps };
    if (data.defaults.gaps[key] === value) delete gaps[key];
    else gaps[key] = value;
    props.onChange({ ...changes, gaps });
  };

  const background =
    hexOf(data.styles.colors.find((c) => c.key === "background")?.light ?? "#ffffff") ?? "#ffffff";

  const colourList = (
    <div className="oks-ss-list">
      {data.styles.colors.map((c) => {
        const open = colour === c.key;
        const uses = data.uses[`c-${c.key}`] ?? 0;
        const hex = hexOf(c.light);
        const surface = ["background", "soft"].includes(c.key) || c.key === "dark";
        const contrast = hex && !surface ? contrastOf(hex, background) : null;
        return (
          <div key={c.key} className={`oks-ss-item${open ? " is-open" : ""}`}>
            <Button
              variant="ghost"
              className="oks-ss-row"
              aria-expanded={open}
              onPress={() => pickColour(open ? null : c.key)}
            >
              <span
                className="oks-ss-dot"
                ref={(el) => el?.style.setProperty("--oks-ss-dot", c.light)}
              />
              <span className="oks-ss-main">
                <b>{c.name}</b>
                <small>{c.note || "your own"}</small>
              </span>
              <span className="oks-ss-side">
                <code>{(hex ?? c.light).toUpperCase()}</code>
                <small>{usedBy(uses)}</small>
              </span>
            </Button>
            {open ? (
              <div className="oks-ss-edit">
                {c.own ? (
                  <TextField
                    label="Name"
                    size="sm"
                    disabled={disabled}
                    value={c.name}
                    onChange={(name: string) =>
                      props.onChange({
                        ...changes,
                        own: changes.own.map((o) => (o.key === c.key ? { ...o, name } : o)),
                      })
                    }
                  />
                ) : null}
                <ColorField
                  label="Colour"
                  size="sm"
                  isDisabled={disabled}
                  value={hex ?? "#000000"}
                  onChange={(value: string) => setColor(c, "light", value)}
                />
                {contrast !== null ? (
                  <p className={`oks-ss-check${contrast >= 4.5 ? "" : " is-low"}`}>
                    {contrast >= 4.5
                      ? `Readable on the background (${contrast.toFixed(1)} to 1).`
                      : `Hard to read on the background (${contrast.toFixed(1)} to 1). Text needs 4.5 to 1.`}
                  </p>
                ) : null}
                <ColorField
                  label="In dark mode"
                  size="sm"
                  isDisabled={disabled}
                  value={hexOf(c.dark ?? c.light) ?? "#000000"}
                  onChange={(value: string) => setColor(c, "dark", value)}
                />
                <p className="oks-ss-onpage">{onPageText(props.onPage(`c-${c.key}`))}</p>
                {c.own ? (
                  <Button
                    size="sm"
                    variant="link"
                    color="danger"
                    isDisabled={disabled}
                    onPress={() => removeColour(c.key)}
                  >
                    Remove colour
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        );
      })}
      <Button
        size="sm"
        variant="link"
        isDisabled={disabled || changes.own.length >= MAX_OWN_COLORS}
        onPress={addColour}
      >
        + Add a colour
      </Button>
    </div>
  );

  const textList = (
    <div className="oks-ss-list">
      {data.styles.text.map((t) => {
        const open = textKey === t.key;
        return (
          <div key={t.key} className={`oks-ss-item${open ? " is-open" : ""}`}>
            <Button
              variant="ghost"
              className="oks-ss-row"
              aria-expanded={open}
              onPress={() => pickText(open ? null : t.key)}
            >
              <span className="oks-ss-main">
                <b>{t.name}</b>
                <small>
                  {pxOf(t.size)} px · {t.weight}
                  {t.caps ? " · ALL CAPS" : ""}
                </small>
              </span>
              <span className="oks-ss-side">
                <small>{usedBy(data.uses[`t-${t.key}`] ?? 0)}</small>
              </span>
            </Button>
            {open ? (
              <div className="oks-ss-edit oks-ss-grid">
                <Field
                  label="Size"
                  unit="px"
                  disabled={disabled}
                  value={pxOf(t.size)}
                  onCommit={(v) => setText(t.key, "size", `${v}px`)}
                />
                <SelectField
                  native
                  label="Weight"
                  size="sm"
                  placeholderOption={null}
                  disabled={disabled}
                  value={t.weight}
                  onChange={(v) => setText(t.key, "weight", String(v))}
                  options={WEIGHTS}
                />
                <Field
                  label="Letter spacing"
                  unit="em"
                  disabled={disabled}
                  value={t.tracking.replace(/em$/, "")}
                  onCommit={(v) => setText(t.key, "tracking", `${v === "" ? "0" : v}em`)}
                />
                <Field
                  label="Line height"
                  disabled={disabled}
                  value={t.leading}
                  onCommit={(v) => setText(t.key, "leading", v)}
                />
                <div className="oks-ss-wide">
                  <SegmentedControl
                    aria-label="Capitals"
                    size="sm"
                    fullWidth
                    isDisabled={disabled}
                    value={t.caps ? "caps" : "typed"}
                    onChange={(v) => setText(t.key, "caps", v === "caps")}
                    options={[
                      { value: "typed", label: "As typed" },
                      { value: "caps", label: "ALL CAPS" },
                    ]}
                  />
                </div>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );

  const spacing = (
    <div className="oks-ss-edit oks-ss-grid">
      {SITE_GAP_KEYS.map((key) => (
        <Field
          key={key}
          label={GAP_NAMES[key]}
          unit="px"
          disabled={disabled}
          value={data.styles.gaps[key].replace(/px$/, "")}
          onCommit={(v) => setGap(key, `${v}px`)}
        />
      ))}
      <p className="oks-ss-note oks-ss-wide">
        Blocks pick these sizes for the space outside and inside them, so the whole site stays even.
      </p>
    </div>
  );

  const buttons = (
    <div className="oks-ss-edit">
      <p className="oks-ss-note">
        Buttons follow the site styles: the Main colour, the Label text style and the theme&rsquo;s
        corners. Change those and every button on the site follows. A single button can still be
        changed in its own Style tab.
      </p>
      <Button size="sm" variant="link" onPress={() => setTab("text")}>
        Open the Label text style
      </Button>
    </div>
  );

  return (
    <section className="oks-ss" aria-label="Site styles">
      <header className="oks-ss-head">
        <h2>Site styles</h2>
        <Button
          isIconOnly
          size="sm"
          variant="ghost"
          aria-label="Close site styles"
          onPress={props.onClose}
        >
          ×
        </Button>
      </header>
      <p className="oks-ss-note">Set once, used on every page.</p>
      {disabled ? (
        <p className="oks-ss-note" role="note">
          Only people who manage the settings can change the site styles.
        </p>
      ) : null}
      <Tabs
        aria-label="Site styles"
        className="oks-lay-tabs"
        variant="underlined"
        size="sm"
        fullWidth
        classNames={{ tabList: "oks-ss-tablist", tab: "oks-ss-tab" }}
        color="primary"
        selectedKey={tab}
        onSelectionChange={(key) => {
          setTab(String(key));
          props.onShow(null);
          setColour(null);
          setTextKey(null);
        }}
      >
        <Tab key="colours" title="Colours">
          {tab === "colours" ? colourList : null}
        </Tab>
        <Tab key="text" title="Text">
          {tab === "text" ? textList : null}
        </Tab>
        <Tab key="spacing" title="Spacing">
          {tab === "spacing" ? spacing : null}
        </Tab>
        <Tab key="buttons" title="Buttons">
          {tab === "buttons" ? buttons : null}
        </Tab>
        <Tab key="saved" title="Saved">
          {tab === "saved" ? <SavedList saved={props.saved ?? null} /> : null}
        </Tab>
      </Tabs>
      <footer className="oks-ss-foot">
        <span>
          {data.themeName ? `From the theme ${data.themeName}` : "From the built-in theme"}
        </span>
        <Button
          size="sm"
          variant="link"
          isDisabled={disabled || !changedAnything}
          onPress={() => props.onChange(NO_SITE_STYLE_CHANGES)}
        >
          Reset to theme
        </Button>
      </footer>
    </section>
  );
}

/** A number, set on Enter or when leaving the field. */
function Field(props: {
  label: string;
  unit?: string;
  value: string;
  disabled: boolean;
  onCommit: (value: string) => void;
}) {
  const [editing, setTyped] = useState<string | null>(null);
  const typed = editing ?? props.value;
  const done = () => {
    const v = typed.trim().replace(/(px|em)$/, "");
    if (v !== props.value && /^-?\d{0,3}(\.\d{1,3})?$/.test(v)) props.onCommit(v);
    setTyped(null);
  };
  return (
    <span className="oks-sty-enter" onKeyDown={leaveOnEnter}>
      <TextField
        label={props.label}
        size="sm"
        inputMode="decimal"
        disabled={props.disabled}
        value={typed}
        onChange={setTyped}
        onBlur={done}
        endIcon={props.unit ? <span className="oks-sty-unit">{props.unit}</span> : undefined}
      />
    </span>
  );
}

/** Enter leaves a field, and leaving it sets the value (caught here as it bubbles up from the oks-ui field). */
function leaveOnEnter(event: KeyboardEvent<HTMLElement>) {
  if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
    event.preventDefault();
    event.target.blur();
  }
}

/** How many blocks set a site style themselves; the theme always uses every site style too. */
function usedBy(blocks: number): string {
  if (blocks === 0) return "theme only";
  return `theme + ${blocks} block${blocks === 1 ? "" : "s"}`;
}

function onPageText(places: number): string {
  if (places === 0) return "No block on this page sets it; the theme does.";
  return `${places} place${places === 1 ? " on this page uses" : "s on this page use"} it, outlined. The theme uses it too.`;
}

/** The saved styles (step 332): each with its kind and places; renamed or deleted here, made in the Style tab. */
function SavedList(props: { saved: SiteStylesPanelProps["saved"] | null }) {
  const [open, setOpen] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const saved = props.saved;
  if (!saved) return <p className="oks-ss-note">Loading the saved styles…</p>;
  if (saved.list.length === 0)
    return (
      <p className="oks-ss-note">
        No saved styles yet. Choose a section or a button, open its Style tab and pick &ldquo;Save
        this look as a new style&rdquo;.
      </p>
    );
  const places = (n: number) => (n === 1 ? "1 place" : `${n} places`);
  return (
    <div className="oks-ss-list">
      {saved.list.map((s) => (
        <div key={s.id} className={`oks-ss-item${open === s.id ? " is-open" : ""}`}>
          <Button
            variant="ghost"
            className="oks-ss-row"
            aria-expanded={open === s.id}
            onPress={() => setOpen(open === s.id ? null : s.id)}
          >
            <span className="oks-ss-main">
              <b>{s.name}</b>
              <small>For {kindName(s.kind).toLowerCase()}s</small>
            </span>
            <span className="oks-ss-side">
              <small>{places(saved.placesOf(s.id))}</small>
            </span>
          </Button>
          {open === s.id ? (
            <div className="oks-ss-edit">
              <NameField
                value={s.name}
                disabled={!saved.canChange}
                onCommit={(name) =>
                  saved.onChange(saved.list.map((x) => (x.id === s.id ? { ...x, name } : x)))
                }
              />
              {asking === s.id ? (
                <p className="oks-sty-differs" role="alert">
                  Delete &ldquo;{s.name}&rdquo;? {places(saved.placesOf(s.id))} lose this look and
                  keep only their own settings.
                  <span className="oks-sty-links">
                    <Button
                      size="sm"
                      variant="link"
                      onPress={() => {
                        saved.onChange(saved.list.filter((x) => x.id !== s.id));
                        setAsking(null);
                        setOpen(null);
                      }}
                    >
                      Delete
                    </Button>
                    <span aria-hidden="true">·</span>
                    <Button size="sm" variant="link" onPress={() => setAsking(null)}>
                      Keep it
                    </Button>
                  </span>
                </p>
              ) : saved.canChange ? (
                <Button size="sm" variant="bordered" color="danger" onPress={() => setAsking(s.id)}>
                  Delete this saved style
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

function NameField(props: { value: string; disabled: boolean; onCommit: (name: string) => void }) {
  const [editing, setTyped] = useState<string | null>(null);
  const typed = editing ?? props.value;
  const done = () => {
    const v = typed.replace(/\s+/g, " ").trim().slice(0, MAX_SAVED_NAME);
    if (v && v !== props.value) props.onCommit(v);
    setTyped(null);
  };
  return (
    <span className="oks-sty-enter" onKeyDown={leaveOnEnter}>
      <TextField
        label="Name"
        size="sm"
        maxLength={MAX_SAVED_NAME}
        disabled={props.disabled}
        value={typed}
        onChange={setTyped}
        onBlur={done}
      />
    </span>
  );
}
