// A category or tag archive: its name, its description and the posts in it, newest first. Used by the server build
// and the export build, so both write the same page.
import type { TermArchive } from "./data/types";
import { Pager } from "./pager";
import { PostsList } from "./posts-list";

export const archiveTitle = (archive: TermArchive) =>
  `${archive.kind === "category" ? "Category" : "Tag"}: ${archive.name}`;

export function ArchiveView({ archive }: { archive: TermArchive }) {
  return (
    <main>
      <h1>{archiveTitle(archive)}</h1>
      <ArchiveContent archive={archive} />
    </main>
  );
}

/** The page numbers of an archive. */
export function ArchivePager({ archive }: { archive: TermArchive }) {
  return (
    <Pager base={`${archive.kind}/${archive.slug}`} page={archive.page} pages={archive.pages} />
  );
}

/**
 * The archive without its heading: what a theme's layout shows as the page's content. A layout gets the page numbers by
 * themselves (`pager={false}`), so it can put them where it likes.
 */
export function ArchiveContent({
  archive,
  pager = true,
}: {
  archive: TermArchive;
  pager?: boolean;
}) {
  return (
    <>
      {archive.description ? <p>{archive.description}</p> : null}
      <PostsList posts={archive.posts} empty="There are no posts here yet." />
      {pager ? <ArchivePager archive={archive} /> : null}
    </>
  );
}
