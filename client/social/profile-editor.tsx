import { SocialIcon } from "./social-icon";
import { platforms, normalizeHandles, type Handles } from "../../shared/socialLinks";
import { useState } from "preact/hooks";
import { api, useMutation } from "../api";
import type { PlayerCard } from "../../shared/social";

export function ProfileEditor({
  profile,
  defaultName,
}: {
  profile?: PlayerCard & { bio: string; handles?: Handles };
  defaultName: string;
}) {
  const [name, setName] = useState(profile?.name ?? defaultName.slice(0, 40));
  const [bio, setBio] = useState(profile?.bio ?? "");
  const [handles, setHandles] = useState<Handles>(profile?.handles ?? {});
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = useMutation(api.social.saveProfile);
  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await save({ name, bio, handles: normalizeHandles(handles) });
      setMessage(profile ? "Profile saved." : "Your public profile is live.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save your profile.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form class="social-form" onSubmit={submit}>
      <p class="profile-help">
        {!profile && "Publish a profile to add friends and invite them to race. "}
        Your name, bio, and leaderboard scores will be public.
      </p>
      <label>
        display name
        <input
          value={name}
          minLength={2}
          maxLength={40}
          required
          onInput={(e) => setName(e.currentTarget.value)}
        />
      </label>
      <label>
        <span>bio <span class="social-note">(optional)</span></span>
        <textarea value={bio} maxLength={160} rows={2} onInput={(e) => setBio(e.currentTarget.value)} />
      </label>
      <details class="profile-socials">
        <summary>social links <span class="social-note">(optional)</span></summary>
        <p class="profile-help">Use a profile link or user ID for Discord and Spotify, and usernames elsewhere. Links are public. Clear a field to remove it.</p>
        <div class="handle-fields">
          {platforms.map(([platform]) => (
            <label key={platform}>
              <span class="handle-label"><SocialIcon platform={platform} />{platform}</span>
              <input placeholder={platform === "Discord" || platform === "Spotify" ? "profile link or id" : "@username"} autoCapitalize="none" spellcheck={false}
                maxLength={platform === "Discord" || platform === "Spotify" ? 512 : 41} value={handles[platform] ?? ""}
                onInput={(e) => setHandles({ ...handles, [platform]: e.currentTarget.value })} />
            </label>
          ))}
        </div>
      </details>
      <button type="submit" class="button primary" disabled={busy}>
        {profile ? "save profile" : "publish profile"}
      </button>
      {error && <p class="social-error" role="alert">{error}</p>}
      {message && <p class="social-note" role="status">{message}</p>}
    </form>
  );
}
