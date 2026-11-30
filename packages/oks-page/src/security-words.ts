// The words of Settings > Security (its board): how an administrator signs in, and who will be asked to set it up.
import type { Administrator } from "@oks-page/core";

const passkeys = (n: number): string => (n === 1 ? "1 passkey" : `${n} passkeys`);

/** "Authenticator app and 2 passkeys", "Not set up yet". */
export function signInWays(person: Pick<Administrator, "twoFactor" | "passkeys">): string {
  if (person.twoFactor)
    return person.passkeys > 0
      ? `Authenticator app and ${passkeys(person.passkeys)}`
      : "Authenticator app";
  return person.passkeys > 0
    ? `${passkeys(person.passkeys)}, no authenticator app`
    : "Not set up yet";
}

/** What turning the rule on would mean today, or "" when every administrator has two-factor on. */
export function askedLine(people: Pick<Administrator, "name" | "twoFactor">[]): string {
  const without = people.filter((p) => !p.twoFactor).map((p) => p.name);
  if (without.length === 0) return "Every administrator has two-factor sign-in on.";
  const names =
    without.length === 1 ? without[0]! : `${without.slice(0, -1).join(", ")} and ${without.at(-1)}`;
  return `With the rule on, ${names} ${without.length === 1 ? "is" : "are"} asked to set it up at the next sign-in.`;
}
