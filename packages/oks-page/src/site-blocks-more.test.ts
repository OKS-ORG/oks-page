// Step 342: the footer's pieces and the blog's lists read what the owner wrote, and show nothing when it is empty.
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import type { BusinessInfo } from "@oks-page/core";
import {
  BusinessContact,
  BusinessHoursList,
  Copyright,
  readableDay,
  SocialLinks,
  TermLinks,
  weekRows,
} from "./site-blocks-more";

const business: BusinessInfo = {
  name: "Rosa's Bakery",
  type: "Bakery",
  street: "Rua das Flores 42",
  postal: "1200-195",
  city: "Lisboa",
  country: "PT",
  phone: "+351 21 123 4567",
  email: "",
  social: [
    "https://www.instagram.com/rosa",
    "https://wa.me/351211234567",
    "https://example.org/rosa",
  ],
  week: [
    { day: 1, times: [["07:00", "18:00"]] },
    { day: 2, times: [["07:00", "18:00"]] },
    { day: 3, times: [["07:00", "18:00"]] },
    { day: 4, times: [["07:00", "19:00"]] },
    { day: 5, times: [["08:00", "14:00"]] },
    { day: 6, times: [["08:00", "13:00"]] },
  ],
  special: [],
};
const html = (node: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(node);

describe("readable dates", () => {
  test("plain English puts the day first; a site set to US English gets the month first", () => {
    const day = Date.UTC(2026, 11, 17, 23, 30);
    expect(readableDay(day)).toBe("17 December 2026");
    expect(readableDay(day, "en")).toBe("17 December 2026");
    expect(readableDay(day, "en-US")).toBe("December 17, 2026");
    expect(readableDay(day, "de")).toBe("17. Dezember 2026");
    // A language the browser does not know is read as English, never an error.
    expect(readableDay(day, "not a language")).toMatch(/2026/);
  });
});

describe("the footer's pieces", () => {
  test("opening hours: days with the same times share a line; a day without times is closed", () => {
    expect(weekRows(business.week)).toEqual([
      { days: "Monday", times: "", closed: true },
      { days: "Tuesday – Thursday", times: "7:00 – 18:00", closed: false },
      { days: "Friday", times: "7:00 – 19:00", closed: false },
      { days: "Saturday", times: "8:00 – 14:00", closed: false },
      { days: "Sunday", times: "8:00 – 13:00", closed: false },
    ]);
    const shown = html(
      h(BusinessHoursList, { business: business, props: { title: "Opening hours" }, lang: "en" }),
    );
    expect(shown).toContain('<h2 class="oks-block-title">Opening hours</h2>');
    expect(shown).toContain("<b>Closed</b>");
  });

  test("address, phone and a map link; social pages as named icons", () => {
    const contact = html(h(BusinessContact, { business: business, props: { title: "Visit us" } }));
    expect(contact).toContain("Rua das Flores 42");
    expect(contact).toContain("1200-195 Lisboa");
    expect(contact).toContain('href="tel:+351211234567"');
    expect(contact).toContain("https://www.openstreetmap.org/search?query=");
    const social = html(h(SocialLinks, { business: business, props: { label: "Follow us" } }));
    expect(social).toContain('aria-label="Instagram"');
    expect(social).toContain('aria-label="WhatsApp"');
    expect(social).toContain('aria-label="example.org"');
    expect(social).toContain("Follow us");
  });

  test("with nothing filled in, nothing is drawn (no title over an empty column)", () => {
    const empty: BusinessInfo = {
      ...business,
      street: "",
      postal: "",
      city: "",
      phone: "",
      social: [],
      week: [],
    };
    expect(html(h(BusinessHoursList, { business: empty, props: {}, lang: "en" }))).toBe("");
    expect(html(h(BusinessContact, { business: empty, props: {} }))).toBe("");
    expect(html(h(SocialLinks, { business: empty, props: {} }))).toBe("");
    expect(html(h(BusinessHoursList, { business: null, props: {}, lang: "en" }))).toBe("");
    expect(
      html(
        h(TermLinks, {
          list: { terms: [], total: 0, postsHref: "/blog" },
          kind: "category",
          props: {},
        }),
      ),
    ).toBe("");
  });

  test("the copyright line has the year and the site's name", () => {
    expect(html(h(Copyright, { siteName: "Rosa's Bakery", year: 2026 }))).toBe(
      '<p class="oks-copyright">© 2026 Rosa&#x27;s Bakery</p>',
    );
  });
});

describe("the blog's lists", () => {
  const list = {
    terms: [
      { name: "Recipes", slug: "recipes", count: 2 },
      { name: "News", slug: "news", count: 1 },
    ],
    total: 3,
    postsHref: "/blog",
  };
  test("categories with how many posts, and All posts first when the layout asks for it", () => {
    const shown = html(h(TermLinks, { list: list, kind: "category", props: { allPosts: true } }));
    expect(shown.indexOf('href="/blog"')).toBeLessThan(shown.indexOf('href="/category/recipes"'));
    expect(shown).toContain("<span>3</span>");
    expect(html(h(TermLinks, { list: list, kind: "category", props: {} }))).not.toContain(
      "All posts",
    );
  });
  test("tags link to their own pages", () => {
    const shown = html(h(TermLinks, { list: list, kind: "tag", props: { title: "Tags" } }));
    expect(shown).toContain('href="/tag/recipes"');
    expect(shown).toContain(">Tags</h2>");
  });
});
