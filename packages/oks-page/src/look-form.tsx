"use client";
// Themes › Customise (themes-customise.html, approved 10 December 2026): the website's look on one whole screen. It took
// the place of the Look form in this file (Settings › Look now leads here). A top
// bar (back to Themes, which page the preview shows, its width, undo and redo, Preview, Publish), the choices on the
// left (colours, light or dark, fonts, logo, the layouts, your own CSS) and the real site on the right, drawn with the
// choices before they are published. Nothing changes for visitors until Publish; the server checks every value again.
import {
  COLOR_MODES,
  DEFAULT_THEME_STYLES,
  FONT_LIBRARY,
  FONT_STACKS,
  fontByKey,
  fontStack,
  LICENSE_NAME,
  LICENSE_URL,
  type ColorMode,
  type FontKind,
  type LibraryFont,
  type ThemeStyles,
  type ThemeTokens,
} from "@oks-page/core/theme";
import { contrastWarnings } from "@oks-page/core/contrast";
import { Modal } from "@oks-page/admin";
import {
  Accordion,
  AccordionItem,
  Alert,
  Button,
  Checkbox,
  ColorField,
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownTrigger,
  SegmentedControl,
  SelectField,
  TextAreaField,
  TextField,
} from "oks-ui";
import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { request, requestOrThrow } from "./admin-request";
import { useLeaveGuard } from "./admin-navigation";
import { EditorIcon } from "./editor-icons";
import { LookPreview, type PreviewWidth } from "./look-preview";
import { MediaPicker } from "./media-picker";
import { navIcon } from "./nav-icons";

/** What the screen shows of a font the owner uploaded. */
export interface OwnerFontView {
  key: string;
  name: string;
  kind: FontKind;
  weight: string;
  bytes: number;
}

export interface LogoPreview {
  url: string;
  alt: string;
}

/** A page the preview can show ("Showing: Home"). */
export interface ShownPage {
  label: string;
  path: string;
}

const WEIGHT_LABELS: Record<string, string> = {
  "400": "Regular",
  "700": "Bold",
  vf: "Every weight (variable font)",
};
const SYSTEM_LABELS = {
  "system-sans": "Clean sans-serif",
  "system-serif": "Classic serif",
  "system-mono": "Typewriter (monospace)",
} as const;
const KIND_LABELS: Record<FontKind, string> = {
  sans: "Sans-serif fonts",
  serif: "Serif fonts",
  mono: "Monospace fonts",
};
/** A few words under a font's name, as the board's "Warm and classic". */
const KIND_WORDS: Record<FontKind, string> = {
  sans: "Clean and modern",
  serif: "Warm and classic",
  mono: "Like a typewriter",
};
const MODE_LABELS: Record<ColorMode, string> = {
  light: "Light",
  dark: "Dark",
  system: "Automatic",
};
const MODE_HINTS: Record<ColorMode, string> = {
  light: "Always light",
  dark: "Always dark",
  system: "Like the visitor's device (light or dark)",
};
const fontLabel = (font: LibraryFont): string =>
  font.scripts.includes("devanagari") ? `${font.name} (also Hindi)` : font.name;
const BUILT_IN_COLOR = "#2563eb";
/** Colours to start from; any other one is picked in the colour box under them. */
/** The layout each Customise row opens in Site parts (step 344). */
const LAYOUT_OF: Record<string, string> = {
  header: "parts/header",
  footer: "parts/footer",
  home: "templates/front-page",
  blog: "templates/home",
};

const PHONE = "(max-width: 760px)";
const isPhone = () => window.matchMedia(PHONE).matches;
const onPhoneChange = (tell: () => void) => {
  const query = window.matchMedia(PHONE);
  query.addEventListener("change", tell);
  return () => query.removeEventListener("change", tell);
};

const SWATCHES = [
  { value: "#b4532a", label: "Terracotta" },
  { value: "#0f6b5c", label: "Green" },
  { value: "#0b57d0", label: "Blue" },
  { value: "#7c3aed", label: "Violet" },
  { value: "#c8372d", label: "Red" },
  { value: "#2a1d17", label: "Espresso" },
];
const nameOfColour = (hex: string | null): string =>
  hex === null
    ? "Built-in"
    : (SWATCHES.find((s) => s.value.toLowerCase() === hex.toLowerCase())?.label ?? "Your own");

/** The choices of the screen as they are sent, so that published and unpublished can be compared. */
const choices = (styles: ThemeStyles): ThemeStyles => ({
  mainColor: styles.mainColor,
  logoMediaId: styles.logoMediaId,
  customCss: styles.customCss,
  customCssOn: styles.customCssOn !== false,
  bodyFont: styles.bodyFont,
  headingFont: styles.headingFont,
  colorMode: styles.colorMode,
  modeSwitch: styles.modeSwitch,
});
const same = (a: ThemeStyles, b: ThemeStyles) => JSON.stringify(a) === JSON.stringify(b);

/** A font's name and its few words, for the chosen value of a font list. */
function fontWords(key: string, own: OwnerFontView[]): { name: string; words: string } {
  if (key in SYSTEM_LABELS)
    return {
      name: SYSTEM_LABELS[key as keyof typeof SYSTEM_LABELS],
      words: "Every device has it: the fastest",
    };
  const mine = own.find((f) => f.key === key);
  if (mine) return { name: mine.name, words: "Your own font" };
  const font = fontByKey(key);
  return font
    ? { name: fontLabel(font), words: KIND_WORDS[font.kind] }
    : { name: key, words: "From your theme" };
}

/** The board's font box: "Aa" in the font, its name and a few words; the list itself is the browser's own. */
function FontPick({
  label,
  heading,
  value,
  onChange,
  own,
}: {
  label: string;
  heading: string;
  value: string;
  onChange: (value: string) => void;
  own: OwnerFontView[];
}) {
  const shown = fontWords(value, own);
  return (
    <div className="oks-cz-field">
      <span className="oks-cz-label" aria-hidden="true">
        {heading}
      </span>
      <div className="oks-cz-font">
        {/* "Aa" in the font, drawn as a small picture (no inline style). */}
        <svg className="oks-cz-font-aa" viewBox="0 0 36 36" aria-hidden="true">
          <text x="18" y="24" textAnchor="middle" fontSize="17" fontFamily={fontStack(value)}>
            Aa
          </text>
        </svg>
        <span className="oks-cz-font-name" aria-hidden="true">
          <b>{shown.name}</b>
          <small>{shown.words}</small>
        </span>
        <EditorIcon name="down" />
        {/* A native list: oks-ui's SelectField has no groups of options yet (asked in oks-ui-requests). It lies over the
            whole box, so the box is what is pressed, and it keeps the browser's own keys and reading. */}
        <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
          <optgroup label="Fonts every device has">
            {(Object.keys(FONT_STACKS) as (keyof typeof SYSTEM_LABELS)[]).map((key) => (
              <option key={key} value={key}>
                {SYSTEM_LABELS[key]}
              </option>
            ))}
          </optgroup>
          {own.length > 0 ? (
            <optgroup label="Your own fonts">
              {own.map((font) => (
                <option key={font.key} value={font.key}>
                  {`${font.name} (${WEIGHT_LABELS[font.weight] ?? font.weight})`}
                </option>
              ))}
            </optgroup>
          ) : null}
          {(Object.keys(KIND_LABELS) as FontKind[]).map((kind) => (
            <optgroup key={kind} label={KIND_LABELS[kind]}>
              {FONT_LIBRARY.filter((font) => font.kind === kind).map((font) => (
                <option key={font.key} value={font.key}>
                  {fontLabel(font)}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>
    </div>
  );
}

/** A section's square icon on the left of its name, as the board draws them. */
const tile = (icon: ReactNode) => (
  <span className="oks-cz-tile" aria-hidden="true">
    {icon}
  </span>
);

export function CustomiseScreen({
  initial,
  logo,
  themeTokens = null,
  ownerFonts: ownerFontsAtStart = [],
  presets = [],
  themeName = "",
  themeVersion = "",
  hasLayouts = false,
  pages,
}: {
  initial: ThemeStyles;
  logo: LogoPreview | null;
  /** The design values of the theme in use: the contrast warnings are worked out from them as the owner picks. */
  themeTokens?: ThemeTokens | null;
  ownerFonts?: OwnerFontView[];
  /** The looks the theme in use offers to start from. */
  presets?: {
    name: string;
    values: { mainColor?: string; bodyFont?: string; headingFont?: string };
  }[];
  /** The theme in use, or "" for the built-in design. */
  themeName?: string;
  themeVersion?: string;
  /** Whether the theme in use has layouts the site editor can change. */
  hasLayouts?: boolean;
  /** The pages the preview can show; the home page first. */
  pages: ShownPage[];
}) {
  const [ownFonts, setOwnFonts] = useState<OwnerFontView[]>(ownerFontsAtStart);
  const [draft, setDraft] = useState<ThemeStyles>(() => choices(initial));
  const [published, setPublished] = useState(() => ({ styles: choices(initial), logo }));
  const [logoShown, setLogoShown] = useState<LogoPreview | null>(logo);
  // Undo and redo go through the choices made since the screen opened.
  const [past, setPast] = useState<ThemeStyles[]>([]);
  const [future, setFuture] = useState<ThemeStyles[]>([]);
  // The width the owner chose; until then a phone shows the page at phone width (the server draws it wide).
  const [chosenWidth, setWidth] = useState<PreviewWidth | null>(null);
  const narrow = useSyncExternalStore(onPhoneChange, isPhone, () => false);
  const width: PreviewWidth = chosenWidth ?? (narrow ? "phone" : "desktop");
  const [page, setPage] = useState<ShownPage>(pages[0] ?? { label: "Home", path: "/" });
  const [picking, setPicking] = useState(false);
  const [fontsOpen, setFontsOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Counted up after each publish, so that the preview loads the page again (a new logo, the visitors' switch).
  const [version, setVersion] = useState(0);
  const dirty = !same(draft, published.styles);
  useLeaveGuard(dirty);
  const [host] = useState(() =>
    typeof document === "undefined" ? null : document.querySelector<HTMLElement>(".oks-admin"),
  );

  /** One change of the choices: kept for undo, and the redo steps after it are dropped. */
  const change = useCallback(
    (patch: Partial<ThemeStyles>) => {
      setDraft((now) => {
        const next = choices({ ...now, ...patch });
        if (same(next, now)) return now;
        setPast((list) => [...list.slice(-49), now]);
        setFuture([]);
        return next;
      });
      setNote("");
    },
    [setDraft],
  );
  const undo = () => {
    const back = past.at(-1);
    if (!back) return;
    setPast((list) => list.slice(0, -1));
    setFuture((list) => [draft, ...list]);
    setDraft(back);
  };
  const redo = () => {
    const next = future[0];
    if (!next) return;
    setFuture((list) => list.slice(1));
    setPast((list) => [...list, draft]);
    setDraft(next);
  };
  // Ctrl+Z and Ctrl+Shift+Z (or Ctrl+Y), except while typing in a box that has its own undo.
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable]")) return;
      const key = event.key.toLowerCase();
      if (key === "z" && !event.shiftKey) {
        event.preventDefault();
        undo();
      } else if ((key === "z" && event.shiftKey) || key === "y") {
        event.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });

  async function publish() {
    setProblem(null);
    setSaving(true);
    const sent = { styles: draft, logo: logoShown };
    try {
      await requestOrThrow("/api/admin/settings/theme", {
        method: "PUT",
        json: sent.styles,
        fallback: "It could not be saved.",
      });
      setPublished(sent);
      setVersion((n) => n + 1);
      setNote("Saved. Your site shows the new look now.");
    } catch (error) {
      setNote("");
      setProblem((error as Error).message);
    } finally {
      setSaving(false);
    }
  }

  function discard() {
    setDraft(published.styles);
    setLogoShown(published.logo);
    setPast([]);
    setFuture([]);
    setProblem(null);
    setNote("");
  }

  const warnings = contrastWarnings(themeTokens, {
    mainColor: draft.mainColor,
    colorMode: "system",
  }).filter((w) => draft.colorMode === "system" || w.mode === (draft.colorMode as string));
  const usedFonts = [...new Set([draft.bodyFont, draft.headingFont])]
    .map((key) => fontByKey(key))
    .filter((font): font is LibraryFont => font !== undefined);
  const title = themeName ? `Customise ${themeName}` : "Customise the built-in design";
  const shownColour = draft.mainColor ?? BUILT_IN_COLOR;
  const inside = host ? { portalContainer: host } : {};

  const state = saving
    ? "Publishing…"
    : note || (dirty ? "Not published yet" : "Visitors see this now");

  const layoutRow = (key: string, name: string, icon: string, words?: string) => (
    <AccordionItem
      key={key}
      itemKey={key}
      title={name}
      {...(words ? { subtitle: words } : {})}
      startContent={tile(navIcon(icon) ?? <EditorIcon name="settings" />)}
    >
      {hasLayouts ? (
        <div className="oks-cz-body">
          <p className="oks-cz-hint">
            {`The ${name.toLowerCase()} is a layout of ${themeName}. Change it block by block in Site parts; your changes stay a draft until you publish them there.`}
          </p>
          <div>
            <Button
              variant="bordered"
              href={`/admin/site-parts${LAYOUT_OF[key] ? `?key=${encodeURIComponent(LAYOUT_OF[key])}` : ""}`}
            >
              Open in Site parts
            </Button>
          </div>
        </div>
      ) : (
        <p className="oks-cz-hint">
          {themeName
            ? `${themeName} has no layouts to change. The colours, fonts and logo above change how it looks.`
            : "The built-in design has no layouts to change. The colours, fonts and logo above change how it looks; a theme with layouts lets you change its header, footer and pages here."}
        </p>
      )}
    </AccordionItem>
  );

  return (
    <div className="oks-cz">
      <header className="oks-editbar oks-cz-bar">
        <a className="oks-editbar-back" href="/admin/themes" aria-label="Back to Themes">
          <EditorIcon name="back" />
          <span aria-hidden="true">Themes</span>
        </a>
        <span className="oks-editbar-line" aria-hidden="true" />
        <div className="oks-editbar-doc">
          <h1>{title}</h1>
          <p className="oks-cz-sub">Your website&apos;s look · visitors see it after you publish</p>
        </div>
        <div className="oks-cz-middle">
          <Dropdown placement="bottom" {...inside}>
            <DropdownTrigger>
              <Button
                variant="bordered"
                className="oks-cz-showing"
                startContent={<EditorIcon name="photo" />}
                endContent={<EditorIcon name="down" />}
                aria-label={`Showing: ${page.label}. Choose the page the preview shows`}
              >
                <span className="oks-cz-showing-word">Showing:</span> {page.label}
              </Button>
            </DropdownTrigger>
            <DropdownMenu
              aria-label="Page the preview shows"
              selectionMode="single"
              selectedKeys={[page.path]}
              onAction={(key) => {
                const found = pages.find((p) => p.path === key);
                if (found) setPage(found);
              }}
            >
              {pages.map((p) => (
                <DropdownItem key={p.path}>{p.label}</DropdownItem>
              ))}
            </DropdownMenu>
          </Dropdown>
          <SegmentedControl
            className="oks-editbar-sizes"
            aria-label="Width of the preview"
            options={(["desktop", "tablet", "phone"] as const).map((w) => ({
              value: w,
              icon: <EditorIcon name={w} />,
              label: (
                <span className="oks-sr-only">
                  {w === "desktop" ? "Desktop" : w === "tablet" ? "Tablet" : "Phone"}
                </span>
              ),
            }))}
            value={width}
            onChange={(value) => setWidth(value as PreviewWidth)}
          />
        </div>
        <div className="oks-cz-end">
          <Button
            isIconOnly
            variant="ghost"
            aria-label="Undo"
            isDisabled={past.length === 0}
            onPress={undo}
          >
            <EditorIcon name="undo" />
          </Button>
          <Button
            isIconOnly
            variant="ghost"
            aria-label="Redo"
            isDisabled={future.length === 0}
            onPress={redo}
          >
            <EditorIcon name="redo" />
          </Button>
          <span className="oks-cz-state" role="status" data-dirty={dirty ? "true" : undefined}>
            <EditorIcon name={dirty ? "warn" : "ok"} />
            <span className="oks-cz-state-words">{state}</span>
          </span>
          {dirty ? (
            <Button
              variant="bordered"
              className="oks-cz-discard"
              isDisabled={saving}
              onPress={discard}
            >
              Discard
            </Button>
          ) : (
            <Button
              variant="bordered"
              className="oks-cz-preview"
              href={page.path}
              target="_blank"
              rel="noopener"
              startContent={<EditorIcon name="eye" />}
            >
              Preview
            </Button>
          )}
          <Button color="primary" isDisabled={!dirty || saving} onPress={() => void publish()}>
            Publish
          </Button>
        </div>
      </header>

      <div className="oks-cz-body-wrap">
        <aside className="oks-cz-panel" aria-label="Choices">
          <div className="oks-cz-intro">
            <p className="oks-cz-kicker">
              {themeName
                ? `${themeName}${themeVersion ? ` · version ${themeVersion}` : ""}`
                : "The built-in design"}
            </p>
            <p>Change something below; the page on the right shows it before you publish.</p>
          </div>
          {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
          {presets.length > 0 ? (
            <div
              className="oks-cz-presets"
              role="group"
              aria-label={themeName ? `Start from a look of ${themeName}` : "Start from a look"}
            >
              <span className="oks-cz-label">
                {themeName ? `Start from a look of ${themeName}` : "Start from a look"}
              </span>
              <div>
                {presets.map((preset) => (
                  <Button
                    key={preset.name}
                    size="sm"
                    variant="bordered"
                    onPress={() => {
                      change({
                        ...(preset.values.mainColor ? { mainColor: preset.values.mainColor } : {}),
                        ...(preset.values.bodyFont ? { bodyFont: preset.values.bodyFont } : {}),
                        ...(preset.values.headingFont
                          ? { headingFont: preset.values.headingFont }
                          : {}),
                      });
                      setNote(
                        `The look "${preset.name}" is filled in. Change what you like, then publish.`,
                      );
                    }}
                  >
                    {preset.name}
                  </Button>
                ))}
              </div>
            </div>
          ) : null}
          <Accordion
            selectionMode="multiple"
            defaultExpandedKeys={["colours", "fonts"]}
            className="oks-cz-sections"
          >
            <AccordionItem itemKey="colours" title="Colours" startContent={tile(navIcon("themes"))}>
              <div className="oks-cz-body">
                <div className="oks-cz-field">
                  <span className="oks-cz-label">Main colour</span>
                  <div role="group" aria-label="Colours to start from" className="oks-cz-swatches">
                    {SWATCHES.map((swatch) => (
                      <Button
                        key={swatch.value}
                        isIconOnly
                        variant="ghost"
                        className="oks-cz-swatch"
                        aria-label={swatch.label}
                        aria-pressed={draft.mainColor?.toLowerCase() === swatch.value}
                        onPress={() => change({ mainColor: swatch.value })}
                      >
                        <svg className="oks-cz-swatch-fill" viewBox="0 0 32 32" aria-hidden="true">
                          <rect width="32" height="32" rx="10" fill={swatch.value} />
                        </svg>
                        {draft.mainColor?.toLowerCase() === swatch.value ? (
                          <EditorIcon name="ok" />
                        ) : null}
                      </Button>
                    ))}
                  </div>
                  <div className="oks-cz-colour">
                    <ColorField
                      id="look-color"
                      label="Pick the color of links and buttons"
                      showEyeDropper={false}
                      value={shownColour}
                      onChange={(value) => change({ mainColor: value })}
                    />
                    <span className="oks-cz-colour-name">{nameOfColour(draft.mainColor)}</span>
                  </div>
                  {warnings.length === 0 ? (
                    <p className="oks-cz-check">
                      <EditorIcon name="ok" />
                      Easy to read on light and dark backgrounds
                    </p>
                  ) : (
                    warnings.map((w) => (
                      <Alert
                        key={`${w.mode}-${w.part}`}
                        color="warning"
                        variant="soft"
                        title="Hard to read"
                        description={`${w.message} Choose another colour, or another look. You can still publish.`}
                      />
                    ))
                  )}
                  {draft.mainColor ? (
                    <div>
                      <Button variant="ghost" size="sm" onPress={() => change({ mainColor: null })}>
                        Use the built-in color
                      </Button>
                    </div>
                  ) : null}
                </div>
                <div className="oks-cz-field">
                  <span className="oks-cz-label" id="cz-mode">
                    Light or dark website
                  </span>
                  {/* Three choices side by side, as the board draws them; the one in use is pressed. */}
                  <div role="group" aria-labelledby="cz-mode" className="oks-cz-modes">
                    {COLOR_MODES.map((mode) => (
                      <Button
                        key={mode}
                        size="sm"
                        variant="bordered"
                        color={draft.colorMode === mode ? "primary" : "default"}
                        aria-pressed={draft.colorMode === mode}
                        title={MODE_HINTS[mode]}
                        onPress={() => change({ colorMode: mode })}
                      >
                        {MODE_LABELS[mode]}
                      </Button>
                    ))}
                  </div>
                  <Checkbox
                    label="Show visitors a switch to choose light or dark for themselves"
                    checked={draft.modeSwitch}
                    onChange={(on) => change({ modeSwitch: on })}
                  />
                </div>
              </div>
            </AccordionItem>
            <AccordionItem
              itemKey="fonts"
              title="Fonts"
              startContent={tile(<EditorIcon name="type" />)}
            >
              <div className="oks-cz-body">
                <FontPick
                  label="Font for headings"
                  heading="Headings"
                  value={draft.headingFont}
                  onChange={(value) => change({ headingFont: value })}
                  own={ownFonts}
                />
                <FontPick
                  label="Font for text"
                  heading="Text"
                  value={draft.bodyFont}
                  onChange={(value) => change({ bodyFont: value })}
                  own={ownFonts}
                />
                <p className="oks-cz-hint">
                  The fonts are kept on your own site and shown from there: visitors never contact
                  another company, and no cookie is set.
                </p>
                <div className="oks-cz-links">
                  <Button variant="ghost" size="sm" onPress={() => setFontsOpen(true)}>
                    {ownFonts.length > 0
                      ? `Your own fonts (${ownFonts.length})`
                      : "Add your own font"}
                  </Button>
                </div>
                {usedFonts.length > 0 ? (
                  <details className="oks-cz-licences">
                    <summary>Licences of the fonts you use</summary>
                    <ul>
                      {usedFonts.map((font) => (
                        <li key={font.key}>
                          {`${font.name} ${font.version}: ${font.copyright}. `}
                          <a href={LICENSE_URL}>{LICENSE_NAME}</a>.
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </div>
            </AccordionItem>
            <AccordionItem
              itemKey="logo"
              title="Logo"
              startContent={tile(<EditorIcon name="photo" />)}
            >
              <div className="oks-cz-body">
                {logoShown ? (
                  <img
                    src={logoShown.url}
                    alt={`Current logo: ${logoShown.alt || "no description"}`}
                    className="oks-cz-logo"
                  />
                ) : (
                  <p className="oks-cz-hint">No logo yet. The site shows only its name.</p>
                )}
                <div className="oks-cz-links">
                  <Button variant="bordered" size="sm" onPress={() => setPicking(true)}>
                    {logoShown ? "Change the logo" : "Choose a logo"}
                  </Button>
                  {logoShown ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onPress={() => {
                        change({ logoMediaId: null });
                        setLogoShown(null);
                      }}
                    >
                      Remove the logo
                    </Button>
                  ) : null}
                </div>
                <p className="oks-cz-hint">A new logo shows in the preview after you publish.</p>
              </div>
            </AccordionItem>
            {layoutRow("header", "Header", "menus", "Logo, menu, button")}
            {layoutRow("footer", "Footer", "pages")}
            {layoutRow("home", "Home page sections", "home")}
            {layoutRow("blog", "Blog and posts", "posts")}
            {layoutRow("layouts", "Page layouts", "content", "Advanced")}
            <AccordionItem
              itemKey="css"
              title="For developers: your own CSS"
              startContent={tile(<EditorIcon name="settings" />)}
              {...(draft.customCss.length > 0
                ? { subtitle: draft.customCssOn ? "On" : "Off" }
                : {})}
            >
              <div className="oks-cz-body">
                <TextAreaField
                  id="look-css"
                  label="CSS for the public pages"
                  rows={8}
                  spellCheck={false}
                  aria-describedby="look-css-hint"
                  className="oks-look-css"
                  value={draft.customCss}
                  onChange={(value) => change({ customCss: value })}
                />
                {draft.customCss.length > 0 ? (
                  <>
                    <Checkbox
                      label="Use my own CSS on the public pages"
                      checked={draft.customCssOn !== false}
                      onChange={(on) => change({ customCssOn: on })}
                    />
                    {draft.customCssOn === false ? (
                      <small className="oks-cz-hint">
                        It is switched off and kept. It switches off when the theme changes, because
                        it was written for the theme before. Look at the site, then tick this and
                        publish.
                      </small>
                    ) : null}
                  </>
                ) : null}
                <p id="look-css-hint" className="oks-cz-hint">
                  It is checked when you publish, and comes after the look above. Up to 50 KB. These
                  are not allowed: @import, addresses of other sites, scripts, and anything that
                  could break out of the style tag. Images can only be small PNG, JPEG, GIF, WebP or
                  AVIF files written into the CSS.
                </p>
              </div>
            </AccordionItem>
          </Accordion>
          <div className="oks-cz-foot">
            <Button
              variant="ghost"
              size="sm"
              startContent={<EditorIcon name="undo" />}
              onPress={() => setResetting(true)}
            >
              Back to theme default
            </Button>
          </div>
        </aside>

        <LookPreview styles={draft} version={version} width={width} path={page.path} />
      </div>

      <MediaPicker
        isOpen={picking}
        onClose={() => setPicking(false)}
        title="Choose a logo from the library"
        pickLabel="Use as logo"
        onPick={(item) => {
          change({ logoMediaId: item.id });
          setLogoShown({ url: item.url, alt: item.alt });
          setPicking(false);
        }}
      />

      <Modal
        isOpen={resetting}
        onClose={() => setResetting(false)}
        title="Back to the theme's default?"
      >
        <div className="oks-theme-window">
          <p>
            {`The colour, fonts and light or dark go back to what ${themeName || "the built-in design"} comes with. Your logo and your own CSS stay. Nothing changes for visitors until you publish.`}
          </p>
          <div className="oks-theme-window-actions">
            <Button variant="bordered" onPress={() => setResetting(false)}>
              Keep my choices
            </Button>
            <Button
              color="primary"
              onPress={() => {
                change({
                  mainColor: DEFAULT_THEME_STYLES.mainColor,
                  bodyFont: DEFAULT_THEME_STYLES.bodyFont,
                  headingFont: DEFAULT_THEME_STYLES.headingFont,
                  colorMode: DEFAULT_THEME_STYLES.colorMode,
                  modeSwitch: DEFAULT_THEME_STYLES.modeSwitch,
                });
                setResetting(false);
              }}
            >
              Go back to the default
            </Button>
          </div>
        </div>
      </Modal>

      <OwnFonts
        isOpen={fontsOpen}
        onClose={() => setFontsOpen(false)}
        fonts={ownFonts}
        onFonts={setOwnFonts}
      />
    </div>
  );
}

/** "Your own fonts": add a .woff2 file, or remove one. Moved here from the Look screen as it was. */
function OwnFonts({
  isOpen,
  onClose,
  fonts,
  onFonts,
}: {
  isOpen: boolean;
  onClose: () => void;
  fonts: OwnerFontView[];
  onFonts: (update: (list: OwnerFontView[]) => OwnerFontView[]) => void;
}) {
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<FontKind>("sans");
  const [weight, setWeight] = useState("400");
  const [licence, setLicence] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);

  async function add() {
    setProblem(null);
    setNote("Adding the font…");
    const data = new FormData();
    if (file) data.append("file", file);
    data.append("name", name);
    data.append("kind", kind);
    data.append("weight", weight);
    data.append("licence", String(licence));
    try {
      const { font } = await requestOrThrow<{ font: OwnerFontView }>("/api/admin/fonts", {
        body: data,
        fallback: "The font could not be added.",
      });
      onFonts((list) => [...list, font]);
      setNote(`${font.name} is added. Choose it in the font lists, then publish.`);
      setName("");
      setLicence(false);
      setFile(null);
      setFileKey((n) => n + 1);
    } catch (error) {
      setNote("");
      setProblem((error as Error).message);
    }
  }

  async function remove(font: OwnerFontView) {
    setProblem(null);
    setNote("");
    const answer = await request(`/api/admin/fonts/${encodeURIComponent(font.key)}`, {
      method: "DELETE",
      fallback: "The font could not be removed.",
    });
    if (!answer.ok) {
      setProblem(answer.message);
      return;
    }
    onFonts((list) => list.filter((f) => f.key !== font.key));
    setNote(`${font.name} is removed.`);
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Your own fonts">
      <section aria-label="Your own fonts" className="oks-theme-window oks-own-fonts">
        <p>
          Add a font file (.woff2) and it is kept on your own site and shown from there, like the
          fonts of the library. You can keep up to 6 fonts, each up to 400 KB. Only add a font you
          have the right to use on a website.
        </p>
        {fonts.length > 0 ? (
          <ul>
            {fonts.map((font) => (
              <li key={font.key}>
                {`${font.name}: ${KIND_LABELS[font.kind]}, ${WEIGHT_LABELS[font.weight] ?? font.weight}, ${Math.max(1, Math.round(font.bytes / 1000))} KB. `}
                <Button size="sm" variant="bordered" onPress={() => void remove(font)}>
                  {`Remove ${font.name}`}
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p>You have not added a font of your own yet.</p>
        )}
        <div>
          <label className="oks-field-block" htmlFor="own-font-file">
            <span>Font file (.woff2)</span>
          </label>
          <input
            key={fileKey}
            id="own-font-file"
            type="file"
            accept=".woff2,font/woff2"
            className="oks-cz-file"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
        </div>
        <TextField
          id="own-font-name"
          label="Name of the font"
          maxLength={40}
          value={name}
          onChange={setName}
        />
        <SelectField
          native
          placeholderOption={null}
          id="own-font-kind"
          label="What kind of font is it"
          value={kind}
          onChange={(value) => setKind(String(value) as FontKind)}
          options={(Object.keys(KIND_LABELS) as FontKind[]).map((k) => ({
            value: k,
            label: KIND_LABELS[k],
          }))}
        />
        <SelectField
          native
          placeholderOption={null}
          id="own-font-weight"
          label="Which weight does the file have"
          value={weight}
          onChange={(value) => setWeight(String(value))}
          options={Object.entries(WEIGHT_LABELS).map(([value, label]) => ({ value, label }))}
        />
        <Checkbox
          id="own-font-licence"
          label="I have the right to use this font on my site"
          checked={licence}
          onChange={setLicence}
        />
        <p role="status">{note}</p>
        {problem ? (
          <Alert color="danger" title="The font was not added" description={problem} />
        ) : null}
        <div className="oks-theme-window-actions">
          <Button color="primary" onPress={() => void add()}>
            Add the font
          </Button>
        </div>
      </section>
    </Modal>
  );
}
