"use client";
// The edit screen: title, address, status and the editor. Saving sends everything and learns the new revision.
import { Modal } from "@oks-page/admin";
import type { FieldDef, InsertableSection } from "@oks-page/core";
import dynamic from "next/dynamic";
import { utcToZonedLocal, zonedLocalToUtc } from "@oks-page/core/timezone";
import { Alert, Button, Tab, Tabs, TextField } from "oks-ui";
import { useEffect, useRef, useState, type ComponentProps } from "react";
import type { Block } from "oks-ui";
import {
  AutosaveStatus,
  EditingNotice,
  UnsavedCopyBanner,
  useAutosave,
  useEditingNotice,
  useUnsavedCopy,
} from "./entry-editing";
import { allIds, copyWithNewIds, newBlockId, type LayoutBlock } from "./layout-tree";
import { EntryAccessibility } from "./entry-accessibility";
import { adminMove, adminReload, useLeaveGuard } from "./admin-navigation";
import { request } from "./admin-request";
import { EntryRevisions } from "./entry-revisions";
import { EntryPreview } from "./entry-preview";
import { useEntryExtras } from "./entry-extras";
import { EntryFields } from "./entry-fields";
import {
  CategoriesSection,
  ExcerptSection,
  FeaturedImageSection,
  SearchEnginesSection,
  TagsSection,
  TemplateSection,
} from "./entry-panel-sections";
import { ClosedSection } from "./panel-section";
import { EntryStatusPanel } from "./entry-status-panel";
import { alignBlock, BlockSettings } from "./entry-block-settings";
import { EditorBar, type PaperSize } from "./editor-bar";

// A page or post uses one of the two editors: only that one's script is loaded (audit Q7). The writing editor brings
// oks-ui's text editor (about 150 KB); the layout editor brings the block styles and checks. Both are still drawn on the
// server, so the screen shows at once.
const LayoutEditor = dynamic(() =>
  import("@oks-page/admin/layout-editor").then((m) => m.LayoutEditor),
);
const EntryEditor = dynamic(() =>
  import("@oks-page/admin/entry-editor").then((m) => m.EntryEditor),
);
import {
  asStatus,
  editorButtons,
  type EditorAction,
  type EntryStatus,
  type Visibility,
} from "./editor-words";
import { uploadForEditor } from "./media-client";
import { MediaPicker } from "./media-picker";
import { useInBrowser } from "./time-format";

export interface EntryEditScreenProps {
  id: string;
  title: string;
  slugPart: string;
  prefix: string;
  status: string;
  /** When a scheduled entry goes live (ISO time), or null. */
  scheduledAt: string | null;
  revision: number;
  /** When it was last saved (ISO time). */
  updatedAt: string;
  /** The name of the list this entry belongs to ("Pages"). */
  listLabel: string;
  /** Whether the accessibility check is offered while writing (Settings > Writing). */
  checkAccessibility: boolean;
  /** The site's host ("mysite.com"), shown before the address. */
  siteHost: string;
  /** The name of the person looking. */
  me: string;
  blocks: Block[];
  /** The saved sections that page content can hold. */
  savedSections?: InsertableSection[];
  canPublish: boolean;
  /** The page is live and this person may change it but not publish or unpublish: it stays live, and saving is final. */
  liveEdit?: boolean;
  canTrash: boolean;
  /** Which editor this entry opens in (spec 06, section 13). */
  editor?: "writing" | "layout";
  /** Whether this person may lock parts of a page (a designer). */
  canLock?: boolean;
  /** The screen sizes that are on for the site (Settings > Screen sizes). */
  screens?: string[];
  /** The blocks that plugins add (spec 04, section 8), for the layout editor's list. */
  pluginBlocks?: ComponentProps<typeof LayoutEditor>["pluginBlocks"];
  /** Posts have categories and tags; pages do not. */
  showTerms?: boolean;
  /** Where the list this entry belongs to is ("/admin/pages"). */
  listHref: string;
  /** The custom fields of this entry's type, and the values saved in them (a custom content type). */
  fieldDefs?: FieldDef[];
  fieldValues?: Record<string, unknown>;
  /** The site's time zone, or null when it is automatic (each person's own browser). */
  timeZone?: string | null;
}

interface SaveReply {
  revision?: number;
  status?: string;
  repairs?: string[];
  slug?: string;
  error?: {
    message: string;
    code?: string;
    problems?: { rule: string; message: string }[];
    canPublishAnyway?: boolean;
  };
}

/**
 * An ISO time as the value of a datetime-local box, and back. The box is in the site's time zone; a site that has not
 * chosen one ("automatic") uses this browser's own zone.
 */
const zoneOf = (timeZone: string | null): string =>
  timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
function toLocalInput(iso: string | null, timeZone: string | null): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? "" : utcToZonedLocal(ms, zoneOf(timeZone));
}
function fromLocalInput(value: string, timeZone: string | null): string | null {
  const ms = zonedLocalToUtc(value, zoneOf(timeZone));
  return ms === null ? null : new Date(ms).toISOString();
}

/** "Saved section": choose one, then place a copy (changed here only) or a link (the same everywhere). */
function InsertSection({
  sections,
  insertBlocks,
}: {
  sections: InsertableSection[];
  insertBlocks: (blocks: Block[]) => void;
}) {
  const [id, setId] = useState("");
  if (sections.length === 0) return null;
  const chosen = sections.find((s) => s.id === id);
  const copy = () => {
    if (!chosen) return;
    const taken = allIds(chosen.blocks as unknown as LayoutBlock[]);
    insertBlocks(
      (chosen.blocks as unknown as LayoutBlock[]).map(
        (b) => copyWithNewIds(b, taken) as unknown as Block,
      ),
    );
  };
  const link = () => {
    if (!chosen) return;
    insertBlocks([
      {
        id: newBlockId(),
        type: "linked-section",
        props: { id: chosen.id },
        content: null,
        children: [],
      },
    ] as unknown as Block[]);
  };
  return (
    <span role="group" aria-label="Insert a saved section">
      <label>
        Saved section{" "}
        <select value={id} onChange={(event) => setId(event.target.value)}>
          <option value="">Choose one…</option>
          {sections.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>{" "}
      <Button isDisabled={!chosen} onPress={copy}>
        Insert as a copy
      </Button>{" "}
      <Button isDisabled={!chosen} onPress={link}>
        Insert linked
      </Button>
      <small>
        {" "}
        Copy: change it here only. Linked: the same everywhere; to change it, go to Design.
      </small>
    </span>
  );
}

/**
 * The library's window for a picture. A picture that has no description yet first asks for one,
 * so the publish check has nothing to stop later.
 */
function LibraryPicture({
  isOpen,
  onClose,
  insertImage,
}: {
  isOpen: boolean;
  onClose: () => void;
  insertImage: (src: string, alt: string) => void;
}) {
  const [needs, setNeeds] = useState<{ url: string } | null>(null);
  const [words, setWords] = useState("");
  const finish = (alt: string) => {
    if (needs) insertImage(needs.url, alt.trim());
    setNeeds(null);
    setWords("");
  };
  return (
    <>
      <MediaPicker
        isOpen={isOpen}
        onClose={onClose}
        onPick={(item) => {
          onClose();
          if (item.alt.trim()) insertImage(item.url, item.alt);
          else setNeeds({ url: item.url });
        }}
      />
      <Modal isOpen={needs !== null} onClose={() => finish("")} title="Describe this picture">
        <p>
          A short description lets people who cannot see the picture know what it shows. You can
          also leave it empty and add it later; the page cannot go live with a picture that has
          none, unless an administrator allows it.
        </p>
        <TextField label="Describe the picture" value={words} onChange={setWords} />
        <p>
          <Button color="primary" isDisabled={!words.trim()} onPress={() => finish(words)}>
            Insert picture
          </Button>{" "}
          <Button onPress={() => finish("")}>Insert without a description</Button>
        </p>
      </Modal>
    </>
  );
}

/** The blocks with one picture marked as decoration (found at any depth). */
function markDecorative(blocks: { id: string }[], blockId: string): unknown[] {
  return blocks.map((b) => {
    const block = b as { id: string; props?: Record<string, unknown>; children?: { id: string }[] };
    const children = block.children ? markDecorative(block.children, blockId) : block.children;
    return block.id === blockId
      ? { ...block, props: { ...block.props, decorative: true }, children }
      : { ...block, children };
  });
}

type LayoutBlocks = ComponentProps<typeof LayoutEditor>["initialBlocks"];

/**
 * The switch between the two editors. It saves what is on the screen first, then asks the server; going to the writing
 * editor lists in plain words what would be lost and waits for a yes.
 */
function EditorSwitch({
  id,
  to,
  save,
}: {
  id: string;
  to: "writing" | "layout";
  save: () => Promise<unknown>;
}) {
  const [lost, setLost] = useState<string[] | null>(null);
  const [problem, setProblem] = useState("");
  async function go(anyway: boolean) {
    setProblem("");
    try {
      await save();
    } catch {
      return; // the screen shows why it did not save
    }
    const answer = await request<{ error?: { code?: string; lost?: string[] } }>(
      `/api/admin/entries/${id}/editor`,
      {
        method: "PUT",
        json: { editor: to, ...(anyway ? { anyway: true } : {}) },
        fallback: "It could not be switched.",
      },
    );
    if (answer.ok) return adminReload();
    const error = answer.body?.error;
    if (error?.code === "would_lose" && error.lost) return setLost(error.lost);
    setProblem(answer.message);
  }
  return (
    <>
      <Button onPress={() => void go(false)}>
        {to === "layout" ? "Switch to the layout editor" : "Switch to the writing editor"}
      </Button>
      {problem ? <span role="alert"> {problem}</span> : null}
      <Modal
        isOpen={lost !== null}
        onClose={() => setLost(null)}
        role="alertdialog"
        title="Switch to the writing editor?"
        actions={
          <>
            <Button onPress={() => setLost(null)}>Keep the layout</Button>
            <Button color="danger" onPress={() => void go(true)}>
              Switch anyway
            </Button>
          </>
        }
      >
        <p>The writing editor has no layout. If you switch:</p>
        <ul>
          {(lost ?? []).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <p>A copy of the page as it is now is kept in its revisions, so you can bring it back.</p>
      </Modal>
    </>
  );
}

export function EntryEditScreen(props: EntryEditScreenProps) {
  const [title, setTitle] = useState(props.title);
  const [slugPart, setSlugPart] = useState(props.slugPart);
  // The status as it is saved, and the one the next save asks for.
  const [saved, setSaved] = useState<EntryStatus>(() => asStatus(props.status));
  const target = useRef<EntryStatus>(saved);
  const [visibility, setVisibility] = useState<Visibility>(
    props.status === "private" ? "private" : "public",
  );
  const [savedAt, setSavedAt] = useState(() => Date.parse(props.updatedAt));
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState<EditorAction | null>(null);
  // The save of the editor on the screen (it shows its own words about how it went).
  const saveNow = useRef<(() => Promise<void>) | null>(null);
  // What the person typed; until then the box shows the saved time. Without a zone of the site that time is only known in
  // the browser.
  const [typedAt, setScheduledAt] = useState<string | null>(null);
  const inBrowser = useInBrowser();
  const scheduledAt =
    typedAt ??
    (props.timeZone || inBrowser ? toLocalInput(props.scheduledAt, props.timeZone ?? null) : "");
  const defs = props.fieldDefs ?? [];
  const [values, setValues] = useState<Record<string, unknown>>(props.fieldValues ?? {});
  const extras = useEntryExtras(props.id, props.showTerms === true);
  const [paperSize, setPaperSize] = useState<PaperSize>("desktop");
  const revision = useRef(props.revision);
  const [revisionNo, setRevisionNo] = useState(props.revision);
  const [trashing, setTrashing] = useState(false);
  // The panel's tab, and the block the writer is in (the "Selected block" tab).
  const [sideTab, setSideTab] = useState("entry");
  const [chosen, setChosen] = useState<Block | null>(null);
  // The first tab is named after what is edited: "Post", "Page", or the singular of a content type's list.
  const kindName = props.listLabel.replace(/ies$/, "y").replace(/s$/, "");
  // Autosave: a counter that goes up with every change, and the latest content to send.
  const [changes, setChanges] = useState(0);
  const blocksNow = useRef(props.blocks);
  // The editor's way to replace its content, kept for the buttons outside it (the accessibility check).
  const replaceBlocksNow = useRef<((blocks: Block[]) => void) | null>(null);
  const typed = useRef({ title, slugPart });
  typed.current = { title, slugPart };
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    setChanges((n) => n + 1);
  }, [title, slugPart]);
  const keptAt = useAutosave(
    props.id,
    () => ({ ...typed.current, blocks: blocksNow.current, revision: revision.current }),
    changes,
  );
  const [unsaved, forgetUnsaved] = useUnsavedCopy(props.id);
  // Leaving with changes in the panel that were never saved asks first (the text itself is kept as a copy).
  const leavingForGood = useRef(false);
  useLeaveGuard(extras.dirty, leavingForGood);
  const otherEditor = useEditingNotice(props.id);

  async function moveToTrash() {
    setProblem(null);
    leavingForGood.current = true;
    const answer = await request(`/api/admin/entries/${props.id}`, {
      method: "DELETE",
      fallback: "It could not be moved to the trash.",
    });
    if (answer.ok) {
      adminMove(props.listHref);
      return;
    }
    setProblem(answer.message);
    setTrashing(false);
  }
  const [problem, setProblem] = useState<string | null>(null);
  // What is missing before the page may go live (the publish check), and whether this person may go on anyway.
  const [check, setCheck] = useState<{
    problems: { rule: string; message: string }[];
    canPublishAnyway: boolean;
  } | null>(null);
  const [note, setNote] = useState("");

  async function send(blocks: Block[], publishAnyway: boolean) {
    setProblem(null);
    const status = target.current;
    const answer = await request<SaveReply>(`/api/admin/entries/${props.id}`, {
      method: "PUT",
      json: {
        title,
        slugPart,
        status,
        scheduledAt:
          status === "scheduled" ? fromLocalInput(scheduledAt, props.timeZone ?? null) : null,
        blocks,
        revision: revision.current,
        ...(defs.length > 0 ? { fields: values } : {}),
        ...(publishAnyway ? { publishAnyway: true } : {}),
      },
      fallback: "Saving did not work.",
    });
    const body: SaveReply = answer.body ?? {};
    if (!answer.ok) {
      if (body.error?.code === "publish_check" && body.error.problems) {
        setCheck({
          problems: body.error.problems,
          canPublishAnyway: body.error.canPublishAnyway === true,
        });
        throw new Error("it needs a few things before it goes live; see the list above");
      }
      setProblem(answer.message);
      throw new Error(answer.message);
    }
    setCheck(null);
    revision.current = body.revision ?? revision.current;
    setRevisionNo(revision.current);
    const now = asStatus(body.status ?? status);
    target.current = now;
    setSaved(now);
    setVisibility(now === "private" ? "private" : "public");
    if (now !== "scheduled") setScheduledAt("");
    setSavedAt(Date.now());
    // Then the panel: what changed there is saved with the same press.
    const failed = await extras.save();
    if (failed.length > 0) {
      const message = `The text was saved, but not ${failed.join(" ")}`;
      setProblem(message);
      throw new Error(message);
    }
    return { repairs: body.repairs ?? [] };
  }

  const buttons = editorButtons({
    saved,
    canPublish: props.canPublish,
    liveEdit: props.liveEdit === true,
    visibility,
    scheduled: scheduledAt !== "",
  });
  async function act(action: EditorAction) {
    setLeaving(null);
    target.current = action.target;
    setSaving(true);
    try {
      await saveNow.current?.();
    } finally {
      setSaving(false);
    }
  }
  /** Saves the page as it stands, without changing its status (before switching editors). */
  const saveAsIs = () => {
    target.current = saved;
    return send(blocksNow.current, false);
  };

  // The settings of the page beside the writing, in the board's order; in the layout editor they sit under the settings
  // of the block.
  const panel = (
    <>
      <EntryStatusPanel
        saved={saved}
        canPublish={props.canPublish}
        liveEdit={props.liveEdit === true}
        visibility={visibility}
        onVisibility={setVisibility}
        publishAt={scheduledAt}
        onPublishAt={setScheduledAt}
        timeZone={props.timeZone ?? null}
      />
      {props.showTerms ? <FeaturedImageSection extras={extras} closed={false} /> : null}
      <section className="oks-side-card">
        <h2>Web address</h2>
        <TextField
          className="oks-side-unlabelled oks-side-address"
          name="slug"
          label="Web address"
          // The start slot holds the type's part of the address, as the board draws it (/blog/).
          startIcon={<span>{`/${props.prefix}`}</span>}
          required
          value={slugPart}
          onChange={setSlugPart}
        />
      </section>
      {props.showTerms ? (
        <>
          <CategoriesSection extras={extras} />
          <TagsSection extras={extras} />
        </>
      ) : (
        <>
          <TemplateSection extras={extras} closed={false} />
          <FeaturedImageSection extras={extras} closed={false} />
        </>
      )}
      {props.prefix !== "" ? <ExcerptSection extras={extras} /> : null}
      <SearchEnginesSection extras={extras} />
      <EntryRevisions
        id={props.id}
        revision={revisionNo}
        timeZone={props.timeZone ?? null}
        me={props.me}
      />
      {/* What the boards do not draw follows, closed (the founder's choice). */}
      {props.showTerms ? <TemplateSection extras={extras} closed /> : null}
      <EntryFields defs={defs} values={values} onChange={setValues} />
      {props.checkAccessibility ? (
        <EntryAccessibility
          blocks={blocksNow.current}
          onMarkDecorative={(blockId) =>
            replaceBlocksNow.current?.(
              markDecorative(blocksNow.current as { id: string }[], blockId) as Block[],
            )
          }
        />
      ) : null}
      <EntryPreview id={props.id} />
      <ClosedSection title="Editor">
        <p>
          {props.editor === "layout"
            ? "Designed in the layout editor."
            : "Simple page: written in the writing editor."}
        </p>
        <EditorSwitch
          id={props.id}
          to={props.editor === "layout" ? "writing" : "layout"}
          save={saveAsIs}
        />
      </ClosedSection>
      <div className="oks-side-foot">
        <AutosaveStatus savedAt={keptAt} timeZone={props.timeZone ?? null} />
        {props.canTrash ? (
          <Button variant="link" color="danger" onPress={() => setTrashing(true)}>
            Move to trash
          </Button>
        ) : null}
      </div>
    </>
  );
  // The writing editor's panel has two tabs, as the board draws them: the page or post, and the block being written.
  const side =
    props.editor === "layout" ? (
      <aside className="oks-edit-side" aria-label="Settings for this page">
        {panel}
      </aside>
    ) : (
      <aside className="oks-edit-side" aria-label="Settings for this page">
        <Tabs
          aria-label="Settings"
          className="oks-side-tabs"
          variant="underlined"
          color="primary"
          keyboardActivation="manual"
          shouldSelectOnPressUp
          selectedKey={sideTab}
          onSelectionChange={(key) => setSideTab(String(key))}
        >
          <Tab key="entry" title={kindName}>
            {sideTab === "entry" ? <div className="oks-side-panel">{panel}</div> : null}
          </Tab>
          <Tab key="block" title="Selected block">
            {sideTab === "block" ? (
              <div className="oks-side-panel">
                <BlockSettings
                  block={chosen}
                  onAlign={(id, align) => {
                    const next = alignBlock(blocksNow.current, id, align);
                    replaceBlocksNow.current?.(next);
                    blocksNow.current = next;
                    setChanges((n) => n + 1);
                    setChosen((block) =>
                      block && block.id === id
                        ? { ...block, props: { ...block.props, align } }
                        : block,
                    );
                  }}
                />
              </div>
            ) : null}
          </Tab>
        </Tabs>
      </aside>
    );

  const titleField = (
    <TextField
      className="oks-title-field"
      name="title"
      label="Title"
      required
      value={title}
      onChange={setTitle}
    />
  );

  return (
    <div className="oks-editor">
      <EditorBar
        back={{ href: props.listHref, label: props.listLabel }}
        previewHref={`/preview/${props.id}`}
        title={title}
        status={saved}
        savedAt={savedAt}
        timeZone={props.timeZone ?? undefined}
        buttons={buttons}
        saving={saving}
        {...(props.editor === "layout" ? {} : { size: paperSize, onSize: setPaperSize })}
        onAction={(action) => (action.confirm ? setLeaving(action) : void act(action))}
      />
      <EditingNotice name={otherEditor} />
      {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
      {check ? (
        <div role="alert" aria-label="Before this goes live">
          <strong>Before this goes live</strong>
          <ul>
            {check.problems.map((p) => (
              <li key={p.rule + p.message}>{p.message}</li>
            ))}
          </ul>
          {check.canPublishAnyway ? (
            <p>
              <Button
                color="danger"
                onPress={() =>
                  void send(blocksNow.current, true).then(
                    () => setNote("Published anyway. This was written to the log."),
                    () => undefined,
                  )
                }
              >
                Publish anyway
              </Button>{" "}
              <small>Only administrators can. It is written to the log.</small>
            </p>
          ) : (
            <p>
              <small>Fix these, or keep it as a draft. An administrator can publish anyway.</small>
            </p>
          )}
        </div>
      ) : null}
      {note ? <p role="status">{note}</p> : null}
      <div className="oks-edit" data-editor={props.editor === "layout" ? "layout" : "writing"}>
        <div className="oks-edit-main">
          <div
            className={props.editor === "layout" ? "oks-layout-wrap" : "oks-paper"}
            data-size={paperSize}
          >
            {/* In the writing editor the title sits under the floating toolbar, as the board has it. */}
            {props.editor === "layout" ? titleField : null}
            {props.editor === "layout" ? (
              <LayoutEditor
                label="Content"
                side={side}
                initialBlocks={props.blocks as unknown as LayoutBlocks}
                canLock={props.canLock === true}
                {...(props.screens ? { screens: props.screens } : {})}
                {...(props.pluginBlocks ? { pluginBlocks: props.pluginBlocks } : {})}
                onChange={(next) => {
                  blocksNow.current = next as unknown as Block[];
                  setChanges((n) => n + 1);
                }}
                registerReplace={(replace) => {
                  replaceBlocksNow.current = (blocks) => replace(blocks as unknown as LayoutBlocks);
                }}
                onSave={(blocks) => send(blocks as unknown as Block[], false)}
                registerSave={(save) => {
                  saveNow.current = save;
                }}
                toolbar={
                  <>
                    <UnsavedCopyBanner
                      copy={unsaved}
                      timeZone={props.timeZone ?? null}
                      onBringBack={(copy) => {
                        setTitle(copy.title);
                        replaceBlocksNow.current?.(copy.blocks);
                        blocksNow.current = copy.blocks;
                        forgetUnsaved();
                      }}
                      onThrowAway={() => {
                        forgetUnsaved();
                        void request(`/api/admin/entries/${props.id}/autosave`, {
                          method: "DELETE",
                        });
                      }}
                    />
                  </>
                }
              />
            ) : (
              <>
                <EntryEditor
                  label="Content"
                  initialBlocks={props.blocks}
                  onImageUpload={uploadForEditor}
                  onFileUpload={uploadForEditor}
                  onVideoUpload={uploadForEditor}
                  onBlocksChange={(next) => {
                    blocksNow.current = next;
                    setChanges((n) => n + 1);
                  }}
                  savedSections={(props.savedSections ?? []).map(({ id, name }) => ({ id, name }))}
                  picturePicker={(isOpen, close, insert) => (
                    <LibraryPicture isOpen={isOpen} onClose={close} insertImage={insert} />
                  )}
                  toolbar={({ insertBlocks, replaceBlocks }) => {
                    replaceBlocksNow.current = replaceBlocks;
                    return (
                      <>
                        <InsertSection
                          sections={props.savedSections ?? []}
                          insertBlocks={insertBlocks}
                        />
                        <UnsavedCopyBanner
                          copy={unsaved}
                          timeZone={props.timeZone ?? null}
                          onBringBack={(copy) => {
                            setTitle(copy.title);
                            replaceBlocks(copy.blocks);
                            forgetUnsaved();
                          }}
                          onThrowAway={() => {
                            forgetUnsaved();
                            void request(`/api/admin/entries/${props.id}/autosave`, {
                              method: "DELETE",
                            });
                          }}
                        />
                      </>
                    );
                  }}
                  onSave={(blocks) => send(blocks, false)}
                  registerSave={(save) => {
                    saveNow.current = save;
                  }}
                  onSelectedBlock={setChosen}
                  head={titleField}
                />
              </>
            )}
          </div>
        </div>
        {props.editor === "layout" ? null : side}
      </div>
      <Modal
        isOpen={leaving !== null}
        onClose={() => setLeaving(null)}
        role="alertdialog"
        title="Switch to a draft?"
        actions={
          <>
            <Button onPress={() => setLeaving(null)}>Cancel</Button>
            <Button color="danger" onPress={() => leaving && void act(leaving)}>
              Switch to draft
            </Button>
          </>
        }
      >
        <p>
          {saved === "published"
            ? `“${title}” leaves the site until you publish it again. Your changes are saved.`
            : saved === "scheduled"
              ? `“${title}” will not be published at the chosen time. Your changes are saved.`
              : `“${title}” is no longer shown to your team at its address. Your changes are saved.`}
        </p>
      </Modal>
      <Modal
        isOpen={trashing}
        onClose={() => setTrashing(false)}
        role="alertdialog"
        title="Move to the trash?"
        actions={
          <>
            <Button onPress={() => setTrashing(false)}>Cancel</Button>
            <Button color="danger" onPress={() => void moveToTrash()}>
              Move to trash
            </Button>
          </>
        }
      >
        <p>
          “{title}” leaves the site at once. It stays in the trash for 30 days, and you can restore
          it from there.
        </p>
      </Modal>
    </div>
  );
}
