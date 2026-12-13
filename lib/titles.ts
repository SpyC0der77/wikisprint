const NAMESPACES =
  /^(Talk|User|User talk|Wikipedia|Wikipedia talk|WP|File|File talk|Image|MediaWiki|MediaWiki talk|Template|Template talk|Help|Help talk|Category|Category talk|Portal|Portal talk|Draft|Draft talk|MOS|TimedText|Module|Module talk|Special|Media|Event):/i;

/** "ice_cream" and "Ice cream" are the same article to Wikipedia. */
export function canonical(title: string) {
  const clean = title.replace(/_/g, " ").replace(/\s+/g, " ").trim();
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/** The article a Wikipedia href points at, or null if it isn't an article. */
export function articleTitle(href: string): string | null {
  const match = href.match(/^(?:https?:)?(?:\/\/en\.wikipedia\.org)?\/wiki\/([^?#]+)/);
  if (!match) return null;
  let title: string;
  try {
    title = canonical(decodeURIComponent(match[1]));
  } catch {
    return null;
  }
  return NAMESPACES.test(title) ? null : title;
}

/** Accepts a pasted Wikipedia link as well as a plain title. */
export function readTitle(input: string) {
  return articleTitle(input.trim()) ?? canonical(input);
}
