"use client";
// The website moves like one page (founder, 16 Dec 2026: "I need single page concept"), as the admin does (step 292): a
// click on a link to another page of the site shows that page without loading the whole page again. The page shown stays
// in view until the next one is ready (no loading screen), and the next page is fetched while the pointer rests on its
// link or a finger touches it. A search form of the site moves the same way. Each page shown like this is counted at
// /api/view, as the proxy counts a page load (spec 18, section 3: no cookie, nothing that points to a person).
// The browser keeps: links to other sites, a new tab, a download, a file (a PDF, a picture), the admin and the API, a
// jump within the same page ("#team"), links marked data-reload, and every link of a static export (it has no server).
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace NodeJS {
    interface ProcessEnv {
      /** "1" in a static export (next.ts). */
      OKS_STATIC?: string;
    }
  }
}

/** Addresses of the site that are not its pages. */
const NOT_A_PAGE =
  /^\/(admin|api|_next|uploads|site-style|page-style|fonts|preview|collect|privacy-request|test-form)(\/|$)|^\/(feed|atom|sitemap)\.xml$|^\/robots\.txt$/;

/** Where a click on this link moves to inside the site ("/about?x=1#team"), or null when the browser should follow it. */
export function siteMoveOf(
  link: { href: string; target: string; rel: string; hasAttribute(name: string): boolean },
  here: { href: string; origin: string; pathname: string; search: string },
): string | null {
  if (link.target && link.target !== "_self") return null;
  if (link.hasAttribute("download") || link.hasAttribute("data-reload")) return null;
  if (/(^|\s)external(\s|$)/.test(link.rel)) return null;
  let url: URL;
  try {
    url = new URL(link.href, here.href);
  } catch {
    return null;
  }
  if (url.origin !== here.origin || !/^https?:$/.test(url.protocol)) return null;
  if (NOT_A_PAGE.test(url.pathname)) return null;
  // A file is the browser's to open or save.
  if (/\.[a-z0-9]{1,8}$/i.test(url.pathname)) return null;
  // A jump within the page shown ("#team", "#popup-…") is the browser's own.
  if (url.pathname === here.pathname && url.search === here.search && url.hash) return null;
  return url.pathname + url.search + url.hash;
}

/** The page last shown: kept outside the component, which is drawn again with each page. */
let shownPath: string | null = null;
/** Only one handler, even where a page draws the behaviour twice. */
let handlers = 0;
const fetchedAhead = new Map<string, number>();

function countView(path: string) {
  // A beacon: sent even when the visitor leaves at once, and never in the way of the page. Plain text, so the browser
  // sends it without asking first.
  navigator.sendBeacon?.("/api/view", new Blob([JSON.stringify({ path })], { type: "text/plain" }));
}

export function SiteLinks() {
  const router = useRouter();
  const path = usePathname();
  // Written into the code when it is built (next.ts), so it is read with a dot.
  const off = process.env.OKS_STATIC === "1";

  // The phone's menu panel (step 341) closes after a choice in it, a press outside it, or Escape (then the button
  // keeps the focus). Also in a static export: it has no other scripts to do it.
  useEffect(() => {
    const close = (event: Event) => {
      for (const panel of document.querySelectorAll<HTMLDetailsElement>(
        "details.oks-menu-panel[open]",
      )) {
        if (event instanceof KeyboardEvent) {
          if (event.key !== "Escape") continue;
          panel.open = false;
          panel.querySelector("summary")?.focus();
          continue;
        }
        const target = event.target instanceof Element ? event.target : null;
        if (target && panel.contains(target) && !target.closest("a")) continue;
        panel.open = false;
      }
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", close);
    };
  }, []);

  // A plugin's form (a contact form) is sent in the background and its answer shown in place of the form (step 343):
  // the thank-you, or what to check, in the site's own look and without a page load; a page the plugin names opens
  // like a link. Without this script (or in a static export, which has no plugins) the browser posts the form itself.
  useEffect(() => {
    if (off) return;
    const paragraphs = (box: HTMLElement, title: string, text: string) => {
      const head = document.createElement("p");
      head.className = "oks-form-answer-title";
      head.textContent = title;
      box.replaceChildren(head);
      for (const part of text.split(/\n{2,}/)) {
        if (!part.trim()) continue;
        const line = document.createElement("p");
        line.textContent = part.trim();
        box.append(line);
      }
    };
    const onSubmit = async (event: SubmitEvent) => {
      const form = event.target;
      if (event.defaultPrevented || !(form instanceof HTMLFormElement)) return;
      if (!form.classList.contains("oks-form")) return;
      if ((form.getAttribute("method") ?? "").toLowerCase() !== "post") return;
      const action = new URL(form.getAttribute("action") ?? "", window.location.href);
      if (action.origin !== window.location.origin) return;
      if (!action.pathname.startsWith("/api/oks/plugins/")) return;
      event.preventDefault();
      if (form.getAttribute("aria-busy") === "true") return;
      const button =
        event.submitter instanceof HTMLButtonElement
          ? event.submitter
          : form.querySelector<HTMLButtonElement>("button[type=submit]");
      form.setAttribute("aria-busy", "true");
      if (button) button.disabled = true;
      const problem = (title: string, text: string) => {
        let box = form.querySelector<HTMLElement>(":scope > .oks-form-problem");
        if (!box) {
          box = document.createElement("div");
          box.className = "oks-form-problem";
          box.setAttribute("role", "alert");
          box.tabIndex = -1;
          form.prepend(box);
        }
        paragraphs(box, title, text);
        box.focus();
      };
      try {
        const data = new FormData(form, event.submitter);
        const files = form.enctype === "multipart/form-data";
        const plain = new URLSearchParams();
        if (!files) for (const [k, v] of data) if (typeof v === "string") plain.append(k, v);
        const response = await fetch(action, {
          method: "POST",
          body: files ? data : plain,
          headers: { "x-oks-inline": "1" },
        });
        const answer = (await response.json().catch(() => null)) as {
          redirect?: unknown;
          page?: { title?: unknown; text?: unknown; problem?: unknown };
          error?: { message?: unknown };
        } | null;
        if (typeof answer?.redirect === "string" && answer.redirect.startsWith("/")) {
          router.push(answer.redirect);
          return;
        }
        const page = answer?.page;
        if (page && page.problem !== true) {
          const done = document.createElement("div");
          done.className = "oks-form-done";
          done.setAttribute("role", "status");
          done.tabIndex = -1;
          paragraphs(done, String(page.title ?? "Thank you"), String(page.text ?? ""));
          form.replaceWith(done);
          done.focus();
          return;
        }
        problem(
          page ? String(page.title ?? "Please check your answers") : "The form was not sent",
          page
            ? String(page.text ?? "")
            : typeof answer?.error?.message === "string"
              ? answer.error.message
              : "Please try again in a moment.",
        );
      } catch {
        problem("The form was not sent", "Check your connection and try again.");
      } finally {
        form.removeAttribute("aria-busy");
        if (button) button.disabled = false;
      }
    };
    document.addEventListener("submit", onSubmit);
    return () => document.removeEventListener("submit", onSubmit);
  }, [router, off]);

  // A page shown without a page load is counted once; the first page was counted when it loaded.
  useEffect(() => {
    if (off) return;
    if (shownPath !== null && shownPath !== path) {
      countView(path);
      // The keyboard and a screen reader start at the new page, as after a page load.
      const main =
        document.querySelector<HTMLElement>("main") ??
        document.querySelector<HTMLElement>(".oks-site");
      if (main) {
        if (!main.hasAttribute("tabindex")) main.setAttribute("tabindex", "-1");
        main.focus({ preventScroll: true });
      }
    }
    shownPath = path;
  }, [path, off]);

  useEffect(() => {
    if (off || handlers > 0) return;
    handlers += 1;
    const onClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement)) return;
      const to = siteMoveOf(link, window.location);
      if (!to) return;
      event.preventDefault();
      router.push(to);
    };
    const ahead = (event: Event) => {
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement)) return;
      const to = siteMoveOf(link, window.location);
      if (!to) return;
      const page = to.replace(/#.*$/, "");
      if (page === window.location.pathname + window.location.search) return;
      const now = Date.now();
      if (now - (fetchedAhead.get(page) ?? 0) < 30_000) return;
      fetchedAhead.set(page, now);
      router.prefetch(page);
    };
    // A search box of the site ("/search?q=…") moves like a link.
    const onSubmit = (event: SubmitEvent) => {
      const form = event.target;
      if (event.defaultPrevented || !(form instanceof HTMLFormElement)) return;
      if ((form.getAttribute("method") ?? "get").toLowerCase() !== "get") return;
      if (form.target && form.target !== "_self") return;
      const action = new URL(
        form.getAttribute("action") || window.location.href,
        window.location.href,
      );
      const to = siteMoveOf(
        { href: action.origin + action.pathname, target: "", rel: "", hasAttribute: () => false },
        { ...window.location, pathname: "", search: "" },
      );
      if (!to) return;
      const query = new URLSearchParams();
      for (const [name, value] of new FormData(form, event.submitter)) {
        if (typeof value === "string") query.append(name, value);
      }
      event.preventDefault();
      router.push(`${action.pathname}?${query.toString()}`);
    };
    document.addEventListener("click", onClick);
    document.addEventListener("pointerover", ahead);
    document.addEventListener("pointerdown", ahead);
    document.addEventListener("focusin", ahead);
    document.addEventListener("submit", onSubmit);
    return () => {
      handlers -= 1;
      document.removeEventListener("click", onClick);
      document.removeEventListener("pointerover", ahead);
      document.removeEventListener("pointerdown", ahead);
      document.removeEventListener("focusin", ahead);
      document.removeEventListener("submit", onSubmit);
    };
  }, [router, off]);
  return null;
}
