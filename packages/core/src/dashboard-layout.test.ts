// Each person's own dashboard (dashboard-edit.html, approved 11 Dec 2026): the layout is kept per person, a broken one reads as
// the default, new cards keep their default place, and every row is filled to the end.
import { newId } from "@oks-page/db";
import { openers, type TestDb } from "@oks-page/db/testing";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  arrangeDashboard,
  EMPTY_DASHBOARD_LAYOUT,
  fillRows,
  loadDashboardLayout,
  moveDashboardCard,
  readDashboardLayout,
  resetDashboardLayout,
  saveDashboardLayout,
  type DashboardCardSpec,
} from "./dashboard-layout.js";
import { runSetup } from "./setup.js";

const T = new Date(1_700_000_000_000);
const CARDS: DashboardCardSpec[] = [
  { key: "visitors", span: 8, spans: [4, 6, 8, 12] },
  { key: "sources", span: 4, spans: [4, 6, 8, 12] },
  { key: "comments", span: 6, spans: [4, 6, 8, 12] },
  { key: "drafts", span: 6, spans: [4, 6, 8, 12] },
  { key: "posts", span: 12, spans: [8, 12] },
];
const keys = (cards: { key: string }[]) => cards.map((c) => c.key);

describe("reading a layout", () => {
  test("anything that is not understood is dropped, never an error", () => {
    expect(readDashboardLayout(null)).toEqual(EMPTY_DASHBOARD_LAYOUT);
    expect(readDashboardLayout("{broken")).toEqual(EMPTY_DASHBOARD_LAYOUT);
    expect(
      readDashboardLayout({
        order: ["posts", "posts", 7, "Bad Key", "visitors"],
        hidden: "sources",
        span: { posts: 8, visitors: 5, "<b>": 12 },
      }),
    ).toEqual({ order: ["posts", "visitors"], hidden: [], span: { posts: 8 } });
  });
});

describe("filling the rows", () => {
  test("the last card of a row takes what is left; nothing is wider than the row", () => {
    expect(fillRows([3, 3, 3, 3, 8, 4])).toEqual([3, 3, 3, 3, 8, 4]);
    expect(fillRows([3, 3, 8, 6])).toEqual([3, 9, 12, 12]);
    expect(fillRows([6, 6, 6])).toEqual([6, 6, 12]);
    expect(fillRows([20, 0])).toEqual([12, 12]);
    expect(fillRows([])).toEqual([]);
  });
});

describe("arranging the cards", () => {
  test("with no layout, the default order and widths, each row filled", () => {
    const { shown, hidden } = arrangeDashboard(CARDS, EMPTY_DASHBOARD_LAYOUT);
    expect(keys(shown)).toEqual(["visitors", "sources", "comments", "drafts", "posts"]);
    expect(shown.map((c) => c.fill)).toEqual([8, 4, 6, 6, 12]);
    expect(hidden).toEqual([]);
  });

  test("the person's order, widths and hidden cards; the last card of a row takes what is left", () => {
    const { shown, hidden } = arrangeDashboard(CARDS, {
      order: ["posts", "comments", "visitors", "sources", "drafts"],
      hidden: ["sources"],
      span: { posts: 8, comments: 4 },
    });
    expect(keys(shown)).toEqual(["posts", "comments", "visitors", "drafts"]);
    // posts 8 + comments 4 | visitors 8, drafts 6 does not fit, so visitors grows to 12 | drafts alone grows to 12.
    expect(shown.map((c) => c.fill)).toEqual([8, 4, 12, 12]);
    expect(hidden).toEqual(["sources"]);
  });

  test("a width the card cannot take is ignored; a card the layout does not name keeps its default place", () => {
    const { shown } = arrangeDashboard(CARDS, {
      order: ["drafts", "visitors", "posts"],
      hidden: [],
      span: { posts: 4 },
    });
    // "sources" comes after "visitors" by default; "comments" after "sources".
    expect(keys(shown)).toEqual(["drafts", "visitors", "sources", "comments", "posts"]);
    expect(shown.at(-1)).toEqual({ key: "posts", span: 12, fill: 12 });
  });

  test("moving a card leaves the hidden ones where they were in the list", () => {
    const layout = { order: [], hidden: ["sources"], span: {} };
    const { order, shown } = arrangeDashboard(CARDS, layout);
    const moved = moveDashboardCard(layout, keys(shown), order, "posts", 0);
    expect(moved.order).toEqual(["posts", "sources", "visitors", "comments", "drafts"]);
    expect(keys(arrangeDashboard(CARDS, moved).shown)).toEqual([
      "posts",
      "visitors",
      "comments",
      "drafts",
    ]);
  });
});

for (const { kind, open, skip } of openers) {
  describe.skipIf(skip)(`${kind}: keeping a person's dashboard`, () => {
    let db: TestDb;
    let siteId = "";
    let userId = "";

    beforeEach(async () => {
      db = await open();
      const setup = await runSetup(
        db.runner,
        async ({ name, email }) => {
          const id = newId();
          await db.run(
            "insert into users (id, name, email, created_at, updated_at) values (?, ?, ?, ?, ?)",
            [id, name, email, T, T],
          );
          return { userId: id };
        },
        {
          siteName: "Anna's Garden",
          admin: { name: "Anna", email: "anna@example.com", password: "a-long-password" },
        },
      );
      siteId = setup.siteId;
      userId = setup.userId;
    });
    afterEach(async () => db.close());

    test("nothing is stored until the person changes it; it is theirs only; reset takes it away", async () => {
      expect(await loadDashboardLayout(db.runner, siteId, userId)).toEqual(EMPTY_DASHBOARD_LAYOUT);
      const layout = { order: ["posts", "visitors"], hidden: ["sources"], span: { posts: 8 } };
      expect(await saveDashboardLayout(db.runner, siteId, userId, layout)).toEqual({
        ok: true,
        layout,
      });
      expect(await loadDashboardLayout(db.runner, siteId, userId)).toEqual(layout);
      expect(await loadDashboardLayout(db.runner, siteId, newId())).toEqual(EMPTY_DASHBOARD_LAYOUT);
      // Saving again replaces it.
      await saveDashboardLayout(db.runner, siteId, userId, { order: [], hidden: [], span: {} });
      expect(await loadDashboardLayout(db.runner, siteId, userId)).toEqual(EMPTY_DASHBOARD_LAYOUT);
      await saveDashboardLayout(db.runner, siteId, userId, layout);
      await resetDashboardLayout(db.runner, siteId, userId);
      expect(await loadDashboardLayout(db.runner, siteId, userId)).toEqual(EMPTY_DASHBOARD_LAYOUT);
    });

    test("something that is not a layout is refused in plain words", async () => {
      expect(await saveDashboardLayout(db.runner, siteId, userId, [1, 2])).toEqual({
        ok: false,
        message: "The request was not understood.",
      });
      expect(
        await saveDashboardLayout(db.runner, siteId, userId, { order: [], colour: "red" }),
      ).toEqual({ ok: false, message: "This is not part of a dashboard layout." });
      expect(await loadDashboardLayout(db.runner, siteId, userId)).toEqual(EMPTY_DASHBOARD_LAYOUT);
    });
  });
}
