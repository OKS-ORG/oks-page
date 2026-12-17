// A list of posts: what the home page shows when it shows your latest posts, the posts page, the page of a category or
// tag, the list of a custom type, and a theme's "latest posts" block. Each post with its date and, as the caller wants,
// its picture, its category and a short summary. Used by the server and the export build alike.
import type { PostSummary } from "./data/types";
import { isoDay, readableDay } from "./site-blocks-more";

export function PostsList({
  posts,
  empty = "There are no posts yet.",
  show = { pictures: true, categories: true, excerpts: true },
  className = "oks-posts-list",
  heading: Heading = "h2",
  lang = "en",
}: {
  posts: PostSummary[];
  empty?: string;
  show?: { pictures: boolean; categories: boolean; excerpts: boolean };
  className?: string;
  heading?: "h2" | "h3";
  /** The site's language, for the dates ("17 December 2026"). */
  lang?: string;
}) {
  if (posts.length === 0) return <p>{empty}</p>;
  return (
    <ul className={className}>
      {posts.map((post) => (
        <li key={post.slug}>
          {show.pictures && post.picture ? (
            // The title below is the link a keyboard or a screen reader uses; the picture's own is left out.
            <a href={`/${post.slug}`} className="oks-post-picture" tabIndex={-1} aria-hidden="true">
              <img
                src={post.picture.url}
                alt=""
                {...(post.picture.width ? { width: post.picture.width } : {})}
                {...(post.picture.height ? { height: post.picture.height } : {})}
                loading="lazy"
                style={{ maxInlineSize: "100%", blockSize: "auto" }}
              />
            </a>
          ) : null}
          {show.categories && post.category ? (
            <p className="oks-post-category">
              <a href={`/category/${post.category.slug}`}>{post.category.name}</a>
            </p>
          ) : null}
          <Heading>
            <a href={`/${post.slug}`}>{post.title}</a>
          </Heading>
          <p className="oks-post-date">
            <time dateTime={isoDay(post.publishedAt)}>{readableDay(post.publishedAt, lang)}</time>
            <span className="oks-reading-time">{` · ${post.readingMinutes} min read`}</span>
          </p>
          {show.excerpts && post.excerpt ? (
            <p className="oks-post-excerpt">{post.excerpt}</p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
