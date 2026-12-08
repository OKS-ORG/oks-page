"use client";
// Tools > Site health (spec 07, section 16): the checks grouped by how much they matter. Colour is never the only sign: every
// result says its level in words.
import type { HealthReport, HealthResult } from "@oks-page/core";
import { ScreenHead } from "@oks-page/admin";
import { Alert, Button } from "oks-ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { request } from "./admin-request";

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
const when = (ms: number) => new Date(ms).toISOString().replace("T", " ").slice(0, 10);

export function HealthScreen({ report, line }: { report: HealthReport; line: string }) {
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
    <li key={r.key} data-health={r.key} data-level={r.level} className="oks-health-item">
      <h3>
        <span>{LEVEL[r.level]}:</span> {r.title}
      </h3>
      <p>{r.text}</p>
      <span className="oks-row-actions">
        {/* The way to fix it and the way to hide it are two buttons of one size, the fix first. */}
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
            onPress={() => void act({ action: "hide", key: r.key }, "Hidden.")}
          >
            I know, hide this
          </Button>
        ) : null}
      </span>
    </li>
  );

  const problems = report.results.filter((r) => r.level === "red" || r.level === "amber");
  const rest = report.results.filter((r) => r.level === "grey" || r.level === "green");

  return (
    <>
      <ScreenHead
        title="Site health"
        subtitle="Plain checks of how the site is doing. A red result needs action now and cannot be hidden. An amber one is worth a look: you can hide it, and it comes back if it gets worse or after 90 days."
        actions={
          <Button
            color="primary"
            isDisabled={busy}
            onPress={() => void act({ action: "recheck" }, "Checked again.")}
          >
            {busy ? "Checking…" : "Check again"}
          </Button>
        }
      />
      <Alert
        color={report.summary.red > 0 ? "danger" : report.summary.amber > 0 ? "warning" : "success"}
        title={line}
        description={`${report.summary.red} red, ${report.summary.amber} amber, ${report.summary.grey} could not be checked, ${report.summary.green} fine.`}
      />
      {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
      <p role="status">{note}</p>

      {problems.length > 0 ? (
        <section aria-labelledby="health-problems">
          <h2 id="health-problems">Needs a look</h2>
          <ul className="oks-link-rows">{problems.map(row)}</ul>
        </section>
      ) : null}

      <section aria-labelledby="health-rest">
        <h2 id="health-rest">Fine, or not checked</h2>
        <ul className="oks-link-rows">{rest.map(row)}</ul>
      </section>

      {report.hidden.length > 0 ? (
        <section aria-labelledby="health-hidden">
          <h2 id="health-hidden">Hidden</h2>
          <ul className="oks-link-rows">
            {report.hidden.map((r) => (
              <li key={r.key} data-hidden={r.key} className="oks-health-item">
                <h3>{r.title}</h3>
                <p>
                  Hidden by {r.hiddenBy || "someone"} on {when(r.hiddenAt)}. It comes back if it
                  gets worse or after 90 days.
                </p>
                <span className="oks-row-actions">
                  <Button
                    size="sm"
                    variant="bordered"
                    isDisabled={busy}
                    onPress={() => void act({ action: "show", key: r.key }, "Shown again.")}
                  >
                    Show again
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
