// The "Saved style" part of the Style tab (step 332, board builder-saved-styles.html): give the block a saved look of
// its kind, save its look as a new one, and, when the block changes its saved look, update the saved style everywhere
// or keep the change only here.
import { MAX_SAVED_NAME, type SavedStyle } from "@oks-page/content-safety";
import { Button, SelectField, TextField } from "oks-ui";
import { useState } from "react";

const NEW = "__new";
/** The names people see for the settings a block changes. */
const SETTING_NAMES: Record<string, string> = {
  "font-size": "Size",
  "font-weight": "Weight",
  "letter-spacing": "Letter spacing",
  "line-height": "Line height",
  "text-transform": "Capitals",
  color: "Colour",
  "background-color": "Background",
  "margin-block-start": "Space above",
  "margin-block-end": "Space below",
  "margin-inline-start": "Space before",
  "margin-inline-end": "Space after",
  "padding-block-start": "Space inside at the top",
  "padding-block-end": "Space inside at the bottom",
  "padding-inline-start": "Space inside at the start",
  "padding-inline-end": "Space inside at the end",
  "row-gap": "Space between rows",
  "column-gap": "Space between columns",
  gap: "Space between",
  "border-radius": "Corners",
  "box-shadow": "Shadow",
};
export const settingName = (property: string): string =>
  SETTING_NAMES[property] ?? property.replace(/^hover-/, "hover ").replace(/-/g, " ");

const places = (n: number): string => (n === 1 ? "1 place" : `${n} places`);

/** The names of the kinds of block a saved style is for. */
export const KIND_NAMES: Record<string, string> = {
  section: "Section",
  container: "Container",
  columns: "Columns",
  column: "Column",
  heading: "Heading",
  paragraph: "Paragraph",
  button: "Button",
  buttonGroup: "Button group",
  image: "Picture",
  quote: "Quote",
};
export const kindName = (kind: string): string => KIND_NAMES[kind] ?? kind;
const plural = (kind: string): string => {
  const name = kindName(kind).toLowerCase();
  return name.endsWith("s") ? name : `${name}s`;
};

/** The colour a saved style shows in the list: its background, else its text colour, else none. */
function swatchOf(style: SavedStyle["style"], colourOf: (value: string) => string): string | null {
  for (const size of ["desktop", "tablet", "base"] as const) {
    const d = style[size];
    const v = d?.["background-color"] ?? d?.["color"];
    if (v) return colourOf(v);
  }
  return null;
}

const HEAD = "__head";
const NONE_VALUE = "__none";
function Glyph(props: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" className="oks-sty-glyph">
      <path
        d={props.d}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
const PLUS = "M12 5v14M5 12h14";
const NONE = "M5 5l14 14M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18";
const CHECK = "M5 12l5 5L20 7";
const MARK = "M7 4h10v16l-5-4-5 4z";
const INFO = "M12 8h.01M11 12h1v4h1M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18";

export interface SavedStylePickerProps {
  /** The kind of block chosen (section, button…). */
  kind: string;
  /** A colour as the admin can draw it (a site colour's `var(--oks-c-…)` becomes its value). */
  colourOf: (value: string) => string;
  /** Saved styles of the block's kind. */
  list: readonly SavedStyle[];
  placesOf: (id: string) => number;
  current: string | null;
  canChange: boolean;
  /** The settings the block has of its own while it has a saved style. */
  changedHere: readonly string[];
  kept: boolean;
  onPick: (id: string | null) => void;
  onSaveNew: (name: string) => void;
  onUpdate: () => void;
  onKeep: () => void;
}

export function SavedStylePicker(props: SavedStylePickerProps) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const chosen = props.list.find((s) => s.id === props.current) ?? null;
  const save = () => {
    const shown = name.replace(/\s+/g, " ").trim();
    if (!shown) return;
    props.onSaveNew(shown.slice(0, MAX_SAVED_NAME));
    setNaming(false);
    setName("");
  };
  const changed = props.changedHere.map(settingName);
  const changedWords =
    changed.length === 0 ? null : changed.length <= 2 ? (
      <>
        <b>{changed[0]}</b>
        {changed[1] ? (
          <>
            {" and "}
            <b>{changed[1]}</b>
          </>
        ) : null}
      </>
    ) : (
      <b>{changed.length} settings</b>
    );
  return (
    <section className="oks-sty-group oks-sty-saved">
      <h3 className="oks-sty-head">Saved style</h3>
      <SelectField
        aria-label="Saved style"
        className="oks-sty-savedpick"
        placeholderOption={null}
        value={chosen ? chosen.id : NONE_VALUE}
        onChange={(value) => {
          const v = String(value);
          if (v === NEW) setNaming(true);
          else if (v !== HEAD) props.onPick(v === NONE_VALUE ? null : v);
        }}
        options={[
          ...(props.list.length > 0
            ? [{ value: HEAD, label: `Saved styles for ${plural(props.kind)}`, disabled: true }]
            : []),
          ...props.list.map((s) => ({ value: s.id, label: s.name, textValue: s.name })),
          { value: NONE_VALUE, label: "No saved style", textValue: "No saved style" },
          ...(props.canChange
            ? [
                {
                  value: NEW,
                  label: "Save this look as a new style",
                  textValue: "Save this look as a new style",
                },
              ]
            : []),
        ]}
        renderValue={() =>
          chosen ? (
            <span className="oks-sty-pickval">
              <Glyph d={MARK} />
              <b>{chosen.name}</b>
              <span> · {places(props.placesOf(chosen.id))}</span>
            </span>
          ) : (
            <span className="oks-sty-pickval">No saved style</span>
          )
        }
        renderOption={(option, state) => {
          if (option.value === HEAD) return <span className="oks-sty-opthead">{option.label}</span>;
          if (option.value === NEW)
            return (
              <span className="oks-sty-opt is-new">
                <Glyph d={PLUS} />
                <b>{option.label}</b>
              </span>
            );
          if (option.value === NONE_VALUE)
            return (
              <span className="oks-sty-opt">
                <span className="oks-sty-swatch is-none">
                  <Glyph d={NONE} />
                </span>
                <span className="oks-sty-optmain">
                  <b>No saved style</b>
                  <small>Style this {kindName(props.kind).toLowerCase()} on its own</small>
                </span>
                {state.isSelected ? <Glyph d={CHECK} /> : null}
              </span>
            );
          const saved = props.list.find((x) => x.id === option.value);
          const swatch = saved ? swatchOf(saved.style, props.colourOf) : null;
          return (
            <span className="oks-sty-opt">
              <span
                className="oks-sty-swatch"
                // The colour it shows, through a CSS variable set on the element.
                ref={(el) => el?.style.setProperty("--oks-sty-swatch", swatch ?? "transparent")}
              />
              <span className="oks-sty-optmain">
                <b>{option.label}</b>
                <small>{places(props.placesOf(option.value))}</small>
              </span>
              {state.isSelected ? <Glyph d={CHECK} /> : null}
            </span>
          );
        }}
      />
      {naming ? (
        <div className="oks-sty-newname">
          <TextField
            aria-label="Name of the new style"
            size="sm"
            placeholder="Soft grey band"
            maxLength={MAX_SAVED_NAME}
            value={name}
            onChange={setName}
            onKeyDown={(e) => {
              if (e.key === "Enter") save();
              if (e.key === "Escape") setNaming(false);
            }}
            autoFocus
          />
          <Button size="sm" variant="solid" onPress={save} isDisabled={!name.trim()}>
            Save
          </Button>
          <Button size="sm" variant="ghost" onPress={() => setNaming(false)}>
            Cancel
          </Button>
        </div>
      ) : null}
      {chosen && changedWords && !props.kept ? (
        <p className="oks-sty-differs oks-sty-savednote" role="note">
          <Glyph d={INFO} />
          <span>
            You changed {changedWords} here.
            <span className="oks-sty-links">
              {props.canChange ? (
                <>
                  <Button size="sm" variant="link" onPress={props.onUpdate}>
                    Update the saved style (
                    {props.placesOf(chosen.id) === 1
                      ? "1 place"
                      : `all ${props.placesOf(chosen.id)} places`}
                    )
                  </Button>
                  <span aria-hidden="true">·</span>
                </>
              ) : null}
              <Button size="sm" variant="link" onPress={props.onKeep}>
                Keep it only here
              </Button>
            </span>
          </span>
        </p>
      ) : null}
      <p className="oks-sty-hint">Also listed in Site styles.</p>
    </section>
  );
}
