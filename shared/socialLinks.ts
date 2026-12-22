export const platforms = [
  ["Instagram", "https://www.instagram.com/"],
  ["TikTok", "https://www.tiktok.com/@"],
  ["YouTube", "https://www.youtube.com/@"],
  ["Twitch", "https://www.twitch.tv/"],
  ["X", "https://x.com/"],
  ["Discord", "https://discord.com/users/"],
  ["Spotify", "https://open.spotify.com/user/"],
  ["GitHub", "https://github.com/"],
] as const;

export type Handles = Record<string, string>;

export function normalizeHandles(input: Handles): Handles {
  const result: Handles = {};
  for (const [platform, base] of platforms) {
    const raw = input[platform]?.trim();
    if (!raw) continue;
    const isId = platform === "Discord" || platform === "Spotify";
    const handle = isId
      ? (raw.startsWith(base) ? raw.slice(base.length).split(/[?#]/)[0].replace(/\/$/, "") : raw)
      : raw.replace(/^@/, "");
    if (platform === "Discord" && !/^\d{17,20}$/.test(handle))
      throw new Error("Enter your numeric Discord user ID or Discord profile link.");
    if (platform === "Spotify" && !/^[a-zA-Z0-9_.-]{1,40}$/.test(handle))
      throw new Error("Enter a Spotify user ID or a Spotify profile link.");
    if (!/^[a-zA-Z0-9_.-]{1,40}$/.test(handle) || !/[a-zA-Z0-9_]/.test(handle))
      throw new Error("Enter a " + platform + " username, without a URL or spaces.");
    result[platform] = handle;
  }
  return result;
}
