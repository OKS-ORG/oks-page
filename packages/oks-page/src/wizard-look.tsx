"use client";
// Step 3 of the setup wizard (Batch 9, "Setup / 3 Look"): how the admin looks. A look, a colour and the site's logo, with a
// preview beside them that follows each choice. The look and the colour are the person's own (Your account, Appearance);
// the logo is the site's (Settings, Look). The site's public theme is another matter and is not chosen here.
import {
  appearanceCss,
  DEFAULT_APPEARANCE,
  needsAppearanceCss,
  type Appearance,
} from "@oks-page/core/appearance";
import { LOOK_KEYS, LOOKS, type LookKey } from "@oks-page/core/looks";
import { fontFaceCss } from "@oks-page/core/theme";
import { Alert, Button, DropZone } from "oks-ui";
import { useEffect, useState } from "react";
import { request } from "./admin-request";
import { ACCENTS } from "./appearance-screen";
import { ChoiceCard } from "./choice-card";
import { uploadFile } from "./media-client";
import { MediaPicker } from "./media-picker";
import { WizardFoot } from "./wizard-parts";

const LOGO_TYPES = "image/png,image/jpeg,image/svg+xml";
const LOGO_MOST = 2 * 1024 * 1024;

export function LookStep({ onDone }: { onDone: () => void }) {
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

  const look = LOOKS[a.look];
  return (
    <>
      <style
        dangerouslySetInnerHTML={{
          __html: fontFaceCss([...new Set([look.fonts.heading, look.fonts.text])]),
        }}
      />
      {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
      <div className="oks-wizard-look">
        <div className="oks-wizard-look-choices">
          <fieldset className="oks-choices">
            <legend>Look</legend>
            <div className="oks-choice-grid" data-columns="1">
              {LOOK_KEYS.map((key: LookKey) => (
                <ChoiceCard
                  key={key}
                  name="look"
                  value={key}
                  checked={a.look === key}
                  onChange={(value) => void change({ look: value as LookKey })}
                >
                  <span className="oks-look-swatches" aria-hidden="true">
                    <span style={{ background: LOOKS[key].light.ground }} />
                    <span style={{ background: LOOKS[key].light.card }} />
                    <span style={{ background: LOOKS[key].light.accent }} />
                    <span style={{ background: LOOKS[key].dark.ground }} />
                  </span>
                  <span className="oks-choice-name">{LOOKS[key].name}</span>
                </ChoiceCard>
              ))}
            </div>
          </fieldset>
          <fieldset className="oks-choices">
            <legend>Colour</legend>
            <div className="oks-accent-choices">
              {ACCENTS.map((c) => (
                <ChoiceCard
                  key={c.value || "own"}
                  name="accent"
                  value={c.value}
                  checked={a.accent === c.value}
                  onChange={(value) => void change({ accent: value })}
                  className="oks-accent-choice"
                  label={c.label}
                  style={{ background: c.value || LOOKS[a.look].light.accent }}
                />
              ))}
            </div>
          </fieldset>
          <fieldset className="oks-choices">
            <legend>Logo</legend>
            <DropZone
              className="oks-logo-drop"
              label="Drop a logo here"
              accept={LOGO_TYPES}
              onDropFiles={(files) => void dropped(files)}
            >
              {logo ? (
                // eslint-disable-next-line @next/next/no-img-element -- the uploaded logo, shown as it is
                <img src={logo.url} alt="Your logo" className="oks-logo-drop-image" />
              ) : null}
              <span className="oks-logo-drop-text">
                <span>{logo ? "Drop another logo here, or" : "Drop a logo here, or"}</span>{" "}
                <Button variant="link" isDisabled={busy} onPress={() => setPicking(true)}>
                  browse
                </Button>
              </span>
              <span className="oks-choice-note">
                PNG, JPG or SVG, up to 2 MB. You can skip this.
              </span>
            </DropZone>
          </fieldset>
        </div>
        <div className="oks-wizard-look-preview">
          <p className="oks-choices-label" id="look-preview">
            Live preview
          </p>
          <div className="oks-look-preview" role="img" aria-labelledby="look-preview">
            <div className="oks-look-preview-top">
              {logo ? (
                // eslint-disable-next-line @next/next/no-img-element -- the uploaded logo, shown as it is
                <img src={logo.url} alt="" />
              ) : (
                <span className="oks-look-preview-mark" />
              )}
              <span className="oks-look-preview-line" data-size="short" />
            </div>
            <div className="oks-look-preview-body">
              <div className="oks-look-preview-menu">
                <span data-on="true" />
                <span />
                <span />
                <span />
              </div>
              <div className="oks-look-preview-main">
                <span className="oks-look-preview-title">Pages</span>
                <div className="oks-look-preview-card">
                  <span className="oks-look-preview-line" />
                  <span className="oks-look-preview-line" data-size="short" />
                  <span className="oks-look-preview-button">New page</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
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
      <WizardFoot>
        <span />
        <Button color="primary" onPress={onDone}>
          Continue
        </Button>
      </WizardFoot>
    </>
  );
}
