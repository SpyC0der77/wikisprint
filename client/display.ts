// DOM and audio effects for showing a Wikipedia article during a run.
import type { Article } from "./wiki";
import type { Settings } from "./settings-data";

export const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
export const linkListHtml = (article: Article) => `<p class="link-list-count">${article.links.length.toLocaleString()} links on this page</p><ul class="link-list">${article.links.map((title) => `<li><a href="#" data-article="${escapeHtml(title)}">${escapeHtml(title)}</a></li>`).join("")}</ul>`;

// Outside casual mode, link words are drawn by CSS from a data attribute (see .nf in style.ts). Find in page only
// searches real text, so it can never match a link; the link's aria-label keeps its name for screen readers and
// voice control. Each text node is swapped in place, so formatting inside a link (italics and so on) stays put.
export function hideLinkText(root: HTMLElement) {
  for (const link of root.querySelectorAll("a")) {
    const walker = document.createTreeWalker(link, NodeFilter.SHOW_TEXT);
    const texts: Text[] = [];
    while (walker.nextNode()) texts.push(walker.currentNode as Text);
    const label = link.textContent?.replace(/\s+/g, " ").trim();
    if (!label) continue;
    if (!link.hasAttribute("aria-label")) link.setAttribute("aria-label", label);
    for (const text of texts) {
      if (!text.data.trim()) continue;
      const span = document.createElement("span");
      span.className = "nf";
      span.dataset.t = text.data;
      text.replaceWith(span);
    }
  }
}

export function isDarkColor(color: string) {
  const channels = [1, 3, 5].map((index) => parseInt(color.slice(index, index + 2), 16));
  return channels[0] * .299 + channels[1] * .587 + channels[2] * .114 < 128;
}

export function playTone(kind: Settings["clickSound"] | "finish", volume: number) {
  if (kind === "off") return;
  try {
    const context = new AudioContext(), oscillator = context.createOscillator(), gain = context.createGain();
    const frequency = kind === "finish" ? 660 : kind === "tick" ? 900 : kind === "pop" ? 430 : kind === "typewriter" ? 1200 : 520;
    oscillator.type = kind === "pop" || kind === "finish" ? "sine" : "triangle";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(Math.max(.0001, volume / 1000), context.currentTime);
    gain.gain.exponentialRampToValueAtTime(.0001, context.currentTime + (kind === "finish" ? .28 : .07));
    oscillator.connect(gain); gain.connect(context.destination); oscillator.start(); oscillator.stop(context.currentTime + (kind === "finish" ? .3 : .08));
    oscillator.onended = () => void context.close();
  } catch { /* audio is optional */ }
}
