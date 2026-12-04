"use client";
// "Preview link" in the editors' right panel: a link that expires, for someone without an account. (The top bar's
// "Preview" opens the saved version for the writer.)
import { Alert, Button, SelectField, TextField } from "oks-ui";
import { useState } from "react";
import { request } from "./admin-request";
import { ClosedSection } from "./panel-section";

const DAYS = [1, 7, 14, 30];

export function EntryPreview({ id }: { id: string }) {
  const [days, setDays] = useState("7");
  const [link, setLink] = useState<{ url: string; expiresAt: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState("");

  async function make() {
    setProblem(null);
    setNote("");
    const answer = await request<{ url?: string; expiresAt?: string }>(
      `/api/admin/entries/${id}/preview-link`,
      { json: { days: Number(days) }, fallback: "The link could not be made." },
    );
    const body = answer.body;
    if (!answer.ok || !body?.url || !body.expiresAt) {
      setLink(null);
      setProblem(answer.message || "The link could not be made.");
      return;
    }
    setLink({ url: body.url, expiresAt: body.expiresAt });
  }

  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.url);
      setNote("Copied.");
    } catch {
      setNote("It could not be copied. Select the link and copy it by hand.");
    }
  }

  return (
    <ClosedSection title="Preview link">
      <p>
        For someone without an account. It shows the last saved version, so save first to share your
        latest changes.
      </p>
      <SelectField
        native
        placeholderOption={null}
        id="preview-days"
        label="Share link lasts"
        value={days}
        onChange={(value) => setDays(String(value))}
        options={DAYS.map((d) => ({ value: String(d), label: d === 1 ? "1 day" : `${d} days` }))}
      />
      <Button variant="bordered" onPress={() => void make()}>
        Create a share link
      </Button>
      {problem ? <Alert color="danger" title="No link made" description={problem} /> : null}
      {link ? (
        <>
          <TextField
            name="preview-link"
            label="Share link"
            readOnly
            value={link.url}
            onFocus={(event) => event.currentTarget.select()}
          />
          <Button variant="bordered" onPress={() => void copy()}>
            Copy
          </Button>
          <p>
            Anyone with this link can see the saved version of this page until{" "}
            {new Date(link.expiresAt).toLocaleDateString("en", { dateStyle: "long" })}. It is not
            shown to search engines.
          </p>
        </>
      ) : null}
      <p role="status">{note}</p>
    </ClosedSection>
  );
}
