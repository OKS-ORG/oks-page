// The HTML writer: every block type, the escaping, and the hostile documents (EC-33).
import { checkBlocks, type Block } from "@oks-page/content-safety";
import { describe, expect, test } from "vitest";
import { escapeHtml, pageCss, writeBlocks } from "./html.js";

let n = 0;
const block = (type: string, over: Partial<Block> = {}): Block => ({
  id: `b${++n}`,
  type,
  props: {},
  content: null,
  children: [],
  ...over,
});
const text = (value: string, styles?: Record<string, unknown>) => ({
  type: "text",
  text: value,
  ...(styles ? { styles } : {}),
});
const para = (...content: unknown[]) => block("paragraph", { content });
const html = (...blocks: Block[]) => writeBlocks(blocks).html;

describe("text blocks and inline styles", () => {
  test("a paragraph, with every style in a fixed order", () => {
    expect(html(para(text("Hello")))).toBe("<p>Hello</p>");
    expect(
      html(
        para(
          text("x", { bold: true, italic: true, underline: true, strikethrough: true, code: true }),
        ),
      ),
    ).toBe("<p><s><u><em><strong><code>x</code></strong></em></u></s></p>");
    expect(html(para(text("a", { superscript: true }), text("b", { subscript: true })))).toBe(
      "<p><sup>a</sup><sub>b</sub></p>",
    );
  });

  test("safe colours are written, as style values", () => {
    expect(html(para(text("c", { color: "#ff0000", backgroundColor: "rgb(0, 0, 255)" })))).toBe(
      '<p><span style="color:#ff0000;background-color:rgb(0, 0, 255)">c</span></p>',
    );
  });

  test("a link is written with rel, a mention as a span, a new line as <br>", () => {
    expect(html(para({ type: "link", text: "oks", href: "https://example.com/a?b=1&c=2" }))).toBe(
      '<p><a href="https://example.com/a?b=1&amp;c=2" rel="noopener noreferrer">oks</a></p>',
    );
    expect(html(para({ type: "mention", text: "@Ada", id: "u1" }))).toBe(
      '<p><span class="mention">@Ada</span></p>',
    );
    expect(html(para(text("a\nb")))).toBe("<p>a<br>b</p>");
  });

  test("headings clamp to levels 1 to 6; alignment is written only for the known values", () => {
    expect(html(block("heading", { props: { level: 3 }, content: [text("T")] }))).toBe(
      "<h3>T</h3>",
    );
    expect(html(block("heading", { props: { level: 99 }, content: [text("T")] }))).toBe(
      "<h6>T</h6>",
    );
    expect(html(block("heading", { content: [text("T")] }))).toBe("<h2>T</h2>");
    expect(html(block("paragraph", { props: { align: "center" }, content: [text("c")] }))).toBe(
      '<p style="text-align:center">c</p>',
    );
    expect(
      html(block("paragraph", { props: { align: 'x" onclick="y' }, content: [text("c")] })),
    ).toBe("<p>c</p>");
  });

  test("quote, callout and toggle", () => {
    expect(html(block("quote", { content: [text("q")] }))).toBe(
      "<blockquote><p>q</p></blockquote>",
    );
    expect(html(block("callout", { props: { variant: "warning" }, content: [text("w")] }))).toBe(
      '<aside class="callout callout-warning"><p>w</p></aside>',
    );
    expect(
      html(block("callout", { props: { variant: 'x"><script>' }, content: [text("w")] })),
    ).toBe('<aside class="callout callout-info"><p>w</p></aside>');
    expect(
      html(block("toggle", { content: [text("More")], children: [para(text("Hidden"))] })),
    ).toBe("<details><summary>More</summary><p>Hidden</p></details>");
  });
});

describe("lists", () => {
  const item = (type: string, value: string, over: Partial<Block> = {}) =>
    block(type, { content: [text(value)], ...over });

  test("neighbouring items of one kind are one list, and another block breaks it", () => {
    expect(html(item("bulletList", "a"), item("bulletList", "b"))).toBe(
      "<ul><li>a</li><li>b</li></ul>",
    );
    expect(html(item("bulletList", "a"), para(text("p")), item("bulletList", "b"))).toBe(
      "<ul><li>a</li></ul><p>p</p><ul><li>b</li></ul>",
    );
    expect(html(item("numberedList", "1"), item("numberedList", "2"))).toBe(
      "<ol><li>1</li><li>2</li></ol>",
    );
    expect(html(item("bulletList", "a"), item("numberedList", "b"))).toBe(
      "<ul><li>a</li></ul><ol><li>b</li></ol>",
    );
  });

  test("a task list has disabled check boxes, and nested items are nested lists", () => {
    expect(
      html(item("taskList", "done", { props: { checked: true } }), item("taskList", "todo")),
    ).toBe(
      '<ul class="task-list"><li><input type="checkbox" disabled checked> done</li><li><input type="checkbox" disabled> todo</li></ul>',
    );
    expect(html(item("bulletList", "a", { children: [item("bulletList", "a1")] }))).toBe(
      "<ul><li>a<ul><li>a1</li></ul></li></ul>",
    );
  });
});

describe("media and other blocks", () => {
  test("an image: checked address, escaped alt, an optional caption", () => {
    expect(html(block("image", { props: { src: "/uploads/a.webp", alt: 'a "b" <c>' } }))).toBe(
      '<figure><img src="/uploads/a.webp" alt="a &quot;b&quot; &lt;c&gt;" loading="lazy"></figure>',
    );
    expect(
      html(
        block("image", { props: { src: "https://x.test/a.png", alt: "x", caption: "Cap <1>" } }),
      ),
    ).toBe(
      '<figure><img src="https://x.test/a.png" alt="x" loading="lazy"><figcaption>Cap &lt;1&gt;</figcaption></figure>',
    );
  });

  test("a video is drawn only from an allowed host, through the privacy-friendly player", () => {
    // The player address sits in a data attribute until the visitor clicks (PB-93); "load at once" draws the frame.
    const player = (src: string) => `data-player="${src}"`;
    expect(
      html(block("video", { props: { src: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" } })),
    ).toContain(player("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"));
    expect(html(block("video", { props: { src: "https://youtu.be/dQw4w9WgXcQ" } }))).toContain(
      player("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"),
    );
    expect(html(block("video", { props: { src: "https://vimeo.com/123456789" } }))).toContain(
      player("https://player.vimeo.com/video/123456789"),
    );
    // "Load at once" needs the visitor's consent first (spec 18): the page draws no frame, only a mark that the consent
    // notice's script reads once the visitor accepts "videos and maps".
    const now = html(
      block("video", { props: { src: "https://vimeo.com/123456789", loadNow: true } }),
    );
    expect(now).not.toContain("<iframe");
    expect(now).toContain(player("https://player.vimeo.com/video/123456789"));
    expect(now).toContain('data-consent="media"');
    expect(html(block("video", { props: { src: "https://vimeo.com/123456789" } }))).not.toContain(
      "data-consent",
    );
    expect(html(block("video", { props: { src: "https://evil.test/v.mp4" } }))).toBe("");
    expect(
      html(block("video", { props: { src: "http://www.youtube.com/watch?v=dQw4w9WgXcQ" } })),
    ).toBe("");
  });

  test("embed, file and bookmark are links", () => {
    expect(html(block("embed", { props: { url: "https://example.com/x" } }))).toBe(
      '<p><a href="https://example.com/x" rel="noopener noreferrer">https://example.com/x</a></p>',
    );
    expect(
      html(block("file", { props: { url: "/uploads/r.pdf", name: "Report", size: 2_500_000 } })),
    ).toBe(
      '<p><a href="/uploads/r.pdf" download rel="noopener noreferrer">Report</a> <span class="file-size">2.5 MB</span></p>',
    );
    expect(
      html(
        block("bookmark", {
          props: { url: "https://example.com", title: "Ex", description: "About" },
        }),
      ),
    ).toBe(
      '<p><a href="https://example.com" target="_blank" rel="noopener noreferrer">Ex</a></p><p>About</p>',
    );
  });

  test("code is escaped text in a language class; a divider is <hr>", () => {
    expect(
      html(
        block("codeBlock", { props: { language: "ts" }, content: [text("if (a < b && c) {}")] }),
      ),
    ).toBe('<pre><code class="language-ts">if (a &lt; b &amp;&amp; c) {}</code></pre>');
    expect(
      html(block("codeBlock", { props: { language: 'x"><script>' }, content: [text("1")] })),
    ).toBe('<pre><code class="language-xscript">1</code></pre>');
    expect(html(block("divider"))).toBe("<hr>");
  });

  test("a table, with an optional header row", () => {
    const rows = [{ cells: [[text("A")], [text("B")]] }, { cells: [[text("1")], [text("2 & 3")]] }];
    expect(html(block("table", { content: { rows } }))).toBe(
      "<table><tbody><tr><td>A</td><td>B</td></tr><tr><td>1</td><td>2 &amp; 3</td></tr></tbody></table>",
    );
    expect(html(block("table", { props: { headerRow: true }, content: { rows } }))).toBe(
      '<table><thead><tr><th scope="col">A</th><th scope="col">B</th></tr></thead><tbody><tr><td>1</td><td>2 &amp; 3</td></tr></tbody></table>',
    );
  });

  test("columns hold their children side by side", () => {
    expect(html(block("columns", { children: [para(text("L")), para(text("R"))] }))).toBe(
      '<div class="columns"><div class="column"><p>L</p></div><div class="column"><p>R</p></div></div>',
    );
  });

  test("the layout blocks (PB-90): section, container, column, spacer, buttons", () => {
    const button = block("button", {
      props: { text: "Read <more>", href: "https://example.com/a", variant: "outline" },
    });
    const plain = block("button", { props: { text: "No link", href: "javascript:alert(1)" } });
    expect(
      html(
        block("section", {
          props: { width: "full", anchor: "top" },
          children: [
            block("container", {
              children: [
                block("columns", { children: [block("column", { children: [para(text("A"))] })] }),
                block("spacer", { props: { size: "xl" } }),
                block("buttonGroup", { children: [button, plain] }),
              ],
            }),
          ],
        }),
      ),
    ).toBe(
      '<section id="top" class="section section-full"><div class="container"><div class="columns"><div class="column"><p>A</p></div></div><div class="spacer spacer-xl" aria-hidden="true"></div><div class="button-group"><a class="button button-outline" href="https://example.com/a" rel="noopener noreferrer">Read &lt;more&gt;</a><span class="button button-solid">No link</span></div></div></section>',
    );
  });

  test("a section's background picture comes only from this site's uploads, and a tone names the band (step 329)", () => {
    expect(
      html(
        block("section", {
          props: { width: "full", picture: "/uploads/2026/12/shelf.jpg", tone: "dark" },
        }),
      ),
    ).toBe(
      '<section class="section section-full section-has-picture section-dark"><img class="section-bg" src="/uploads/2026/12/shelf.jpg" alt="" loading="lazy"></section>',
    );
    for (const bad of ["https://example.com/a.jpg", "/uploads/../secret", "javascript:alert(1)", 7])
      expect(html(block("section", { props: { picture: bad } }))).toBe(
        '<section class="section section-boxed"></section>',
      );
    expect(html(block("section", { props: { tone: "loud" } }))).toBe(
      '<section class="section section-boxed"></section>',
    );
    expect(html(block("section", { props: { tone: "soft" } }))).toBe(
      '<section class="section section-boxed section-soft"></section>',
    );
    const checked = checkBlocks({
      version: 1,
      blocks: [
        block("section", { props: { picture: "https://evil.example/x.jpg", tone: "loud" } }),
      ],
    });
    expect(checked.body.blocks[0]!.props).toEqual({});
  });

  test("a bad anchor, an unknown spacer size and an empty button are handled", () => {
    expect(html(block("section", { props: { anchor: 'x" onload="y' } }))).toBe(
      '<section class="section section-boxed"></section>',
    );
    expect(html(block("spacer", { props: { size: "huge" } }))).toContain("spacer-md");
    expect(html(block("button", { props: { text: "  " } }))).toBe("");
    expect(writeBlocks([block("button", { props: { text: "Go" } })]).plainText).toBe("Go");
  });

  test("a style becomes a class from the page CSS, never an inline style (PB-65)", () => {
    const style = { base: { gap: "8px" }, desktop: { gap: "16px" } };
    const out = html(block("container", { props: { style } }), para(text("x")));
    expect(out).toMatch(new RegExp('^<div class="oks-s-[0-9a-f]{10} container"></div><p>x</p>$'));
    expect(out).not.toContain("style=");
    const css = pageCss([
      block("container", { props: { style } }),
      block("section", { props: { style } }),
    ]);
    // the same style on two blocks is written once; the base rules of the layout blocks come first
    expect(css.split("\n").filter((l) => l.includes("oks-s-"))).toHaveLength(2);
    expect(css.startsWith(".section{")).toBe(true);
    expect(css).toContain("gap:8px");
    expect(pageCss([para(text("x"))])).toBe("");
    // a hostile style never reaches the CSS
    const hostile = pageCss([
      block("container", { props: { style: { base: { "background-image": "url(x)" } } } }),
    ]);
    expect(hostile).not.toContain("url");
    expect(hostile).not.toContain("oks-s-");
  });

  test("a block type the writer does not know is left out and reported", () => {
    const written = writeBlocks([
      para(text("a")),
      block("weather"),
      block("weather"),
      block("clock"),
    ]);
    expect(written.html).toBe("<p>a</p>");
    expect(written.skipped).toEqual(["clock", "weather"]);
  });

  test("a plugin's block (a type with the plugin's id, a hyphen and the block's name) leaves a marker with its type and id", () => {
    const card = block("pricing-card", { id: "card1" });
    const written = writeBlocks([para(text("a")), card]);
    expect(written.html).toBe(
      '<p>a</p><div data-oks-plugin-block="pricing-card" data-oks-block-id="card1"></div>',
    );
    // It is not reported as skipped: the site draws it when the page is shown.
    expect(written.skipped).toEqual([]);
    // Nothing from the block can break out of the marker.
    const odd = writeBlocks([block('x-"><script>', { id: 'i"d' })]);
    expect(odd.html).not.toContain("<script>");
  });
});

describe("plain text", () => {
  test("text of every block, one line each, with the alt text of images and the cells of tables", () => {
    const written = writeBlocks([
      block("heading", { props: { level: 1 }, content: [text("Title")] }),
      para(text("One "), text("two", { bold: true })),
      block("bulletList", {
        content: [text("item")],
        children: [block("bulletList", { content: [text("nested")] })],
      }),
      block("image", { props: { src: "/a.png", alt: "A cat" } }),
      block("table", { content: { rows: [{ cells: [[text("x")], [text("y")]] }] } }),
      block("divider"),
      block("pricing-card", { content: [text("hidden plugin text")] }),
    ]);
    expect(written.plainText).toBe("Title\nOne two\nitem\nnested\nA cat\nx y\nhidden plugin text");
  });
});

describe("a decorative picture", () => {
  test("is written with an empty description, and its description is left out of the plain text", () => {
    const decorative = block("image", {
      props: { src: "/a.png", alt: "A cat", decorative: true, caption: "Cap" },
    });
    expect(html(decorative)).toBe(
      '<figure><img src="/a.png" alt="" loading="lazy"><figcaption>Cap</figcaption></figure>',
    );
    expect(writeBlocks([decorative]).plainText).toBe("Cap");
    // Anything but true changes nothing.
    expect(
      html(block("image", { props: { src: "/a.png", alt: "A cat", decorative: "yes" } })),
    ).toBe('<figure><img src="/a.png" alt="A cat" loading="lazy"></figure>');
  });
});

describe("hostile documents (EC-33)", () => {
  const hostile: Block[] = [
    para(text("x", { color: 'red" onmouseover="alert(1)' })),
    para(text("x", { backgroundColor: "url(javascript:alert(9))" })),
    para({ type: "link", text: "a", href: "javascript:alert(1)" }),
    para({ type: "link", text: "a", href: " jav\tascript:alert(1)" }),
    para({ type: "link", text: "a", href: 'https://x.test/" onclick="alert(1)' }),
    para({ type: "link", text: '"><script>alert(1)</script>', href: "https://x.test" }),
    para(text("<img src=x onerror=alert(1)>")),
    block("image", { props: { src: "javascript:alert(1)", alt: "x" } }),
    block("image", { props: { src: 'x.png" onerror="alert(1)', alt: '" onload="alert(1)' } }),
    block("image", { props: { src: "data:text/html,<script>alert(1)</script>", alt: "x" } }),
    block("video", { props: { src: "javascript:alert(1)" } }),
    block("video", { props: { src: 'https://www.youtube.com/watch?v=x"onload="alert(1)' } }),
    block("embed", { props: { url: "javascript:alert(1)" } }),
    block("file", { props: { url: "vbscript:x", name: "<b onmouseover=alert(1)>f</b>" } }),
    block("bookmark", {
      props: { url: "data:text/html;base64,PHNjcmlwdD4=", title: "<script>t</script>" },
    }),
    block("codeBlock", {
      props: { language: 'js" onclick="x' },
      content: [text("</code><script>alert(1)</script>")],
    }),
    block("table", { content: { rows: [{ cells: [[text("<script>alert(1)</script>")]] }] } }),
    block("callout", {
      props: { variant: '"><img src=x onerror=alert(1)>' },
      content: [text("c")],
    }),
    block("paragraph", {
      props: { align: "center;background:url(javascript:alert(1))" },
      content: [text("a")],
    }),
  ];

  const unsafe = (out: string): string[] => {
    const problems: string[] = [];
    // A tag with an event handler: an attribute named on... Quoted values are emptied first, so text that only
    // looks like an attribute inside a properly quoted value is not mistaken for one.
    const tags = out.replace(/"[^"]*"/g, '""');
    if (/<[a-z][^>]*\son[a-z]+\s*=/i.test(tags)) problems.push("event handler");
    if (/<script/i.test(out)) problems.push("script tag");
    if (/(?:href|src)\s*=\s*"\s*(?:javascript|vbscript|data):/i.test(out))
      problems.push("script address");
    if (/url\(/i.test(out)) problems.push("css url()");
    return problems;
  };

  test("the writer alone (no block checks) never writes an event handler, a script or a script address", () => {
    for (const [i, b] of hostile.entries()) {
      const out = html(b);
      expect(unsafe(out), `case ${i}: ${out}`).toEqual([]);
    }
  });

  test("after the block checks too: the two layers agree", () => {
    const { body } = checkBlocks({ version: 1, blocks: hostile });
    expect(unsafe(writeBlocks(body.blocks).html)).toEqual([]);
  });

  test('escaping: text and attribute values never keep a raw < > " or &', () => {
    expect(escapeHtml(`<a href="x">&'</a>`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;",
    );
    expect(html(para(text("<b>&")))).toBe("<p>&lt;b&gt;&amp;</p>");
  });

  test("a document nested deeper than the limit is cut, not followed forever", () => {
    let deep = para(text("bottom"));
    for (let i = 0; i < 40; i++) deep = block("quote", { content: [text("q")], children: [deep] });
    const out = html(deep);
    expect(out).not.toContain("bottom");
    expect(out.length).toBeLessThan(5000);
  });

  test("odd input does not throw", () => {
    expect(() => writeBlocks([null, undefined, 5, { type: "paragraph" }] as never)).not.toThrow();
    expect(writeBlocks([] as Block[])).toEqual({ html: "", plainText: "", skipped: [] });
  });
});

describe("motion (step 334)", () => {
  test("a block with motion gets its attributes on its first tag, and the page its rules", () => {
    const heading = block("heading", {
      props: { level: 2, motion: { in: "fade-up", delay: 0.2, hover: "grow" } },
      content: [text("Hello")],
    });
    expect(html(heading)).toBe(
      '<h2 data-motion-in="fade-up" data-motion-delay="0.2" data-motion-hover="grow">Hello</h2>',
    );
    expect(pageCss([heading])).toContain("prefers-reduced-motion:no-preference");
    // Without motion: no attributes and no rules.
    const plain = block("heading", { props: { level: 2 }, content: [text("Hello")] });
    expect(html(plain)).toBe("<h2>Hello</h2>");
    expect(pageCss([plain])).not.toContain("motion");
  });
});

describe("step 335 widgets", () => {
  const b = (type: string, props: Record<string, unknown>, children: Block[] = []): Block => ({
    id: `b${type}`,
    type,
    props,
    content: null,
    children,
  });
  test("a picture with a shape, a focus point and a link; the page's style sheet holds the focus rule", () => {
    const pic = b("image", {
      src: "/uploads/a.jpg",
      alt: "Bread",
      shape: "wide",
      focus: { x: 20, y: 80 },
      href: "/shop",
    });
    expect(writeBlocks([pic]).html).toBe(
      '<figure class="pic pic-wide pic-f-20-80"><a href="/shop"><img src="/uploads/a.jpg" alt="Bread" loading="lazy"></a></figure>',
    );
    const css = pageCss([pic]);
    expect(css).toContain(".pic-f-20-80 img{object-position:20% 80%}");
    expect(css).toContain(".pic-wide img{aspect-ratio:16/9}");
  });

  test("grid, card slider, team, reviews, price list and counter, with every word escaped", () => {
    const html = writeBlocks([
      b("grid", { columns: 4 }, [b("paragraph", {})]),
      b("slider", { perView: 3, label: "Cards" }),
      b("team", { items: [{ name: "Rosa <b>", role: "Baker", photo: "/uploads/r.jpg" }] }),
      b("reviews", { items: [{ quote: "Lovely", name: "Maria", stars: 4 }] }),
      b("priceList", { items: [{ name: "Rye", price: "4.00", description: "Dark" }] }),
      b("counter", { to: 120, suffix: "+", label: "Loaves" }),
    ]).html;
    expect(html).toContain('<div class="grid grid-4">');
    expect(html).toContain('<div class="slider slider-cards slider-3" role="region"');
    expect(html).toContain('<p class="team-name">Rosa &lt;b&gt;</p>');
    expect(html).toContain(
      '<p class="review-stars" role="img" aria-label="4 out of 5 stars">★★★★☆</p>',
    );
    expect(html).toContain('<span class="price-value">4.00</span>');
    expect(html).toContain(
      '<div class="counter"><span class="counter-value"><span class="counter-number" data-count="120">120</span>+</span><span class="counter-label">Loaves</span></div>',
    );
  });

  test("before and after needs two pictures; without them the builder shows a note and the site nothing", () => {
    const pair = b("beforeAfter", {
      beforeSrc: "/uploads/a.jpg",
      afterSrc: "/uploads/b.jpg",
      afterLabel: "Now",
    });
    expect(writeBlocks([pair]).html).toContain('<span class="ba-label">Before</span>');
    expect(writeBlocks([pair]).html).toContain('<span class="ba-label">Now</span>');
    const empty = b("beforeAfter", {});
    expect(writeBlocks([empty]).html).toBe("");
    expect(writeBlocks([empty], { ids: true }).html).toBe(
      '<div data-oks-id="bbeforeAfter" data-oks-empty="">Before and after: choose two pictures in the panel</div>',
    );
  });

  test("a map on the page loads after a click: Google from the words, OpenStreetMap around the saved place", () => {
    const google = writeBlocks([
      b("map", { query: "Rua das Flores", provider: "google", show: "page" }),
    ]).html;
    expect(google).toContain(
      'data-player="https://www.google.com/maps?q=Rua%20das%20Flores&amp;output=embed"',
    );
    const osm = writeBlocks([
      b("map", {
        query: "Lisbon",
        provider: "osm",
        show: "page",
        place: { lat: 38.7, lon: -9.14 },
      }),
    ]).html;
    expect(osm).toContain(
      "https://www.openstreetmap.org/export/embed.html?bbox=-9.146000,38.694000,-9.134000,38.706000&amp;layer=mapnik&amp;marker=38.700000,-9.140000",
    );
    // OpenStreetMap without a found place stays a link.
    expect(writeBlocks([b("map", { query: "Lisbon", show: "page" })]).html).toContain(
      '<p class="map">',
    );
    expect(pageCss([b("map", { query: "x" })])).toContain(".video-load{");
  });
});
