"use client";
// Settings › Website health, as the approved board (settings-health.html): how many things need a look, where the site
// lives, the results that need a look (amber ones can be hidden), the fine ones (paged), and the hidden ones. Colour is
// never the only sign: every result says its level in words.
import type { HealthReport, HealthResult } from "@oks-page/core";
import { Alert, Button, Chip } from "oks-ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { request } from "./admin-request";
import { ListRow, MARKS, PagedList, SettingsCard } from "./settings-rows";

async function post(json: Record<string, unknown>) {
  const answer = await request<{ ok?: boolean }>("/api/admin/health", {
    json,
    fallback: "That did not work.",
  });
  return {
    ok: answer.ok && answer.body?.ok === true,
    message: answer.message || "That did not work.",
  };
}

const LEVEL = {
  red: "Needs action now",
  amber: "Worth a look",
  grey: "Could not check",
  green: "Fine",
} as const;
const TONE = { red: "danger", amber: "warning", grey: "neutral", green: "success" } as const;
const CHIP = { red: "danger", amber: "warning", grey: "default", green: "success" } as const;
const when = (ms: number) => new Date(ms).toISOString().replace("T", " ").slice(0, 10);

export interface SiteHome {
  version: string;
  database: string;
  lastBackup: string;
}

export function HealthScreen({
  report,
  line,
  home,
  product,
}: {
  report: HealthReport;
  line: string;
  home: SiteHome;
  /** The product's name (brand.json, through the server). */
  product: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [note, setNote] = useState("");

  async function act(body: Record<string, unknown>, done: string) {
    setBusy(true);
    setProblem("");
    setNote("");
    try {
      const r = await post(body);
      if (!r.ok) return setProblem(r.message);
      setNote(done);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const row = (r: HealthResult) => (
    <ListRow
      key={r.key}
      mark={r.level === "green" ? MARKS.ok : r.level === "grey" ? MARKS.wait : MARKS.warn}
      tone={TONE[r.level]}
      name={r.title}
      data={{ health: r.key, level: r.level }}
      line={
        r.level === "red" || r.level === "amber" ? (
          <>
            <b className="oks-health-level">{LEVEL[r.level]}.</b> {r.text}
          </>
        ) : (
          r.text
        )
      }
      end={
        <span className="oks-health-end">
          {r.fix ? (
            <Button size="sm" variant="bordered" href={r.fix.href}>
              {r.fix.label}
            </Button>
          ) : null}
          {r.level === "amber" ? (
            <Button
              size="sm"
              variant="ghost"
              isDisabled={busy}
              aria-label={`Hide: ${r.title}`}
              onPress={() => void act({ action: "hide", key: r.key }, "Hidden.")}
            >
              Hide
            </Button>
          ) : (
            <Chip size="sm" variant="soft" color={CHIP[r.level]}>
              {LEVEL[r.level]}
            </Chip>
          )}
        </span>
      }
    />
  );
  const problems = report.results.filter((r) => r.level === "red" || r.level === "amber");
  const rest = report.results.filter((r) => r.level === "grey" || r.level === "green");
  const { red, amber, grey, green } = report.summary;

  return (
    <div className="oks-set-form oks-health">
      <Alert
        color={red > 0 ? "danger" : amber > 0 ? "warning" : "success"}
        variant="soft"
        title={line}
        description={`${red} red, ${amber} amber, ${grey > 0 ? `${grey} could not be checked, ` : ""}${green} fine. Red needs action now and cannot be hidden. Amber is worth a look.`}
        actions={
          <Button
            variant="bordered"
            isDisabled={busy}
            onPress={() => void act({ action: "recheck" }, "Checked again.")}
          >
            {busy ? "Checking…" : "Check again"}
          </Button>
        }
      />
      {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
      <p className="oks-status-line" role="status">
        {note}
      </p>
      <SettingsCard
        title="Where your site lives"
        line="The code, and the site with everything else."
      >
        <dl className="oks-health-home">
          <div>
            <dt>{product} version</dt>
            <dd>{home.version || "Not known"}</dd>
          </div>
          <div>
            <dt>Data</dt>
            <dd>{home.database}</dd>
          </div>
          <div>
            <dt>Last backup</dt>
            <dd>{home.lastBackup}</dd>
          </div>
        </dl>
      </SettingsCard>
      {problems.length > 0 ? (
        <SettingsCard
          title="Needs a look"
          line="You can hide an amber one. It comes back if it gets worse, or after 90 days."
        >
          <div className="oks-set-list oks-health-look">
            <ul aria-label="Needs a look">{problems.map(row)}</ul>
          </div>
        </SettingsCard>
      ) : null}
      <SettingsCard
        title={grey > 0 ? "Fine, or not checked" : "Fine"}
        line="Everything else that was checked."
      >
        <PagedList items={rest} label="Fine, or not checked">
          {(shown) => shown.map(row)}
        </PagedList>
      </SettingsCard>
      <SettingsCard title="Hidden" line="Amber results you chose to hide.">
        {report.hidden.length === 0 ? (
          <p className="oks-set-empty">Nothing is hidden.</p>
        ) : (
          <div className="oks-set-list">
            <ul aria-label="Hidden">
              {report.hidden.map((r) => (
                <ListRow
                  key={r.key}
                  data={{ hidden: r.key }}
                  mark={MARKS.wait}
                  name={r.title}
                  line={`Hidden by ${r.hiddenBy || "someone"} on ${when(r.hiddenAt)}. It comes back if it gets worse or after 90 days.`}
                  end={
                    <Button
                      size="sm"
                      variant="bordered"
                      isDisabled={busy}
                      aria-label={`Show again: ${r.title}`}
                      onPress={() => void act({ action: "show", key: r.key }, "Shown again.")}
                    >
                      Show again
                    </Button>
                  }
                />
              ))}
            </ul>
          </div>
        )}
      </SettingsCard>
    </div>
  );
}
