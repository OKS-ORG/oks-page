import { describe, expect, it } from "vitest";
import { activityCsv, describe as sentence, kindOf } from "./activity.js";

describe("Activity log words", () => {
  it("reads each change as a plain sentence in its kind", () => {
    expect(sentence("content.publish", { title: "Christmas hours" }, "")).toBe(
      'Published "Christmas hours"',
    );
    expect(sentence("content.update", { title: "About", type: "page" }, "")).toBe(
      'Changed the page "About"',
    );
    expect(sentence("user.role", { name: "Marco", role: "Editor" }, "")).toBe(
      "Gave Marco the role Editor",
    );
    expect(
      sentence(
        "security.changed",
        { before: { passwordMinLength: 10 }, after: { passwordMinLength: 12 } },
        "",
      ),
    ).toBe("Shortest password set to 12");
    expect(sentence("plugin.enabled", {}, "forms")).toBe("Turned on the plugin forms");
    expect(sentence("backup.made", { kind: "daily" }, "")).toBe("Daily backup made");
    expect(sentence("some_plugin.did_thing", {}, "")).toBe("Some plugin did thing");
    expect(kindOf("content.publish")).toBe("Content");
    expect(kindOf("user.role")).toBe("People");
    expect(kindOf("passkey.add")).toBe("People");
    expect(kindOf("security.changed")).toBe("Security");
    expect(kindOf("plugin.removed")).toBe("Plugins");
    expect(kindOf("host.denied")).toBe("Plugins");
    expect(kindOf("backup.made")).toBe("Backups");
    expect(kindOf("email_text.change")).toBe("Emails");
    expect(kindOf("cache.clear")).toBe("Settings");
  });

  it("downloads as CSV that a spreadsheet cannot run as a formula", () => {
    const csv = activityCsv([
      {
        id: "1",
        what: '=HYPERLINK("x")',
        kind: "Content",
        who: "Rosa, the owner",
        whoId: "u",
        at: Date.UTC(2026, 11, 9, 14, 5),
        action: "content.publish",
        details: [],
      },
    ]);
    expect(csv).toBe(
      'When,Who,Kind,What\n2026-12-09T14:05:00.000Z,"Rosa, the owner",Content,"\'=HYPERLINK(""x"")"\n',
    );
  });
});
