// /admin/builder/frame?entry=<id>: the page being built, drawn in the theme in use with its header, footer and the layout
// for its kind, for the page builder's canvas (builder-editor.html). It shows the saved content at first; the builder
// then writes the content it holds into the slot marked data-oks-builder-content, every block with its id, and keeps it
// in step as the owner works, so a change shows at once and the frame is never loaded again. For a signed-in member
// who may edit the entry; anyone else gets a plain "not found". Never cached and never indexed. Nothing is changed.
import { getPicture, getSiteMenu, getThemeLayouts } from "@data";
import { getSavedSection, layoutCandidates, loadPreviewEntry, pickLayout } from "@oks-page/core";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { actorOf } from "./admin-actor";
import { signedInMember } from "./admin-session";
import { BuilderFrameReady } from "./builder-frame-ready";
import { BuilderLayoutFrame } from "./builder-layout-frame";
import { getRunner, getSiteId } from "./db";
import { mayEditEntry } from "./preview-gate";
import { PublicFrame } from "./public-frame";
import { ThemedPage } from "./theme-layout";

export const metadata: Metadata = {
  title: "Page builder",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type Props = {
  searchParams: Promise<{ entry?: string; layout?: string; with?: string; section?: string }>;
};

/** A saved section on the canvas: drawn alone in the site's look, in the slot the builder fills. */
async function SectionFrame({ id }: { id: string }) {
  const member = await signedInMember();
  if (!member) notFound();
  const found = await getSavedSection(getRunner(), await actorOf(member), member.siteId, id);
  if (!found.ok) notFound();
  const content = <article data-oks-builder-content="" />;
  const layouts = await getThemeLayouts();
  if (layouts)
    return (
      <ThemedPage
        layout={[
          {
            kind: "site",
            type: "section",
            props: { tag: "main" },
            children: [{ kind: "site", type: "post-content", props: {}, children: [] }],
          },
        ]}
        parts={layouts.parts}
        before={<BuilderFrameReady />}
        page={{ title: found.section.name, picture: null, content, meta: null, isFront: false }}
      />
    );
  return (
    <PublicFrame header={[]} footer={[]}>
      <BuilderFrameReady />
      <main>{content}</main>
    </PublicFrame>
  );
}

export default async function BuilderFramePage({ searchParams }: Props) {
  await connection();
  const { entry: id, layout: layoutKey, with: asked, section } = await searchParams;
  // A synced section (Site parts, step 345): drawn as a page's content; the builder writes its blocks into the slot.
  if (typeof section === "string" && section) return <SectionFrame id={section} />;
  // A part or page layout of the theme (Site parts, step 337).
  if (typeof layoutKey === "string" && layoutKey)
    return (
      <BuilderLayoutFrame layoutKey={layoutKey} asked={typeof asked === "string" ? asked : ""} />
    );
  if (typeof id !== "string" || !id) notFound();
  if (!(await mayEditEntry(await headers(), id))) notFound();
  const entry = await loadPreviewEntry(getRunner(), await getSiteId(), id);
  if (!entry) notFound();
  const content = (
    <article data-oks-builder-content="" dangerouslySetInnerHTML={{ __html: entry.html }} />
  );
  const featured = entry.picture ? await getPicture(entry.picture) : null;
  const layouts = await getThemeLayouts();
  const layout = pickLayout(
    layouts,
    layoutCandidates({ kind: "entry", type: entry.type, slug: entry.slug, chosen: entry.layout }),
  );
  if (layout && layouts)
    return (
      <ThemedPage
        layout={layout}
        parts={layouts.parts}
        before={<BuilderFrameReady />}
        page={{
          title: entry.title,
          picture: featured,
          content,
          meta: null,
          isFront: entry.slug === "home",
        }}
      />
    );
  const [header, footer] = await Promise.all([getSiteMenu("primary"), getSiteMenu("footer")]);
  return (
    <PublicFrame header={header} footer={footer}>
      <BuilderFrameReady />
      <main>
        <h1 className="oks-title">{entry.title}</h1>
        {content}
      </main>
    </PublicFrame>
  );
}
