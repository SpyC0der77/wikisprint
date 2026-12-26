import { useEffect, useState } from "preact/hooks";
import { api, useQuery } from "../api";
import { Section } from "../ui";
import { PlayerLink } from "./friend-actions";

export function PlayerSearch() {
  const [input, setInput] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setTerm(input.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [input]);
  const people = useQuery(api.social.playerSearch, { input: term });
  const showResults = term.length >= 2 && input.trim() === term && people !== undefined;
  return (
    <Section title="find players">
      <div class="panel">
        <div class="social-form player-search">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <circle cx="10" cy="10" r="7" />
            <path d="m15 15 6 6" />
          </svg>
          <input type="search" aria-label="Search by display name" placeholder="search by display name"
            value={input} maxLength={40} onInput={(e) => setInput(e.currentTarget.value)} />
        </div>
        {showResults &&
          (people.length ? (
            <ul class="social-list">
              {people.map((person) => (
                <li key={person.key}>
                  <PlayerLink player={person} />
                </li>
              ))}
            </ul>
          ) : (
            <p class="social-note">No players found.</p>
          ))}
      </div>
    </Section>
  );
}
