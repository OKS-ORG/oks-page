// The widgets of step 335: only safe, offered settings are kept, and the tree rules say where they may go.
import { describe, expect, test } from "vitest";
import { checkBlocks, placementProblem } from "./index.js";
import { readCounter, readFocus } from "./widgets.js";

const one = (type: string, props: Record<string, unknown>) =>
  checkBlocks({ version: 1, blocks: [{ id: "a1", type, props, content: null, children: [] }] }).body
    .blocks[0]!;

describe("step 335 widgets", () => {
  test("a picture keeps a shape and a focus point it offers, and drops the rest", () => {
    expect(
      one("image", { src: "/uploads/a.jpg", shape: "tall", focus: { x: 30.4, y: 120 } }).props,
    ).toEqual({
      src: "/uploads/a.jpg",
      shape: "tall",
      focus: { x: 30, y: 100 },
    });
    const odd = one("image", {
      src: "/uploads/a.jpg",
      shape: "round",
      focus: { x: 50, y: 50 },
    }).props;
    expect(odd["shape"]).toBeUndefined();
    // The middle is the browser's own choice and is not stored.
    expect(odd["focus"]).toBeUndefined();
    expect(readFocus("30 70")).toBeNull();
  });

  test("lists keep only named items, safe photos and 1 to 5 stars", () => {
    const team = one("team", {
      items: [
        { name: "Rosa", role: "Baker", photo: "javascript:alert(1)" },
        { name: "", role: "nobody" },
        { name: "Ana", photo: "/uploads/ana.jpg", extra: "x" },
      ],
    });
    expect(team.props["items"]).toEqual([
      { name: "Rosa", role: "Baker", photo: "" },
      { name: "Ana", role: "", photo: "/uploads/ana.jpg" },
    ]);
    const reviews = one("reviews", {
      items: [
        { quote: "Lovely", name: "Maria", stars: 9 },
        { quote: "Good", stars: 4 },
      ],
    });
    expect(reviews.props["items"]).toEqual([
      { quote: "Lovely", name: "Maria", detail: "" },
      { quote: "Good", name: "", detail: "", stars: 4 },
    ]);
    const prices = one("priceList", {
      items: [{ name: "Rye loaf", price: "4.00" }, { price: "1" }],
    });
    expect(prices.props["items"]).toEqual([{ name: "Rye loaf", price: "4.00", description: "" }]);
  });

  test("a counter keeps a real number with short words; before and after need safe pictures", () => {
    expect(one("counter", { to: "120", suffix: "+", label: "Loaves a day", x: 1 }).props).toEqual({
      to: 120,
      suffix: "+",
      label: "Loaves a day",
      x: 1,
    });
    expect(one("counter", { to: "many" }).props["to"]).toBeUndefined();
    expect(readCounter({ to: 2.5 })).toEqual({
      to: 2.5,
      decimals: 1,
      prefix: "",
      suffix: "",
      label: "",
    });
    const pair = one("beforeAfter", {
      beforeSrc: "/uploads/a.jpg",
      afterSrc: "data:text/html,x",
    }).props;
    expect(pair["beforeSrc"]).toBe("/uploads/a.jpg");
    expect(pair["afterSrc"]).toBeUndefined();
  });

  test("grid columns, slides at once and the map's way of showing are kept within what is offered", () => {
    expect(one("grid", { columns: 9 }).props["columns"]).toBe(3);
    expect(one("grid", { columns: 4 }).props["columns"]).toBe(4);
    expect(one("slider", { perView: 3 }).props["perView"]).toBe(3);
    expect(one("slider", { perView: 1 }).props["perView"]).toBeUndefined();
    const map = one("map", {
      query: "Lisbon",
      show: "page",
      place: { lat: 38.7, lon: -9.1 },
    }).props;
    expect(map["show"]).toBe("page");
    expect(map["place"]).toEqual({ lat: 38.7, lon: -9.1 });
    const wrong = one("map", { query: "x", show: "popup", place: { lat: 99, lon: 0 } }).props;
    expect(wrong["show"]).toBeUndefined();
    expect(wrong["place"]).toBeUndefined();
  });

  test("a grid holds blocks but not a section; the list widgets hold nothing", () => {
    expect(placementProblem("grid", "heading")).toBeNull();
    expect(placementProblem("grid", "section")).toMatch(/top of the page/);
    expect(placementProblem("team", "heading")).toMatch(/cannot hold other blocks/);
    expect(placementProblem("counter", "paragraph")).toMatch(/cannot hold other blocks/);
  });
});
