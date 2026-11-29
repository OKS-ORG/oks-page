"use client";
// The "Featured picture" box on the edit screen, and for a post the excerpt (spec 03, "Settings panel"). A picture is
// saved as soon as it is chosen or removed; the excerpt has its own button. Neither makes a new copy of the text.
import { Alert, Button } from "oks-ui";
import { useEffect, useState, type FormEvent } from "react";
import { PictureField } from "./picture-field";

const MAX = 300;

interface Card {
  picture: string;
  excerpt: string;
}

export function EntryCardPanel({ id, withExcerpt }: { id: string; withExcerpt: boolean }) {
  const [picture, setPicture] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const failed = "The featured picture could not be loaded.";
    void fetch(`/api/admin/entries/${id}/seo`)
      .then((r) => r.json())
      .then((body: { card?: Card; error?: { message: string } }) => {
        if (!live) return;
        if (!body.card) return setProblem(body.error?.message ?? failed);
        setPicture(body.card.picture);
        setExcerpt(body.card.excerpt);
        setLoaded(true);
      })
      .catch(() => live && setProblem(failed));
    return () => {
      live = false;
    };
  }, [id]);

  async function save(change: Partial<Card>, done: string) {
    setProblem(null);
    setNote("Saving…");
    try {
      const response = await fetch(`/api/admin/entries/${id}/seo`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(change),
      });
      const body = (await response.json().catch(() => null)) as {
        card?: Card;
        error?: { message?: string };
      } | null;
      if (!response.ok || !body?.card)
        throw new Error(body?.error?.message ?? "It could not be saved.");
      setPicture(body.card.picture);
      // Words being typed are not replaced by saving the picture.
      if ("excerpt" in change) setExcerpt(body.card.excerpt);
      setNote(done);
    } catch (error) {
      setNote("");
      setProblem((error as Error).message);
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save({ excerpt }, "Excerpt saved.");
  };

  const title = withExcerpt ? "Picture and excerpt" : "Featured picture";
  if (!loaded && !problem) return <p role="status">Loading the featured picture…</p>;
  return (
    <section className="oks-side-card" aria-labelledby="card-heading">
      <h2 id="card-heading">{title}</h2>
      {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
      {loaded ? (
        <>
          <p>Shown at the top of the page and in lists.</p>
          <PictureField
            label="the featured picture"
            value={picture}
            onChange={(next) =>
              void save(
                { picture: next },
                next ? "Featured picture saved." : "Featured picture removed.",
              )
            }
          />
          {withExcerpt ? (
            <form aria-label="Excerpt" onSubmit={submit}>
              <p>
                <label htmlFor="entry-excerpt">Excerpt</label>
                <br />
                <textarea
                  id="entry-excerpt"
                  rows={3}
                  maxLength={MAX}
                  aria-describedby="entry-excerpt-hint"
                  style={{ width: "100%", paddingInline: "0.5rem" }}
                  value={excerpt}
                  onChange={(event) => setExcerpt(event.target.value)}
                />
              </p>
              <p id="entry-excerpt-hint">
                A summary for lists. Empty: the first words of the text are shown.
              </p>
              <p>
                <Button type="submit">Save excerpt</Button>
              </p>
            </form>
          ) : null}
        </>
      ) : null}
      <p role="status">{note}</p>
    </section>
  );
}
