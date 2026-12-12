"use client";
// The sections of the editors' right panel, as their boards draw them: categories, tags, excerpt, featured image,
// search engines and template. None has a save button: the top bar saves them (see entry-extras).
import { EditorIcon } from "./editor-icons";
import {
  Alert,
  Button,
  Checkbox,
  Chip,
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownTrigger,
  SelectField,
  TextAreaField,
  TextField,
} from "oks-ui";
import { useEffect, useState } from "react";
import { inTreeOrder, tagsToSave, type EntryExtras } from "./entry-extras";
import { loadFile } from "./media-client";
import { MediaPicker } from "./media-picker";
import { ClosedSection, PanelSection } from "./panel-section";

const EXCERPT_MAX = 300;
const DESCRIPTION_MAX = 300;

const Waiting = ({ problem, what }: { problem: string | undefined; what: string }) =>
  problem ? (
    <Alert color="danger" title={`The ${what} could not be loaded`} description={problem} />
  ) : (
    <p role="status">Loading…</p>
  );

/** The post board's "Categories and tags": the chosen categories and tags as chips, each with a way to add one. */
export function CategoriesAndTagsSection({ extras }: { extras: EntryExtras }) {
  const { terms, categories, setTerms, problems } = extras;
  const [host] = useState<Element | null>(() =>
    typeof document === "undefined" ? null : document.querySelector(".oks-admin"),
  );
  const add = () => terms && setTerms({ tags: tagsToSave(terms), draft: "" });
  const ordered = inTreeOrder(categories);
  const chosen = terms
    ? ordered.filter(({ category }) => terms.categoryIds.includes(category.id))
    : [];
  return (
    <PanelSection
      title="Categories and tags"
      action={
        <a className="oks-side-link" href="/admin/categories">
          Manage
        </a>
      }
    >
      {terms ? (
        <>
          <div className="oks-side-chips">
            {chosen.length > 0 ? (
              <ul className="oks-side-tags" aria-label="Chosen categories">
                {chosen.map(({ category }) => (
                  <li key={category.id}>
                    <Chip
                      size="sm"
                      variant="soft"
                      color="primary"
                      onClose={() =>
                        setTerms({
                          categoryIds: terms.categoryIds.filter((c) => c !== category.id),
                        })
                      }
                      labels={{ close: `Remove the category ${category.name}` }}
                    >
                      {category.name}
                    </Chip>
                  </li>
                ))}
              </ul>
            ) : null}
            <Dropdown placement="bottom-start" {...(host ? { portalContainer: host } : {})}>
              <DropdownTrigger>
                <Button
                  size="sm"
                  variant="bordered"
                  className="oks-side-chip-add"
                  aria-label="Choose categories"
                  startContent={<EditorIcon name="plus" />}
                >
                  Category
                </Button>
              </DropdownTrigger>
              <DropdownMenu
                aria-label="Categories"
                selectionMode="multiple"
                closeOnSelect={false}
                selectedKeys={terms.categoryIds}
                onSelectionChange={(keys) =>
                  setTerms({
                    categoryIds:
                      keys === "all"
                        ? ordered.map(({ category }) => category.id)
                        : ordered.map(({ category }) => category.id).filter((id) => keys.has(id)),
                  })
                }
              >
                {ordered.map(({ category, depth }) => (
                  <DropdownItem key={category.id} textValue={category.name}>
                    <span className="oks-side-cat" data-depth={Math.min(depth, 3)}>
                      {category.name}
                    </span>
                  </DropdownItem>
                ))}
              </DropdownMenu>
            </Dropdown>
          </div>
          <h3 className="oks-side-label">Tags</h3>
          {/* The tags and the box to add one are drawn as one row of chips, as the board does. */}
          <div className="oks-side-chips oks-side-tagbox">
            {terms.tags.length > 0 ? (
              <ul className="oks-side-tags" aria-label="Chosen tags">
                {terms.tags.map((tag) => (
                  <li key={tag}>
                    <Chip
                      size="sm"
                      variant="soft"
                      color="primary"
                      onClose={() => setTerms({ tags: terms.tags.filter((t) => t !== tag) })}
                      labels={{ close: `Remove the tag ${tag}` }}
                    >
                      {tag}
                    </Chip>
                  </li>
                ))}
              </ul>
            ) : null}
            <TextField
              className="oks-side-unlabelled oks-side-chip-field"
              name="tags"
              label="Add a tag"
              placeholder="+ Tag"
              value={terms.draft}
              onChange={(draft) =>
                // A comma ends a tag.
                draft.endsWith(",")
                  ? setTerms({ tags: tagsToSave({ ...terms, draft }), draft: "" })
                  : setTerms({ draft })
              }
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                add();
              }}
            />
          </div>
        </>
      ) : (
        <Waiting problem={problems.terms} what="categories and tags" />
      )}
    </PanelSection>
  );
}

/** The first chosen category, small over the title, as the post board draws it. */
export function CategoryKicker({ extras }: { extras: EntryExtras }) {
  const { terms, categories } = extras;
  if (!terms) return null;
  const first = inTreeOrder(categories).find(({ category }) =>
    terms.categoryIds.includes(category.id),
  );
  return first ? <p className="oks-paper-kicker">{first.category.name}</p> : null;
}

/** The short summary on the paper, under the title, in the larger grey type of the post board. */
export function SummaryOnPaper({ extras }: { extras: EntryExtras }) {
  const { card, setCard } = extras;
  if (!card) return null;
  return (
    <TextAreaField
      className="oks-lede"
      name="excerpt"
      label="Short summary"
      placeholder="Add a short summary. It shows in lists and search results."
      rows={2}
      maxLength={EXCERPT_MAX}
      value={card.excerpt}
      onChange={(excerpt) => setCard({ excerpt })}
    />
  );
}

export function ExcerptSection({ extras }: { extras: EntryExtras }) {
  const { card, setCard, problems } = extras;
  return (
    <PanelSection title="Short summary">
      {card ? (
        <TextAreaField
          className="oks-side-unlabelled"
          name="excerpt"
          label="Short summary"
          placeholder="Shown in lists and search results"
          rows={4}
          maxLength={EXCERPT_MAX}
          value={card.excerpt}
          onChange={(excerpt) => setCard({ excerpt })}
        />
      ) : (
        <Waiting problem={problems.seo} what="short summary" />
      )}
    </PanelSection>
  );
}

function FeaturedImage({ extras, cover = false }: { extras: EntryExtras; cover?: boolean }) {
  const { card, setCard, problems } = extras;
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState<{ url: string; alt: string } | null>(null);
  const picture = card?.picture ?? "";
  useEffect(() => {
    let current = true;
    setShown(null);
    if (!picture) return;
    loadFile(picture)
      .then(({ item }) => current && setShown({ url: item.url, alt: item.alt }))
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [picture]);
  const picker = (
    <MediaPicker
      isOpen={open}
      onClose={() => setOpen(false)}
      onPick={(item) => {
        setOpen(false);
        setCard({ picture: item.id });
      }}
      title="Choose the featured image"
      pickLabel="Use this picture"
    />
  );
  if (cover) {
    if (!card) return null;
    return picture ? (
      <div className="oks-cover">
        {shown ? <img src={shown.url} alt={shown.alt} /> : null}
        <div className="oks-cover-tools">
          <Button
            size="sm"
            aria-label="Replace the featured image"
            startContent={<EditorIcon name="replace" />}
            onPress={() => setOpen(true)}
          >
            Replace
          </Button>
          <Button
            size="sm"
            isIconOnly
            aria-label="Remove the featured image"
            onPress={() => setCard({ picture: "" })}
          >
            <EditorIcon name="trash" />
          </Button>
        </div>
        {picker}
      </div>
    ) : (
      <div className="oks-cover-add">
        <Button
          size="sm"
          variant="ghost"
          startContent={<EditorIcon name="photo" />}
          aria-label="Choose a featured image"
          onPress={() => setOpen(true)}
        >
          Add a cover picture
        </Button>
        {picker}
      </div>
    );
  }
  if (!card) return <Waiting problem={problems.seo} what="featured image" />;
  return (
    <div className="oks-side-image" data-empty={picture ? undefined : "true"}>
      {picture && shown ? <img src={shown.url} alt={shown.alt} /> : null}
      <Button
        variant={picture ? "link" : "bordered"}
        className={picture ? undefined : "oks-side-image-choose"}
        aria-label={picture ? "Replace the featured image" : "Choose a featured image"}
        onPress={() => setOpen(true)}
      >
        {picture ? "Replace" : "Choose an image"}
      </Button>
      {picture ? (
        <Button
          variant="link"
          className="oks-side-quiet"
          aria-label="Remove the featured image"
          onPress={() => setCard({ picture: "" })}
        >
          Remove
        </Button>
      ) : null}
      <MediaPicker
        isOpen={open}
        onClose={() => setOpen(false)}
        onPick={(item) => {
          setOpen(false);
          setCard({ picture: item.id });
        }}
        title="Choose the featured image"
        pickLabel="Use this picture"
      />
    </div>
  );
}

/** Open on a page, as its board draws it; closed on a post, whose board does not draw it. */
/** The page's featured image on the paper of the writing editor, as its board draws it. */
export function CoverImage({ extras }: { extras: EntryExtras }) {
  return <FeaturedImage extras={extras} cover />;
}

export function FeaturedImageSection({ extras, closed }: { extras: EntryExtras; closed: boolean }) {
  const body = <FeaturedImage extras={extras} />;
  return closed ? (
    <ClosedSection title="Featured image">{body}</ClosedSection>
  ) : (
    <PanelSection title="Featured image">{body}</PanelSection>
  );
}

export function TemplateSection({ extras, closed }: { extras: EntryExtras; closed: boolean }) {
  const { layout, choices, setLayout } = extras;
  // Nothing to choose (no layouts made for pages, and none chosen): the section stays out of the way.
  if (layout === null || (choices.length === 0 && !layout)) return null;
  const body = (
    <SelectField
      native
      placeholderOption={null}
      className="oks-side-unlabelled"
      id="entry-layout"
      label="How this page is laid out"
      value={layout}
      onChange={(value) => setLayout(String(value))}
      options={[
        { value: "", label: "Default (the usual layout)" },
        ...choices.map((c) => ({ value: c.name, label: c.title })),
      ]}
    />
  );
  return closed ? (
    <ClosedSection title="Template">{body}</ClosedSection>
  ) : (
    <PanelSection title="Page layout">{body}</PanelSection>
  );
}

const lengthHint = (description: string): string => {
  const length = Array.from(description).length;
  if (length === 0) return "Empty: a description is made from the first words of the page.";
  if (length < 70) return `${length} characters. 70 to 160 works well in search results.`;
  return length <= 160
    ? `${length} characters. That is a good length.`
    : `${length} characters. Search results may cut it after about 160.`;
};

/** How a search result for the post looks: the address in parts, the title with the site's name, the words. */
export interface SearchPreview {
  crumbs: string[];
  title: string;
  siteName: string;
}

export function SearchEnginesSection({
  extras,
  preview,
}: {
  extras: EntryExtras;
  /** The post board draws the section open, with the search result first. */
  preview?: SearchPreview;
}) {
  const { search, card, problems } = extras;
  const [customising, setCustomising] = useState(false);
  const note = (customise: boolean) => (
    <p className="oks-side-info">
      <EditorIcon name="info" />
      <span>
        Uses your site's sharing settings and an automatic picture.
        {customise ? (
          <>
            {" "}
            <Button
              variant="link"
              className="oks-side-info-go"
              onPress={() => setCustomising(true)}
            >
              Customise for this post
            </Button>
          </>
        ) : null}
      </span>
    </p>
  );
  if (preview) {
    const own = search
      ? customising || search.description !== "" || search.noindex || search.hideFromSearch
      : false;
    const words = (search?.description || card?.excerpt || "").trim();
    return (
      <ClosedSection title="Search and sharing" startsOpen>
        <div className="oks-serp" aria-label="How it may look in search results" role="group">
          <span className="oks-serp-crumbs">{preview.crumbs.filter(Boolean).join(" › ")}</span>
          <span className="oks-serp-title">
            {[preview.title.trim() || "Untitled", preview.siteName].filter(Boolean).join(" · ")}
          </span>
          {words ? <span className="oks-serp-words">{words}</span> : null}
        </div>
        {search ? (
          <>
            {note(!own)}
            {own ? <SearchFields extras={extras} /> : null}
          </>
        ) : (
          <Waiting problem={problems.seo} what="search engine settings" />
        )}
      </ClosedSection>
    );
  }
  return (
    <ClosedSection title="Search and sharing" after={note(false)}>
      {search ? (
        <SearchFields extras={extras} />
      ) : (
        <Waiting problem={problems.seo} what="search engine settings" />
      )}
    </ClosedSection>
  );
}

function SearchFields({ extras }: { extras: EntryExtras }) {
  const { search, setSearch } = extras;
  return (
    <>
      {search ? (
        <>
          <TextAreaField
            name="seo-description"
            label="Description for search results and link previews"
            description={lengthHint(search.description)}
            rows={3}
            maxLength={DESCRIPTION_MAX}
            value={search.description}
            onChange={(description) => setSearch({ description })}
          />
          <Checkbox
            label="Ask search engines not to list this page"
            checked={search.noindex}
            onChange={(noindex) => setSearch({ noindex })}
          />
          <p>
            The page stays on the site. It also leaves the sitemap, the site search and the feeds.
          </p>
          <Checkbox
            label="Hide from site search"
            checked={search.hideFromSearch}
            onChange={(hideFromSearch) => setSearch({ hideFromSearch })}
          />
          <p>Visitors searching your site do not find this page. Search engines still can.</p>
        </>
      ) : null}
    </>
  );
}
