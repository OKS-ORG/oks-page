"use client";
// Tools > Connection (spec 11, section 6): make a connection code for an agency's dashboard, and remove keys.
import type { ConnectorKeyView } from "@oks-page/core";
import { ListTable, ScreenHead } from "@oks-page/admin";
import { Alert, Button, TextAreaField } from "oks-ui";
import { useRouter } from "next/navigation";
import { useState } from "react";

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

async function post(body: Record<string, unknown>) {
  const response = await fetch("/api/admin/connector", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => null)) as {
    ok?: boolean;
    code?: string;
    error?: { message?: string };
  } | null;
  return {
    ok: response.ok && data?.ok === true,
    data,
    message: data?.error?.message ?? "That did not work.",
  };
}

export function ConnectorScreen({ keys }: { keys: ConnectorKeyView[] }) {
  const router = useRouter();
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

  return (
    <>
      <ScreenHead
        title="Connection"
        subtitle="An agency that looks after this site can see its status in its own dashboard. It can never read your pages, your users or any secret."
        actions={
          <Button color="primary" onPress={() => void make()}>
            Make a connection code
          </Button>
        }
      />
      {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
      <section aria-labelledby="conn-what">
        <h2 id="conn-what">What the agency sees</h2>
        <p>
          The version, whether email and two-factor are set up, the free disk space and the page and
          visit counts. To allow it, make a connection code and give it to the agency.
        </p>
        {code ? (
          <div role="status" className="oks-menu-add">
            <p>
              <strong>Copy this code now. It is shown only once</strong>; the site keeps the key but
              not a copy of the code. Send it to the agency by a private way, not by an open chat.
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
      </section>
      <section aria-labelledby="conn-keys" className="oks-bare">
        <h2 id="conn-keys">Keys</h2>
        {keys.length === 0 ? (
          <section aria-label="No key">
            <p>No key. The connection is off, and the site answers no dashboard.</p>
          </section>
        ) : (
          <>
            <p>
              A key that is removed stops working at once. To change a key without a break: make a
              new code, let the agency connect with it, then remove the old key.
            </p>
            <ListTable
              label="Keys"
              rows={keys.map((k) => ({ id: k.id, made: day(k.createdAt) }))}
              getRowKey={(row) => row.id}
              selectable={false}
              columns={[
                { key: "id", header: "Key" },
                { key: "made", header: "Made on" },
                {
                  key: "actions",
                  header: "Action",
                  render: (row) => (
                    <Button
                      size="sm"
                      variant="bordered"
                      color="danger"
                      onPress={() => void remove(row.id)}
                    >
                      {`Remove key ${row.id}`}
                    </Button>
                  ),
                },
              ]}
            />
          </>
        )}
      </section>
    </>
  );
}
