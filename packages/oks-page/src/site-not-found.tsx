// What a visitor sees at an address the site does not have (step 340, board website-404.html): the big 404, what
// happened, a search box, the way home, and the main menu's pages as cards with their pictures. Drawn in the theme's
// "404" layout when the theme has one, else in the plain public frame. The proxy sends a missing address here
// (site-not-found-page.tsx); the static export writes the same page as 404.html.
import { forVisitor, getMenuCards, getSiteMenu, getThemeLayouts, type MenuCard } from "@data";
import { planLayout } from "@oks-page/core";
import { PublicFrame } from "./public-frame";
import { ThemedPage } from "./theme-layout";

const TITLE = "We can’t find that page";

/** The page's name in the browser tab. */
export const NOT_FOUND_TITLE = "Page not found";

function NotFoundContent({ cards, titled }: { cards: MenuCard[]; titled: boolean }) {
  return (
    <div className="oks-not-found">
      {titled && <title>{NOT_FOUND_TITLE}</title>}
      <p className="oks-not-found-code" aria-hidden="true">
        404
      </p>
      <h1 className="oks-not-found-title">{TITLE}</h1>
      <p className="oks-not-found-text">
        The address may be wrong, or the page has moved. Try a search, or start again from the home
        page.
      </p>
      <form role="search" action="/search" method="get" className="oks-not-found-search">
        <label htmlFor="oks-not-found-q">Search the site</label>
        <input
          id="oks-not-found-q"
          type="search"
          name="q"
          maxLength={200}
          placeholder="Search the site"
        />
        <button type="submit">Search</button>
      </form>
      <p className="oks-not-found-home">
        <a href="/">Go to the home page</a>
      </p>
      {cards.length > 0 ? (
        <section className="oks-not-found-more" aria-labelledby="oks-not-found-more">
          <h2 id="oks-not-found-more">Or try one of these</h2>
          <ul className="oks-not-found-cards">
            {cards.map((card) => (
              <li key={card.href}>
                {card.picture ? (
                  // The title below is the link a keyboard or a screen reader uses; the picture's own is left out.
                  <a
                    href={card.href}
                    className="oks-not-found-picture"
                    tabIndex={-1}
                    aria-hidden="true"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- a picture made at upload; a static export has no image optimizer */}
                    <img
                      src={card.picture.url}
                      alt=""
                      loading="lazy"
                      {...(card.picture.width ? { width: card.picture.width } : {})}
                      {...(card.picture.height ? { height: card.picture.height } : {})}
                    />
                  </a>
                ) : null}
                <h3>
                  <a href={card.href}>{card.label}</a>
                </h3>
                {card.summary ? <p>{card.summary}</p> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/** `titled: false` when the page around it names the tab already (site-not-found-page.tsx). */
export default async function SiteNotFound({ titled = true }: { titled?: boolean }) {
  await forVisitor();
  const [layouts, cards] = await Promise.all([getThemeLayouts(), getMenuCards("primary")]);
  const content = <NotFoundContent cards={cards} titled={titled} />;
  const plan = planLayout(layouts, { kind: "not-found" });
  if (plan)
    return (
      <ThemedPage
        layout={plan.layout}
        parts={plan.parts}
        page={{ title: TITLE, content, meta: null, isFront: false }}
      />
    );
  const [header, footer] = await Promise.all([getSiteMenu("primary"), getSiteMenu("footer")]);
  return (
    <PublicFrame header={header} footer={footer}>
      <main id="main">{content}</main>
    </PublicFrame>
  );
}
