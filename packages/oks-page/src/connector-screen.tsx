"use client";
// Settings › Connected services (the approved board): the email service with a way to its settings, the connection code
// for an agency's dashboard (spec 11, section 6; shown once) with its keys, and the services that come later.
import type { ConnectorKeyView } from "@oks-page/core";
import { Alert, Button, Chip, TextAreaField } from "oks-ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAdminMove } from "./admin-navigation";
import { request } from "./admin-request";
import { MORE } from "./settings-links";
import { ListRow, MARKS, SettingsCard } from "./settings-rows";

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const icon = (d: string) => (
  <svg viewBox="0 0 24 24">
    <path d={d} />
  </svg>
);
const MAIL = "M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7l9 6l9-6";
const KEY =
  "M16.5 3a4.5 4.5 0 1 1-4.2 6.1L4 17.4V20h2.6v-1.6h1.6v-1.6h1.6l2.3-2.3A4.5 4.5 0 1 1 16.5 3zM17 7v.01";
const PLUG = "M9 7V3m6 4V3M6 7h12v4a6 6 0 0 1-12 0zM12 17v4";

async function post(body: Record<string, unknown>) {
  const answer = await request<{ ok?: boolean; code?: string; error?: { message?: string } }>(
    "/api/admin/connector",
    { json: body, fallback: "That did not work." },
  );
  const data = answer.body;
  return { ok: answer.ok && data?.ok === true, data, message: answer.message };
}

export function ConnectorScreen({
  keys,
  email,
}: {
  keys: ConnectorKeyView[];
  /** The service that sends the emails, or null before email is set up. */
  email: { provider: string; from: string; working: boolean } | null;
}) {
  const router = useRouter();
  const move = useAdminMove();
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState("");

  async function make() {
    setProblem("");
    const r = await post({ action: "make" });
    if (!r.ok) return setProblem(r.message);
    setCode(r.data?.code ?? "");
    router.refresh();
  }
  async function remove(id: string) {
    setProblem("");
    const r = await post({ action: "remove", id });
    if (!r.ok) return setProblem(r.message);
    router.refresh();
  }
  const makeButton = (
    <Button color="primary" onPress={() => void make()}>
      Make a connection code
    </Button>
  );

  return (
    <div className="oks-set-form oks-connected">
      {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
      <SettingsCard title="Email sending" line="The service that delivers your site's emails.">
        <div className="oks-set-list">
          <ul aria-label="Email sending">
            <ListRow
              mark={icon(MAIL)}
              tone={email?.working ? "success" : "warning"}
              name={email ? email.provider : "Not set up"}
              line={
                email
                  ? `Sends as ${email.from}`
                  : "Password reset and invitations by email are off."
              }
              end={
                <>
                  <Chip size="sm" variant="soft" color={email?.working ? "success" : "warning"}>
                    {email?.working ? "Works" : "Off"}
                  </Chip>
                  <Button
                    variant="bordered"
                    size="sm"
                    onPress={() => move("/admin/settings/email")}
                  >
                    {email ? "Settings" : "Set up"}
                  </Button>
                </>
              }
            />
          </ul>
        </div>
      </SettingsCard>

      <SettingsCard
        title="Agency dashboard"
        line="An agency that looks after your site can see its status. It never reads your pages, users or secrets."
      >
        <div className="oks-set-info oks-connected-sees">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M2 12s3.6-7 10-7s10 7 10 7s-3.6 7-10 7s-10-7-10-7zM9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0" />
          </svg>
          <span>
            <b>What the agency sees</b>
            <span>
              The version, whether email and two-factor are set up, free disk space, and page and
              visit counts.
            </span>
          </span>
        </div>
        <div className="oks-set-list">
          <ul aria-label="Keys">
            {keys.length === 0 ? (
              <ListRow
                mark={icon(KEY)}
                name="No key"
                line="The connection is off, and the site answers no dashboard."
                end={makeButton}
              />
            ) : (
              keys.map((k) => (
                <ListRow
                  key={k.id}
                  mark={icon(KEY)}
                  tone="success"
                  name={`Key ${k.id}`}
                  line={`Made on ${day(k.createdAt)}`}
                  end={
                    <Button
                      variant="bordered"
                      size="sm"
                      color="danger"
                      aria-label={`Remove key ${k.id}`}
                      onPress={() => void remove(k.id)}
                    >
                      Remove
                    </Button>
                  }
                />
              ))
            )}
          </ul>
        </div>
        {keys.length > 0 ? <div className="oks-connected-more">{makeButton}</div> : null}
        {code ? (
          <div role="status" className="oks-connected-code">
            <p>
              <b>Copy this code now. It is shown only once</b>; the site keeps the key but not a
              copy of the code.
            </p>
            <TextAreaField
              label="The connection code"
              readOnly
              rows={4}
              value={code}
              onChange={() => {}}
            />
          </div>
        ) : null}
        <p className="oks-set-empty">
          {keys.length > 0
            ? "A removed key stops working at once. To change a key without a break, make a new code, let the agency connect with it, then remove the old key."
            : "The code is shown once. Send it to the agency privately, not in an open chat."}
        </p>
      </SettingsCard>

      <SettingsCard
        title="Working with clients"
        line="For agencies and freelancers who build the site for someone else."
      >
        <div className="oks-set-list">
          <ul aria-label="Working with clients">
            {MORE.filter((m) => m.parent === "connector").map((m) => (
              <ListRow
                key={m.key}
                mark={m.key === "collect" ? MARKS.link : MARKS.list}
                name={<a href={m.href}>{m.label}</a>}
                line={
                  m.key === "collect"
                    ? "A link where a client sends text and pictures, with no account."
                    : "The checklist before you give the site to its owner."
                }
                end={<span className="oks-set-go">{MARKS.arrow}</span>}
              />
            ))}
          </ul>
        </div>
      </SettingsCard>
      <SettingsCard title="More services" line="Other services you can connect.">
        <div className="oks-set-later">
          {icon(PLUG)}
          <span className="oks-set-later-words">
            <b>More connections</b>
            <span>Payments, maps and other services.</span>
          </span>
          <Chip size="sm" variant="soft">
            Later
          </Chip>
        </div>
      </SettingsCard>
    </div>
  );
}
