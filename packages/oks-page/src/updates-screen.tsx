"use client";
// Settings › Updates, as the approved board (settings-updates.html): what is ready, the plugins and themes with their
// versions, the product itself with what the developer runs, security warnings that name something this site uses, and the
// daily check. The site downloads one public list, checks our signature, and sends nothing about itself (UP-01). Updating
// a plugin from here and Undo (the 4-step update) come in a later release.
import type { UpdateView } from "@oks-page/core";
import { Accordion, AccordionItem, Alert, Button, Chip, SwitchField } from "oks-ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { request } from "./admin-request";
import { ListRow, MARKS, SettingsCard, SwitchRow } from "./settings-rows";

const when = (ms: number) => new Date(ms).toISOString().replace("T", " ").slice(0, 16) + " UTC";

async function post(body: Record<string, unknown>) {
  const answer = await request<{
    ok?: boolean;
    error?: { message?: string };
    outcome?: { status: string; reason?: string };
  }>("/api/admin/updates", { json: body, fallback: "That did not work." });
  const data = answer.body;
  return { ok: answer.ok && data?.ok === true, data, message: answer.message };
}

const HEALTH = {
  off: "Update checks are off. This site does not learn about new versions or security problems.",
  no_server:
    "No list of updates has been received yet. Nothing about this site is sent when it looks; it only downloads our public list.",
  failing: "The last look at the list of updates did not work.",
  stale: "Update checks have not worked for 7 days. The list below may be out of date.",
  ok: "The list of updates is up to date.",
} as const;
const SEVERITY = { critical: "Critical", high: "High", medium: "Medium", low: "Low" } as const;

export function UpdatesScreen({
  view,
  hasServer,
  product,
}: {
  view: UpdateView;
  hasServer: boolean;
  /** The product's name (brand.json, through the server). */
  product: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [note, setNote] = useState("");
  const [on, setOn] = useState(view.on);
  const c = view.comparison;
  const ready = c ? c.items.filter((i) => i.behind).length + (c.core.behind ? 1 : 0) : 0;

  async function checkNow() {
    setBusy(true);
    setProblem("");
    setNote("");
    try {
      const r = await post({ action: "check" });
      if (!r.ok) return setProblem(r.message);
      const o = r.data?.outcome;
      if (o?.status === "new") setNote("A newer list was received.");
      else if (o?.status === "same") setNote("The list is the newest one.");
      else if (o?.status === "no_server")
        setNote("This site has no address to look at yet (OKS_UPDATE_URL).");
      else if (o?.status === "off") setNote("Update checks are off.");
      else setProblem(o?.reason ?? "The list could not be used.");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const look = (
    <Button variant="bordered" isDisabled={busy || !on} onPress={() => void checkNow()}>
      {busy ? "Looking…" : "Look now"}
    </Button>
  );
  const lastLook =
    view.failure ||
    (view.checkedAt !== null
      ? `Last looked at ${when(view.checkedAt)}.`
      : hasServer
        ? "The first look comes soon."
        : "");

  return (
    <div className="oks-set-form oks-updates">
      {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
      {!on || !c ? (
        <Alert
          color={on ? "primary" : "warning"}
          variant="soft"
          title={on ? HEALTH[view.health] : HEALTH.off}
          {...(lastLook ? { description: lastLook } : {})}
          actions={look}
        />
      ) : (
        <Alert
          color={ready > 0 ? "primary" : "success"}
          variant="soft"
          title={
            ready === 0
              ? "Everything is up to date"
              : ready === 1
                ? "1 update is ready"
                : `${ready} updates are ready`
          }
          description={`${view.health === "ok" ? "" : `${HEALTH[view.health]} `}${lastLook}`}
          actions={look}
        />
      )}
      <p className="oks-status-line" role="status">
        {note}
      </p>
      {c ? (
        <SettingsCard title="Plugins and themes" line="The version each one runs, and the newest.">
          {c.items.length === 0 ? (
            <p className="oks-set-empty">No plugins or themes to check.</p>
          ) : (
            <div className="oks-set-list">
              <ul aria-label="Plugins and themes">
                {c.items.map((item) => (
                  <ListRow
                    key={item.key}
                    mark={item.unsafe ? MARKS.warn : item.behind ? MARKS.wait : MARKS.ok}
                    tone={item.unsafe ? "danger" : item.behind ? "warning" : "success"}
                    name={item.name}
                    line={
                      item.behind && item.latest
                        ? `${item.version} → ${item.latest}`
                        : `${item.version}`
                    }
                    end={
                      <Chip
                        size="sm"
                        variant="soft"
                        color={item.unsafe ? "danger" : item.behind ? "warning" : "success"}
                      >
                        {item.unsafe
                          ? "Unsafe version"
                          : !item.tracked
                            ? "Not checked"
                            : item.behind
                              ? "Newer version ready"
                              : "Up to date"}
                      </Chip>
                    }
                  />
                ))}
              </ul>
            </div>
          )}
        </SettingsCard>
      ) : null}
      {c ? (
        <SettingsCard
          title={`${product} itself`}
          line="This needs your developer, because the site is rebuilt."
        >
          {!c.core.supported ? (
            <Alert
              color="danger"
              title="This version no longer gets security fixes"
              description={`Update to a newer version of ${product}.`}
            />
          ) : null}
          <div className="oks-set-list">
            <ul aria-label={`${product} itself`}>
              <ListRow
                mark={c.core.behind ? MARKS.wait : MARKS.ok}
                tone={c.core.behind ? "warning" : "success"}
                name={
                  c.core.behind && c.core.latest
                    ? `Version ${c.core.latest}`
                    : `Version ${c.core.current}`
                }
                line={c.core.behind ? `You run ${c.core.current}` : "Up to date"}
                end={
                  <Chip size="sm" variant="soft" color={c.core.behind ? "warning" : "success"}>
                    {c.core.behind ? "Newer version ready" : "Up to date"}
                  </Chip>
                }
              />
            </ul>
          </div>
          <Accordion className="oks-set-tech">
            <AccordionItem itemKey="developer" title="For the developer">
              With Docker, pull the new image and restart. Otherwise run{" "}
              <code>npx oks upgrade</code>, build, and restart the server. A safety backup is made
              when the new version starts.
              {view.seq !== null && view.issued
                ? ` List number ${view.seq}, made ${view.issued.slice(0, 10)}.`
                : ""}
            </AccordionItem>
          </Accordion>
        </SettingsCard>
      ) : null}
      <SettingsCard title="Security warnings" line="Warnings that name something your site uses.">
        <div className="oks-set-list">
          <ul aria-label="Security warnings">
            {c && c.warnings.length > 0 ? (
              c.warnings.map((w) => (
                <ListRow
                  key={w.id}
                  mark={MARKS.warn}
                  tone={w.severity === "critical" || w.severity === "high" ? "danger" : "warning"}
                  name={`${SEVERITY[w.severity]}: ${w.affects === "core" ? product : w.affects}`}
                  line={`${w.summary} Fixed in version ${w.fixed}.`}
                  end={
                    <a
                      className="oks-link-button"
                      href={w.link}
                      rel="noreferrer noopener"
                      target="_blank"
                    >
                      Read about {w.id}
                    </a>
                  }
                />
              ))
            ) : (
              <ListRow
                mark={MARKS.ok}
                tone="success"
                name="No warnings"
                line={c ? "No known problems." : "Nothing is known until the first list arrives."}
              />
            )}
          </ul>
        </div>
        {view.urgentFailure ? (
          <p className="oks-set-empty">
            The last look at the urgent list did not work: {view.urgentFailure}
          </p>
        ) : view.urgentCheckedAt !== null ? (
          <p className="oks-set-empty">
            The urgent list (security warnings only) was last looked at {when(view.urgentCheckedAt)}
            .
          </p>
        ) : null}
      </SettingsCard>
      <SettingsCard
        title="Checking for updates"
        line="Your site downloads one public list. It sends nothing about itself."
      >
        <SwitchRow
          label="Check once a day"
          htmlFor="updates-check"
          help="For updates and security warnings."
        >
          <SwitchField
            id="updates-check"
            checked={on}
            disabled={busy}
            showStateText
            onChange={async (next) => {
              setOn(next);
              const r = await post({ action: "switch", on: next });
              if (!r.ok) {
                setOn(!next);
                setProblem(r.message);
              } else {
                setNote(next ? "Update checks are on." : "Update checks are off.");
                router.refresh();
              }
            }}
          />
        </SwitchRow>
      </SettingsCard>
      <SettingsCard title="Coming later" line="Planned for a later release.">
        <div className="oks-set-later">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3M18 3v4h-4M6 21v-4h4" />
          </svg>
          <span className="oks-set-later-words">
            <b>Update with one click, and Undo</b>
            <span>Every update in the same 4 steps, with a safety backup first.</span>
          </span>
          <Chip size="sm" variant="soft">
            Later
          </Chip>
        </div>
      </SettingsCard>
    </div>
  );
}
