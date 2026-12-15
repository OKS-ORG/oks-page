// The Style tab of the page builder (step 332, boards builder-style.html and builder-phone.html). The fields show what
// the chosen block really looks like on the screen being edited. A value set while the largest screen is chosen is for
// every screen; on a smaller screen it is for that screen only and is marked purple. A text value that differs from the
// block's text style is marked yellow, with "Reset" and "Make it a site style".
import {
  checkStyle,
  STYLE_PROPERTIES,
  type Block,
  type SiteStyles,
  type SiteText,
  type SiteTextKey,
  type Style,
} from "@oks-page/content-safety";
import {
  Accordion,
  AccordionItem,
  Button,
  ColorField,
  SegmentedControl,
  SelectField,
  TextField,
} from "oks-ui";
import { useState, type KeyboardEvent, type ReactNode } from "react";

export interface StyleDevice {
  key: string;
  label: string;
}

// ---- the value of a property on each screen ----

/** The value of one property on each screen size, smallest first: what the page really uses there. */
export function effectiveValues(
  style: Style,
  order: readonly string[],
  property: string,
): (string | undefined)[] {
  let last: string | undefined;
  return order.map((k) => {
    const v = style[k as keyof Style]?.[property];
    if (v !== undefined) last = v;
    return last;
  });
}

/** True when a smaller screen has its own value for the property (the purple mark). */
export function isOnlyHere(
  style: Style,
  order: readonly string[],
  property: string,
  device: string,
): boolean {
  const at = order.indexOf(device);
  if (at < 0 || at === order.length - 1) return false;
  const eff = effectiveValues(style, order, property);
  return eff[at] !== undefined && eff[at] !== eff[order.length - 1];
}

/**
 * Sets a property. With the largest screen chosen the value is for every screen that has no value of its own; with a
 * smaller screen it is for that screen only (`null` gives it back the value of the others). The styles are written
 * smallest first, so a smaller screen's own value is followed, on the next size up, by the others' value; when the
 * others have none, `fallback` names what the theme shows there (a text style, or the value measured on the page).
 */
export function withValue(
  style: Style,
  order: readonly string[],
  property: string,
  device: string,
  value: string | null,
  fallback: () => string | null,
): Style {
  const eff = effectiveValues(style, order, property);
  const last = order.length - 1;
  const all = eff[last];
  const at = order.indexOf(device);
  const next = [...eff];
  if (at === last) {
    for (let i = 0; i < next.length; i++)
      if (i === at || next[i] === all) next[i] = value ?? undefined;
  } else if (at >= 0) next[at] = value ?? all;
  const out: Style = JSON.parse(JSON.stringify(style)) as Style;
  let prev: string | undefined;
  order.forEach((k, i) => {
    const key = k as keyof Style;
    const declarations = { ...(out[key] ?? {}) };
    delete declarations[property];
    let v = next[i];
    if (v === undefined && prev !== undefined) v = fallback() ?? undefined;
    if (v !== undefined && v !== prev) declarations[property] = v;
    if (v !== undefined) prev = v;
    if (Object.keys(declarations).length > 0) out[key] = declarations;
    else delete out[key];
  });
  return out;
}

// ---- text styles ----

const TEXT_PARTS = {
  "font-size": "size",
  "font-weight": "weight",
  "letter-spacing": "tracking",
  "line-height": "leading",
  "text-transform": "case",
} as const;
type TextProperty = keyof typeof TEXT_PARTS;
const TEXT_PROPERTIES = Object.keys(TEXT_PARTS) as TextProperty[];
const TEXT_LABEL: Record<TextProperty, string> = {
  "font-size": "Size",
  "font-weight": "Weight",
  "letter-spacing": "Letter spacing",
  "line-height": "Line height",
  "text-transform": "Capitals",
};
const TEXT_BLOCKS = new Set([
  "heading",
  "paragraph",
  "quote",
  "button",
  "bulletList",
  "numberedList",
  "toggle",
]);

/** The text style a block has when nothing is chosen: what the theme gives it. */
export function inferredTextStyle(block: Block): SiteTextKey | null {
  if (block.type === "heading") {
    const level = Number(block.props["level"] ?? 2);
    return level <= 1 ? "display" : level === 2 ? "title" : "subtitle";
  }
  if (block.type === "button") return "label";
  return TEXT_BLOCKS.has(block.type) ? "body" : null;
}

const tokenStyle = (value: string | undefined): SiteTextKey | null =>
  (/^var\(--oks-t-([a-z]+)-/.exec(value ?? "")?.[1] as SiteTextKey | undefined) ?? null;
const tokenOf = (key: SiteTextKey, property: TextProperty) =>
  `var(--oks-t-${key}-${TEXT_PARTS[property]})`;

/** The largest px of a size (`52px`, or the theme's `clamp(30px, 4.6vw, 54px)`). */
export const pxOf = (size: string): number | null => {
  const all = [...size.matchAll(/(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
  return all.length > 0 ? Math.max(...all) : null;
};

/** What a text style says for one property, written like a block value. */
function partOf(text: SiteText, property: TextProperty): string {
  if (property === "font-size") return `${pxOf(text.size) ?? 16}px`;
  if (property === "font-weight") return text.weight;
  if (property === "letter-spacing") return text.tracking;
  if (property === "line-height") return text.leading;
  return text.caps ? "uppercase" : "none";
}

export const WEIGHTS = [
  { value: "300", label: "Light 300" },
  { value: "400", label: "Regular 400" },
  { value: "500", label: "Medium 500" },
  { value: "600", label: "Semi-bold 600" },
  { value: "700", label: "Bold 700" },
  { value: "800", label: "Extra-bold 800" },
];

// ---- spacing ----

const SIDES = [
  ["block-start", "top"],
  ["inline-end", "right"],
  ["block-end", "bottom"],
  ["inline-start", "left"],
] as const;

/** A spacing value as the box shows it: a size (S, M, L, XL), a number of px, or empty. */
export function showSpace(value: string | undefined): string {
  if (value === undefined) return "";
  const gap = /^var\(--oks-gap-(s|m|l|xl)\)$/.exec(value);
  if (gap) return gap[1]!.toUpperCase();
  const px = /^(-?\d+(?:\.\d+)?)px$/.exec(value);
  return px ? px[1]! : value;
}
/** What was typed in a spacing box: a size, a number (px), 0, or nothing. */
export function readSpace(typed: string): string | null | undefined {
  const t = typed.trim().toLowerCase();
  if (t === "" || t === "–" || t === "-") return null;
  if (["s", "m", "l", "xl"].includes(t)) return `gap.${t}`;
  if (/^-?\d{1,4}(\.\d{1,2})?(px)?$/.test(t)) return t === "0" ? "0" : `${t.replace(/px$/, "")}px`;
  return undefined;
}

const SHADOWS = [
  { value: "", label: "None" },
  { value: "0 1px 3px rgba(0,0,0,0.12)", label: "Soft" },
  { value: "0 6px 18px rgba(0,0,0,0.14)", label: "Medium" },
  { value: "0 16px 40px rgba(0,0,0,0.2)", label: "Strong" },
];
const CORNERS = [
  { value: "0", label: "Square" },
  { value: "8px", label: "Soft" },
  { value: "999px", label: "Round" },
];

// ---- the tab ----

export interface StylePanelProps {
  block: Block;
  style: Style;
  devices: readonly StyleDevice[];
  device: string;
  /** The site styles in use, or null while they load (or for people who may not see them). */
  site: SiteStyles | null;
  onStyle: (style: Style) => void;
  /** "Make it a site style": the text style gets this value for every block that uses it. */
  onSiteText?: (key: SiteTextKey, property: TextProperty, value: string) => void;
  /** What the page shows now for a property of the block (computed), for a field with no value of its own. */
  measure: (property: string) => string | null;
  onMessage: (message: string) => void;
  /** What comes first in the tab (the saved style, step 332).*/
  children?: ReactNode;
}

export function StylePanel(props: StylePanelProps) {
  const { block, style, devices, device, site } = props;
  const order = devices.map((d) => d.key);
  const largest = order[order.length - 1]!;
  const here = devices.find((d) => d.key === device)!;
  const onLargest = device === largest;
  const at = order.indexOf(device);
  const valueOf = (property: string): string | undefined =>
    effectiveValues(style, order, property)[at];

  const chosenText: SiteTextKey | null =
    TEXT_PROPERTIES.map((p) => tokenStyle(valueOf(p))).find((k) => k !== null) ??
    inferredTextStyle(block);
  const text = site?.text.find((t) => t.key === chosenText) ?? null;

  /** What the theme shows for a property where the block has none: the text style's token, or the measured value. */
  const fallbackFor = (property: string) => () => {
    if (chosenText && property in TEXT_PARTS) return tokenOf(chosenText, property as TextProperty);
    return props.measure(property);
  };
  const set = (property: string, value: string | null) => {
    let checked: string | null = null;
    if (value !== null) {
      const result = checkStyle({ base: { [property]: value } });
      const good = result.style.base?.[property];
      if (!good)
        return props.onMessage(result.messages[0] ?? `That value is not allowed for ${property}.`);
      checked = good;
    }
    props.onStyle(withValue(style, order, property, device, checked, fallbackFor(property)));
  };
  const setMany = (pairs: [string, string | null][]) => {
    let next = style;
    for (const [property, value] of pairs)
      next = withValue(next, order, property, device, value, fallbackFor(property));
    props.onStyle(next);
  };

  const only = (property: string) => isOnlyHere(style, order, property, device);
  const onlyCount = STYLE_PROPERTIES.filter((p) => only(p)).length;
  const others = devices
    .filter((d) => d.key !== device)
    .map((d) => d.label.toLowerCase())
    .join(" and ");
  const resetHere = () => {
    let next = style;
    for (const p of STYLE_PROPERTIES)
      if (isOnlyHere(next, order, p, device))
        next = withValue(next, order, p, device, null, () => null);
    props.onStyle(next);
  };

  /** A labelled field; purple when this screen has its own value. */
  const row = (label: string, property: string | string[], input: ReactNode, note?: ReactNode) => {
    const mine = (Array.isArray(property) ? property : [property]).some(only);
    return (
      <div className={`oks-sty-field${mine ? " is-only" : ""}`} data-property={String(property)}>
        <span className="oks-sty-name">
          {label}
          {mine ? (
            <span className="oks-sty-only" title={`Only on ${here.label.toLowerCase()}`}>
              {here.label}
            </span>
          ) : null}
        </span>
        {input}
        {note}
      </div>
    );
  };

  // ---- Text ----
  const differs = (property: TextProperty): boolean => {
    const v = valueOf(property);
    if (!text || v === undefined || tokenStyle(v)) return false;
    return v !== partOf(text, property);
  };
  const shown = (property: TextProperty): string => {
    const v = valueOf(property);
    const fromToken = tokenStyle(v);
    const t = fromToken ? site?.text.find((x) => x.key === fromToken) : null;
    const value = t
      ? partOf(t, property)
      : (v ?? (text ? partOf(text, property) : (props.measure(property) ?? "")));
    if (property === "font-size") return String(pxOf(value) ?? "");
    if (property === "letter-spacing") return value.replace(/em$/, "");
    return value;
  };
  const differsNote = (property: TextProperty) =>
    differs(property) && chosenText ? (
      <p className="oks-sty-differs" role="note">
        {TEXT_LABEL[property]} differs from the site style.
        <span className="oks-sty-links">
          <Button size="sm" variant="link" onPress={() => set(property, null)}>
            Reset
          </Button>
          {props.onSiteText && onLargest ? (
            <>
              <span aria-hidden="true">·</span>
              <Button
                size="sm"
                variant="link"
                onPress={() => {
                  props.onSiteText!(chosenText, property, valueOf(property)!);
                  set(property, null);
                }}
              >
                Make it a site style
              </Button>
            </>
          ) : null}
        </span>
      </p>
    ) : null;
  const commit = (property: TextProperty, typed: string) => {
    const t = typed.trim();
    if (t === "") return set(property, null);
    if (property === "font-size") return set(property, `${t.replace(/px$/, "")}px`);
    if (property === "letter-spacing")
      return set(property, t === "0" ? "0" : `${t.replace(/em$/, "")}em`);
    return set(property, t);
  };
  const textGroup = (
    <section className="oks-sty-group" aria-label="Text">
      <h3 className="oks-sty-head">Text</h3>
      {row(
        "Text style",
        TEXT_PROPERTIES,
        <SelectField
          native
          aria-label="Text style"
          placeholderOption={null}
          value={TEXT_PROPERTIES.some((p) => tokenStyle(valueOf(p))) ? (chosenText ?? "") : ""}
          onChange={(value) => {
            const key = String(value) as SiteTextKey | "";
            setMany(TEXT_PROPERTIES.map((p) => [p, key ? tokenOf(key, p) : null]));
          }}
          options={[
            {
              value: "",
              label: chosenText
                ? `${site?.text.find((t) => t.key === chosenText)?.name ?? chosenText} · theme's choice`
                : "Theme's choice",
            },
            ...(site?.text ?? []).map((t) => ({ value: t.key, label: `${t.name} · site style` })),
          ]}
        />,
      )}
      <div className="oks-sty-two">
        {row(
          "Size",
          "font-size",
          <NumberBox
            label="Size"
            unit="px"
            value={shown("font-size")}
            warn={differs("font-size")}
            onCommit={(t) => commit("font-size", t)}
          />,
        )}
        {row(
          "Weight",
          "font-weight",
          <SelectField
            native
            aria-label="Weight"
            placeholderOption={null}
            value={shown("font-weight")}
            onChange={(value) => set("font-weight", String(value))}
            options={WEIGHTS}
          />,
        )}
      </div>
      {differsNote("font-size")}
      {differsNote("font-weight")}
      <div className="oks-sty-two">
        {row(
          "Letter spacing",
          "letter-spacing",
          <NumberBox
            label="Letter spacing"
            unit="em"
            value={shown("letter-spacing")}
            warn={differs("letter-spacing")}
            onCommit={(t) => commit("letter-spacing", t)}
          />,
        )}
        {row(
          "Line height",
          "line-height",
          <NumberBox
            label="Line height"
            value={shown("line-height")}
            warn={differs("line-height")}
            onCommit={(t) => commit("line-height", t)}
          />,
        )}
      </div>
      {differsNote("letter-spacing")}
      {differsNote("line-height")}
      {row(
        "Capitals",
        "text-transform",
        <SegmentedControl
          aria-label="Capitals"
          size="sm"
          fullWidth
          value={shown("text-transform") === "uppercase" ? "uppercase" : "none"}
          onChange={(value) => set("text-transform", value)}
          options={[
            { value: "none", label: "As typed" },
            { value: "uppercase", label: "ALL CAPS" },
          ]}
        />,
      )}
      {differsNote("text-transform")}
    </section>
  );

  // ---- colours ----
  const swatches = (property: string, label: string) => (
    <Swatches
      label={label}
      site={site}
      value={valueOf(property)}
      onPick={(value) => set(property, value)}
    />
  );
  const colourGroup = (
    <section className="oks-sty-group" aria-label="Colour">
      <h3 className="oks-sty-head">Colour</h3>
      {row("Colour", "color", swatches("color", "Colour"))}
      {row("On hover", "hover-color", swatches("hover-color", "Colour on hover"))}
    </section>
  );

  // ---- spacing ----
  const sides = (kind: "margin" | "padding", title: string) =>
    SIDES.map(([side, where]) => {
      const property = `${kind}-${side}`;
      return (
        <SpaceInput
          key={property}
          where={where}
          label={`${title} ${where}`}
          value={showSpace(valueOf(property))}
          mine={only(property)}
          onCommit={(typed) => {
            const v = readSpace(typed);
            if (v === undefined) return props.onMessage("Type S, M, L, XL or a number of px.");
            set(property, v);
          }}
        />
      );
    });
  const spacingGroup = (
    <section className="oks-sty-group" aria-label="Spacing">
      <h3 className="oks-sty-head">Spacing</h3>
      <div className="oks-sty-box" role="group" aria-label="Outside">
        <span className="oks-sty-box-name">Outside</span>
        {sides("margin", "Outside")}
        <div className="oks-sty-inner" role="group" aria-label="Inside">
          <span className="oks-sty-box-name">Inside</span>
          {sides("padding", "Inside")}
          <span className="oks-sty-core">{block.type}</span>
        </div>
      </div>
      <datalist id="oks-sty-gaps">
        {["S", "M", "L", "XL"].map((g) => (
          <option key={g} value={g} />
        ))}
      </datalist>
      <p className="oks-sty-hint">
        Pick S, M, L or XL from the site styles, or type a number of px.
      </p>
    </section>
  );

  // ---- the closed groups ----
  const radius = valueOf("border-radius");
  const more = (
    <Accordion selectionMode="multiple" isCompact className="oks-sty-more">
      <AccordionItem itemKey="background" title="Background">
        {row("Colour", "background-color", swatches("background-color", "Background colour"))}
        {row(
          "On hover",
          "hover-background-color",
          swatches("hover-background-color", "Background on hover"),
        )}
      </AccordionItem>
      <AccordionItem itemKey="border" title="Border and corners">
        <div className="oks-sty-two">
          {row(
            "Width",
            "border-width",
            <NumberBox
              label="Border width"
              unit="px"
              value={(valueOf("border-width") ?? "").replace(/px$/, "")}
              onCommit={(t) =>
                set("border-width", t.trim() === "" ? null : `${t.trim().replace(/px$/, "")}px`)
              }
            />,
          )}
          {row(
            "Line",
            "border-style",
            <SelectField
              native
              aria-label="Border line"
              placeholderOption={null}
              value={valueOf("border-style") ?? ""}
              onChange={(value) => set("border-style", String(value) || null)}
              options={[
                { value: "", label: "Theme's" },
                { value: "none", label: "None" },
                { value: "solid", label: "Solid" },
                { value: "dashed", label: "Dashed" },
                { value: "dotted", label: "Dotted" },
              ]}
            />,
          )}
        </div>
        {row("Border colour", "border-color", swatches("border-color", "Border colour"))}
        {row(
          "Corners",
          "border-radius",
          <SegmentedControl
            aria-label="Corners"
            size="sm"
            fullWidth
            value={CORNERS.some((c) => c.value === radius) ? radius! : ""}
            onChange={(value) => set("border-radius", value)}
            options={CORNERS}
          />,
        )}
      </AccordionItem>
      <AccordionItem itemKey="shadow" title="Shadow">
        {row(
          "Shadow",
          "box-shadow",
          <SegmentedControl
            aria-label="Shadow"
            size="sm"
            fullWidth
            value={SHADOWS.find((s) => s.value === (valueOf("box-shadow") ?? ""))?.value ?? ""}
            onChange={(value) => set("box-shadow", value || null)}
            options={SHADOWS}
          />,
        )}
      </AccordionItem>
      <AccordionItem itemKey="size" title="Size and position">
        <div className="oks-sty-two">
          {row(
            "Width",
            "width",
            <TextBox
              label="Width"
              value={valueOf("width") ?? ""}
              onCommit={(t) => set("width", t.trim() || null)}
            />,
          )}
          {row(
            "Most width",
            "max-width",
            <TextBox
              label="Most width"
              value={valueOf("max-width") ?? ""}
              onCommit={(t) => set("max-width", t.trim() || null)}
            />,
          )}
        </div>
        {row(
          "Least height",
          "min-height",
          <TextBox
            label="Least height"
            value={valueOf("min-height") ?? ""}
            onCommit={(t) => set("min-height", t.trim() || null)}
          />,
        )}
        {row(
          "Align text",
          "text-align",
          <SegmentedControl
            aria-label="Align text"
            size="sm"
            fullWidth
            value={valueOf("text-align") ?? ""}
            onChange={(value) => set("text-align", value)}
            options={[
              { value: "start", label: "Start" },
              { value: "center", label: "Centre" },
              { value: "end", label: "End" },
            ]}
          />,
        )}
      </AccordionItem>
      <AccordionItem itemKey="any" title="Any setting">
        <AnySetting
          declarations={style[device as keyof Style] ?? {}}
          onSet={(property, value) => set(property, value)}
        />
      </AccordionItem>
    </Accordion>
  );

  return (
    <div className="oks-sty">
      {!onLargest && onlyCount > 0 ? (
        <p className="oks-sty-onlynote" role="note">
          {onlyCount === 1 ? "1 change" : `${onlyCount} changes`} for {here.label.toLowerCase()}{" "}
          only. The {others} keep theirs.
          <span className="oks-sty-links">
            <Button size="sm" variant="link" onPress={resetHere}>
              Reset {here.label.toLowerCase()} changes
            </Button>
          </span>
        </p>
      ) : null}
      {props.children}
      {TEXT_BLOCKS.has(block.type) ? textGroup : null}
      {colourGroup}
      {spacingGroup}
      {more}
      <p className={`oks-sty-foot${onLargest ? "" : " is-only"}`}>
        {onLargest
          ? "Editing for all screen sizes."
          : `Editing for ${here.label.toLowerCase()} only.`}
      </p>
    </div>
  );
}

// ---- small fields ----

/** A number with its unit; the value is kept while typing and set on Enter or when leaving the field. */
function NumberBox(props: {
  label: string;
  unit?: string;
  value: string;
  warn?: boolean;
  onCommit: (typed: string) => void;
}) {
  const [editing, setTyped] = useState<string | null>(null);
  const typed = editing ?? props.value;
  const done = () => {
    if (typed !== props.value) props.onCommit(typed);
    setTyped(null);
  };
  return (
    <span className={`oks-sty-enter${props.warn ? " oks-sty-warn" : ""}`} onKeyDown={leaveOnEnter}>
      <TextField
        aria-label={props.label}
        size="sm"
        inputMode="decimal"
        value={typed}
        onChange={setTyped}
        onBlur={done}
        endIcon={props.unit ? <span className="oks-sty-unit">{props.unit}</span> : undefined}
      />
    </span>
  );
}

function TextBox(props: { label: string; value: string; onCommit: (typed: string) => void }) {
  const [editing, setTyped] = useState<string | null>(null);
  const typed = editing ?? props.value;
  const done = () => {
    if (typed !== props.value) props.onCommit(typed);
    setTyped(null);
  };
  return (
    <span className="oks-sty-enter" onKeyDown={leaveOnEnter}>
      <TextField
        aria-label={props.label}
        size="sm"
        placeholder="Theme's"
        value={typed}
        onChange={setTyped}
        onBlur={done}
      />
    </span>
  );
}

function SpaceInput(props: {
  where: string;
  label: string;
  value: string;
  mine: boolean;
  onCommit: (typed: string) => void;
}) {
  const [editing, setTyped] = useState<string | null>(null);
  const typed = editing ?? props.value;
  const done = () => {
    if (typed !== props.value) props.onCommit(typed);
    setTyped(null);
  };
  return (
    <span
      className={`oks-sty-enter oks-sty-side oks-sty-${props.where}${props.mine ? " is-only" : ""}`}
      onKeyDown={leaveOnEnter}
    >
      <TextField
        aria-label={props.label}
        size="sm"
        list="oks-sty-gaps"
        placeholder="–"
        value={typed}
        onChange={setTyped}
        onBlur={done}
      />
    </span>
  );
}

/** The site's colours as round buttons, the theme's own (no value), and a colour of your own. */
function Swatches(props: {
  label: string;
  site: SiteStyles | null;
  value: string | undefined;
  onPick: (value: string | null) => void;
}) {
  const [own, setOwn] = useState(false);
  const picked = /^var\(--oks-c-([a-z0-9-]+)\)$/.exec(props.value ?? "")?.[1] ?? null;
  const custom = props.value !== undefined && picked === null;
  return (
    <div className="oks-sty-swatches" role="group" aria-label={props.label}>
      <Button
        variant="ghost"
        className="oks-sty-swatch oks-sty-none"
        aria-pressed={props.value === undefined}
        title="The theme's colour"
        aria-label="The theme's colour"
        onPress={() => props.onPick(null)}
      />
      {(props.site?.colors ?? []).map((c) => (
        <Button
          variant="ghost"
          key={c.key}
          className="oks-sty-swatch"
          aria-pressed={picked === c.key}
          title={c.name}
          aria-label={c.name}
          data-swatch={c.key}
          // The swatch shows the colour it names, through a CSS variable set on the element.
          ref={(el) => el?.style.setProperty("--oks-sty-swatch", c.light)}
          onPress={() => props.onPick(`color.${c.key}`)}
        />
      ))}
      <Button
        variant="ghost"
        className="oks-sty-swatch oks-sty-add"
        aria-pressed={custom}
        aria-expanded={own}
        title="A colour of your own"
        aria-label="A colour of your own"
        onPress={() => setOwn((o) => !o)}
      >
        +
      </Button>
      {own || custom ? (
        <ColorField
          aria-label={`${props.label}: your own`}
          size="sm"
          value={custom ? props.value! : "#000000"}
          onChange={(value) => props.onPick(value)}
        />
      ) : null}
    </div>
  );
}

/** Every allowed setting, for what the groups do not show (the list of before). */
function AnySetting(props: {
  declarations: Record<string, string>;
  onSet: (property: string, value: string | null) => void;
}) {
  const [property, setProperty] = useState("padding");
  const [value, setValue] = useState("");
  return (
    <div className="oks-sty-any">
      {Object.keys(props.declarations).length === 0 ? (
        <p className="oks-sty-hint">Nothing set on this screen.</p>
      ) : (
        <ul>
          {Object.entries(props.declarations).map(([p, v]) => (
            <li key={p}>
              <code>
                {p}: {v}
              </code>{" "}
              <Button
                size="sm"
                variant="link"
                aria-label={`Remove ${p}`}
                onPress={() => props.onSet(p, null)}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="oks-sty-two">
        <SelectField
          native
          aria-label="Setting"
          placeholderOption={null}
          value={property}
          onChange={(v) => setProperty(String(v))}
          options={STYLE_PROPERTIES.map((p) => ({ value: p, label: p }))}
        />
        <TextField aria-label="Value" size="sm" value={value} onChange={setValue} />
      </div>
      <Button
        size="sm"
        isDisabled={value.trim() === ""}
        onPress={() => {
          props.onSet(property, value.trim());
          setValue("");
        }}
      >
        Set
      </Button>
    </div>
  );
}

/** Enter leaves a field, and leaving it sets the value (caught here as it bubbles up from the oks-ui field). */
function leaveOnEnter(event: KeyboardEvent<HTMLElement>) {
  if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
    event.preventDefault();
    event.target.blur();
  }
}
