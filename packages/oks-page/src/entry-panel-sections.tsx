"use client";
// The sections of the editors' right panel, as their boards draw them: categories, tags, excerpt, featured image,
// search engines and template. None has a save button: the top bar saves them (see entry-extras).
import { EditorIcon } from "./editor-icons";
import { Alert, Button, Checkbox, Chip, SelectField, TextAreaField, TextField } from "oks-ui";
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

export function CategoriesSection({ extras }: { extras: EntryExtras }) {
  const { terms, categories, setTerms, problems } = extras;
  return (
    <PanelSection
      title="Categories"
      action={
        <a className="oks-side-link" href="/admin/categories">
          Manage
        </a>
      }
    >
      {terms ? (
        <div className="oks-side-ticks">
          {inTreeOrder(categories).map(({ category, depth }) => (
            <div key={category.id} data-depth={Math.min(depth, 3)}>
              <Checkbox
                label={category.name}
                checked={terms.categoryIds.includes(category.id)}
                onChange={(on) =>
                  setTerms({
                    categoryIds: on
                      ? [...terms.categoryIds, category.id]
                      : terms.categoryIds.filter((c) => c !== category.id),
                  })
                }
              />
            </div>
          ))}
        </div>
      ) : (
        <Waiting problem={problems.terms} what="categories" />
      )}
    </PanelSection>
  );
}

export function TagsSection({ extras }: { extras: EntryExtras }) {
  const { terms, setTerms, problems } = extras;
  const add = () => terms && setTerms({ tags: tagsToSave(terms), draft: "" });
  return (
    <PanelSection title="Tags">
      {terms ? (
        <>
          {/* The tags and the box to add one are drawn as one field, as the board does. */}
          <div className="oks-side-tagbox">
            {terms.tags.length > 0 ? (
              <ul className="oks-side-tags" aria-label="Chosen tags">
                {terms.tags.map((tag) => (
                  <li key={tag}>
                    <Chip
                      size="sm"
                      variant="soft"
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
              className="oks-side-unlabelled"
              name="tags"
              label="Add a tag"
              placeholder="Add a tag"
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
        <Waiting problem={problems.terms} what="tags" />
      )}
    </PanelSection>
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

export function SearchEnginesSection({ extras }: { extras: EntryExtras }) {
  const { search, setSearch, problems } = extras;
  return (
    <ClosedSection
      title="Search and sharing"
      after={
        <p className="oks-side-info">
          <EditorIcon name="info" />
          <span>Uses your site's sharing settings and an automatic picture.</span>
        </p>
      }
    >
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
      ) : (
        <Waiting problem={problems.seo} what="search engine settings" />
      )}
    </ClosedSection>
  );
}
