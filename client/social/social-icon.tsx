import {
  siInstagram as Instagram,
  siTiktok as TikTok,
  siYoutube as YouTube,
  siTwitch as Twitch,
  siX as X,
  siGithub as GitHub,
  siDiscord as Discord,
  siSpotify as Spotify,
} from "simple-icons";

export const icons = { Instagram, TikTok, YouTube, Twitch, X, GitHub, Discord, Spotify };

export function SocialIcon({ platform }: { platform: keyof typeof icons }) {
  return (
    <svg aria-hidden="true" class="social-icon" viewBox="0 0 24 24" fill="currentColor">
      <path d={icons[platform].path} />
    </svg>
  );
}
