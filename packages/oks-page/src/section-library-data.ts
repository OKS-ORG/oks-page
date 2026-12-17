// The section library's data for the page builder (step 333), for the page editor and Site parts (step 345): the theme's
// ready-made sections in library order, and the site's saved sections.
import {
  insertableSections,
  loadActiveThemeVersion,
  SECTION_GROUP_LABELS,
  SECTION_GROUPS,
  sectionGroup,
  type Actor,
} from "@oks-page/core";
import type { LayoutEditor } from "@oks-page/admin/layout-editor";
import type { ComponentProps } from "react";
import { getRunner } from "./db";

type SectionLibraryData = NonNullable<ComponentProps<typeof LayoutEditor>["sectionLibrary"]>;

type LibraryBlocks = SectionLibraryData["ready"][number]["blocks"];

export async function loadSectionLibrary(
  siteId: string,
  actor: Actor,
): Promise<SectionLibraryData> {
  const runner = getRunner();
  const [theme, savedSections] = await Promise.all([
    loadActiveThemeVersion(runner, siteId),
    insertableSections(runner, siteId),
  ]);
  return {
    groups: SECTION_GROUPS.map((g) => ({ value: g, label: SECTION_GROUP_LABELS[g] })),
    ready: (theme?.patterns ?? [])
      .filter((p) => p.blocks.length > 0)
      .map((p) => ({
        key: p.name,
        name: p.title,
        group: sectionGroup(p.group),
        blocks: p.blocks as unknown as LibraryBlocks,
      }))
      .sort(
        (a, b) =>
          SECTION_GROUPS.indexOf(a.group) - SECTION_GROUPS.indexOf(b.group) ||
          a.name.localeCompare(b.name),
      ),
    saved: savedSections.map((s) => ({
      id: s.id,
      name: s.name,
      group: s.group,
      synced: s.synced,
      blocks: s.blocks as unknown as LibraryBlocks,
    })),
    canSave: actor.can("themes.manage"),
    editHref: "/admin/site-parts?key=sections%2F",
  };
}
