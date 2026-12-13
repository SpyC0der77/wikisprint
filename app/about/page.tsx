import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "about" };

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-3 text-2xl text-main">{title}</h2>
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  );
}

const KEYS = [
  ["enter", "start, or get the next pair after a run"],
  ["esc", "new random pair, or quit a run if you press it twice"],
  ["shift + esc", "play the same pair again"],
];

export default function About() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-12 pt-4">
      <h1 className="sr-only">about wikisprint</h1>
      <Section title="how to play">
        <p>You get two Wikipedia articles. Get from the first to the second by clicking links, as fast as you can.</p>
        <p>
          Press start on the pair you&apos;re dealt, or type over either title to pick your own. After a run you see how long you
          spent on each article, and you can copy a link that gives a friend the same pair.
        </p>
      </Section>
      <Section title="the clock">
        <p>It starts when the first article appears and stops on the click that takes you to the target.</p>
        <p>
          Articles download before you click them, so most open right away. When one isn&apos;t ready, the clock pauses until it is.
          A slow connection never costs you time.
        </p>
        <p>Links that redirect to the target count. Going back costs a click.</p>
      </Section>
      <Section title="keys">
        <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-6 gap-y-2">
          {KEYS.map(([key, what]) => (
            <div key={key} className="contents">
              <dt><kbd>{key}</kbd></dt>
              <dd>{what}</dd>
            </div>
          ))}
        </dl>
        <p className="text-sub">You can move esc to tab, or turn it off, in settings.</p>
      </Section>
      <Section title="credits">
        <p>
          Articles come live from <a className="text-link underline" href="https://en.wikipedia.org">Wikipedia</a> under{" "}
          <a className="text-link underline" href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>. Shortest
          routes come from <a className="text-link underline" href="https://www.sixdegreesofwikipedia.com">Six Degrees of Wikipedia</a>.
          The look owes a lot to <a className="text-link underline" href="https://monkeytype.com">Monkeytype</a>.
        </p>
        <p className="text-sub">wikisprint isn&apos;t affiliated with any of them.</p>
      </Section>
    </div>
  );
}
