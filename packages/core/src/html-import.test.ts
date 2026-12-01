// HTML into blocks: what each element becomes, what is made safe or left out, and the import as drafts.
import { newId } from "@oks-page/db";
import { openers, type TestDb } from "@oks-page/db/testing";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Actor } from "./content.js";
import { htmlToBlocks, importPagesFromHtml } from "./html-import.js";
import { DEFAULT_ROLES } from "./roles.js";
import { runSetup } from "./setup.js";

type Block = {
  type: string;
  props: Record<string, unknown>;
  content: unknown;
};
const words = (block: Block) => (block.content as { text: string }[]).map((r) => r.text).join("");
const blocksOf = async (html: string) => (await htmlToBlocks(html)).blocks as Block[];

describe("HTML into blocks", () => {
  test("headings, text with styles and links, lists, quotes, code and dividers", async () => {
    const made = await htmlToBlocks(`<!doctype html><title>From the head</title>
      <h1>Opening  hours</h1>
      <p>We are <b>open</b> from <a href="/times">nine</a>.</p>
      <h2>Days</h2>
      <ul><li>Monday<ul><li>Late</li></ul></li><li><input type="checkbox" checked> Bread</li></ul>
      <ol><li><p>First</p></li></ol>
      <blockquote><p>Good bread.</p></blockquote>
      <pre><code class="language-js">const a = 1;
  b();</code></pre><hr>`);
    expect(made.title).toBe("Opening hours");
    const blocks = made.blocks as Block[];
    expect(blocks.map((b) => b.type)).toEqual([
      "paragraph",
      "heading",
      "bulletList",
      "bulletList",
      "taskList",
      "numberedList",
      "quote",
      "codeBlock",
      "divider",
    ]);
    expect(blocks[0]!.content).toEqual([
      { type: "text", text: "We are ", styles: {} },
      { type: "text", text: "open", styles: { bold: true } },
      { type: "text", text: " from ", styles: {} },
      { type: "link", text: "nine", href: "/times" },
      { type: "text", text: ".", styles: {} },
    ]);
    expect(blocks[1]!.props).toEqual({ level: 2 });
    expect([words(blocks[2]!), words(blocks[3]!)]).toEqual(["Monday", "Late"]);
    expect(blocks[4]!.props).toEqual({ checked: true });
    expect(blocks[7]).toMatchObject({ props: { language: "js" } });
    expect(words(blocks[7]!)).toBe("const a = 1;\n  b();");
    expect(made.fixed).toEqual([]);
    expect(made.needs).toEqual([]);
  });

  test("pictures, captions, tables, videos and loose text", async () => {
    const blocks =
      await blocksOf(`<div>Loose words <img src="/uploads/a.png" alt="A loaf"> after</div>
      <figure><img src="/uploads/b.png" alt="Oven"><figcaption>Our oven</figcaption></figure>
      <table><tr><th>Day</th><th>Open</th></tr><tr><td>Mon</td><td>9</td></tr></table>
      <iframe src="https://www.youtube.com/watch?v=dQw4w9WgXcQ"></iframe>`);
    expect(blocks.map((b) => b.type)).toEqual(["paragraph", "image", "image", "table", "video"]);
    expect(words(blocks[0]!)).toBe("Loose words after");
    expect(blocks[2]!.props).toEqual({ src: "/uploads/b.png", alt: "Oven", caption: "Our oven" });
    expect(blocks[3]).toMatchObject({
      props: { headerRow: true },
      content: { rows: [{ cells: [[{ text: "Day" }], [{ text: "Open" }]] }, expect.anything()] },
    });
  });

  test("scripts and unsafe addresses are removed, and what cannot come over is told", async () => {
    const made = await htmlToBlocks(`<head><script>steal()</script></head>
      <p onclick="x()"><span onmouseover="y()">Hello</span> <a href="javascript:alert(1)">there</a></p>
      <script>alert(2)</script><form><input name="q"></form><iframe src="https://evil.example/x"></iframe>
      <img src="https://old.example/p.jpg">`);
    expect(JSON.stringify(made.blocks)).not.toMatch(/alert|steal|javascript|onclick/);
    expect(words((made.blocks as Block[])[0]!)).toBe("Hello there");
    expect(made.fixed.join(" ")).toMatch(/Removed a script/);
    expect(made.fixed.join(" ")).toMatch(/Made a link safe/);
    expect(made.fixed.join(" ")).toMatch(/scripts written inside/);
    expect(made.needs.join(" ")).toMatch(/form cannot be brought over/);
    expect(made.needs.join(" ")).toMatch(/embedded frame/);
    expect(made.needs.join(" ")).toMatch(/old address/);
    expect(made.needs.join(" ")).toMatch(/no description/);
  });

  test("a file made to break the reader ends", async () => {
    const deep = "<div>".repeat(5000) + "x" + "</div>".repeat(5000);
    await expect(htmlToBlocks(deep)).resolves.toMatchObject({ title: "" });
  });
});

const T = new Date(1_700_000_000_000);
const actorOf = (userId: string, role: string): Actor => {
  const caps = DEFAULT_ROLES.find((r) => r.key === role)!.capabilities;
  return { userId, can: (capability) => caps.includes(capability) };
};

for (const { kind, open, skip } of openers) {
  describe.skipIf(skip)(`${kind}: importing HTML files`, () => {
    let db: TestDb;
    let siteId = "";
    let anna: Actor;

    beforeEach(async () => {
      db = await open();
      const setup = await runSetup(
        db.runner,
        async ({ name, email }) => {
          const userId = newId();
          await db.run(
            "insert into users (id, name, email, created_at, updated_at) values (?, ?, ?, ?, ?)",
            [userId, name, email, T, T],
          );
          return { userId };
        },
        {
          siteName: "S",
          admin: { name: "Anna", email: "anna@example.com", password: "a-long-password" },
        },
      );
      siteId = setup.siteId;
      anna = actorOf(setup.userId, "administrator");
    });
    afterEach(async () => db.close());

    test("each file is a draft; the report says what was fixed and what needs a look", async () => {
      const result = await importPagesFromHtml(db.runner, anna, siteId, [
        { name: "about-us.html", text: "<p>Hello</p><script>x()</script>" },
        { name: "b.html", text: "<h1>Our bread</h1><p>Rye.</p><form></form>" },
      ]);
      if (!result.ok) throw new Error(result.message);
      expect(result.created).toBe(2);
      expect(result.items.map((i) => [i.title, i.status])).toEqual([
        ["about us", "draft"],
        ["Our bread", "draft"],
      ]);
      expect(result.items[0]!.fixed).toEqual(["Removed a script."]);
      expect(result.items[1]!.needs![0]).toMatch(/form/);
      const rows = await db.run("select status from entries where title = 'Our bread'");
      expect(rows).toEqual([{ status: "draft" }]);
    });

    test("no files, and a person who may not add content, are refused in words", async () => {
      expect(await importPagesFromHtml(db.runner, anna, siteId, [])).toMatchObject({ ok: false });
      const nobody: Actor = { userId: anna.userId, can: () => false };
      const result = await importPagesFromHtml(db.runner, nobody, siteId, [
        { name: "a.html", text: "<p>x</p>" },
      ]);
      expect(result).toMatchObject({ ok: true, created: 0, skipped: 1 });
    });
  });
}
