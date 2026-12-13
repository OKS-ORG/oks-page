"use client";
// Settings > Reading, on the settings screens' cards: what the home page shows, the page that lists your posts, how a
// post's address looks (/blog/my-post, /my-post or /2026/12/my-post), how many posts a list shows, and what feeds carry.
// The bar at the foot saves.
import type { PageChoice, PostAddressInfo, ReadingSettings } from "@oks-page/core";
import { Alert, RadioGroupField, SelectField, TextField } from "oks-ui";
import { useState, type FormEvent } from "react";
import { request } from "./admin-request";
import { ChangesBar, choice, SettingRow, SettingsCard, useLeaveWarning } from "./settings-rows";

type Shape = "word" | "plain" | "dated";
type AddressForm = { shape: Shape; word: string };

const formOf = (info: PostAddressInfo): AddressForm => ({
  shape: info.address.shape,
  word: info.address.shape === "word" ? info.address.word : "blog",
});

/** "/blog/my-post", "/my-post", "/2026/12/my-post": what a post's address looks like in a shape. */
const example = (form: AddressForm): string => {
  if (form.shape === "plain") return "/my-post";
  if (form.shape === "dated") {
    const now = new Date();
    return `/${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, "0")}/my-post`;
  }
  return `/${form.word || "blog"}/my-post`;
};

export function ReadingSettingsScreen({
  initial,
  pages,
  postAddress,
}: {
  initial: ReadingSettings;
  pages: PageChoice[];
  postAddress: PostAddressInfo;
}) {
  const [saved, setSaved] = useState(initial);
  const [form, setForm] = useState(initial);
  const [addressInfo, setAddressInfo] = useState(postAddress);
  const [savedAddress, setSavedAddress] = useState(formOf(postAddress));
  const [address, setAddress] = useState(formOf(postAddress));
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const addressChanged =
    address.shape !== savedAddress.shape ||
    (address.shape === "word" && address.word !== savedAddress.word);
  const changes =
    (Object.keys(form) as (keyof ReadingSettings)[]).filter((key) => form[key] !== saved[key])
      .length + (addressChanged ? 1 : 0);
  const set = (next: Partial<ReadingSettings>) => {
    setNote("");
    setForm((now) => ({ ...now, ...next }));
  };
  const setShape = (next: Partial<AddressForm>) => {
    setNote("");
    setAddress((now) => ({ ...now, ...next }));
  };
  useLeaveWarning(changes > 0);
  const choices = pages.map((p) => ({ value: p.id, label: p.title || p.slug }));

  async function save(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    setNote("Saving…");
    setSaving(true);
    const answer = await request<{ settings?: ReadingSettings; postAddress?: PostAddressInfo }>(
      "/api/admin/settings/reading",
      {
        method: "PUT",
        json: { ...form, ...(addressChanged ? { postAddress: address } : {}) },
        fallback: "The settings could not be saved.",
      },
    );
    const body = answer.body;
    setSaving(false);
    if (!answer.ok || !body?.settings) {
      setNote("");
      setProblem(answer.message || "The settings could not be saved.");
      return;
    }
    setSaved(body.settings);
    setForm(body.settings);
    if (body.postAddress) {
      setAddressInfo(body.postAddress);
      setSavedAddress(formOf(body.postAddress));
      setAddress(formOf(body.postAddress));
    }
    setNote(
      addressChanged
        ? "Reading settings saved. Your posts have their new addresses, and the old ones lead to them."
        : "Reading settings saved. Your site shows the change now.",
    );
  }

  const moving =
    addressInfo.posts === 0
      ? "You have no posts yet, so nothing moves."
      : `Changing this gives all ${addressInfo.posts} ${addressInfo.posts === 1 ? "post" : "posts"} a new address. Old addresses keep working: visitors and search engines are sent to the new ones.`;

  return (
    <form className="oks-set-form" onSubmit={(event) => void save(event)}>
      {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
      <SettingsCard
        title="What visitors see first"
        line="The page people land on, and where your posts are listed."
      >
        <SettingRow label="Your home page shows" changed={form.homeShows !== saved.homeShows}>
          <RadioGroupField
            label="Your home page shows"
            name="home-shows"
            value={form.homeShows}
            onChange={(value) => set({ homeShows: value as ReadingSettings["homeShows"] })}
            options={[
              { value: "posts", label: choice("Your latest posts", "Newest first, like a blog") },
              {
                value: "page",
                label: choice("A page you choose", "Good for a shop or a business"),
              },
            ]}
          />
        </SettingRow>
        <div className="oks-set-pair">
          {form.homeShows === "page" ? (
            <SettingRow
              label="Home page"
              htmlFor="reading-home"
              changed={form.homePageId !== saved.homePageId}
            >
              <SelectField
                native
                placeholderOption={null}
                id="reading-home"
                value={form.homePageId ?? ""}
                onChange={(value) => set({ homePageId: String(value) || null })}
                options={[{ value: "", label: 'Your page called "home"' }, ...choices]}
              />
            </SettingRow>
          ) : null}
          <SettingRow
            label="Posts page"
            htmlFor="reading-posts"
            changed={form.postsPageId !== saved.postsPageId}
            helpId="reading-posts-help"
            help="Your posts are listed on this page, in place of its own text."
          >
            <SelectField
              native
              placeholderOption={null}
              id="reading-posts"
              aria-describedby="reading-posts-help"
              value={form.postsPageId ?? ""}
              onChange={(value) => set({ postsPageId: String(value) || null })}
              options={[{ value: "", label: "None" }, ...choices]}
            />
          </SettingRow>
        </div>
      </SettingsCard>
      <SettingsCard
        title="Post addresses"
        line="What comes after your site's address in each post's address."
      >
        <SettingRow
          label="A post's address looks like"
          changed={address.shape !== savedAddress.shape}
        >
          <div className="oks-set-stack">
            <RadioGroupField
              label="A post's address looks like"
              name="post-address"
              aria-describedby="reading-address-help"
              value={address.shape}
              onChange={(value) => setShape({ shape: value as Shape })}
              options={[
                {
                  value: "word",
                  label: choice(example({ ...address, shape: "word" }), "A word first"),
                },
                { value: "plain", label: choice("/my-post", "The post's name only") },
                {
                  value: "dated",
                  label: choice(example({ ...address, shape: "dated" }), "The year and month"),
                },
              ]}
            />
          </div>
        </SettingRow>
        {address.shape === "word" ? (
          <SettingRow
            label="Word"
            htmlFor="reading-post-word"
            changed={address.word !== savedAddress.word}
            helpId="reading-post-word-help"
            help={
              form.homeShows === "page" && !form.postsPageId
                ? `Your newest posts are listed at /${address.word || "blog"}.`
                : "Lower-case letters, numbers and hyphens."
            }
          >
            <div className="oks-set-short">
              <TextField
                id="reading-post-word"
                aria-describedby="reading-post-word-help"
                maxLength={40}
                value={address.word}
                onChange={(value) => setShape({ word: String(value).trim().toLowerCase() })}
              />
            </div>
          </SettingRow>
        ) : null}
        <p className="oks-set-warn" id="reading-address-help">
          {moving}
        </p>
      </SettingsCard>
      <SettingsCard
        title="Lists and feeds"
        line="How many posts a list shows, and what news readers get."
      >
        <SettingRow
          label="Posts per page"
          htmlFor="reading-per-page"
          changed={form.perPage !== saved.perPage}
          helpId="reading-per-page-help"
          help="For the newest posts and the category and tag lists. Older posts are on the next pages."
        >
          <div className="oks-set-short">
            <TextField
              id="reading-per-page"
              type="number"
              min={1}
              max={50}
              aria-describedby="reading-per-page-help"
              value={String(form.perPage)}
              onChange={(value) =>
                set({ perPage: Math.max(1, Math.min(50, Math.round(Number(value)) || 1)) })
              }
            />
          </div>
        </SettingRow>
        <SettingRow label="Feeds show" changed={form.feedFullText !== saved.feedFullText}>
          <RadioGroupField
            label="Feeds show"
            name="feed-text"
            value={form.feedFullText ? "full" : "summary"}
            onChange={(value) => set({ feedFullText: value === "full" })}
            options={[
              { value: "full", label: choice("The full text", "The whole post in news apps") },
              { value: "summary", label: choice("A summary", "The start, then a link") },
            ]}
          />
        </SettingRow>
      </SettingsCard>
      <ChangesBar
        changes={changes}
        note={note}
        saving={saving}
        onDiscard={() => {
          setForm(saved);
          setAddress(savedAddress);
          setProblem(null);
        }}
      />
    </form>
  );
}
