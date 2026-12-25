# Capitalization

These rules apply to user-facing copy in WikiSprint, including buttons, links, headings, hints, empty states, status messages, notifications, and accessible labels.

## Rules

1. **User-facing prose uses sentence case.** Every sentence starts with a capital letter, including standalone hints, empty states, and sentences after a period. Do not lowercase a sentence start to match control-label styling.
   - `One daily pair for everyone, plus a board for every pair anyone has finished.`
   - `Finish a daily pair to mark the day here.`
   - `Choose two articles or a popular pair to see its board.`
   - `No setting matches “zzzz”.`
   - `No route found.`
   - `Loading your runs…`
   - `That day hasn't happened yet.`
   - `You're not signed in. You're playing as a guest.`

2. **Short labels are lowercase unless a rule below says otherwise.** Navigation, controls, chips, options, tags, and headings may be lowercase when they are not sentences or proper nouns.
   - Navigation and headings: `play`, `leaderboards`, `friends`, `notifications`, `settings`, `about`, `recent activity`, `popular pairs`.
   - Controls: `start`, `random`, `daily`, `go`, `skip`, `copy result`, `copy link`, `pair page`, `see leaderboard`, `find the shortest route`, `mark read`, `load more`, `sign out`, `delete all runs`.
   - Field values and labels: `casual`, `normal`, `link list`, `sprint`, `zen`, `popular`, `wide`, `anything`, `list`, `show`, `hide`.

3. **`Sign in with Google` has fixed capitalization.** Write it exactly as `Sign in with Google` everywhere it appears, including the primary button and the inline notification link. Capitalize `Sign` and `Google`; keep `in with` lowercase. It is an explicit exception to the lowercase-control rule. On failure, the button reads `Retry Google sign-in`.

4. **Proper nouns keep their exact capitalization.** Do not lowercase or alter:
   - `Wikipedia`
   - `Google`
   - `MonkeyType`
   - `Six Degrees of Wikipedia`
   - Article titles and other canonical names, even when they appear inside lowercase UI copy.

   The WikiSprint brand wordmark and browser title remain lowercase: `wikisprint`.

5. **Sentence starts override lowercase terminology.** Terms such as mode names and product phrases stay lowercase in the middle of a sentence but take normal sentence capitalization if they begin one.
   - Heading or option: `casual`, `normal`, `link list`, `find in page`, `daily board`, `pair board`.
   - Mid-sentence: `Switch to casual mode from the play page.` and `Find in page is blocked in normal mode.`
   - Sentence start: `Casual, normal, and link list never share scores: each mode has its own pair and daily leaderboards.`

6. **Keep established product terminology.**
   - `find mode` has the values `casual`, `normal`, and `link list`.
   - `play style` has the values `sprint` and `zen`.
   - Use `account` for the private page and `profile` for the public page.
   - Preserve the forms `daily board`, `pair board`, `find in page`, and `Sign in with Google`.

7. **Capitalize after inline markup when a new sentence begins.** Tags must not hide a missing sentence capital.
   - `<strong>You're not signed in.</strong> You're playing as a guest.`
   - `Use <SignInWithGoogle>Sign in with Google</SignInWithGoogle> to keep them.`
