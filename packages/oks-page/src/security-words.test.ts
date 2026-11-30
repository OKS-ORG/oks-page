import { describe, expect, test } from "vitest";
import { askedLine, signInWays } from "./security-words";

describe("the words of Settings > Security", () => {
  test("how an administrator signs in", () => {
    expect(signInWays({ twoFactor: true, passkeys: 0 })).toBe("Authenticator app");
    expect(signInWays({ twoFactor: true, passkeys: 2 })).toBe("Authenticator app and 2 passkeys");
    expect(signInWays({ twoFactor: false, passkeys: 1 })).toBe("1 passkey, no authenticator app");
    expect(signInWays({ twoFactor: false, passkeys: 0 })).toBe("Not set up yet");
  });

  test("who would be asked to set it up", () => {
    const person = (name: string, twoFactor: boolean) => ({ name, twoFactor });
    expect(askedLine([person("Ann", true)])).toBe("Every administrator has two-factor sign-in on.");
    expect(askedLine([person("Ann", true), person("Ines", false)])).toBe(
      "With the rule on, Ines is asked to set it up at the next sign-in.",
    );
    expect(askedLine([person("Ann", false), person("Bo", false), person("Cy", false)])).toBe(
      "With the rule on, Ann, Bo and Cy are asked to set it up at the next sign-in.",
    );
  });
});
