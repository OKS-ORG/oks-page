"use client";
// Step 3 of the setup wizard (setup-look.html): how the dashboard looks. Light, dark or the same as the device, the main
// colour and the site's logo, with a small dashboard beside them that follows each choice. The light/dark and the colour are
// the person's own (Your account, Appearance); the logo is the site's. The website's look is chosen later, in Themes.
import {
  appearanceCss,
  DEFAULT_APPEARANCE,
  needsAppearanceCss,
  type Appearance,
  type AppearanceMode,
} from "@oks-page/core/appearance";
import { Alert, Button, DropZone, RadioGroupField } from "oks-ui";
import { useEffect, useState } from "react";
import { request } from "./admin-request";
import { MODES, SWATCHES } from "./appearance-screen";
import { uploadFile } from "./media-client";
import { MediaPicker } from "./media-picker";
import { Onward, WizardFoot, WizardFrame } from "./wizard-parts";

const LOGO_TYPES = "image/png,image/jpeg,image/svg+xml";
const LOGO_MOST = 2 * 1024 * 1024;

/** What the step says it chose, for the steps list and the last step: "Same as device · Blue". */
export function lookSummary(a: Pick<Appearance, "mode" | "accent">): string {
  const mode = MODES.find((m) => m.value === a.mode)?.label ?? "Same as device";
  const colour = SWATCHES.find((c) => c.hex === a.accent.toLowerCase())?.name;
  return `${mode} · ${colour ?? (a.accent ? "Your own colour" : "Standard colour")}`;
}

const MENU = ["Dashboard", "Pages", "Posts", "Media", "Themes", "Inbox"];

function Preview({
  a,
  siteName,
  firstName,
  logo,
}: {
  a: Appearance;
  siteName: string;
  firstName: string;
  logo: string | null;
}) {
  const [deviceDark, setDeviceDark] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const follow = () => setDeviceDark(query.matches);
    follow();
    query.addEventListener("change", follow);
    return () => query.removeEventListener("change", follow);
  }, []);
  const dark = a.mode === "dark" || (a.mode === "system" && deviceDark);
  const swatch = SWATCHES.find((c) => c.hex === a.accent.toLowerCase());
  return (
    <div className="oks-wz-card">
      <div className="oks-wz-card-head">
        <h2>Preview</h2>
        <span>Changes as you choose</span>
      </div>
      <div
        className="oks-wz-dash"
        data-dark={dark}
        data-accent={swatch?.key ?? ""}
        aria-hidden="true"
      >
        <div className="oks-wz-dash-side">
          <span className="oks-wz-dash-brand">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- the uploaded logo, shown as it is
              <img src={logo} alt="" />
            ) : (
              <i>{(siteName.trim()[0] ?? "S").toUpperCase()}</i>
            )}
            <b>{siteName.trim() || "Your site"}</b>
          </span>
          {MENU.map((m, i) => (
            <span key={m} className="oks-wz-dash-item" data-on={i === 0}>
              {m}
            </span>
          ))}
        </div>
        <div className="oks-wz-dash-main">
          <span className="oks-wz-dash-search" />
          <span className="oks-wz-dash-hello">
            <b>{firstName ? `Good morning, ${firstName}` : "Good morning"}</b>
            <i>New post</i>
          </span>
          <span className="oks-wz-dash-tiles">
            {["Visitors", "Messages", "Pages"].map((t) => (
              <span key={t}>
                <small>{t}</small>
                <b>0</b>
              </span>
            ))}
          </span>
          <span className="oks-wz-dash-chart">Your visits will show here</span>
        </div>
      </div>
    </div>
  );
}

export function LookStep({
  answered,
  siteName,
  firstName,
  onDone,
}: {
  answered: string[];
  siteName: string;
  firstName: string;
  /** Called with what was chosen, as the steps list says it. */
  onDone: (summary: string) => void;
}) {
  const [a, setA] = useState<Appearance>(DEFAULT_APPEARANCE);
  const [logo, setLogo] = useState<{ id: string; url: string } | null>(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // The page itself follows the choice at once, as on Your account, Appearance.
  useEffect(() => {
    const root = document.querySelector(".oks-admin");
    if (!root) return;
    root.setAttribute("data-look", a.look);
    root.setAttribute("data-mode", a.mode);
    // oks-ui's parts follow <html>, so it takes the mode too; "system" is what the device says now.
    const dark =
      a.mode === "dark" ||
      (a.mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    if (needsAppearanceCss(a)) root.setAttribute("data-appearance", "custom");
    else root.removeAttribute("data-appearance");
    // Kept in the page's head, so the colour stays for the steps after this one.
    let style = document.getElementById("oks-wizard-appearance");
    if (!style) {
      style = document.createElement("style");
      style.id = "oks-wizard-appearance";
      document.head.append(style);
    }
    style.textContent = needsAppearanceCss(a) ? appearanceCss(a) : "";
  }, [a]);

  async function change(patch: Partial<Appearance>) {
    setA((now) => ({ ...now, ...patch }));
    setProblem(null);
    const answer = await request("/api/admin/appearance", {
      method: "PUT",
      json: patch,
      fallback: "It could not be saved. Try again.",
    });
    if (!answer.ok) setProblem(answer.message);
  }

  async function saveLogo(id: string, url: string) {
    setProblem(null);
    const answer = await request("/api/admin/settings/theme", {
      method: "PUT",
      json: { logoMediaId: id },
      fallback: "The logo could not be saved. Try again, or skip it.",
    });
    if (answer.ok) setLogo({ id, url });
    else setProblem(answer.message);
  }

  async function dropped(files: File[]) {
    const file = files[0];
    if (!file) return;
    if (file.size > LOGO_MOST) {
      setProblem("That file is larger than 2 MB. Choose a smaller one.");
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const made = await uploadFile(file);
      await saveLogo(made.id, made.url);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "The upload did not work. Try again.");
    }
    setBusy(false);
  }

  async function keepDefault() {
    const back = { mode: DEFAULT_APPEARANCE.mode, accent: DEFAULT_APPEARANCE.accent };
    if (a.mode !== back.mode || a.accent !== back.accent) await change(back);
    onDone(lookSummary(back));
  }

  const swatch = SWATCHES.find((c) => c.hex === a.accent.toLowerCase());
  return (
    <WizardFrame
      step={3}
      answered={answered}
      title="How should your dashboard look?"
      line="This is the place where you and your team work. Pick what feels good to you."
      aside={<Preview a={a} siteName={siteName} firstName={firstName} logo={logo?.url ?? null} />}
    >
      <Alert
        color="primary"
        variant="soft"
        description={
          <>
            This is only the dashboard. Your website&apos;s look is chosen later in <b>Themes</b>.
            You can change this any time in Settings › Admin look.
          </>
        }
      />
      {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
      <section className="oks-wz-part" aria-labelledby="wz-mode">
        <h2 id="wz-mode">Light or dark</h2>
        <div className="oks-al-modes">
          <RadioGroupField
            label="Light or dark"
            value={a.mode}
            onChange={(mode) => void change({ mode: mode as AppearanceMode })}
            options={MODES.map((m) => ({
              value: m.value,
              label: (
                <span className="oks-al-mode">
                  <span className={`oks-al-pic oks-al-pic-${m.value}`} aria-hidden="true">
                    <i />
                    <b />
                    <b />
                  </span>
                  <span>{m.label}</span>
                </span>
              ),
            }))}
          />
        </div>
      </section>
      <section className="oks-wz-part" aria-labelledby="wz-colour">
        <h2 id="wz-colour">Main colour</h2>
        <div className="oks-al-swatches">
          <RadioGroupField
            label="Main colour"
            value={swatch?.hex ?? ""}
            onChange={(hex) => void change({ accent: String(hex) })}
            options={SWATCHES.map((c) => ({
              value: c.hex,
              label: (
                <span className={`oks-al-sw oks-al-sw-${c.key}`}>
                  <span className="oks-al-name">{c.name}</span>
                </span>
              ),
            }))}
          />
        </div>
        <p className="oks-wz-help">
          {swatch ? swatch.name : a.accent ? "Your own colour" : "Standard colour"} · used for
          buttons, links and the selected menu item
        </p>
      </section>
      <section className="oks-wz-part" aria-labelledby="wz-logo">
        <h2 id="wz-logo">Your logo</h2>
        <DropZone
          className="oks-wz-logo"
          label="Drop a logo here"
          accept={LOGO_TYPES}
          onDropFiles={(files) => void dropped(files)}
        >
          <span className="oks-wz-logo-pic" aria-hidden="true">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- the uploaded logo, shown as it is
              <img src={logo.url} alt="" />
            ) : (
              (siteName.trim()[0] ?? "S").toUpperCase()
            )}
          </span>
          <span className="oks-wz-logo-text">
            <b>{logo ? "Your logo" : "No logo yet"}</b>
            <span>
              {logo
                ? "Shown on the dashboard and the sign-in page"
                : "PNG, JPG or SVG, up to 2 MB. Drop it here, or skip this."}
            </span>
          </span>
          <Button variant="bordered" isDisabled={busy} onPress={() => setPicking(true)}>
            {logo ? "Change" : "Choose a logo"}
          </Button>
        </DropZone>
      </section>
      <MediaPicker
        isOpen={picking}
        onClose={() => setPicking(false)}
        title="Choose a logo"
        pickLabel="Use as logo"
        onPick={(item) => {
          setPicking(false);
          void saveLogo(item.id, item.url);
        }}
      />
      <WizardFoot step={3}>
        <Button variant="ghost" onPress={() => void keepDefault()}>
          Keep the default
        </Button>
        <Button color="primary" onPress={() => onDone(lookSummary(a))}>
          Continue
          <Onward />
        </Button>
      </WizardFoot>
    </WizardFrame>
  );
}
