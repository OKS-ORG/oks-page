"use client";
// The words of the site's emails (spec 13, section 6): pick an email, change its subject and text, see it with sample
// values, send yourself a test, or go back to the original. Placeholders such as {name} are filled in when it is sent;
// the ones an email cannot do without are listed, and a text without them is not saved.
import type { EmailTextView } from "@oks-page/core";
import { Alert, Button, TextAreaField, TextField } from "oks-ui";
import { useEffect, useRef, useState } from "react";
import { SettingRow, SettingsCard } from "./settings-rows";

interface Preview {
  subject: string;
  text: string;
  html: string;
  problems: string[];
}

const failure = (body: unknown, fallback: string) =>
  (body as { error?: { message?: string } } | null)?.error?.message ?? fallback;

export function EmailTextsScreen({
  initial,
  emailWorks,
  you,
}: {
  initial: EmailTextView[];
  emailWorks: boolean;
  you: string;
}) {
  const [texts, setTexts] = useState(initial);
  const [key, setKey] = useState(initial[0]?.key ?? "");
  const open = texts.find((t) => t.key === key) ?? texts[0]!;
  const [subject, setSubject] = useState(open.currentSubject);
  const [body, setBody] = useState(open.currentBody);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  const choose = (next: EmailTextView) => {
    setKey(next.key);
    setSubject(next.currentSubject);
    setBody(next.currentBody);
    setNote("");
    setProblem(null);
  };

  // The preview follows the text a moment after typing stops.
  useEffect(() => {
    const timer = setTimeout(() => {
      void fetch("/api/admin/settings/email-texts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "preview", key, subject, body }),
      })
        .then((r) => r.json())
        .then((answer: { preview?: Preview }) => answer.preview && setPreview(answer.preview))
        .catch(() => undefined);
    }, 300);
    return () => clearTimeout(timer);
  }, [key, subject, body]);

  const reload = async () => {
    const response = await fetch("/api/admin/settings/email-texts");
    const answer = (await response.json().catch(() => null)) as { texts?: EmailTextView[] } | null;
    if (response.ok && answer?.texts) setTexts(answer.texts);
  };

  async function call(
    method: string,
    url: string,
    payload: unknown,
    done: string,
    fallback: string,
  ) {
    setProblem(null);
    setNote("");
    const response = await fetch(url, {
      method,
      headers: { "content-type": "application/json" },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
    });
    const answer: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      setProblem(failure(answer, fallback));
      return false;
    }
    // The message shows once the screen has the new words, so the two always agree.
    await reload();
    setNote(done);
    return true;
  }

  const insert = (name: string) => {
    const el = area.current;
    const token = `{${name}}`;
    if (!el) return setBody((b) => b + token);
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    setBody(body.slice(0, start) + token + body.slice(end));
  };

  return (
    <div className="oks-set-form">
      <div className="oks-set-mails">
        <nav aria-label="Emails">
          <SettingsCard title="Emails">
            <ul>
              {texts.map((t) => (
                <li key={t.key}>
                  <Button
                    variant={t.key === key ? "soft" : "ghost"}
                    color="primary"
                    aria-current={t.key === key}
                    onPress={() => choose(t)}
                  >
                    <span>
                      <strong>{t.title}</strong>
                      <small>
                        {t.security ? "Security email" : "Email"}
                        {t.edited ? " · changed by you" : " · original"}
                      </small>
                    </span>
                  </Button>
                </li>
              ))}
            </ul>
          </SettingsCard>
        </nav>
        <section aria-label={open.title}>
          {open.security ? (
            <Alert
              color="warning"
              title="A security email"
              description="People use this email to get into their account. Keep the link and say clearly what it is for."
            />
          ) : null}
          <SettingsCard
            title={open.title}
            {...(open.key === "footer"
              ? {
                  line: "The footer is added at the end of every email, for example your address or a link to your imprint.",
                }
              : {})}
          >
            {open.key !== "footer" ? (
              <SettingRow label="Subject" htmlFor="email-text-subject">
                <TextField
                  id="email-text-subject"
                  value={subject}
                  maxLength={200}
                  onChange={setSubject}
                />
              </SettingRow>
            ) : null}
            <SettingRow
              label="Text"
              htmlFor="email-text-body"
              helpId="email-text-help"
              help={`A blank line starts a new paragraph. Write **bold**, *italic*, a list with "- " at the start of each line, and a link as [what it says](https://…).${
                open.required.length > 0
                  ? ` This email cannot work without ${open.required.map((r) => `{${r}}`).join(", ")}.`
                  : ""
              }`}
            >
              <TextAreaField
                id="email-text-body"
                ref={area}
                rows={12}
                value={body}
                onChange={setBody}
                aria-describedby="email-text-help"
              />
            </SettingRow>
            <SettingRow read label="Put in" help="Filled in when the email is sent.">
              <div className="oks-save-actions">
                {open.placeholders.map((name) => (
                  <Button key={name} size="sm" variant="bordered" onPress={() => insert(name)}>
                    {`{${name}}`}
                  </Button>
                ))}
              </div>
            </SettingRow>
            <div className="oks-set-actions">
              {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
              {preview && preview.problems.length > 0 && !problem ? (
                <Alert
                  color="warning"
                  title="This cannot be saved yet"
                  description={preview.problems.join(" ")}
                />
              ) : null}
              <div className="oks-save-actions">
                <Button
                  color="primary"
                  onPress={() =>
                    void call(
                      "PUT",
                      "/api/admin/settings/email-texts",
                      { key, subject, body },
                      "Saved. Emails use your words from now on.",
                      "It could not be saved.",
                    )
                  }
                >
                  Save
                </Button>
                {open.edited ? (
                  <Button
                    variant="bordered"
                    onPress={() =>
                      void call(
                        "DELETE",
                        `/api/admin/settings/email-texts?key=${encodeURIComponent(key)}`,
                        null,
                        "Back to the original words.",
                        "It could not be reset.",
                      ).then((ok) => {
                        if (ok) {
                          setSubject(open.subject);
                          setBody(open.body);
                        }
                      })
                    }
                  >
                    Reset to the original
                  </Button>
                ) : null}
                {emailWorks && open.key !== "footer" ? (
                  <Button
                    variant="bordered"
                    onPress={() =>
                      void call(
                        "POST",
                        "/api/admin/settings/email-texts",
                        { action: "test", key, subject, body },
                        `A test is on its way to ${you}, with sample values.`,
                        "The test could not be sent.",
                      )
                    }
                  >
                    Send me a test
                  </Button>
                ) : null}
              </div>
              <p role="status">{note}</p>
            </div>
          </SettingsCard>
          {preview ? (
            <section aria-label="Preview">
              <SettingsCard title="Preview with sample values" line={`Subject: ${preview.subject}`}>
                <iframe
                  className="oks-set-mail-preview"
                  title="Preview of the email"
                  sandbox=""
                  srcDoc={preview.html}
                />
                <div className="oks-set-actions">
                  <strong>The plain text version</strong>
                  <pre className="oks-set-mail-plain">{preview.text}</pre>
                </div>
              </SettingsCard>
            </section>
          ) : null}
        </section>
      </div>
    </div>
  );
}
