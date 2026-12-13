"use client";
// Settings › Import and export (settings-import-export.html): a full copy of the site in one file, content brought in
// from other files, and the report of the last import. Each kind of import asks for its file in a window.
import { Modal } from "@oks-page/admin";
import type { ImportReport } from "@oks-page/core";
import { Alert, Button, Checkbox, Chip, FileField, SelectField } from "oks-ui";
import { useState } from "react";
import { request } from "./admin-request";
import { ListRow, MARKS, SettingsCard } from "./settings-rows";
import {
  bundleCard,
  filesCard,
  reportText,
  type BundleReply,
  type ReportCard,
} from "./import-report";

type Kind = "bundle" | "markdown" | "html";

const KINDS: Record<Kind, { button: string; title: string; about: string; field: string }> = {
  bundle: {
    button: "oks.page file",
    title: "Import an oks.page file",
    about:
      "The file an oks.page site makes with “Export everything”. It replaces the pages, posts, media, menus, redirects, saved sections and look of this site. Export this site first if you may want it back.",
    field: "oks.page file (.tgz)",
  },
  markdown: {
    button: "Markdown",
    title: "Import Markdown files",
    about:
      "One file is one page or post. A block of lines between two --- lines at the top may give title, slug, type and status; without a title, the first heading or the file name is used. Pictures are not downloaded.",
    field: "Markdown files",
  },
  html: {
    button: "HTML",
    title: "Import HTML files",
    about:
      "One file is one page or post, saved as a draft. Headings, text, lists, tables, quotes, code, pictures and videos are kept; scripts are removed. Pictures are not downloaded.",
    field: "HTML files",
  },
};

const now = (): string =>
  `today, ${new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" }).format(new Date())}`;

function download(card: ReportCard) {
  const address = URL.createObjectURL(new Blob([reportText(card)], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = address;
  link.download = "import-report.txt";
  link.click();
  URL.revokeObjectURL(address);
}

export function ImportExportScreen({
  mayExport,
  mayReplace,
  mayAdd,
}: {
  mayExport: boolean;
  /** May put an oks.page file on the site. */
  mayReplace: boolean;
  /** May add pages and posts. */
  mayAdd: boolean;
}) {
  const [asking, setAsking] = useState<Kind | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [type, setType] = useState<"page" | "post">("page");
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [card, setCard] = useState<ReportCard | null>(null);
  const kinds = (Object.keys(KINDS) as Kind[]).filter((k) =>
    k === "bundle" ? mayReplace : mayAdd,
  );

  const ask = (kind: Kind) => {
    setFiles([]);
    setSure(false);
    setProblem(null);
    setAsking(kind);
  };

  async function run(kind: Kind) {
    if (files.length === 0) return setProblem("Choose a file first.");
    if (kind === "bundle" && !sure) return setProblem("Tick that you understand what is replaced.");
    setProblem(null);
    setBusy(true);
    const fallback = "The file could not be imported.";
    let answer;
    if (kind === "bundle")
      // A Blob of this type is sent with it as the content type.
      answer = await request<BundleReply>("/api/admin/bundle?confirm=replace", {
        body: new Blob([files[0]!], { type: "application/gzip" }),
        fallback,
      });
    else {
      const data = new FormData();
      for (const file of files) data.append("files", file);
      data.append("type", type);
      data.append("format", kind);
      answer = await request<ImportReport>("/api/admin/import/pages", { body: data, fallback });
    }
    const body = answer.body;
    if (!answer.ok || !body) {
      setProblem(answer.message);
    } else {
      setCard(
        kind === "bundle"
          ? bundleCard(body as BundleReply, files[0]!.name, now())
          : filesCard(
              KINDS[kind].button,
              type,
              body as ImportReport,
              files.map((f) => f.name),
              now(),
            ),
      );
      setAsking(null);
    }
    setBusy(false);
  }

  const lines = (list: string[]) => (
    <ul>
      {list.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );

  const choose: Record<Kind, { name: string; line: string; button: string; label: string }> = {
    bundle: {
      name: "An oks.page file",
      line: "Replaces what is on this site now. Asks first.",
      button: "Choose file",
      label: "Choose an oks.page file",
    },
    markdown: {
      name: "Markdown files",
      line: "Added as pages or posts. Nothing is replaced.",
      button: "Choose files",
      label: "Choose Markdown files",
    },
    html: {
      name: "HTML files",
      line: "Added as pages or posts. Nothing is replaced.",
      button: "Choose files",
      label: "Choose HTML files",
    },
  };
  return (
    <div className="oks-set-form oks-exchange">
      {mayExport ? (
        <SettingsCard
          title="Export your site"
          line="A full copy of your site in one file, to move it or keep it."
        >
          <div className="oks-set-list">
            <ul aria-label="Export">
              <ListRow
                mark={MARKS.download}
                name="Everything on your site, in one file"
                line="Pages, posts, menus, settings and media. Passwords and keys are never in it."
                end={
                  <Button
                    variant="bordered"
                    size="sm"
                    href="/api/admin/bundle"
                    aria-label="Download everything"
                  >
                    Download
                  </Button>
                }
              />
            </ul>
          </div>
        </SettingsCard>
      ) : null}
      {kinds.length > 0 ? (
        <SettingsCard title="Import" line="Bring content in from a file.">
          <div className="oks-set-list">
            <ul aria-label="Import">
              {kinds.map((kind) => (
                <ListRow
                  key={kind}
                  mark={kind === "bundle" ? MARKS.box : MARKS.file}
                  name={choose[kind].name}
                  line={choose[kind].line}
                  end={
                    <Button
                      variant="bordered"
                      size="sm"
                      aria-label={choose[kind].label}
                      onPress={() => ask(kind)}
                    >
                      {choose[kind].button}
                    </Button>
                  }
                />
              ))}
            </ul>
          </div>
        </SettingsCard>
      ) : null}
      <SettingsCard title="Last import" line="What happened the last time.">
        {card ? (
          <section className="oks-exchange-report" aria-labelledby="report-title">
            <div className="oks-exchange-head">
              <div>
                <h3 id="report-title">{card.title}</h3>
                <p role="status">{card.from}</p>
              </div>
              <Button variant="bordered" size="sm" onPress={() => download(card)}>
                Download the report
              </Button>
            </div>
            <dl className="oks-exchange-figures">
              {card.figures.map((f) => (
                <div key={f.label}>
                  <dt>{f.label}</dt>
                  <dd>{f.value}</dd>
                </div>
              ))}
            </dl>
            {card.fixed.length + card.needs.length > 0 ? (
              <div className="oks-exchange-lines">
                {card.fixed.length > 0 ? (
                  <div>
                    <h4>
                      <Chip size="sm" variant="soft" color="success">
                        Fixed {card.fixed.length}
                      </Chip>{" "}
                      Made safe or tidied
                    </h4>
                    {lines(card.fixed)}
                  </div>
                ) : null}
                {card.needs.length > 0 ? (
                  <div>
                    <h4>
                      <Chip size="sm" variant="soft" color="warning">
                        {card.needs.length}
                      </Chip>{" "}
                      Needs you
                    </h4>
                    {lines(card.needs)}
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>
        ) : (
          <p className="oks-set-empty">The report of an import shows here as soon as it is done.</p>
        )}
      </SettingsCard>
      {asking ? (
        <Modal
          isOpen
          onClose={() => setAsking(null)}
          title={KINDS[asking].title}
          actions={
            <>
              <Button variant="bordered" onPress={() => setAsking(null)}>
                Cancel
              </Button>
              <Button color="primary" isDisabled={busy} onPress={() => void run(asking)}>
                {busy ? "Importing…" : "Import"}
              </Button>
            </>
          }
        >
          <div className="oks-field-window">
            {problem ? <Alert color="danger" title="Not imported" description={problem} /> : null}
            <p>{KINDS[asking].about}</p>
            <FileField
              id="import-files"
              label={KINDS[asking].field}
              multiple={asking !== "bundle"}
              onChange={setFiles}
            />
            {asking === "bundle" ? (
              <Checkbox
                label="I understand this replaces what is on this site now."
                checked={sure}
                onChange={setSure}
              />
            ) : (
              <SelectField
                native
                placeholderOption={null}
                label="Add them as"
                value={type}
                onChange={(value) => setType(String(value) as "page" | "post")}
                options={[
                  { value: "page", label: "Pages" },
                  { value: "post", label: "Posts" },
                ]}
              />
            )}
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
