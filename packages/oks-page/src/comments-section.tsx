// The comments under a post: the approved ones with their replies, and a form (it works without script: it posts to
// /api/comments). Shown only while comments are on. Every text is drawn as text, never as HTML.
import { getComments } from "@data";
import { readableDay } from "./site-blocks-more";

type Shown = Awaited<ReturnType<typeof getComments>>["comments"][number];
type Hold = Awaited<ReturnType<typeof getComments>>["hold"];

/** Replies go this deep: a comment, a reply to it, and a reply to that. */
const DEPTH = 3;

/** What happens to a comment after it is sent, said before it is sent. */
const AFTER: Record<Hold, string> = {
  all: "Your comment shows after someone has looked at it.",
  links:
    "Your comment shows at once. With two or more links, it shows after someone has looked at it.",
  none: "Your comment shows at once. With more than two links, it shows after someone has looked at it.",
};

function CommentForm({
  entryId,
  slug,
  hold,
  replyTo,
}: {
  entryId: string;
  slug: string;
  hold: Hold;
  /** The comment this form replies to; left out for the form under the post. */
  replyTo?: Shown;
}) {
  return (
    <form
      method="post"
      action="/api/comments"
      aria-label={replyTo ? `Reply to ${replyTo.name}` : "Leave a comment"}
    >
      {replyTo ? null : <h3>Leave a comment</h3>}
      <input type="hidden" name="entryId" value={entryId} />
      <input type="hidden" name="back" value={`/${slug}`} />
      {replyTo ? <input type="hidden" name="replyTo" value={replyTo.id} /> : null}
      {/* A robot fills every box it finds; a person never sees this one. */}
      <div aria-hidden="true" style={{ position: "absolute", insetInlineStart: "-10000px" }}>
        <label>
          Leave this empty
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <p>
        <label>
          Name
          <br />
          <input name="name" required maxLength={80} autoComplete="name" />
        </label>
      </p>
      <p>
        <label>
          {replyTo ? "Reply" : "Comment"}
          <br />
          <textarea
            name="content"
            required
            maxLength={2000}
            rows={replyTo ? 3 : 5}
            style={{ inlineSize: "100%", maxInlineSize: "40rem" }}
          />
        </label>
      </p>
      <p>
        <small>{AFTER[hold]} Your email is not asked for.</small>
      </p>
      <button type="submit">{replyTo ? "Send reply" : "Send comment"}</button>
    </form>
  );
}

function Thread({
  all,
  parentId,
  depth,
  entryId,
  slug,
  hold,
}: {
  all: Shown[];
  parentId: string | null;
  depth: number;
  entryId: string;
  slug: string;
  hold: Hold;
}) {
  return all
    .filter((c) => c.parentId === parentId)
    .map((c) => (
      <article key={c.id} id={`comment-${c.id}`} aria-label={`Comment by ${c.name}`}>
        <p>
          <strong>{c.name}</strong>
          {c.byAuthor ? <span className="oks-comment-author"> (Author)</span> : null} ·{" "}
          <time dateTime={c.createdAt}>{readableDay(Date.parse(c.createdAt))}</time>
        </p>
        <p style={{ whiteSpace: "pre-wrap" }}>{c.content}</p>
        {depth < DEPTH ? (
          <>
            {/* Opens without script. */}
            <details>
              <summary style={{ cursor: "pointer", minBlockSize: "24px" }}>
                Reply to {c.name}
              </summary>
              <CommentForm entryId={entryId} slug={slug} hold={hold} replyTo={c} />
            </details>
            <div className="oks-replies" style={{ marginInlineStart: "1.5rem" }}>
              <Thread
                all={all}
                parentId={c.id}
                depth={depth + 1}
                entryId={entryId}
                slug={slug}
                hold={hold}
              />
            </div>
          </>
        ) : null}
      </article>
    ));
}

export async function CommentsSection({ entryId, slug }: { entryId: string; slug: string }) {
  const { enabled, hold, comments } = await getComments(entryId);
  if (!enabled) return null;
  return (
    <section id="comments" aria-labelledby="comments-heading">
      <h2 id="comments-heading">Comments{comments.length > 0 ? ` (${comments.length})` : ""}</h2>
      {comments.length === 0 ? <p>No comments yet.</p> : null}
      <Thread all={comments} parentId={null} depth={1} entryId={entryId} slug={slug} hold={hold} />
      <CommentForm entryId={entryId} slug={slug} hold={hold} />
    </section>
  );
}
