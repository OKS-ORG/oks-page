import { describe, expect, test } from "vitest";
import type { ThemeLayout } from "./theme-package.js";
import { startersFor } from "./theme-starter.js";

const page = (name: string, extra: Partial<ThemeLayout> = {}): ThemeLayout => ({
  name,
  title: name,
  blocks: [],
  type: "page",
  ...extra,
});

describe("a theme's sample pages for what the site is for (step 346)", () => {
  const pages = [
    page("home", { for: ["business"] }),
    page("about"),
    page("faq"),
    page("blog-about", { for: ["blog"], as: "about" }),
    page("portfolio-home", { for: ["portfolio"], as: "home" }),
    page("portfolio-work", { for: ["portfolio"], as: "work" }),
  ];
  const names = (purpose: string) => startersFor(pages, purpose).map((p) => p.name);

  test("a page made for the purpose takes the place of the one for every site; others are left out", () => {
    expect(names("business")).toEqual(["home", "about", "faq"]);
    expect(names("blog")).toEqual(["faq", "blog-about"]);
    expect(names("portfolio")).toEqual(["about", "faq", "portfolio-home", "portfolio-work"]);
  });
});
