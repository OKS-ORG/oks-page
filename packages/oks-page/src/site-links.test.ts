import { describe, expect, test } from "vitest";
import { siteMoveOf } from "./site-links";

const here = {
  href: "https://bakery.example/about",
  origin: "https://bakery.example",
  pathname: "/about",
  search: "",
};
const link = (href: string, extra: { target?: string; rel?: string; attrs?: string[] } = {}) => ({
  href: new URL(href, here.href).href,
  target: extra.target ?? "",
  rel: extra.rel ?? "",
  hasAttribute: (name: string) => (extra.attrs ?? []).includes(name),
});

describe("the website moves like one page", () => {
  test("a link to another page of the site moves without a page load", () => {
    expect(siteMoveOf(link("/blog"), here)).toBe("/blog");
    expect(siteMoveOf(link("blog/page/2?x=1#top"), here)).toBe("/blog/page/2?x=1#top");
    expect(siteMoveOf(link("https://bakery.example/cakes"), here)).toBe("/cakes");
    // The page shown, again: drawn afresh, still without a page load.
    expect(siteMoveOf(link("/about"), here)).toBe("/about");
  });

  test("the browser keeps other sites, new tabs, downloads, files, the admin, the API, feeds and jumps within the page", () => {
    for (const href of [
      "#team",
      "/about#team",
      "https://other.example/",
      "mailto:rosa@bakery.example",
      "/admin/pages",
      "/api/view",
      "/uploads/2026/12/menu.pdf",
      "/files/price-list.pdf",
      "/feed.xml",
      "/sitemap.xml",
      "/preview/abc",
    ])
      expect([href, siteMoveOf(link(href), here)]).toEqual([href, null]);
    expect(siteMoveOf(link("/blog", { target: "_blank" }), here)).toBeNull();
    expect(siteMoveOf(link("/blog", { attrs: ["download"] }), here)).toBeNull();
    expect(siteMoveOf(link("/blog", { attrs: ["data-reload"] }), here)).toBeNull();
    expect(siteMoveOf(link("/blog", { rel: "external noopener" }), here)).toBeNull();
  });
});
