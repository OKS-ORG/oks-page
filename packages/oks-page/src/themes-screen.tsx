"use client";
// The Themes screen as the approved board (themes.html, 9 December 2026): tabs Themes and Menus; the look in use drawn
// large with its colours, fonts and version; the other themes in a grid with "Upload a theme"; pressing one opens a
// panel on the right with Try it on my site, Use this theme and Delete theme. Every step is checked again on the server.
import type { InstalledTheme, PackageReport, ThemeSwitchPlan } from "@oks-page/core";
import { Modal, ScreenHead } from "@oks-page/admin";
import {
  Alert,
  Button,
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownTrigger,
  Tab,
  Tabs,
  TextField,
} from "oks-ui";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { adminMove } from "./admin-navigation";
import { request, requestOrThrow } from "./admin-request";
import { EditorIcon } from "./editor-icons";
import { navIcon } from "./nav-icons";
import { SwitchPlan } from "./theme-switch-plan";
import {
  fontsInWords,
  sketchOf,
  Swatches,
  ThemeSketch,
  type OwnerLook,
  type Sketch,
} from "./theme-sketch";

const MAX_BYTES = 24 * 1024 * 1024;
/** The built-in design, listed with the themes when another one is in use. */
const BUILT_IN = "default";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const starterOf = (themes: InstalledTheme[], id: string): number =>
  themes.find((t) => t.id === id)?.starterPages ?? 0;

function Report({ report, title }: { report: PackageReport; title: string }) {
  const groups: [string, string[]][] = [
    ["Refused", report.refused],
    ["Warnings", report.warnings],
    ["Passed", report.passed],
  ];
  return (
    <section aria-label={title} className="oks-theme-report">
      <h3>{title}</h3>
      {groups.map(([label, items]) =>
        items.length > 0 ? (
          <div key={label}>
            <h4>{label}</h4>
            <ul>
              {items.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </div>
        ) : null,
      )}
    </section>
  );
}

function whatIsInside(theme: InstalledTheme): string {
  return [
    plural(theme.layouts, "layout", "layouts"),
    plural(theme.parts, "header or footer", "headers and footers"),
    plural(theme.sections, "section", "sections"),
    plural(theme.fonts, "font", "fonts"),
  ].join(", ");
}

/** One row of the board's list of facts: a quiet name, then the value. */
function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** What the screen shows about one look: an installed theme, or the built-in design. */
interface Shown {
  id: string;
  name: string;
  description: string;
  sketch: Sketch;
  theme: InstalledTheme | null;
}

export function ThemesScreen({
  initial,
  rtlSite = false,
  siteName,
  tagline = "",
  owner,
  product,
}: {
  initial: InstalledTheme[];
  /** The site is written right to left (Settings, Languages). */
  rtlSite?: boolean;
  siteName: string;
  tagline?: string;
  /** The owner's colour and fonts (Settings › Look): they are drawn on the look in use. */
  owner: OwnerLook;
  /** The product's name (brand.json, through the server): the built-in design comes with it. */
  product: string;
}) {
  const [themes, setThemes] = useState(initial);
  // The file is read from the field when the form is sent, so a file chosen while the page was still loading counts.
  const fileField = useRef<HTMLInputElement>(null);
  const [report, setReport] = useState<{ title: string; report: PackageReport } | null>(null);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  // The list of what a switch keeps and leaves behind, shown before the owner confirms.
  const [review, setReview] = useState<{ id: string; plan: ThemeSwitchPlan } | null>(null);
  // "Add the sample pages as drafts": off until the owner ticks it, and off again for every new switch.
  const [addStarter, setAddStarter] = useState(false);
  // The upload sits in a window; it stays open while a file is refused, so the report is read where the file was chosen.
  const [installing, setInstalling] = useState(false);
  // The theme whose panel is open, and the windows its menu opens.
  const [selected, setSelected] = useState<string | null>(null);
  const [shape, setShape] = useState<"wide" | "phone">("wide");
  const [removing, setRemoving] = useState<InstalledTheme | null>(null);
  const [exporting, setExporting] = useState<InstalledTheme | null>(null);
  const [checking, setChecking] = useState<InstalledTheme | null>(null);
  const active = themes.find((t) => t.isActive) ?? null;
  // Dropdown menus open inside the admin, so its look reaches them.
  const [host] = useState(() =>
    typeof document === "undefined" ? null : document.querySelector<HTMLElement>(".oks-admin"),
  );
  const inside = host ? { portalContainer: host } : {};

  const builtIn: Shown = {
    id: BUILT_IN,
    name: "The built-in design",
    description: `Simple and clear, in your own colour and fonts. Comes with ${product}.`,
    sketch: sketchOf(null, active ? undefined : owner),
    theme: null,
  };
  const shownOf = (theme: InstalledTheme): Shown => ({
    id: theme.id,
    name: theme.name,
    description: theme.description,
    sketch: sketchOf(theme.look, theme.isActive ? owner : undefined),
    theme,
  });
  const now: Shown = active ? shownOf(active) : builtIn;
  const others: Shown[] = [
    ...themes.filter((t) => !t.isActive).map(shownOf),
    ...(active ? [builtIn] : []),
  ];
  const open = others.find((o) => o.id === selected) ?? null;

  async function refresh() {
    const answer = await request<{ themes?: InstalledTheme[] }>("/api/admin/themes");
    if (answer.ok && answer.body?.themes) setThemes(answer.body.themes);
  }

  async function run(work: () => Promise<string>) {
    setProblem(null);
    setNote("Working…");
    try {
      const done = await work();
      await refresh();
      setNote(done);
    } catch (error) {
      setNote("");
      setProblem((error as Error).message);
    }
  }

  async function upload(event: FormEvent) {
    event.preventDefault();
    const file = fileField.current?.files?.[0];
    if (!file) {
      setProblem("Choose a theme file first.");
      return;
    }
    setReport(null);
    if (file.size > MAX_BYTES) {
      setProblem("This file is too large for a theme (24 MB at most).");
      return;
    }
    await run(async () => {
      const form = new FormData();
      form.append("file", file);
      const answer = await request<{
        change?: "new" | "update" | "same";
        theme?: InstalledTheme;
        report?: PackageReport | null;
      }>("/api/admin/themes", { body: form, fallback: "The theme could not be installed." });
      const body = answer.body;
      // The report is shown also when the theme was refused: it says why.
      if (body?.report) setReport({ title: `Report for ${file.name}`, report: body.report });
      if (!answer.ok) throw new Error(answer.message);
      setInstalling(false);
      const theme = body?.theme;
      if (!theme) return "Done.";
      if (body?.change === "same") return `${theme.name} ${theme.version} is already installed.`;
      if (body?.change === "update")
        return theme.isActive
          ? `${theme.name} is now version ${theme.version}. Your site uses it now.`
          : `${theme.name} is now version ${theme.version}.`;
      return `${theme.name} ${theme.version} is installed. It is not in use yet.`;
    });
  }

  async function looksAt(id: string) {
    setProblem(null);
    setNote("");
    const answer = await request<{ plan?: ThemeSwitchPlan }>(
      `/api/admin/themes/${encodeURIComponent(id)}`,
      { fallback: "The list could not be made." },
    );
    const plan = answer.body?.plan;
    if (!answer.ok || !plan) {
      setProblem(answer.message || "The list could not be made.");
      return;
    }
    setAddStarter(false);
    setReview({ id, plan });
  }

  const post = async (
    id: string,
    action: "use" | "roll-back",
    fallback: string,
    extra: Record<string, unknown> = {},
  ): Promise<unknown> =>
    requestOrThrow(`/api/admin/themes/${encodeURIComponent(id)}`, {
      json: { action, ...extra },
      fallback,
    });

  const rollBack = (theme: InstalledTheme) =>
    void run(async () => {
      await post(theme.id, "roll-back", "It could not go back.");
      return `${theme.name} is back to version ${theme.previousVersion}.`;
    });

  /** The "…" menu of an installed theme: what the board leaves out of sight. */
  const moreMenu = (
    theme: InstalledTheme,
    extra: { key: string; label: string; href?: string }[] = [],
  ) => {
    const items = [
      ...extra,
      ...(theme.previousVersion
        ? [{ key: "back", label: `Go back to version ${theme.previousVersion}` }]
        : []),
      { key: "export", label: "Export as a theme" },
      { key: "report", label: "What was checked" },
    ];
    return (
      <Dropdown placement="bottom-end" {...inside}>
        <DropdownTrigger>
          <Button
            isIconOnly
            variant="ghost"
            size="sm"
            className="oks-theme-more"
            aria-label={`More for ${theme.name}`}
          >
            <EditorIcon name="dots" />
          </Button>
        </DropdownTrigger>
        <DropdownMenu
          aria-label={`More for ${theme.name}`}
          onAction={(key) => {
            const chosen = items.find((item) => item.key === key);
            if (chosen?.href) adminMove(chosen.href);
            else if (key === "back") rollBack(theme);
            else if (key === "export") setExporting(theme);
            else if (key === "report") setChecking(theme);
          }}
        >
          {items.map((item) => (
            <DropdownItem key={item.key}>{item.label}</DropdownItem>
          ))}
        </DropdownMenu>
      </Dropdown>
    );
  };

  const alerts = problem ? <Alert color="danger" title="Not done" description={problem} /> : null;
  const theme = now.theme;

  return (
    <div className="oks-themes">
      <ScreenHead
        title="Themes"
        subtitle="How your website looks to visitors. Changing theme keeps all your pages, posts and pictures."
      />
      <Tabs
        aria-label="Website"
        variant="underlined"
        color="primary"
        selectedKey="themes"
        className="oks-themes-tabs"
      >
        <Tab
          key="themes"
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
          href="/admin/menus"
          titleValue="Menus"
          title={
            <span className="oks-themes-tab">
              {navIcon("menus")}
              Menus
            </span>
          }
        />
      </Tabs>

      {installing ? null : alerts}
      <p className="oks-status-line" role="status">
        {note}
      </p>
      {report && !installing ? (
        <div className="oks-theme-panel">
          <Report title={report.title} report={report.report} />
        </div>
      ) : null}

      <div className="oks-themes-body" data-panel={open ? "open" : undefined}>
        <div className="oks-themes-main">
          <section aria-labelledby="themes-in-use" className="oks-theme-now">
            <ThemeSketch sketch={now.sketch} siteName={siteName} headline={tagline} size="big" />
            <div className="oks-theme-now-about">
              <span className="oks-theme-badge">In use</span>
              <div className="oks-theme-now-title">
                <h2 id="themes-in-use">{now.name}</h2>
                {theme
                  ? moreMenu(theme, [
                      { key: "layouts", label: "Site parts", href: "/admin/site-parts" },
                    ])
                  : null}
              </div>
              <p className="oks-theme-now-text">
                {now.description ||
                  (theme ? `${theme.name} by ${theme.author || "its maker"}.` : "")}
              </p>
              <dl className="oks-theme-facts">
                <Fact name="Colours">
                  <Swatches sketch={now.sketch} />
                </Fact>
                <Fact name="Fonts">{fontsInWords(now.sketch)}</Fact>
                <Fact name="Version">{theme ? theme.version : `Comes with ${product}`}</Fact>
              </dl>
              {theme && rtlSite && theme.rtl !== "supported" ? (
                <Alert
                  color="warning"
                  title="Check this theme"
                  description={`Your site is written from right to left, and ${theme.name} was not tested for that.`}
                />
              ) : null}
              <div className="oks-theme-now-actions">
                <Button
                  href="/admin/themes/customise"
                  color="primary"
                  startContent={<EditorIcon name="brush" />}
                >
                  Customise
                </Button>
                <Button
                  href="/"
                  target="_blank"
                  rel="noopener"
                  variant="bordered"
                  startContent={<EditorIcon name="eye" />}
                >
                  Preview
                </Button>
              </div>
            </div>
          </section>

          <section aria-labelledby="themes-others" className="oks-theme-others">
            <h2 id="themes-others">
              Other themes{" "}
              <span>
                {themes.length === 0
                  ? "none installed yet"
                  : `${plural(themes.length, "theme", "themes")} installed`}
              </span>
            </h2>
            <ul className="oks-theme-grid">
              {others.map((other) => (
                <li
                  key={other.id}
                  className="oks-theme-card"
                  data-selected={other.id === selected ? "true" : undefined}
                >
                  <button
                    type="button"
                    className="oks-theme-pick"
                    aria-pressed={other.id === selected}
                    aria-label={other.name}
                    onClick={() => {
                      setShape("wide");
                      setSelected(other.id === selected ? null : other.id);
                    }}
                  >
                    <ThemeSketch sketch={other.sketch} siteName={siteName} headline={tagline} />
                  </button>
                  <div className="oks-theme-card-name">
                    <div>
                      <b>{other.name}</b>
                      <span>{other.description}</span>
                    </div>
                    {other.theme ? moreMenu(other.theme) : null}
                  </div>
                </li>
              ))}
              <li className="oks-theme-card oks-theme-upload">
                <button
                  type="button"
                  className="oks-theme-pick"
                  onClick={() => {
                    setProblem(null);
                    setReport(null);
                    setInstalling(true);
                  }}
                >
                  <span className="oks-theme-upload-icon" aria-hidden="true">
                    <EditorIcon name="upload" />
                  </span>
                  <b>Upload a theme</b>
                  <span>A .tgz file from a theme maker</span>
                </button>
              </li>
            </ul>
          </section>
        </div>

        {open ? (
          <aside className="oks-theme-side" aria-labelledby="theme-side-name">
            <div className="oks-theme-side-head">
              <h2 id="theme-side-name">{open.name}</h2>
              <Button
                isIconOnly
                variant="bordered"
                size="sm"
                aria-label="Close"
                onPress={() => setSelected(null)}
              >
                <EditorIcon name="close" />
              </Button>
            </div>
            <div className="oks-theme-side-picture">
              <ThemeSketch
                sketch={open.sketch}
                siteName={siteName}
                headline={tagline}
                size="middle"
                shape={shape}
              />
              <div className="oks-theme-shape" role="group" aria-label="Show as">
                <Button
                  isIconOnly
                  size="sm"
                  variant="ghost"
                  aria-label="Computer"
                  aria-pressed={shape === "wide"}
                  onPress={() => setShape("wide")}
                >
                  <EditorIcon name="desktop" />
                </Button>
                <Button
                  isIconOnly
                  size="sm"
                  variant="ghost"
                  aria-label="Phone"
                  aria-pressed={shape === "phone"}
                  onPress={() => setShape("phone")}
                >
                  <EditorIcon name="phone" />
                </Button>
              </div>
            </div>
            {open.description ? <p className="oks-theme-side-text">{open.description}</p> : null}
            <dl className="oks-theme-facts">
              <Fact name="Colours">
                <Swatches sketch={open.sketch} />
              </Fact>
              <Fact name="Fonts">{fontsInWords(open.sketch)}</Fact>
              <Fact name="Made by">{open.theme ? open.theme.author || "Not given" : product}</Fact>
              <Fact name="Version">
                {open.theme ? open.theme.version : `Comes with ${product}`}
              </Fact>
            </dl>
            {open.theme ? (
              <p className="oks-theme-small">
                {`${whatIsInside(open.theme)}. `}
                {open.theme.presets.length > 0
                  ? `Looks to start from: ${open.theme.presets.map((p) => p.name).join(", ")}. `
                  : ""}
                {open.theme.starterPages > 0
                  ? `${plural(open.theme.starterPages, "sample page", "sample pages")} you can add as drafts. `
                  : ""}
                {open.theme.rtl === "supported"
                  ? "Tested for right-to-left languages."
                  : "Not tested for right-to-left languages."}
              </p>
            ) : null}
            {open.theme && rtlSite && open.theme.rtl !== "supported" ? (
              <Alert
                color="warning"
                title="Check this theme first"
                description={`Your site is written from right to left, and ${open.name} was not tested for that. Try it on your site before you use it.`}
              />
            ) : null}
            {open.theme ? (
              <Alert
                color="info"
                variant="soft"
                title="Try it first."
                description={`See your own pages in ${open.name}. Visitors keep seeing ${now.name === "The built-in design" ? "the built-in design" : now.name} until you press Use this theme.`}
              />
            ) : null}
            <div className="oks-theme-side-actions">
              {open.theme ? (
                <Button
                  href={`/admin/themes/${open.id}/preview`}
                  color="primary"
                  fullWidth
                  startContent={<EditorIcon name="eye" />}
                >
                  Try it on my site
                </Button>
              ) : null}
              <Button
                variant="bordered"
                fullWidth
                {...(open.theme ? {} : { color: "primary" as const, variant: "solid" as const })}
                onPress={() => void looksAt(open.id)}
              >
                Use this theme
              </Button>
              {open.theme ? (
                <Button
                  variant="ghost"
                  color="danger"
                  fullWidth
                  startContent={<EditorIcon name="trash" />}
                  onPress={() => setRemoving(open.theme)}
                >
                  Delete theme
                </Button>
              ) : null}
            </div>
          </aside>
        ) : null}
      </div>

      <Modal
        isOpen={review !== null}
        onClose={() => setReview(null)}
        title="Before you switch"
        actions={
          review ? (
            <>
              <Button variant="bordered" onPress={() => setReview(null)}>
                Not now
              </Button>
              <Button
                color="primary"
                onPress={() =>
                  void run(async () => {
                    const { id, plan } = review;
                    const body = (await post(
                      id,
                      "use",
                      "The theme could not be used.",
                      id !== BUILT_IN && addStarter ? { starter: true } : {},
                    )) as { starterAdded?: number } | null;
                    setReview(null);
                    setSelected(null);
                    const added = body?.starterAdded ?? 0;
                    const extra =
                      added > 0
                        ? ` ${plural(added, "sample page was", "sample pages were")} added as drafts.`
                        : "";
                    return id === BUILT_IN
                      ? "Your site uses the built-in design now."
                      : `Your site uses ${plan.to.name} now.${extra}`;
                  })
                }
              >
                {review.id === BUILT_IN
                  ? "Yes, switch to the built-in design"
                  : `Yes, switch to ${review.plan.to.name}`}
              </Button>
            </>
          ) : null
        }
      >
        {review ? (
          <div className="oks-theme-window">
            <SwitchPlan plan={review.plan} />
            {starterOf(themes, review.id) > 0 ? (
              <p>
                <label>
                  <input
                    type="checkbox"
                    checked={addStarter}
                    onChange={(event) => setAddStarter(event.target.checked)}
                  />{" "}
                  {`Add the ${plural(starterOf(themes, review.id), "sample page", "sample pages")} as drafts`}
                </label>
                <br />
                <small>They are new drafts. None of your pages is changed.</small>
              </p>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <Modal
        isOpen={removing !== null}
        onClose={() => setRemoving(null)}
        title={removing ? `Delete ${removing.name}?` : "Delete"}
        actions={
          removing ? (
            <>
              <Button variant="bordered" onPress={() => setRemoving(null)}>
                Keep it
              </Button>
              <Button
                color="danger"
                onPress={() =>
                  void run(async () => {
                    const gone = removing;
                    setRemoving(null);
                    setSelected(null);
                    await requestOrThrow(`/api/admin/themes/${encodeURIComponent(gone.id)}`, {
                      method: "DELETE",
                      fallback: "The theme could not be removed.",
                    });
                    return `${gone.name} is removed.`;
                  })
                }
              >
                {`Yes, delete ${removing.name}`}
              </Button>
            </>
          ) : null
        }
      >
        {removing ? (
          <div className="oks-theme-window">
            <p>
              {`${removing.name} is taken off your site with its layouts and files. Your pages, posts and pictures stay.`}
            </p>
          </div>
        ) : null}
      </Modal>

      <Modal
        isOpen={exporting !== null}
        onClose={() => setExporting(null)}
        title={exporting ? `Export ${exporting.name} as a theme` : "Export"}
        actions={
          <>
            <Button variant="bordered" onPress={() => setExporting(null)}>
              Cancel
            </Button>
            <Button color="primary" type="submit" form="oks-theme-export">
              Download the theme file
            </Button>
          </>
        }
      >
        {exporting ? (
          <form
            id="oks-theme-export"
            method="get"
            action={`/api/admin/themes/${encodeURIComponent(exporting.id)}/export`}
            className="oks-theme-window"
          >
            <p>
              {`A theme file of ${exporting.name} as your site shows it now: your layout changes, the layouts you made, your saved sections, your colours, fonts and CSS. Drafts are left out. It installs on another site; here it would be a new theme.`}
            </p>
            <TextField
              label="Name of the new theme"
              name="name"
              defaultValue={`${exporting.name} (custom)`}
              maxLength={60}
            />
          </form>
        ) : null}
      </Modal>

      <Modal
        isOpen={checking !== null}
        onClose={() => setChecking(null)}
        title={checking ? `Report for ${checking.name} ${checking.version}` : "Report"}
      >
        {checking ? (
          <Report title={`What was checked in ${checking.name}`} report={checking.report} />
        ) : null}
      </Modal>

      <Modal
        isOpen={installing}
        onClose={() => setInstalling(false)}
        title="Upload a theme"
        actions={
          <>
            <Button variant="bordered" onPress={() => setInstalling(false)}>
              Cancel
            </Button>
            <Button color="primary" type="submit" form="oks-theme-upload">
              Upload and check
            </Button>
          </>
        }
      >
        {installing ? alerts : null}
        <form
          id="oks-theme-upload"
          onSubmit={(event) => void upload(event)}
          className="oks-theme-window"
        >
          <div>
            <label className="oks-field-block" htmlFor="theme-file">
              <span>Theme file (.tgz)</span>
            </label>
            <input
              id="theme-file"
              type="file"
              accept=".tgz,.gz,application/gzip"
              aria-describedby="theme-file-hint"
              ref={fileField}
            />
          </div>
          <p id="theme-file-hint" className="oks-theme-small">
            Every file is checked before anything is stored, and you see a report. A new theme is
            not used until you choose it. A new version of the theme in use is used at once, and you
            can go back to the version before.
          </p>
        </form>
        {report && installing ? <Report title={report.title} report={report.report} /> : null}
      </Modal>
    </div>
  );
}
