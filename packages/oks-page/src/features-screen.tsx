"use client";
// Settings › Turn features on or off, as the approved board (settings-features.html): menus you can hide, the features
// that have their own switch elsewhere, and what plugins add. Hiding a menu deletes nothing.
import type { HideableMenu } from "@oks-page/core";
import { Alert, Button, Chip, SwitchField } from "oks-ui";
import { useState } from "react";
import { useAdminMove } from "./admin-navigation";
import { request } from "./admin-request";
import {
  ChangesBar,
  ListRow,
  MARKS,
  SettingsCard,
  SwitchRow,
  useLeaveWarning,
} from "./settings-rows";

const MENUS: { key: HideableMenu; label: string; help: string }[] = [
  { key: "statistics", label: "Insights", help: "Visitor counts, top pages and site search." },
  { key: "comments", label: "Inbox", help: "Comments and form replies in one place." },
];

const ELSEWHERE: { name: string; where: string; href: string; mark: keyof typeof MARKS }[] = [
  { name: "Comments", where: "In Writing", href: "/admin/settings/writing", mark: "chat" },
  { name: "Visitor counts", where: "In Privacy", href: "/admin/settings/privacy", mark: "person" },
  { name: "Daily backups", where: "In Backups", href: "/admin/tools/backups", mark: "clock" },
];

export function FeaturesScreen({
  initial,
  plugins,
}: {
  /** The menus hidden now. */
  initial: HideableMenu[];
  /** The names of the plugins that are on. */
  plugins: string[];
}) {
  const move = useAdminMove();
  const [saved, setSaved] = useState(initial);
  const [hidden, setHidden] = useState(initial);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const changes = MENUS.filter((m) => hidden.includes(m.key) !== saved.includes(m.key)).length;
  useLeaveWarning(changes > 0);

  async function save() {
    setSaving(true);
    setProblem(null);
    const answer = await request<{ hidden?: HideableMenu[] }>("/api/admin/settings/features", {
      method: "PUT",
      json: { hidden },
      fallback: "The settings could not be saved.",
    });
    setSaving(false);
    if (!answer.ok || !answer.body?.hidden) {
      setProblem(answer.message);
      return;
    }
    setSaved(answer.body.hidden);
    setHidden(answer.body.hidden);
    setNote("Saved. The side menu shows the change on the next screen you open.");
  }

  const pluginLine = plugins.length === 0 ? "None yet" : plugins.join(", ");
  return (
    <div className="oks-set-form oks-features">
      {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
      <SettingsCard
        title="Menus you can hide"
        line="Turn off what you do not use. Its menu goes away; nothing is deleted."
      >
        {MENUS.map((m) => (
          <SwitchRow
            key={m.key}
            label={m.label}
            htmlFor={`features-${m.key}`}
            changed={hidden.includes(m.key) !== saved.includes(m.key)}
            help={m.help}
          >
            <SwitchField
              id={`features-${m.key}`}
              checked={!hidden.includes(m.key)}
              onChange={(on) => {
                setNote("");
                setHidden((now) => (on ? now.filter((h) => h !== m.key) : [...now, m.key]));
              }}
              showStateText
            />
          </SwitchRow>
        ))}
      </SettingsCard>
      <SettingsCard title="Set somewhere else" line="These have their own switch.">
        <div className="oks-set-list">
          <ul aria-label="Features with their own switch">
            {ELSEWHERE.map((e) => (
              <ListRow
                key={e.name}
                mark={MARKS[e.mark]}
                name={e.name}
                line={e.where}
                end={
                  <Button
                    variant="bordered"
                    size="sm"
                    aria-label={`Open ${e.name}`}
                    onPress={() => move(e.href)}
                  >
                    Open
                  </Button>
                }
              />
            ))}
          </ul>
        </div>
      </SettingsCard>
      <SettingsCard title="More features" line="Plugins add new features to your site.">
        <div className="oks-set-list">
          <ul aria-label="More features">
            <ListRow
              mark={MARKS.form}
              name={plugins.length === 1 ? "1 plugin is on" : `${plugins.length} plugins are on`}
              line={pluginLine}
              end={
                <Button variant="bordered" size="sm" onPress={() => move("/admin/tools/plugins")}>
                  Open Plugins
                </Button>
              }
            />
          </ul>
        </div>
        <div className="oks-set-later">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 10h16l-1-5H5zM5 10v10h14V10M9 20v-6h6v6" />
          </svg>
          <span className="oks-set-later-words">
            <b>Shop</b>
            <span>Sell products from your site.</span>
          </span>
          <Chip size="sm" variant="soft">
            Later
          </Chip>
        </div>
      </SettingsCard>
      <ChangesBar
        changes={changes}
        note={note}
        saving={saving}
        onSave={() => void save()}
        onDiscard={() => {
          setHidden(saved);
          setProblem(null);
        }}
      />
    </div>
  );
}
