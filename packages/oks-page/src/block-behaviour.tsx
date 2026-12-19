"use client";
// The behaviour of three layout blocks (spec 06, 14): tabs show one panel at a time, a slider gets arrows and dots, and a
// gallery picture opens larger. Blocks with motion (step 334) play their effects. The page is complete without any of this (tabs one under another, slides that scroll,
// pictures in a grid); the script only adds to it, so a visitor without script loses nothing. It adds no other script to
// the page and sends nothing anywhere.
import { MOTION_START_SCRIPT } from "@oks-page/content-safety";
import { useEffect } from "react";
import { openNow, type OpenHours } from "./open-now";
import { SiteLinks } from "./site-links";

const READY = "data-ready";

/** Tabs: a row of buttons (made from the tab headings), one visible panel, arrow keys to move. */
export function enhanceTabs(root: ParentNode): void {
  root.querySelectorAll<HTMLElement>(".tabs").forEach((tabs, n) => {
    if (tabs.hasAttribute(READY)) return;
    const panels = Array.from(tabs.querySelectorAll<HTMLElement>(":scope > .tab"));
    if (panels.length === 0) return;
    tabs.setAttribute(READY, "");
    const list = document.createElement("div");
    list.className = "tablist";
    list.setAttribute("role", "tablist");
    const buttons = panels.map((panel, i) => {
      const heading = panel.querySelector(":scope > h3");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "tab-button";
      button.setAttribute("role", "tab");
      button.id = `oks-tab-${n}-${i}`;
      button.textContent = heading?.textContent || `Tab ${i + 1}`;
      panel.setAttribute("role", "tabpanel");
      panel.setAttribute("aria-labelledby", button.id);
      list.appendChild(button);
      return button;
    });
    const show = (at: number, focus: boolean) => {
      panels.forEach((panel, i) => {
        panel.hidden = i !== at;
        buttons[i]!.setAttribute("aria-selected", i === at ? "true" : "false");
        buttons[i]!.tabIndex = i === at ? 0 : -1;
      });
      if (focus) buttons[at]!.focus();
    };
    buttons.forEach((button, i) => {
      button.addEventListener("click", () => show(i, false));
      button.addEventListener("keydown", (event) => {
        // In a right-to-left page the arrows point the other way.
        const rtl = getComputedStyle(list).direction === "rtl";
        const next = event.key === (rtl ? "ArrowLeft" : "ArrowRight");
        const previous = event.key === (rtl ? "ArrowRight" : "ArrowLeft");
        if (!next && !previous && event.key !== "Home" && event.key !== "End") return;
        event.preventDefault();
        const at =
          event.key === "Home"
            ? 0
            : event.key === "End"
              ? buttons.length - 1
              : (i + (next ? 1 : -1) + buttons.length) % buttons.length;
        show(at, true);
      });
    });
    tabs.insertBefore(list, tabs.firstChild);
    show(0, false);
  });
}

/** Sliders: previous and next buttons, and one dot for each slide. */
export function enhanceSliders(root: ParentNode): void {
  root.querySelectorAll<HTMLElement>(".slider").forEach((slider) => {
    if (slider.hasAttribute(READY)) return;
    const slides = Array.from(slider.querySelectorAll<HTMLElement>(":scope > .slide"));
    if (slides.length < 2) return;
    slider.setAttribute(READY, "");
    const controls = document.createElement("div");
    controls.className = "slider-controls";
    const make = (label: string, text: string) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "slider-button";
      button.setAttribute("aria-label", label);
      button.textContent = text;
      return button;
    };
    const previous = make("Previous slide", "‹");
    const next = make("Next slide", "›");
    const dots = slides.map((_, i) => {
      const dot = document.createElement("button");
      dot.type = "button";
      dot.className = "slider-dot";
      dot.setAttribute("aria-label", `Slide ${i + 1} of ${slides.length}`);
      return dot;
    });
    controls.append(previous, ...dots, next);
    // The slides and their buttons stay together in one box, so a grid or a row of columns treats them as one thing.
    const box = document.createElement("div");
    box.className = "slider-box";
    slider.before(box);
    box.append(slider, controls);
    // Where each slide starts; a card slider (step 335) shows several at once, so slides are not one width apart.
    const starts = () => slides.map((s) => Math.abs(s.offsetLeft - slides[0]!.offsetLeft));
    const current = () => {
      const x = Math.abs(slider.scrollLeft);
      const at = starts();
      let best = 0;
      at.forEach((start, i) => {
        if (Math.abs(start - x) < Math.abs(at[best]! - x)) best = i;
      });
      return best;
    };
    const atEnd = () => Math.abs(slider.scrollLeft) + slider.clientWidth >= slider.scrollWidth - 2;
    const goTo = (at: number) => {
      const to = Math.min(slides.length - 1, Math.max(0, at));
      const rtl = getComputedStyle(slider).direction === "rtl";
      const left = starts()[to]! * (rtl ? -1 : 1);
      const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      slider.scrollTo({ left, behavior: calm ? "auto" : "smooth" });
    };
    const mark = () => {
      const at = current();
      dots.forEach((dot, i) => {
        if (i === at) dot.setAttribute("aria-current", "true");
        else dot.removeAttribute("aria-current");
      });
      previous.disabled = at === 0;
      next.disabled = at === slides.length - 1 || atEnd();
    };
    previous.addEventListener("click", () => goTo(current() - 1));
    next.addEventListener("click", () => goTo(current() + 1));
    dots.forEach((dot, i) => dot.addEventListener("click", () => goTo(i)));
    slider.addEventListener("scroll", mark, { passive: true });
    mark();
  });
}

let box: HTMLDialogElement | null = null;

/** The larger view of one gallery picture, in a dialog (Escape closes it, arrows move between pictures). */
function openPicture(pictures: HTMLImageElement[], at: number): void {
  if (typeof HTMLDialogElement === "undefined") return;
  if (!box) {
    box = document.createElement("dialog");
    box.className = "oks-lightbox";
    box.setAttribute("aria-label", "Picture");
    box.addEventListener("click", (event) => {
      if (event.target === box) box?.close();
    });
    document.body.appendChild(box);
  }
  const dialog = box;
  let index = at;
  const draw = () => {
    const source = pictures[index]!;
    dialog.replaceChildren();
    const img = document.createElement("img");
    img.src = source.currentSrc || source.src;
    img.alt = source.alt;
    const caption = source.closest("figure")?.querySelector("figcaption")?.textContent;
    const close = document.createElement("button");
    close.type = "button";
    close.className = "oks-lightbox-close";
    close.textContent = "Close";
    close.addEventListener("click", () => dialog.close());
    dialog.append(img);
    if (caption) {
      const text = document.createElement("p");
      text.textContent = caption;
      dialog.append(text);
    }
    if (pictures.length > 1) {
      const step = (by: number) => {
        index = (index + by + pictures.length) % pictures.length;
        draw();
      };
      const back = document.createElement("button");
      back.type = "button";
      back.textContent = "Previous";
      back.addEventListener("click", () => step(-1));
      const forward = document.createElement("button");
      forward.type = "button";
      forward.textContent = "Next";
      forward.addEventListener("click", () => step(1));
      dialog.append(back, forward);
    }
    dialog.append(close);
  };
  draw();
  if (!dialog.open) dialog.showModal();
}

function enhanceGalleries(root: ParentNode): void {
  root.querySelectorAll<HTMLElement>(".gallery").forEach((gallery) => {
    if (gallery.hasAttribute(READY)) return;
    gallery.setAttribute(READY, "");
    const pictures = Array.from(gallery.querySelectorAll<HTMLImageElement>("img"));
    pictures.forEach((img, i) => {
      img.tabIndex = 0;
      img.setAttribute("role", "button");
      img.style.cursor = "zoom-in";
      img.setAttribute("aria-label", img.alt ? `Enlarge: ${img.alt}` : `Enlarge picture ${i + 1}`);
      img.addEventListener("click", () => openPicture(pictures, i));
      img.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          openPicture(pictures, i);
        }
      });
    });
  });
}

/** The only players a video block may open: the same two privacy-friendly addresses the page draws (spec 06, 14.3). */
const PLAYER =
  /^https:\/\/(www\.youtube-nocookie\.com\/embed|player\.vimeo\.com\/video)\/[\w-]{4,20}$/;
/** The only maps a map block may open on the page (step 335): Google from the words, OpenStreetMap around one place. */
const MAP_PLAYER =
  /^https:\/\/(www\.google\.com\/maps\?q=[\w%.~!*'()-]{1,600}&output=embed|www\.openstreetmap\.org\/export\/embed\.html\?bbox=(-?\d{1,3}\.\d{6},){3}-?\d{1,3}\.\d{6}&layer=mapnik&marker=-?\d{1,2}\.\d{6},-?\d{1,3}\.\d{6})$/;

/** A click on a video's picture loads the player in its place; before that nothing is asked of the company. Without
 * script the same link opens the video on the company's own page. */
function openVideo(event: MouseEvent): void {
  const link = (event.target as Element | null)?.closest?.("a.video-open");
  if (!link || event.defaultPrevented || event.button !== 0) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const holder = link.closest<HTMLElement>(".video-load");
  if (!holder || !loadPlayer(holder, true)) return;
  event.preventDefault();
}

/** Puts the player in the place of a video's picture. Returns false (and changes nothing) for an address that is not allowed. */
function loadPlayer(holder: HTMLElement, clicked: boolean): boolean {
  const player = holder.dataset["player"] ?? "";
  const map = MAP_PLAYER.test(player);
  if (!map && !PLAYER.test(player)) return false;
  const frame = document.createElement("iframe");
  frame.src = clicked && !map ? `${player}?autoplay=1` : player;
  frame.title = holder.dataset["title"] || (map ? "Map" : "Video");
  frame.allow = map ? "fullscreen" : "autoplay; fullscreen; picture-in-picture";
  frame.allowFullscreen = true;
  frame.referrerPolicy = "strict-origin-when-cross-origin";
  holder.replaceChildren(frame);
  if (clicked) frame.focus();
  return true;
}

/** Videos the owner set to load at once load as soon as the visitor has accepted "videos and maps" (spec 18, section 2). */
export function loadConsentedVideos(root: ParentNode = document): void {
  if (document.documentElement.dataset["consentMedia"] !== "1") return;
  root.querySelectorAll<HTMLElement>('.video-load[data-consent="media"]').forEach((holder) => {
    if (holder.querySelector("iframe")) return;
    loadPlayer(holder, false);
  });
}

/** Says whether the business is open now in the opening hours block (spec 19, section 4), and marks today's row. */
function updateOpeningHours(el: HTMLElement): void {
  let hours: OpenHours;
  try {
    hours = JSON.parse(el.dataset["hours"] ?? "") as OpenHours;
    const now = openNow(hours, Date.now());
    const line = el.querySelector<HTMLElement>(".open-now");
    if (line) {
      line.textContent = now.text;
      line.hidden = false;
    }
    el.querySelectorAll<HTMLElement>("tr[data-day]").forEach((row) => {
      const today = Number(row.dataset["day"]) === now.day;
      row.classList.toggle("today", today);
      if (today) row.setAttribute("aria-current", "date");
      else row.removeAttribute("aria-current");
    });
    // Special days that are over are not shown.
    el.querySelectorAll<HTMLElement>("li[data-date]").forEach((li) => {
      li.hidden = (li.dataset["date"] ?? "") < now.date;
    });
  } catch {
    // Not understood (or a time zone this browser does not know): the table says everything it can.
  }
}

/** The opening hours blocks say whether the business is open now, and keep saying so while the page stays open. */
export function enhanceOpeningHours(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>(".opening-hours:not([data-ready])").forEach((el) => {
    el.setAttribute(READY, "");
    updateOpeningHours(el);
  });
}

function refreshOpeningHours(): void {
  document.querySelectorAll<HTMLElement>(".opening-hours[data-ready]").forEach(updateOpeningHours);
}

// ---- motion (step 334): effects when a block comes into view, and while the page scrolls ----

let inView: IntersectionObserver | null = null;
const scrolling = new Set<HTMLElement>();
let scrollWatched = false;

/** Each word of a block in its own box, so the words can come in one after another. */
function splitWords(el: HTMLElement): void {
  const texts: Text[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) texts.push(n as Text);
  let at = 0;
  for (const t of texts) {
    const parts = (t.textContent ?? "").split(/(\s+)/);
    if (parts.every((x) => !x.trim())) continue;
    const pieces = document.createDocumentFragment();
    for (const part of parts) {
      if (!part) continue;
      if (!part.trim()) {
        pieces.appendChild(document.createTextNode(part));
        continue;
      }
      const word = document.createElement("span");
      word.className = "oks-word";
      word.style.setProperty("--oks-w", String(at++));
      word.textContent = part;
      pieces.appendChild(word);
    }
    t.replaceWith(pieces);
  }
}

/** Moves the blocks that change while the page scrolls: slower ones lag behind, fading ones fade as they leave. */
function scrolled(): void {
  const height = window.innerHeight;
  for (const el of scrolling) {
    if (!el.isConnected) {
      scrolling.delete(el);
      continue;
    }
    const box = el.getBoundingClientRect();
    if (box.bottom < -height || box.top > height * 2) continue;
    if (el.dataset["motionScroll"] === "slower") {
      const shift = Math.max(-80, Math.min(80, (box.top + box.height / 2 - height / 2) * -0.15));
      el.style.transform = `translateY(${shift.toFixed(1)}px)`;
    } else {
      const gone = box.top < 0 ? -box.top / Math.max(1, box.height * 0.8) : 0;
      el.style.opacity = String(Math.max(0, Math.min(1, 1 - gone)).toFixed(3));
    }
  }
}

export function enhanceMotion(root: ParentNode): void {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  // Not in the page builder's own page: it plays an effect only when asked ("Play it on the page").
  if (document.querySelector("[data-oks-builder-content]")) return;
  // The page's script has started: the start script's safety timer leaves the mark in place (step 350).
  document.documentElement.setAttribute("data-motion-on", "");
  const items = root.querySelectorAll<HTMLElement>(
    "[data-motion-in]:not([data-motion-ready]), [data-motion-scroll]:not([data-motion-ready])",
  );
  if (items.length === 0) return;
  // Only now may blocks wait hidden: a page without script, or with less motion asked for, shows everything.
  document.documentElement.classList.add("oks-motion");
  inView ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const el = entry.target as HTMLElement;
        if (entry.isIntersecting) {
          el.classList.add("oks-shown");
          if (!el.hasAttribute("data-motion-replay")) inView?.unobserve(el);
        } else if (el.hasAttribute("data-motion-replay")) el.classList.remove("oks-shown");
      }
    },
    { threshold: 0.15 },
  );
  items.forEach((el) => {
    // Its own mark: tabs and sliders use data-ready, and a block may be both.
    el.setAttribute("data-motion-ready", "");
    if (el.hasAttribute("data-motion-in")) {
      if (el.dataset["motionIn"] === "by-word") splitWords(el);
      inView?.observe(el);
    }
    if (el.hasAttribute("data-motion-scroll")) scrolling.add(el);
  });
  if (scrolling.size > 0 && !scrollWatched) {
    scrollWatched = true;
    let waiting = false;
    const onScroll = () => {
      if (waiting) return;
      waiting = true;
      requestAnimationFrame(() => {
        waiting = false;
        scrolled();
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
  }
  scrolled();
}

/** Before and after (step 335): the two pictures lie on each other and a handle (a range, so keys work) shows more of one. */
export function enhanceBeforeAfter(root: ParentNode): void {
  root.querySelectorAll<HTMLElement>(".before-after:not([data-ready])").forEach((figure) => {
    const pair = figure.querySelector<HTMLElement>(".ba-pair");
    if (!pair) return;
    figure.setAttribute(READY, "");
    const line = document.createElement("span");
    line.className = "ba-line";
    const range = document.createElement("input");
    range.type = "range";
    range.className = "ba-range";
    range.min = "0";
    range.max = "100";
    range.value = "50";
    range.dir = "ltr";
    const labels = Array.from(pair.querySelectorAll(".ba-label")).map((l) => l.textContent ?? "");
    range.setAttribute(
      "aria-label",
      `${labels[0] || "Before"} and ${labels[1] || "after"}: slide to compare`,
    );
    range.addEventListener("input", () => pair.style.setProperty("--ba", `${range.value}%`));
    pair.append(line, range);
  });
}

/** Counters (step 335): once a counter is seen it counts up to its number; with less motion the number just stands. */
export function enhanceCounters(root: ParentNode): void {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  if (document.querySelector("[data-oks-builder-content]")) return;
  const numbers = Array.from(
    root.querySelectorAll<HTMLElement>(".counter-number[data-count]:not([data-counted])"),
  );
  if (numbers.length === 0 || typeof IntersectionObserver === "undefined") return;
  const seen = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target as HTMLElement;
        seen.unobserve(el);
        const end = el.dataset["count"] ?? "0";
        const to = Number(end);
        const decimals = (end.split(".")[1] ?? "").length;
        const began = performance.now();
        const step = (now: number) => {
          const t = Math.min(1, (now - began) / 1200);
          el.textContent = (to * (1 - (1 - t) ** 3)).toFixed(decimals);
          if (t < 1) requestAnimationFrame(step);
          else el.textContent = end;
        };
        requestAnimationFrame(step);
      }
    },
    { threshold: 0.4 },
  );
  for (const el of numbers) {
    el.setAttribute("data-counted", "");
    seen.observe(el);
  }
}

/** A header that grows smaller once the page has scrolled (Site parts › Header options): marks it while scrolled. */
export function enhanceStickyHeaders(root: ParentNode): void {
  const heads = [
    ...root.querySelectorAll<HTMLElement>(".oks-section-sticky-shrink:not([data-sticky-ready])"),
  ];
  if (heads.length === 0) return;
  const mark = () => {
    for (const head of heads) head.toggleAttribute("data-scrolled", window.scrollY > 40);
  };
  for (const head of heads) head.setAttribute("data-sticky-ready", "");
  window.addEventListener("scroll", mark, { passive: true });
  mark();
}

// Popups (Site parts › Popups, step 338). Each one comes hidden with when it opens (after some seconds, half way down
// the page, when the mouse leaves the top of the page on a computer, or only from a link to #popup-<name>), how often
// (once, once a day, every visit), its first and last day and whether it shows on phones. Visitors close it with ×,
// Esc, a click outside or a link to #close inside it; the focus goes into the box and back afterwards.
const POPUP_SEEN = "oks-popup:";
let openPopup: { pop: HTMLElement; back: Element | null } | null = null;
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const store = (kind: "localStorage" | "sessionStorage"): Storage | null => {
  try {
    return window[kind];
  } catch {
    return null;
  }
};
/** Whether the visitor has already seen it as often as it may show. */
function popupSeen(pop: HTMLElement): boolean {
  const name = POPUP_SEEN + (pop.dataset["oksPopup"] ?? "");
  const often = pop.dataset["often"];
  if (often === "visit") {
    const visit = store("sessionStorage");
    return visit ? visit.getItem(name) !== null : false;
  }
  const at = Number(store("localStorage")?.getItem(name) ?? "");
  if (!at) return false;
  return often === "day" ? Date.now() - at < 86_400_000 : true;
}
function markPopupSeen(pop: HTMLElement): void {
  const name = POPUP_SEEN + (pop.dataset["oksPopup"] ?? "");
  try {
    store("sessionStorage")?.setItem(name, "1");
    store("localStorage")?.setItem(name, String(Date.now()));
  } catch {
    // A full or blocked store: it may show again, which is all right.
  }
}
const popupDue = (pop: HTMLElement) => {
  const day = today();
  const { from, to } = pop.dataset;
  return (!from || day >= from) && (!to || day <= to);
};
const isPhone = () => window.matchMedia("(max-width: 640px)").matches;
const focusables = (box: HTMLElement) =>
  [
    ...box.querySelectorAll<HTMLElement>(
      'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])',
    ),
  ].filter((el) => el.offsetParent !== null || el === document.activeElement);

export function showPopup(pop: HTMLElement): void {
  // One at a time; one left behind by a page that moved away no longer counts.
  if (openPopup?.pop.isConnected) return;
  openPopup = { pop, back: document.activeElement };
  pop.hidden = false;
  pop.setAttribute("data-open", "");
  // On a phone it is a bar at the bottom and the page stays usable.
  pop.setAttribute("aria-modal", isPhone() ? "false" : "true");
  pop.querySelector<HTMLElement>(".oks-popup-box")?.focus();
}
export function closePopup(): void {
  if (!openPopup) return;
  const { pop, back } = openPopup;
  openPopup = null;
  pop.hidden = true;
  pop.removeAttribute("data-open");
  if (back instanceof HTMLElement) back.focus();
}
function popupKeys(event: KeyboardEvent): void {
  if (!openPopup?.pop.isConnected) return;
  if (event.key === "Escape") {
    event.preventDefault();
    closePopup();
    return;
  }
  if (event.key !== "Tab" || openPopup.pop.getAttribute("aria-modal") !== "true") return;
  // Keep the keyboard inside the box while it covers the page.
  const box = openPopup.pop.querySelector<HTMLElement>(".oks-popup-box");
  if (!box) return;
  const all = focusables(box);
  if (all.length === 0) return;
  const first = all[0]!;
  const last = all[all.length - 1]!;
  if (event.shiftKey && (document.activeElement === first || document.activeElement === box)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}
function popupClicks(event: MouseEvent): void {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;
  if (openPopup?.pop.isConnected) {
    const { pop } = openPopup;
    if (target === pop || target.closest(".oks-popup-close")) {
      closePopup();
      return;
    }
    const link = target.closest("a[href]");
    if (link && pop.contains(link)) {
      // "No thanks" closes it; any other link closes it too and goes on (the website moves without a page load).
      if (link.getAttribute("href") === "#close") event.preventDefault();
      closePopup();
    }
    return;
  }
  const link = target.closest("a[href^='#popup-']");
  if (!link) return;
  const pop = document.querySelector<HTMLElement>(
    `.oks-popup[data-oks-popup="${CSS.escape(link.getAttribute("href")!.slice(1))}"]`,
  );
  if (!pop || !popupDue(pop) || (isPhone() && pop.dataset["phone"] === "no")) return;
  event.preventDefault();
  showPopup(pop);
}
let popupsListening = false;

export function enhancePopups(root: ParentNode): void {
  const pops = [...root.querySelectorAll<HTMLElement>(".oks-popup:not([data-popup-ready])")];
  if (pops.length === 0) return;
  if (!popupsListening) {
    popupsListening = true;
    document.addEventListener("keydown", popupKeys);
    document.addEventListener("click", popupClicks);
  }
  for (const pop of pops) {
    pop.setAttribute("data-popup-ready", "");
    const how = pop.dataset["open"];
    if (how === "click" || !popupDue(pop) || popupSeen(pop)) continue;
    if (isPhone() && pop.dataset["phone"] === "no") continue;
    const open = () => {
      if (openPopup?.pop.isConnected || !pop.isConnected || popupSeen(pop)) return false;
      markPopupSeen(pop);
      showPopup(pop);
      return true;
    };
    if (how === "scroll") {
      const check = () => {
        const room = document.documentElement.scrollHeight - window.innerHeight;
        if (room > 0 && window.scrollY / room >= 0.5 && open())
          window.removeEventListener("scroll", check);
      };
      window.addEventListener("scroll", check, { passive: true });
    } else if (how === "leave") {
      // Computers only: a phone has no mouse to leave with.
      if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) continue;
      const leave = (event: MouseEvent) => {
        if (event.relatedTarget === null && event.clientY <= 0 && open())
          document.removeEventListener("mouseout", leave);
      };
      document.addEventListener("mouseout", leave);
    } else {
      const seconds = Number(pop.dataset["seconds"]) || 8;
      window.setTimeout(open, seconds * 1000);
    }
  }
}

export function enhanceBlocks(root: ParentNode = document): void {
  // The click that loads a video is handled for the whole page; the mark only says the page has started.
  root
    .querySelectorAll(".video-load:not([data-ready])")
    .forEach((el) => el.setAttribute(READY, ""));
  loadConsentedVideos(root);
  enhanceOpeningHours(root);
  enhanceTabs(root);
  enhanceSliders(root);
  enhanceGalleries(root);
  enhanceBeforeAfter(root);
  enhanceCounters(root);
  enhanceMotion(root);
  enhanceStickyHeaders(root);
  enhancePopups(root);
}

/** Put once in the public frame: it adds the behaviour to what is on the page now and to pages that arrive later. */
export function BlockBehaviour() {
  useEffect(() => {
    enhanceBlocks();
    let waiting = false;
    const watch = new MutationObserver(() => {
      if (waiting) return;
      waiting = true;
      requestAnimationFrame(() => {
        waiting = false;
        enhanceBlocks();
      });
    });
    watch.observe(document.body, { childList: true, subtree: true });
    document.addEventListener("click", openVideo);
    const clock = window.setInterval(refreshOpeningHours, 60_000);
    return () => {
      window.clearInterval(clock);
      watch.disconnect();
      document.removeEventListener("click", openVideo);
    };
  }, []);
  // The motion mark is set by a small script above the content, before it is drawn (step 350). The website moves like
  // one page: links to its other pages show them without a page load.
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: MOTION_START_SCRIPT }} />
      <SiteLinks />
    </>
  );
}
