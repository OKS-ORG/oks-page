"use client";
// Categories and tags (step 305, posts-categories.html): one card with the two lists as tabs and their counts, a box to
// find one, a line for each with its address and how many posts it holds, a window to add one and one to change or
// delete it.
import { Modal, ScreenHead } from "@oks-page/admin";
import type { TaxonomyView, TermView } from "@oks-page/core";
import { Alert, Button, Chip, EmptyState, SelectField, TextField } from "oks-ui";
import { useMemo, useState, type FormEvent } from "react";
import { request } from "./admin-request";
import { adminReload } from "./admin-navigation";

const DEFAULT_SLUG = "uncategorised";

/** How many lines one page of the list holds. */
const PER_PAGE = 20;

function TermIcon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="oks-t-svg" focusable="false" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
const FOLDER = "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z";
const CHILD = "M6 4v8a3 3 0 0 0 3 3h9M15 11l4 4-4 4";
const TAG = "M3 12V4h8l10 10-8 8zM7.5 7.5h.01";
const PENCIL = "M4 20h4L19 9l-4-4L4 16zM14 6l4 4";
const PLUS = "M12 5v14M5 12h14";
const FIND = "M11 5a6 6 0 1 0 0 12a6 6 0 0 0 0-12M16 16l4 4";

/** The terms in tree order (a child right after its parent), each with how deep it sits. */
function inTreeOrder(terms: TermView[]): { term: TermView; depth: number }[] {
  const byParent = new Map<string | null, TermView[]>();
  for (const t of terms) {
    const parent = t.parentId && terms.some((p) => p.id === t.parentId) ? t.parentId : null;
    byParent.set(parent, [...(byParent.get(parent) ?? []), t]);
  }
  const out: { term: TermView; depth: number }[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const t of byParent.get(parent) ?? []) {
      out.push({ term: t, depth });
      walk(t.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

/** The ids of a term and everything under it: none of these can become its parent. */
function branchOf(terms: TermView[], id: string): Set<string> {
  const ids = new Set([id]);
  for (let grew = true; grew;) {
    grew = false;
    for (const t of terms)
      if (t.parentId && ids.has(t.parentId) && !ids.has(t.id)) {
        ids.add(t.id);
        grew = true;
      }
  }
  return ids;
}

function ParentSelect({
  id,
  terms,
  value,
  onChange,
  exclude,
  disabled,
}: {
  id: string;
  terms: TermView[];
  value: string;
  onChange: (value: string) => void;
  exclude?: Set<string>;
  disabled?: boolean;
}) {
  return (
    <SelectField
      native
      placeholderOption={null}
      id={id}
      label="Parent category"
      value={value}
      disabled={disabled === true}
      onChange={(next) => onChange(String(next))}
      options={[
        { value: "", label: "None (top level)" },
        ...inTreeOrder(terms)
          .filter(({ term }) => !exclude?.has(term.id))
          .map(({ term, depth }) => ({
            value: term.id,
            label: `${"\u2013 ".repeat(depth)}${term.name}`,
          })),
      ]}
    />
  );
}

export function TaxonomyScreen({
  taxonomy,
  counts,
}: {
  taxonomy: TaxonomyView;
  /** How many categories and tags there are, for the tabs. */
  counts: { category: number; tag: number };
}) {
  const { key, hierarchical, terms } = taxonomy;
  const single = key === "category" ? "category" : "tag";
  const [name, setName] = useState("");
  const [parent, setParent] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<TermView | null>(null);
  const [editName, setEditName] = useState("");
  const [editSlug, setEditSlug] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editParent, setEditParent] = useState("");
  const [deleting, setDeleting] = useState<TermView | null>(null);
  const [dialogProblem, setDialogProblem] = useState<string | null>(null);
  const [find, setFind] = useState("");
  const [page, setPage] = useState(1);

  const ordered = useMemo(
    () => (hierarchical ? inTreeOrder(terms) : terms.map((term) => ({ term, depth: 0 }))),
    [terms, hierarchical],
  );
  const words = find.trim().toLowerCase();
  const shown = words
    ? ordered.filter(({ term }) => term.name.toLowerCase().includes(words))
    : ordered;
  const pages = Math.max(1, Math.ceil(shown.length / PER_PAGE));
  const current = Math.min(page, pages);
  const onPage = shown.slice((current - 1) * PER_PAGE, current * PER_PAGE);
  const nameOf = (id: string | null) => terms.find((t) => t.id === id)?.name ?? "";

  const reload = () => adminReload();

  async function send(
    url: string,
    method: "POST" | "PATCH" | "DELETE",
    json: unknown,
    fallback: string,
  ): Promise<string | null> {
    const answer = await request(url, { method, json, fallback });
    return answer.ok ? null : answer.message;
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    setBusy(true);
    const error = await send(
      `/api/admin/taxonomies/${key}`,
      "POST",
      { name, ...(hierarchical && parent ? { parentId: parent } : {}) },
      "It could not be added. Try again.",
    );
    if (!error) return reload();
    setProblem(error);
    setBusy(false);
  }

  function openEdit(term: TermView) {
    setDialogProblem(null);
    setEditName(term.name);
    setEditSlug(term.slug);
    setEditDescription(term.description);
    setEditParent(term.parentId ?? "");
    setEditing(term);
  }

  async function saveEdit() {
    if (!editing) return;
    setDialogProblem(null);
    const error = await send(
      `/api/admin/terms/${editing.id}`,
      "PATCH",
      {
        name: editName,
        slug: editSlug,
        description: editDescription,
        ...(hierarchical ? { parentId: editParent || null } : {}),
      },
      "It could not be saved. Try again.",
    );
    if (!error) return reload();
    setDialogProblem(error);
  }

  async function remove() {
    if (!deleting) return;
    setDialogProblem(null);
    const error = await send(
      `/api/admin/terms/${deleting.id}`,
      "DELETE",
      undefined,
      "It could not be deleted. Try again.",
    );
    if (!error) return reload();
    setDialogProblem(error);
  }

  const isDefault = (term: TermView) => key === "category" && term.slug === DEFAULT_SLUG;
  /** The second line: where it sits, or its address on the site. */
  const lineOf = (term: TermView, depth: number) =>
    depth > 0 && term.parentId
      ? `Under ${nameOf(term.parentId)}`
      : isDefault(term)
        ? "Posts with no category"
        : key === "category"
          ? `/category/${term.slug}`
          : term.description || `#${term.slug}`;

  return (
    <>
      <ScreenHead
        title="Categories and tags"
        subtitle="Categories group your posts by subject. Tags are words that mark what a post is about."
        actions={
          <Button
            color="primary"
            startContent={<TermIcon d={PLUS} />}
            onPress={() => {
              setProblem(null);
              setAdding(true);
            }}
          >
            {`New ${single}`}
          </Button>
        }
      />
      <section className="oks-terms" aria-label={taxonomy.label}>
        <nav aria-label="Posts grouping" className="oks-terms-tabs">
          {(
            [
              ["category", "/admin/categories", "Categories"],
              ["tag", "/admin/tags", "Tags"],
            ] as const
          ).map(([k, href, label]) => (
            <a key={k} href={href} {...(key === k ? { "aria-current": "page" as const } : {})}>
              {label}
              <Chip size="sm" variant="soft" color={key === k ? "primary" : "default"}>
                {counts[k]}
              </Chip>
            </a>
          ))}
        </nav>
        <div className="oks-terms-body">
          <TextField
            type="search"
            className="oks-terms-find"
            aria-label={`Find a ${single}`}
            placeholder={`Find a ${single}`}
            startIcon={<TermIcon d={FIND} />}
            value={find}
            onChange={(value) => {
              setFind(value);
              setPage(1);
            }}
          />
          {ordered.length === 0 ? (
            <EmptyState
              title={`No ${taxonomy.label.toLowerCase()} yet.`}
              description="Make the first one with the button above."
            />
          ) : (
            <div className="oks-terms-box">
              <ul className="oks-terms-list" aria-label={taxonomy.label}>
                {onPage.map(({ term, depth }) => (
                  <li key={term.id} data-depth={depth}>
                    <span className="oks-terms-mark" aria-hidden="true">
                      <TermIcon d={depth > 0 ? CHILD : key === "category" ? FOLDER : TAG} />
                    </span>
                    <span className="oks-terms-words">
                      <b>{term.name}</b>
                      <span>{lineOf(term, depth)}</span>
                    </span>
                    <Chip size="sm" variant="soft" className="oks-terms-count">
                      {`${term.count} ${term.count === 1 ? "post" : "posts"}`}
                    </Chip>
                    <Button
                      size="sm"
                      variant="bordered"
                      isIconOnly
                      aria-label={`Edit ${term.name}`}
                      onPress={() => openEdit(term)}
                    >
                      <TermIcon d={PENCIL} />
                    </Button>
                  </li>
                ))}
              </ul>
              {/* Always there (empty and hidden while something matches): a status that appears with its words is often not read. */}
              <p role="status" className={shown.length === 0 ? "oks-terms-none" : "oks-sr-only"}>
                {shown.length === 0 ? `No ${taxonomy.label.toLowerCase()} match that.` : ""}
              </p>
              <div className="oks-list-foot" data-phone="true">
                <Button
                  size="sm"
                  variant="ghost"
                  isDisabled={current <= 1}
                  onPress={() => setPage(current - 1)}
                >
                  ‹ Previous
                </Button>
                <p className="oks-list-count">{`Page ${current} of ${pages}`}</p>
                <Button
                  size="sm"
                  variant="ghost"
                  isDisabled={current >= pages}
                  onPress={() => setPage(current + 1)}
                >
                  Next ›
                </Button>
              </div>
            </div>
          )}
        </div>
      </section>
      <Modal
        isOpen={adding}
        onClose={() => setAdding(false)}
        title={`New ${single}`}
        actions={
          <>
            <Button variant="bordered" onPress={() => setAdding(false)}>
              Cancel
            </Button>
            <Button type="submit" form="oks-new-term" color="primary" isDisabled={busy}>
              Add new {single}
            </Button>
          </>
        }
      >
        <form
          id="oks-new-term"
          onSubmit={(event) => void add(event)}
          aria-label={`Add a ${single}`}
        >
          {problem ? <Alert color="danger" title="Not added" description={problem} /> : null}
          <TextField
            name="name"
            label={`Name of the new ${single}`}
            required
            value={name}
            onChange={setName}
          />
          {hierarchical ? (
            <ParentSelect id="new-parent" terms={terms} value={parent} onChange={setParent} />
          ) : null}
        </form>
      </Modal>
      <Modal
        isOpen={editing !== null}
        onClose={() => setEditing(null)}
        title={`Change ${single}`}
        actions={
          <>
            {editing && !isDefault(editing) ? (
              <Button
                variant="bordered"
                color="danger"
                className="oks-terms-delete"
                onPress={() => {
                  setDialogProblem(null);
                  setDeleting(editing);
                  setEditing(null);
                }}
              >
                Delete
              </Button>
            ) : null}
            <Button variant="bordered" onPress={() => setEditing(null)}>
              Cancel
            </Button>
            <Button color="primary" onPress={() => void saveEdit()}>
              Save
            </Button>
          </>
        }
      >
        {dialogProblem ? (
          <Alert color="danger" title="Not saved" description={dialogProblem} />
        ) : null}
        <TextField name="edit-name" label="Name" value={editName} onChange={setEditName} />
        <TextField
          name="edit-slug"
          label="Address"
          value={editSlug}
          onChange={setEditSlug}
          disabled={editing !== null && isDefault(editing)}
        />
        <TextField
          name="edit-description"
          label="Description"
          value={editDescription}
          onChange={setEditDescription}
        />
        {hierarchical && editing ? (
          <ParentSelect
            id="edit-parent"
            terms={terms}
            value={editParent}
            onChange={setEditParent}
            exclude={branchOf(terms, editing.id)}
            disabled={isDefault(editing)}
          />
        ) : null}
      </Modal>
      <Modal
        isOpen={deleting !== null}
        onClose={() => setDeleting(null)}
        role="alertdialog"
        title={`Delete this ${single}?`}
        actions={
          <>
            <Button variant="bordered" onPress={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button color="danger" onPress={() => void remove()}>
              Delete
            </Button>
          </>
        }
      >
        {dialogProblem ? (
          <Alert color="danger" title="Not deleted" description={dialogProblem} />
        ) : null}
        <p>
          {deleting?.name} will be removed.{" "}
          {key === "category"
            ? "Posts that have only this category move to Uncategorised. Categories under it move up one level."
            : "It is taken off the posts that use it. The posts stay."}
        </p>
      </Modal>
    </>
  );
}
