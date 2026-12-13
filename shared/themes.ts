export interface Theme {
  bg: string;
  /** Raised background for inputs, buttons and tables. */
  alt: string;
  /** Quiet text and icons. */
  sub: string;
  text: string;
  main: string;
  error: string;
}

export const THEMES = {
  lamplight: { bg: "#2b2c2e", alt: "#232426", sub: "#85878c", text: "#dcd8cc", main: "#f0b43c", error: "#e0605e" },
  newsprint: { bg: "#e8e4da", alt: "#dad5c8", sub: "#78736a", text: "#2d2b28", main: "#b3421f", error: "#a8201a" },
  "blue link": { bg: "#f8f9fa", alt: "#eaecf0", sub: "#6b7076", text: "#202122", main: "#3366cc", error: "#c8102e" },
  "visited link": { bg: "#1f1b2a", alt: "#171420", sub: "#837a9c", text: "#e0dbed", main: "#b08cff", error: "#ff6b81" },
  "serika dark": { bg: "#323437", alt: "#2c2e31", sub: "#8b8e92", text: "#d1d0c5", main: "#e2b714", error: "#ca4754" },
  "serika light": { bg: "#e1e1e3", alt: "#d1d3d8", sub: "#73757b", text: "#323437", main: "#9a7500", error: "#b3242f" },
  nord: { bg: "#2e3440", alt: "#272c36", sub: "#8490a6", text: "#d8dee9", main: "#88c0d0", error: "#d9737d" },
  dracula: { bg: "#282a36", alt: "#1f2029", sub: "#8490bd", text: "#f8f8f2", main: "#ff79c6", error: "#ff5555" },
  "gruvbox dark": { bg: "#282828", alt: "#1d2021", sub: "#928374", text: "#ebdbb2", main: "#fabd2f", error: "#fb4934" },
  "gruvbox light": { bg: "#fbf1c7", alt: "#ebdbb2", sub: "#7c6f64", text: "#3c3836", main: "#af3a03", error: "#9d0006" },
  "catppuccin mocha": { bg: "#1e1e2e", alt: "#181825", sub: "#7f849c", text: "#cdd6f4", main: "#cba6f7", error: "#f38ba8" },
  "catppuccin latte": { bg: "#eff1f5", alt: "#dce0e8", sub: "#6c6f85", text: "#4c4f69", main: "#8839ef", error: "#d20f39" },
  "rose pine": { bg: "#191724", alt: "#1f1d2e", sub: "#817c9c", text: "#e0def4", main: "#ebbcba", error: "#eb6f92" },
  "rose pine dawn": { bg: "#faf4ed", alt: "#f2e9e1", sub: "#797593", text: "#464261", main: "#286983", error: "#b4637a" },
  "tokyo night": { bg: "#1a1b26", alt: "#16161e", sub: "#737aa2", text: "#c0caf5", main: "#7aa2f7", error: "#f7768e" },
  "one dark": { bg: "#282c34", alt: "#21252b", sub: "#848b98", text: "#c8ccd4", main: "#61afef", error: "#e06c75" },
  everforest: { bg: "#2d353b", alt: "#232a2e", sub: "#859289", text: "#d3c6aa", main: "#a7c080", error: "#e67e80" },
  "solarized dark": { bg: "#002b36", alt: "#073642", sub: "#7c9299", text: "#c9d1c8", main: "#b5a12a", error: "#e8605b" },
  "solarized light": { bg: "#fdf6e3", alt: "#eee8d5", sub: "#6d7f84", text: "#44585f", main: "#1f78b4", error: "#cb2a27" },
  kanagawa: { bg: "#1f1f28", alt: "#16161d", sub: "#85847c", text: "#dcd7ba", main: "#7e9cd8", error: "#e46876" },
  terminal: { bg: "#0b0f0b", alt: "#131a13", sub: "#5c8a5c", text: "#b6e8b6", main: "#4dff6a", error: "#ff5f56" },
  blackout: { bg: "#000000", alt: "#141414", sub: "#7d7d7d", text: "#e6e6e6", main: "#ffffff", error: "#ff5c5c" },
  bone: { bg: "#ffffff", alt: "#f0f0f0", sub: "#707070", text: "#1a1a1a", main: "#000000", error: "#c62828" },
  botanical: { bg: "#3f5a50", alt: "#354c44", sub: "#a3b8af", text: "#eef3ec", main: "#f3d9a4", error: "#ff9a8a" },
  ultraviolet: { bg: "#10002b", alt: "#1c0442", sub: "#8f6dc7", text: "#e6d7ff", main: "#ff5fd2", error: "#ff6b6b" },
  lagoon: { bg: "#0d2b33", alt: "#09222a", sub: "#5e919c", text: "#d5eef0", main: "#3de0c8", error: "#ff7a6b" },
  ember: { bg: "#1f1412", alt: "#170e0c", sub: "#9a7468", text: "#f1ddd3", main: "#ff7a45", error: "#ff4d5e" },
  matcha: { bg: "#eef2e2", alt: "#dee5cb", sub: "#6b7657", text: "#2f3a23", main: "#4c7a1d", error: "#b23a2e" },
  sakura: { bg: "#fdeef2", alt: "#f7dde5", sub: "#94707c", text: "#4a2e38", main: "#c9386f", error: "#b3261e" },
  blueprint: { bg: "#13386b", alt: "#0f2d57", sub: "#8fb0dc", text: "#e8f1ff", main: "#ffd75e", error: "#ff8f8f" },
} satisfies Record<string, Theme>;

export type ThemeName = keyof typeof THEMES;

function channels(hex: string) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

function luminance(hex: string) {
  const [r, g, b] = channels(hex).map((value) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export function isDark(theme: Theme) {
  return luminance(theme.bg) < 0.25;
}

function mix(from: string, to: string, amount: number) {
  const b = channels(to);
  return `#${channels(from)
    .map((c, i) => Math.round(c + (b[i] - c) * amount).toString(16).padStart(2, "0"))
    .join("")}`;
}

/** Moves a color toward the text color until it is readable on both backgrounds. */
export function readable(color: string, theme: Theme, ratio: number) {
  for (let amount = 0; amount <= 1; amount += 0.05) {
    const candidate = mix(color, theme.text, amount);
    if (Math.min(contrast(candidate, theme.bg), contrast(candidate, theme.alt)) >= ratio) return candidate;
  }
  return theme.text;
}

export function themeVars(theme: Theme): Record<string, string> {
  return {
    "--bg": theme.bg,
    "--alt": theme.alt,
    "--sub": readable(theme.sub, theme, 4.5),
    "--text": theme.text,
    "--main": theme.main,
    "--link": readable(theme.main, theme, 4.5),
    "--error": readable(theme.error, theme, 4.5),
    "--on-main": contrast(theme.main, theme.bg) >= contrast(theme.main, theme.text) ? theme.bg : theme.text,
  };
}
