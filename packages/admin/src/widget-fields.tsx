// The Content tab of the widgets added in step 335: grid, card slider, before and after, team, reviews, price list,
// counter and a map drawn on the page. Lists are edited item by item; pictures come from the site's Media.
import {
  gridColumns,
  readPrices,
  readReviews,
  readTeam,
  slidesInView,
} from "@oks-page/content-safety";
import { Button, SegmentedControl, TextAreaField, TextField } from "oks-ui";
import type { ReactNode } from "react";
import type { PictureServices } from "./picture-panel.js";

type SetProp = (key: string, value: unknown) => void;

const PATHS: Record<string, string> = {
  up: "M12 5v14M18 11l-6-6M6 11l6-6",
  down: "M12 5v14M18 13l-6 6M6 13l6 6",
  trash:
    "M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3",
};
const Glyph = ({ name }: { name: string }) => (
  <svg
    viewBox="0 0 24 24"
    width="16"
    height="16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.75"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={PATHS[name]} />
  </svg>
);

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="oks-pic-row">
      <span className="oks-mo-label">{label}</span>
      {children}
    </div>
  );
}

/** The name a person gave the file: a stored file's address starts with its id ("<id>-name.jpg"). */
function fileNameOf(url: string): string {
  const last = decodeURIComponent(url.split("?")[0]!.split("/").pop() ?? "");
  return last.replace(/^[0-9A-HJKMNP-TV-Z]{26}-/, "");
}

/** A picture chosen from Media, with a small preview. */
function PictureChoice({
  label,
  url,
  services,
  onChange,
}: {
  label: string;
  url: string;
  services?: PictureServices | undefined;
  onChange: (url: string, alt: string) => void;
}) {
  return (
    <div className="oks-wf-pic">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- a file of the site's Media, shown as it is
        <img src={url} alt="" />
      ) : (
        <span className="oks-wf-pic-empty" aria-hidden="true" />
      )}
      <span className="oks-wf-pic-name">{url ? fileNameOf(url) : label}</span>
      <Button
        size="sm"
        variant="bordered"
        aria-label={`${url ? "Replace" : "Choose"}: ${label}`}
        isDisabled={!services}
        onPress={() => services?.choose((next, alt) => onChange(next, alt))}
      >
        {url ? "Replace" : "Choose"}
      </Button>
    </div>
  );
}

interface Field {
  key: string;
  label: string;
  kind?: "text" | "area" | "picture" | "stars";
}

/** A list edited item by item: each item has its fields, and can move up, move down or go. */
function ItemList({
  noun,
  items,
  fields,
  blank,
  services,
  onChange,
}: {
  noun: string;
  items: Record<string, unknown>[];
  fields: Field[];
  blank: Record<string, unknown>;
  services?: PictureServices | undefined;
  onChange: (items: Record<string, unknown>[]) => void;
}) {
  const set = (i: number, key: string, value: unknown) =>
    onChange(items.map((item, at) => (at === i ? { ...item, [key]: value } : item)));
  const move = (i: number, by: number) => {
    const next = items.slice();
    const [item] = next.splice(i, 1);
    next.splice(i + by, 0, item!);
    onChange(next);
  };
  return (
    <div className="oks-wf-list">
      {items.map((item, i) => (
        <fieldset key={i} className="oks-wf-item">
          <legend>
            {noun} {i + 1}
          </legend>
          <span className="oks-wf-item-tools">
            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              aria-label={`Move ${noun.toLowerCase()} ${i + 1} up`}
              isDisabled={i === 0}
              onPress={() => move(i, -1)}
            >
              <Glyph name="up" />
            </Button>
            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              aria-label={`Move ${noun.toLowerCase()} ${i + 1} down`}
              isDisabled={i === items.length - 1}
              onPress={() => move(i, 1)}
            >
              <Glyph name="down" />
            </Button>
            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              aria-label={`Remove ${noun.toLowerCase()} ${i + 1}`}
              onPress={() => onChange(items.filter((_, at) => at !== i))}
            >
              <Glyph name="trash" />
            </Button>
          </span>
          {fields.map((f) =>
            f.kind === "picture" ? (
              <PictureChoice
                key={f.key}
                label={`${f.label} of ${noun.toLowerCase()} ${i + 1}`}
                url={String(item[f.key] ?? "")}
                services={services}
                onChange={(url) => set(i, f.key, url)}
              />
            ) : f.kind === "stars" ? (
              <SegmentedControl
                key={f.key}
                aria-label={`${f.label} of ${noun.toLowerCase()} ${i + 1}`}
                size="sm"
                fullWidth
                options={[
                  { value: "0", label: "None" },
                  ...[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: `${n}★` })),
                ]}
                value={String(item[f.key] ?? 0)}
                onChange={(value) => set(i, f.key, Number(value) || undefined)}
              />
            ) : f.kind === "area" ? (
              <TextAreaField
                key={f.key}
                label={f.label}
                rows={3}
                value={String(item[f.key] ?? "")}
                onChange={(value) => set(i, f.key, value)}
              />
            ) : (
              <TextField
                key={f.key}
                label={f.label}
                value={String(item[f.key] ?? "")}
                onChange={(value) => set(i, f.key, value)}
              />
            ),
          )}
        </fieldset>
      ))}
      <Button variant="bordered" onPress={() => onChange([...items, { ...blank }])}>
        Add {noun.toLowerCase()}
      </Button>
    </div>
  );
}

/** Whether this file draws the Content tab of a block type. */
export const hasWidgetFields = (type: string): boolean =>
  ["grid", "beforeAfter", "team", "reviews", "priceList", "counter"].includes(type);

export function WidgetFields({
  type,
  props,
  setProp,
  services,
}: {
  type: string;
  props: Record<string, unknown>;
  setProp: SetProp;
  services?: PictureServices | undefined;
}) {
  // Lists keep what is being typed (an item without a name yet); the checks drop empty items when the page is saved.
  const raw = (Array.isArray(props["items"]) ? props["items"] : []) as Record<string, unknown>[];
  if (type === "grid")
    return (
      <Row label="Columns on a wide screen">
        <SegmentedControl
          aria-label="Columns on a wide screen"
          size="sm"
          fullWidth
          options={[2, 3, 4, 5, 6].map((n) => ({ value: String(n), label: String(n) }))}
          value={String(gridColumns(props["columns"]))}
          onChange={(value) => setProp("columns", Number(value))}
        />
        <small className="oks-pic-hint">Two on tablets and one on phones.</small>
      </Row>
    );
  if (type === "beforeAfter")
    return (
      <>
        {(["before", "after"] as const).map((side) => (
          <Row key={side} label={side === "before" ? "Before" : "After"}>
            <PictureChoice
              label={`${side === "before" ? "Before" : "After"} picture`}
              url={String(props[`${side}Src`] ?? "")}
              services={services}
              onChange={(url, alt) => {
                setProp(`${side}Src`, url);
                if (alt && !props[`${side}Alt`]) setProp(`${side}Alt`, alt);
              }}
            />
            <TextField
              label="Description"
              value={String(props[`${side}Alt`] ?? "")}
              onChange={(value) => setProp(`${side}Alt`, value)}
            />
            <TextField
              label="Label on the picture"
              placeholder={side === "before" ? "Before" : "After"}
              value={String(props[`${side}Label`] ?? "")}
              onChange={(value) => setProp(`${side}Label`, value)}
            />
          </Row>
        ))}
        <small className="oks-pic-hint">
          Visitors drag the line to compare. Use two pictures of the same size.
        </small>
      </>
    );
  if (type === "team")
    return (
      <ItemList
        noun="Person"
        items={
          raw.length ? raw : (readTeam(props["items"]) as unknown as Record<string, unknown>[])
        }
        fields={[
          { key: "photo", label: "Photo", kind: "picture" },
          { key: "name", label: "Name" },
          { key: "role", label: "Role" },
        ]}
        blank={{ name: "", role: "" }}
        services={services}
        onChange={(items) => setProp("items", items)}
      />
    );
  if (type === "reviews")
    return (
      <ItemList
        noun="Review"
        items={
          raw.length ? raw : (readReviews(props["items"]) as unknown as Record<string, unknown>[])
        }
        fields={[
          { key: "quote", label: "What they said", kind: "area" },
          { key: "name", label: "Name" },
          { key: "detail", label: "Detail (optional)" },
          { key: "stars", label: "Stars", kind: "stars" },
        ]}
        blank={{ quote: "", name: "" }}
        onChange={(items) => setProp("items", items)}
      />
    );
  if (type === "priceList")
    return (
      <ItemList
        noun="Line"
        items={
          raw.length ? raw : (readPrices(props["items"]) as unknown as Record<string, unknown>[])
        }
        fields={[
          { key: "name", label: "Name" },
          { key: "price", label: "Price" },
          { key: "description", label: "Description (optional)" },
        ]}
        blank={{ name: "", price: "" }}
        onChange={(items) => setProp("items", items)}
      />
    );
  if (type === "counter")
    return (
      <>
        <TextField
          label="Number"
          inputMode="decimal"
          value={props["to"] === undefined ? "" : String(props["to"])}
          onChange={(value) => {
            const n = Number(value.replace(",", "."));
            setProp("to", value.trim() === "" || !Number.isFinite(n) ? undefined : n);
          }}
        />
        <div className="oks-wf-two">
          <TextField
            label="Before it"
            placeholder="€"
            value={String(props["prefix"] ?? "")}
            onChange={(value) => setProp("prefix", value)}
          />
          <TextField
            label="After it"
            placeholder="+"
            value={String(props["suffix"] ?? "")}
            onChange={(value) => setProp("suffix", value)}
          />
        </div>
        <TextField
          label="Words under it"
          value={String(props["label"] ?? "")}
          onChange={(value) => setProp("label", value)}
        />
        <small className="oks-pic-hint">
          It counts up when it comes into view. Visitors who turn off motion see the number at once.
        </small>
      </>
    );
  return null;
}

/** The slider's own setting: how many slides show at once (a card slider shows two to four). */
export function SliderFields({
  props,
  setProp,
}: {
  props: Record<string, unknown>;
  setProp: SetProp;
}) {
  return (
    <Row label="Slides at once">
      <SegmentedControl
        aria-label="Slides at once"
        size="sm"
        fullWidth
        options={[1, 2, 3, 4].map((n) => ({ value: String(n), label: String(n) }))}
        value={String(slidesInView(props["perView"]))}
        onChange={(value) => setProp("perView", Number(value) > 1 ? Number(value) : undefined)}
      />
      <small className="oks-pic-hint">Two on tablets and most of one on phones.</small>
    </Row>
  );
}

/** The map's own setting: a link to the map, or the map itself on the page. */
export function MapFields({
  props,
  setProp,
}: {
  props: Record<string, unknown>;
  setProp: SetProp;
}) {
  const onPage = props["show"] === "page";
  return (
    <Row label="Show">
      <SegmentedControl
        aria-label="Show"
        size="sm"
        fullWidth
        options={[
          { value: "link", label: "A link" },
          { value: "page", label: "The map" },
        ]}
        value={onPage ? "page" : "link"}
        onChange={(value) => setProp("show", value === "page" ? "page" : undefined)}
      />
      <small className="oks-pic-hint">
        {onPage
          ? "The map shows on the page after a visitor clicks it, so nothing is sent to the map company before that."
          : "A picture of the place with a link that opens the map."}
      </small>
    </Row>
  );
}
