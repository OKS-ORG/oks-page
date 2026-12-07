"use client";
// Settings > Privacy (spec 18), on the settings screens' cards: the cookies the site sets, other companies, the consent
// notice, whether visitors are counted, the privacy page, the words of the notice, how long data is kept, and the drafts
// of an imprint and an accessibility statement. The bar at the foot saves the settings; a draft is written at once.
import type {
  ConsentTextField,
  ConsentTexts,
  ImprintInput,
  KeepingRule,
  KeepingView,
  PrivacySettings,
  SiteCookie,
} from "@oks-page/core";
import { Alert, Button, SelectField, SwitchField, TextAreaField, TextField } from "oks-ui";
import { useState, type FormEvent } from "react";
import { request } from "./admin-request";
import type { ConsentNeeds } from "./consent-needs";
import { ChangesBar, SettingRow, SettingsCard, useLeaveWarning } from "./settings-rows";
import { adminMove } from "./admin-navigation";

type Answer = {
  settings?: PrivacySettings;
  texts?: ConsentTexts;
  keeping?: KeepingView;
  editUrl?: string;
  error?: { message?: string };
} | null;

async function send(method: "PUT" | "POST", body?: unknown) {
  const answer = await request<NonNullable<Answer>>("/api/admin/settings/privacy", {
    method,
    ...(body === undefined ? {} : { json: body }),
  });
  // A site that cannot be reached answers with the same words every screen uses.
  const reply: Answer = answer.status === 0 ? { error: { message: answer.message } } : answer.body;
  return { ok: answer.ok, body: reply };
}

export function PrivacySettingsScreen({
  cookies,
  noVisitorCookies,
  consentNeeded,
  needs,
  initial,
  pages,
  keeping,
  keepingRules,
  consentTexts,
  consentFields,
  imprintFields,
  defaultEmail,
  statisticsOn,
}: {
  cookies: SiteCookie[];
  noVisitorCookies: boolean;
  consentNeeded: boolean;
  needs: ConsentNeeds;
  initial: PrivacySettings;
  pages: { id: string; title: string; status: string }[];
  keeping: KeepingView;
  keepingRules: KeepingRule[];
  consentTexts: ConsentTexts;
  consentFields: ConsentTextField[];
  imprintFields: { id: keyof ImprintInput; label: string; max: number; required: boolean }[];
  defaultEmail: string;
  statisticsOn: boolean;
}) {
  const daysOf = (view: KeepingView): Record<string, string> =>
    Object.fromEntries(keepingRules.map((r) => [r.id, String(view.days[r.id])]));
  // What is saved, and what the screen shows.
  const [view, setView] = useState(keeping);
  const [saved, setSaved] = useState(() => ({
    counting: statisticsOn,
    pageId: initial.pageId ?? "",
    texts: { ...consentTexts } as Record<string, string>,
    days: daysOf(keeping),
  }));
  const [form, setForm] = useState(saved);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [writing, setWriting] = useState(false);

  const textChanges = consentFields.filter((f) => form.texts[f.id] !== saved.texts[f.id]).length;
  const dayChanges = keepingRules.filter((r) => form.days[r.id] !== saved.days[r.id]).length;
  const changes =
    (form.counting === saved.counting ? 0 : 1) +
    (form.pageId === saved.pageId ? 0 : 1) +
    textChanges +
    dayChanges;
  const set = (next: Partial<typeof form>) => {
    setNote("");
    setForm((now) => ({ ...now, ...next }));
  };
  useLeaveWarning(changes > 0);

  // The site saves one kind of setting at a time; each that changed is sent, and the first refusal stops the rest.
  async function save() {
    setProblem(null);
    setNote("Saving…");
    setSaving(true);
    const said: string[] = [];
    const refused = (body: Answer, fallback: string) => {
      setNote(said.join(" "));
      setProblem(body?.error?.message ?? fallback);
      setSaving(false);
    };
    if (form.counting !== saved.counting) {
      const { ok, body } = await send("PUT", { statistics: { enabled: form.counting } });
      if (!ok) return refused(body, "The choice could not be saved.");
      setSaved((now) => ({ ...now, counting: form.counting }));
      said.push(form.counting ? "Visitors are counted." : "Visitors are not counted.");
    }
    if (form.pageId !== saved.pageId) {
      const { ok, body } = await send("PUT", { pageId: form.pageId || null });
      if (!ok || !body?.settings) return refused(body, "The privacy page could not be saved.");
      const pageId = body.settings.pageId ?? "";
      setSaved((now) => ({ ...now, pageId }));
      setForm((now) => ({ ...now, pageId }));
      said.push(pageId ? "Privacy page saved." : "The site has no privacy page now.");
    }
    if (textChanges > 0) {
      const { ok, body } = await send("PUT", { consentTexts: form.texts });
      if (!ok || !body?.texts) return refused(body, "The texts could not be saved.");
      const texts = { ...body.texts } as Record<string, string>;
      setSaved((now) => ({ ...now, texts }));
      setForm((now) => ({ ...now, texts }));
      said.push("The notice texts are saved.");
    }
    if (dayChanges > 0) {
      const { ok, body } = await send("PUT", { keeping: form.days });
      if (!ok || !body?.keeping) return refused(body, "The times could not be saved.");
      setView(body.keeping);
      const days = daysOf(body.keeping);
      setSaved((now) => ({ ...now, days }));
      setForm((now) => ({ ...now, days }));
      said.push("The keeping times are saved. Older data is deleted at the next daily clean-up.");
    }
    setNote(said.join(" "));
    setSaving(false);
  }

  async function writeDraft() {
    setProblem(null);
    setWriting(true);
    setNote("Writing a draft…");
    const { ok, body } = await send("POST");
    if (!ok || !body?.editUrl) {
      setWriting(false);
      setNote("");
      setProblem(body?.error?.message ?? "The draft could not be written.");
      return;
    }
    setNote("Draft written. Opening it…");
    adminMove(body.editUrl);
  }

  const chosen = pages.find((p) => p.id === saved.pageId);
  const asked = (needed: boolean) => (needed ? "Not asked (needed)" : "Asked first");
  const listed = [
    ...cookies.map((c) => ({
      key: c.name,
      name: c.name,
      what: c.purpose,
      who: c.who === "visitors" ? "Visitors" : "People who sign in",
      consent: asked(c.needed),
    })),
    ...needs.plugins.flatMap((p) =>
      p.cookies.map((c) => ({
        key: `${p.plugin}-${c.name}`,
        name: c.name,
        what: c.why,
        who: `Visitors (plugin ${p.plugin})`,
        consent: asked(c.purpose === "essential"),
      })),
    ),
  ];
  const hosts = needs.plugins.flatMap((p) => p.outsideHosts.map((h) => ({ ...h, by: p.plugin })));
  const others = hosts.length + needs.videos.length > 0;
  const run = view.lastRun;

  return (
    <div className="oks-set-form">
      {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
      {noVisitorCookies && !consentNeeded ? (
        <Alert
          color="success"
          title="No cookie banner needed"
          description="Your site sets no cookies for visitors, so it does not need a cookie banner."
        />
      ) : null}
      <SettingsCard
        title="Cookies"
        line="Every cookie your site sets. Plugins you add will show theirs here."
      >
        {listed.map((c) => (
          <SettingRow key={c.key} read label={c.name} help={c.what}>
            <p className="oks-set-value">{c.who}</p>
            <p>{c.consent}</p>
          </SettingRow>
        ))}
      </SettingsCard>
      <SettingsCard
        title="Other companies"
        {...(others ? {} : { line: "Your site loads nothing from other companies." })}
      >
        {hosts.map((h) => (
          <SettingRow
            key={`${h.by}-${h.host}`}
            read
            label={h.host}
            help={`Plugin ${h.by}: ${h.why}`}
          >
            <p>{asked(h.purpose === "essential")}</p>
          </SettingRow>
        ))}
        {needs.videos.map((v) => (
          <SettingRow
            key={v.entryId + v.company}
            read
            label={v.company}
            help={
              <>
                A video on <a href={`/admin/pages/${v.entryId}`}>{v.title || "a page"}</a> loads
                when the page opens. Turn off “load at once” on the video to stop that.
              </>
            }
          >
            <p>Asked first</p>
          </SettingRow>
        ))}
      </SettingsCard>
      <SettingsCard
        title="Consent notice"
        line={
          consentNeeded
            ? "Something on your site needs visitors to agree first, so a consent notice is shown."
            : "Off, because nothing on your site needs consent. It turns on by itself when a plugin or content from another company needs it."
        }
      />
      <SettingsCard title="Visitor counts">
        <SettingRow
          label="Count visitors"
          htmlFor="privacy-count"
          changed={form.counting !== saved.counting}
          helpId="privacy-count-help"
          help={
            <>
              The site counts page views and visitors without cookies and without keeping
              anyone&apos;s address: each visitor is a code made with a secret that changes every
              day, used to count them once that day and deleted the next day. Only daily totals are
              kept. Browsers that send &ldquo;do not track&rdquo; are not counted. See the totals in{" "}
              <a href="/admin/tools/statistics">Tools &gt; Statistics</a>.
            </>
          }
        >
          <SwitchField
            id="privacy-count"
            aria-describedby="privacy-count-help"
            checked={form.counting}
            onChange={(counting) => set({ counting })}
            showStateText
          />
        </SettingRow>
      </SettingsCard>
      <SettingsCard
        title="Privacy page"
        line="A draft says what your site really uses: its cookies, content from other companies, visitor counts and the email service. It is not published: read it, add who runs the site, then publish it."
      >
        <SettingRow
          label="Page"
          htmlFor="privacy-page-choice"
          changed={form.pageId !== saved.pageId}
          help={
            chosen ? (
              <>
                Your privacy page is <a href={`/admin/pages/${chosen.id}`}>{chosen.title}</a>
                {chosen.status === "published" ? "." : " (not published yet)."}
              </>
            ) : (
              "Your site has no privacy page yet."
            )
          }
        >
          <SelectField
            native
            placeholderOption={null}
            id="privacy-page-choice"
            value={form.pageId}
            onChange={(value) => set({ pageId: String(value) })}
            options={[
              { value: "", label: "None" },
              ...pages.map((p) => ({
                value: p.id,
                label: p.status === "published" ? p.title : `${p.title} (${p.status})`,
              })),
            ]}
          />
          <div>
            <Button
              type="button"
              variant="bordered"
              onPress={() => void writeDraft()}
              isDisabled={writing}
            >
              Write a draft for me
            </Button>
          </div>
        </SettingRow>
      </SettingsCard>
      <SettingsCard
        title="Words of the consent notice"
        line="Change what the notice says. Accept and refuse always look the same and nothing is ticked for the visitor, whatever the words. Leave a field empty to use the standard words."
      >
        {consentFields.map((f) => {
          const field = {
            id: `consent-${f.id}`,
            value: form.texts[f.id] ?? "",
            maxLength: f.max,
            onChange: (value: string) => set({ texts: { ...form.texts, [f.id]: value } }),
          };
          return (
            <SettingRow
              key={f.id}
              label={f.label}
              htmlFor={field.id}
              changed={form.texts[f.id] !== saved.texts[f.id]}
            >
              {f.long ? <TextAreaField rows={4} {...field} /> : <TextField {...field} />}
            </SettingRow>
          );
        })}
      </SettingsCard>
      <SettingsCard
        title="How long data is kept"
        line="Personal data is deleted when it is older than these times, once a day. You may make a time shorter, never longer."
      >
        {keepingRules.map((r) => (
          <SettingRow
            key={r.id}
            label={r.label}
            htmlFor={`keep-${r.id}`}
            changed={form.days[r.id] !== saved.days[r.id]}
            help={r.what}
          >
            <TextField
              id={`keep-${r.id}`}
              type="number"
              inputMode="numeric"
              min={r.leastDays}
              max={r.defaultDays}
              step={1}
              aria-label={`Days to keep: ${r.label}`}
              value={form.days[r.id] ?? ""}
              onChange={(value) => set({ days: { ...form.days, [r.id]: value } })}
            />
            <p>
              {r.defaultDays} days (from {r.leastDays}){view.shortened[r.id] ? " · shortened" : ""}
            </p>
          </SettingRow>
        ))}
        <SettingRow read label="Form messages" help="Kept by the Forms plugin.">
          <p>
            12 months unless you set another time (1 to 36 months) in the settings of the Forms
            plugin, under Plugins.
          </p>
        </SettingRow>
        <SettingRow read label="Posts in the trash" help="Emptied by the site.">
          <p>30 days.</p>
        </SettingRow>
        <SettingRow read label="Commenters' addresses" help="Not kept by this site.">
          <p>Nothing to delete: the site does not keep them.</p>
        </SettingRow>
        <SettingRow read label="Clean-up">
          <p>
            {run
              ? `Last clean-up: ${new Date(run.at).toISOString().slice(0, 16).replace("T", " ")} UTC. It deleted ${run.deleted.email_log} email record(s), ${run.deleted.audit_log} audit entr${run.deleted.audit_log === 1 ? "y" : "ies"}, ${run.deleted.search_terms} search count(s), ${run.deleted.consent_records} consent record(s) and ${run.deleted.statistics} daily total(s) of visitor counts.`
              : "The first clean-up has not run yet. It runs once a day."}
          </p>
        </SettingRow>
      </SettingsCard>
      <ImprintCard fields={imprintFields} />
      <AccessibilityCard defaultEmail={defaultEmail} />
      <ChangesBar
        changes={changes}
        note={note}
        saving={saving}
        onSave={() => void save()}
        onDiscard={() => {
          setForm(saved);
          setProblem(null);
        }}
      />
    </div>
  );
}

/** Asks the site to write a draft page and opens it in the editor. */
function useLegalDraft() {
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  async function write(event: FormEvent, body: unknown) {
    event.preventDefault();
    setProblem(null);
    setNote("Writing a draft…");
    const { ok, body: answer } = await send("POST", body);
    if (!ok || !answer?.editUrl) {
      setNote("");
      setProblem(answer?.error?.message ?? "The draft could not be written.");
      return;
    }
    setNote("Draft written. Opening it…");
    adminMove(answer.editUrl);
  }
  return { note, problem, write };
}

/** The imprint (spec 18, section 4): a draft page from what the owner enters. */
function ImprintCard({
  fields,
}: {
  fields: { id: keyof ImprintInput; label: string; max: number; required: boolean }[];
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const { note, problem, write } = useLegalDraft();
  return (
    <form
      className="oks-set-draft"
      aria-label="Imprint"
      onSubmit={(event) => void write(event, { draft: "imprint", imprint: values })}
    >
      <SettingsCard
        title="Imprint"
        line="Some countries (for example Germany and Austria) ask a website to say who runs it. Enter the details and the site writes a draft page. It is not published: read it, check it against the law of your country, then publish it."
      >
        {fields.map((f) => {
          const field = {
            id: `imprint-${f.id}`,
            value: values[f.id] ?? "",
            maxLength: f.max,
            onChange: (value: string) => setValues((now) => ({ ...now, [f.id]: value })),
          };
          return (
            <SettingRow
              key={f.id}
              label={f.required ? `${f.label} (needed)` : f.label}
              htmlFor={field.id}
            >
              {f.id === "address" ? (
                <TextAreaField rows={3} {...field} />
              ) : (
                // No type="text": a plain text field is drawn with one edge only when its type is left out.
                <TextField {...(f.id === "email" ? { type: "email" } : {})} {...field} />
              )}
            </SettingRow>
          );
        })}
        <div className="oks-set-actions">
          {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
          <Button type="submit" variant="bordered">
            Write an imprint draft
          </Button>
          <p role="status">{note}</p>
        </div>
      </SettingsCard>
    </form>
  );
}

/** The accessibility statement (spec 18, section 4): a draft built from what the site's checker finds. */
function AccessibilityCard({ defaultEmail }: { defaultEmail: string }) {
  const [email, setEmail] = useState(defaultEmail);
  const { note, problem, write } = useLegalDraft();
  return (
    <form
      className="oks-set-draft"
      aria-label="Accessibility statement"
      onSubmit={(event) => void write(event, { draft: "accessibility", contactEmail: email })}
    >
      <SettingsCard
        title="Accessibility statement"
        line="The European Accessibility Act asks many websites for an accessibility statement. The site reads all your published pages and posts with its accessibility checker and writes a draft that says what it found. The draft claims nothing more than that: an automatic check cannot prove that a site is accessible. It is not published."
      >
        <SettingRow
          label="Where visitors can report a problem (email address)"
          htmlFor="statement-email"
        >
          <TextField
            id="statement-email"
            type="email"
            maxLength={120}
            value={email}
            onChange={setEmail}
          />
        </SettingRow>
        <div className="oks-set-actions">
          {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
          <Button type="submit" variant="bordered">
            Write an accessibility statement draft
          </Button>
          <p role="status">{note}</p>
        </div>
      </SettingsCard>
    </form>
  );
}
