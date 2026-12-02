"use client";
// The client report (spec 11, section 3), as a page that prints well and a form to send it by email. The numbers are drawn as bars
// with the same numbers in a table, so nothing depends on seeing the picture.
import type { ClientReport } from "@oks-page/core";
import { Alert, Button, TextAreaField, TextField } from "oks-ui";
import { useState } from "react";

const n = (v: number) => v.toLocaleString("en");
const PERIODS = [7, 30, 90];

function Bars({ perDay }: { perDay: ClientReport["perDay"] }) {
  const max = Math.max(1, ...perDay.map((d) => d.views));
  const top = perDay.reduce((best, d) => (d.views > best.views ? d : best), perDay[0]!);
  const w = 600;
  const h = 120;
  const gap = perDay.length > 60 ? 0.5 : 2;
  const bar = (w - gap * (perDay.length - 1)) / perDay.length;
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label={`Page views for each day from ${perDay[0]!.day} to ${perDay[perDay.length - 1]!.day}. The most on one day was ${n(top.views)}, on ${top.day}.`}
      style={{ inlineSize: "100%", maxInlineSize: "640px", blockSize: "auto" }}
    >
      {perDay.map((d, i) => {
        const bh = Math.max(d.views > 0 ? 2 : 0, (d.views / max) * (h - 4));
        return (
          <rect
            key={d.day}
            x={i * (bar + gap)}
            y={h - bh}
            width={bar}
            height={bh}
            fill="var(--oks-color-primary-700, #1a5fb4)"
          />
        );
      })}
    </svg>
  );
}

/** The report is a page of its own that prints: a white card on the light ground, Inter, a hairline, 24 inside. */
const REPORT_CSS = `
.oks-report { box-sizing: border-box; max-inline-size: 832px; margin: 32px auto; padding: 32px; background: #fff; border: 1px solid #e4e7eb; border-radius: 12px; font-family: Inter, system-ui, sans-serif; font-size: 14px; line-height: 1.5; color: #16191d; }
.oks-report h1 { margin: 0 0 8px; font-size: 24px; line-height: 1.3; }
.oks-report h2 { margin: 32px 0 8px; font-size: 16px; }
.oks-report p { margin: 8px 0; }
.oks-report small { color: #5b636e; }
.oks-report table { inline-size: 100%; border-collapse: collapse; }
.oks-report th, .oks-report td { padding: 12px 8px; border-block-end: 1px solid #e4e7eb; text-align: start; }
.oks-report-form { display: grid; gap: 16px; max-inline-size: 544px; }
@media print { .no-print { display: none !important; } .oks-report { margin: 0 !important; border: 0; padding: 0; } }
`;

export function AgencyReportScreen({
  id,
  days,
  report,
  problem,
}: {
  id: string;
  days: number;
  report: ClientReport | null;
  problem: string;
}) {
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const [trouble, setTrouble] = useState("");

  async function send(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setDone("");
    setTrouble("");
    try {
      const response = await fetch("/api/admin/agency", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "email-report", id, days, to, note }),
      });
      const body = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: { message?: string };
      } | null;
      if (!response.ok || !body?.ok) {
        setTrouble(body?.error?.message ?? "The report could not be sent.");
        return;
      }
      setDone(`The report was handed to the mail queue for ${to}.`);
      setNote("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="oks-report">
      <style>{REPORT_CSS}</style>
      <p className="no-print">
        <a href="/admin/tools/agency">Back to the agency dashboard</a>
      </p>
      {problem || !report ? (
        <Alert color="danger" title="The report could not be made" description={problem} />
      ) : (
        <>
          <h1>Report for {report.siteName}</h1>
          <p>
            {report.siteUrl}
            <br />
            From {report.from} to {report.to} ({report.days} days)
          </p>
          <nav aria-label="Period" className="no-print">
            {PERIODS.map((p) => (
              <span key={p}>
                {p === days ? (
                  <strong aria-current="true">{p} days</strong>
                ) : (
                  <a href={`/admin/tools/agency/report/${id}?days=${p}`}>{p} days</a>
                )}{" "}
              </span>
            ))}
          </nav>

          <h2>Visits</h2>
          <p>
            <strong>{n(report.views)}</strong> page views by <strong>{n(report.visitors)}</strong>{" "}
            visitors.
          </p>
          <p>
            <small>
              A person who came on two days counts twice, because nobody is followed from day to
              day. No cookies are used and no one can be picked out.
            </small>
          </p>
          {report.perDay.length > 0 ? (
            <>
              <Bars perDay={report.perDay} />
              <details className="no-print">
                <summary>The numbers for each day</summary>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Day</th>
                      <th scope="col">Page views</th>
                      <th scope="col">Visitors</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.perDay.map((d) => (
                      <tr key={d.day}>
                        <th scope="row">{d.day}</th>
                        <td>{n(d.views)}</td>
                        <td>{n(d.visitors)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            </>
          ) : null}

          <h2>The most read pages</h2>
          {report.topPages.length === 0 ? (
            <p>No page was read in this time.</p>
          ) : (
            <ol>
              {report.topPages.map((p) => (
                <li key={p.key}>
                  {p.key || "/"}: {n(p.count)}
                </li>
              ))}
            </ol>
          )}

          <h2>The site</h2>
          <p>{n(report.publishedPages)} published pages.</p>
          {report.health ? (
            <ul>
              {report.health.version ? <li>Software version {report.health.version}</li> : null}
              {report.health.checks.map((c) => (
                <li key={c.label}>
                  {c.ok ? "Fine" : "Needs a look"}: {c.label}
                </li>
              ))}
            </ul>
          ) : (
            <p>The state of the site could not be read just now.</p>
          )}
          <p>
            <small>
              Made by {report.preparedBy || "your site team"} on{" "}
              {new Date(report.generatedAt).toISOString().slice(0, 10)}.
            </small>
          </p>

          <section aria-labelledby="report-send" className="no-print">
            <h2 id="report-send">Send it to the client</h2>
            <div>
              <Button variant="bordered" onPress={() => window.print()}>
                Print or save as PDF
              </Button>
            </div>
            {trouble ? <Alert color="danger" title="Not sent" description={trouble} /> : null}
            {done ? <p role="status">{done}</p> : null}
            <form className="oks-report-form" onSubmit={(e) => void send(e)}>
              <TextField
                type="email"
                label="The client's email address"
                value={to}
                onChange={setTo}
                required
              />
              <TextAreaField
                label="A few words to go with it (optional)"
                value={note}
                onChange={setNote}
                rows={3}
                maxLength={1000}
              />
              <div>
                <Button type="submit" color="primary" isDisabled={busy}>
                  {busy ? "Sending…" : "Email the report"}
                </Button>
              </div>
            </form>
          </section>
        </>
      )}
    </main>
  );
}
