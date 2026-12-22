import { Link } from "../routing";
import { PageHead, Section } from "../ui";

export function AboutPage() {
  return <main class="content-page about-page">
    <PageHead crumbs={[["play", { page: "play" }], ["about", { page: "about" }]]} title="about"
      meta="Wikipedia speedrunning: get from one article to another using only links, as fast as you can." />
    <Section title="how to play">
      <div class="panel about-copy">
        <p>Choose a <strong>start</strong> article and a <strong>target</strong> article, then start the clock. Follow links inside Wikipedia until you reach the target. Your route, time, and click count are saved when the run ends, and a finished run goes on the pair's leaderboard once it is verified.</p>
        <p>The play page deals a random pair, lets you type any two articles, or starts the daily pair. <kbd>enter</kbd> starts a run or deals the next pair; <kbd>z</kbd> switches between sprint and zen mode, which deals a new pair after every finish. The <Link to={{ page: "settings" }}>settings page</Link> has article pools, time and click limits, banned articles, keyboard shortcuts, and appearance options.</p>
      </div>
    </Section>
    <Section title="modes">
      <div class="panel about-copy">
        <dl class="about-list">
          <div><dt>casual</dt><dd>Find in page works normally, and the page stays visible when it loses focus. A relaxed mode for learning routes or playing with the browser's find bar.</dd></div>
          <div><dt>normal</dt><dd>Find in page is blocked: the find shortcuts are disabled, and the article is hidden whenever the page loses focus so a browser find bar cannot search it. The timer keeps running while you come back.</dd></div>
          <div><dt>link list</dt><dd>The article is replaced by a plain list of every link on the page, and find in page is blocked. A faster, text-only way to scan where you can go.</dd></div>
        </dl>
        <p>Casual, normal, and link list never share scores: each mode has its own pair and daily leaderboards. Switch modes from the play page, the leaderboards, or settings.</p>
      </div>
    </Section>
    <Section title="daily pairs and the archive">
      <div class="panel about-copy">
        <p>Every UTC day has one daily pair shared by everyone. Finish it to appear on that day's daily board and build a daily streak. The <Link to={{ page: "leaderboards" }}>leaderboards</Link> switch has a daily option next to the three modes, showing that day's board for each mode, along with a calendar of past daily pairs; days you've completed are marked, and you can open any past day to view its boards or play its daily pair again. Archive runs are checked against that day's pair just like today's.</p>
      </div>
    </Section>
    <Section title="how ranking works">
      <div class="panel about-copy">
        <p>A finished run is ranked only when all of these checks pass:</p>
        <ul>
          <li><strong>Server time.</strong> A run records a signed start time from the server. A claimed time that undercuts what the server clock allows (with 2.5 seconds of network slack) is rejected.</li>
          <li><strong>Real links.</strong> Every click is checked against Wikipedia's current link table. Going back is allowed only to a page already visited. Routes longer than 120 clicks are not verified.</li>
          <li><strong>Correct pair and daily.</strong> The run must start and end at the pair it claims. A daily run must also match the daily pair for the day it names.</li>
        </ul>
        <p>If Wikipedia cannot be reached when a run finishes, the run is shown as <strong>ranked provisionally</strong>. Its finish is queued and the server rechecks the route later (up to three checks per sync); a route that verifies joins the boards, one that is still unreachable stays queued, and one that turns out to use fake links is never ranked.</p>
        <p>Failed or unverified runs stay in your history but do not appear on leaderboards. Older runs whose links have since changed on Wikipedia are marked <strong>legacy</strong>. The full set of board keys and race pacing rules is in the project README.</p>
      </div>
    </Section>
    <Section title="races">
      <div class="panel about-copy">
        <p>"race a friend" creates a room link for up to 8 players on the same pair and mode. Everyone joins the lobby; the host starts a 5-second countdown, and every racer's clock starts from the same server time, so arriving late does not give you a shorter run.</p>
        <p>Standings update live while racers run. Progress updates are paced to fit the deploy's write budget, so opponents may appear only when they change articles or finish. A race finish is checked against Wikipedia; a route that cannot be confirmed is marked <strong>unverified</strong>.</p>
        <p>Opening a race link after it has started puts you in <strong>read-only spectator mode</strong>: you see the live standings and results without joining the race or sending any writes. Race rooms are cleared after a day.</p>
      </div>
    </Section>
    <Section title="sharing">
      <div class="panel about-copy">
        <p>After a run, use <strong>copy result</strong> on the result card to copy a summary like "Paris → Banana · 4 clicks · 23.4s" together with a challenge link to the same pair. The same button is on every run in your history. You can also copy a pair link or a race invite link to send to a friend.</p>
      </div>
    </Section>
    <Section title="links">
      <div class="panel about-links">
        <a href="https://en.wikipedia.org/wiki/Wikipedia:Vital_articles/Level_3" target="_blank" rel="noreferrer">Popular article list</a>
        <a href="https://en.wikipedia.org" target="_blank" rel="noreferrer">Wikipedia</a>
        <a href="https://www.sixdegreesofwikipedia.com" target="_blank" rel="noreferrer">Six Degrees of Wikipedia</a>
      </div>
    </Section>
  </main>;
}
