import { describe, expect, test } from "vitest";
import {
  checkPlace,
  checkRules,
  partsFor,
  planLayout,
  ruledCandidates,
  ruleScore,
  rulesNeedFacts,
  type LayoutRules,
} from "./layout-rules.js";
import { layoutCandidates, type DrawNode, type ThemeLayouts } from "./theme-layouts.js";

const html = (text: string): DrawNode[] => [{ kind: "html", html: `<p>${text}</p>` }];
const layouts = (rules: LayoutRules): ThemeLayouts => ({
  templates: {
    index: html("index"),
    single: html("blog post"),
    "custom-recipe-post": html("recipe post"),
    page: html("page"),
    "custom-landing": html("landing"),
  },
  parts: {
    header: html("header"),
    "header-photo": html("header on the photo"),
    footer: html("footer"),
  },
  rules,
});
const post = { kind: "entry", type: "post", slug: "sourdough" } as const;
const recipes = { id: "E1", terms: ["category/recipes"], author: "U1" };

describe("where a layout shows", () => {
  test("rules are cleaned: unknown kinds, bad values and repeats are left out", () => {
    expect(
      checkPlace({
        show: [
          { kind: "posts" },
          { kind: "posts" },
          { kind: "planet", value: "x" },
          { kind: "category" },
        ],
        except: [
          { kind: "category", value: "recipes" },
          { kind: "tag", value: "<b>" },
        ],
        options: { shrink: true },
        offer: "yes",
      }),
    ).toEqual({ show: [{ kind: "posts" }], except: [{ kind: "category", value: "recipes" }] });
    expect(
      checkPlace({ show: [], except: [], options: { sticky: true, shrink: true } }).options,
    ).toEqual({
      sticky: true,
      shrink: true,
    });
    expect(
      Object.keys(checkRules({ "templates/single": {}, "../x": {}, "parts/Header": {} })),
    ).toEqual(["templates/single"]);
  });

  test("a layout without Show on rules is not placed by rules; Except says no; the most specific rule counts", () => {
    expect(ruleScore(undefined, post, {})).toBeNull();
    expect(ruleScore({ show: [], except: [] }, post, {})).toBeNull();
    const blog = {
      show: [{ kind: "posts" as const }],
      except: [{ kind: "category" as const, value: "recipes" }],
    };
    expect(ruleScore(blog, post, {})).toBe(20);
    expect(ruleScore(blog, post, recipes)).toBe(0);
    const many = {
      show: [{ kind: "site" as const }, { kind: "page" as const, value: "E1" }],
      except: [],
    };
    expect(ruleScore(many, post, recipes)).toBe(50);
    expect(ruleScore(many, { kind: "search" }, {})).toBe(10);
  });

  test("a category layout beats All posts, and Blog post steps aside for recipes", () => {
    const rules: LayoutRules = {
      "templates/single": {
        show: [{ kind: "posts" }],
        except: [{ kind: "category", value: "recipes" }],
      },
      "templates/custom-recipe-post": {
        show: [{ kind: "category", value: "recipes" }],
        except: [],
      },
    };
    expect(ruledCandidates(layouts(rules), post, recipes)).toEqual([
      "custom-recipe-post",
      "single-post-sourdough",
      "single-post",
      "index",
    ]);
    expect(planLayout(layouts(rules), post, recipes)?.layout).toEqual(html("recipe post"));
    expect(planLayout(layouts(rules), post, { terms: ["category/news"] })?.layout).toEqual(
      html("blog post"),
    );
    // Without rules nothing changes: the names decide, as before.
    expect(ruledCandidates(layouts({}), post, recipes)).toEqual(layoutCandidates(post));
  });

  test("the page's own chosen layout still wins over every rule", () => {
    const rules: LayoutRules = {
      "templates/custom-recipe-post": { show: [{ kind: "site" }], except: [] },
    };
    const chosen = { ...post, chosen: "custom-landing" };
    expect(ruledCandidates(layouts(rules), chosen, {})[0]).toBe("custom-landing");
    expect(planLayout(layouts(rules), chosen, {})?.layout).toEqual(html("landing"));
  });

  test("a header variant takes the header's place where it fits; the header sticks when asked", () => {
    const rules: LayoutRules = {
      "parts/header": {
        show: [{ kind: "site" }],
        except: [{ kind: "page", value: "HOME" }],
        options: { sticky: true },
      },
      "parts/header-photo": {
        show: [{ kind: "page", value: "HOME" }],
        except: [],
        replaces: "header",
      },
    };
    const home = { kind: "entry", type: "page", slug: "home" } as const;
    expect(partsFor(layouts(rules), home, { id: "HOME" })["header"]).toEqual(
      html("header on the photo"),
    );
    expect(partsFor(layouts(rules), post, { id: "E1" })["header"]).toEqual([
      {
        kind: "site",
        type: "section",
        props: { name: "sticky", tag: "div" },
        children: html("header"),
      },
    ]);
    // The footer has no rules: it shows everywhere.
    expect(partsFor(layouts(rules), post, {})["footer"]).toEqual(html("footer"));
    // A header that is not wanted here, without a variant that fits, draws nothing.
    const none: LayoutRules = { "parts/header": { show: [{ kind: "posts" }], except: [] } };
    expect(partsFor(layouts(none), { kind: "search" }, {})["header"]).toEqual([]);
  });

  test("a missing address tries only the 404 layout, never index", () => {
    expect(layoutCandidates({ kind: "not-found" })).toEqual(["404"]);
    expect(planLayout(layouts({}), { kind: "not-found" })).toBeNull();
  });

  test("the page's categories, tags and writer are read only when a rule needs them", () => {
    expect(rulesNeedFacts({ "templates/single": { show: [{ kind: "posts" }], except: [] } })).toBe(
      false,
    );
    expect(
      rulesNeedFacts({
        "templates/single": { show: [{ kind: "posts" }], except: [{ kind: "tag", value: "x" }] },
      }),
    ).toBe(true);
  });
});
