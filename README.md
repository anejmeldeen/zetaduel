# ZetaDuel

[Play ZetaDuel](https://zetaduel.com/) in your browser. Create a room and share the invite link with up to seven friends. Everyone plays at once, with live scores. Type on a keyboard or use the phone keypad. A correct answer advances immediately.

## Games

| Mode | Players | Rules |
| --- | --- | --- |
| Classic | 1–8 | Solve as many arithmetic problems as you can. The default round lasts two minutes. |
| Primes | 1–8 | Split each number into prime factors in any order. For 30, enter `5*2*3` or tap `5×2×3`. |
| Relay | 2–8 | Each scoring solve sends the problem to a rotating rival. A player can have two routine deliveries waiting. Clearing one earns no points and never sends it back. |
| Survival | 2–8 | Start with 15 seconds. Each solve adds two seconds and takes one from a rival. Three solves within five seconds take four seconds on the third hit. The last player standing wins. If clocks expire together, the best score among the last players wins. |

Your first color is random. Click your lobby character to pick another one. Your tab remembers your color across rooms and refreshes. If someone has it, you get a random free color and the tab remembers that one.

Only the host can change room settings. Guests can view the current rules. The host chooses a mode, time limit, arithmetic ranges, and whether to share a question sequence. Everyone progresses at their own pace. Changing the settings resets readiness. Guests ready up before the host starts. The host can click the pixel **×** to the left of a guest and confirm **Kick player** to free their seat. They can join again with the room code.

Join a room during a countdown or match to **spectate**. You can watch each player's current problem, score and clock. Spectators take one of the eight seats and can play next round. They cannot score, activate abilities or change the match.

**Go to lobby** withdraws you from the current round and keeps your seat, color and host role. You can watch the others finish or use **Exit lobby** to leave the room. If everyone withdraws, the room returns to setup immediately. Otherwise, a player selects **Continue** after the round to bring everyone back together.

In an empty room, choose **Classic** or **Primes** and click **Start solo**. Press **Space** or **Enter** on the results screen to play again. Solo rounds and replays start immediately. Refreshing during a solo round starts a fresh attempt with the same settings, a full clock and zero points. Only completed rounds count toward your personal best and recent scores, which stay in this browser.

If your connection drops during a solo round, keep playing in the same tab. The timer keeps running and your browser can save a completed score even if the room disappears. The tab tries to reconnect automatically. You can also replay offline. Refreshing still starts a new attempt.

Multiplayer rounds start with a three-second countdown. If the connection drops, keep the tab open. It automatically retries while the match clock runs. The room holds your seat for 30 seconds after losing the connection. If you return to the menu, use the same name and room code in the original tab to reclaim your seat. Only answers the room receives before time runs out count. Refreshing rejoins the current match. A spectator refreshing never restarts the game.

Phones and tablets use the on-screen keypad automatically. On desktop, open **Game settings** in the lobby, check **Show keypad**, and save. This preference only affects your browser. Resizing the window never changes the input method.

## Abilities

In **Relay** and **Survival**, choose one ability in the lobby. Tap its button or press **A** once during the round. A small badge shows who's using Shield or Rush.

| Ability | Effect |
| --- | --- |
| Time | Add 10 seconds to your clock. |
| Multiply | Queue the same two-digit multiplication problem for every unshielded rival. They finish their current problem first. |
| Shield | Block new challenges, time steals and Survival hits for 15 seconds. The clock keeps running and queued challenges stay. |
| Rush | For 12 seconds, your next three scoring solves earn double points in Relay or 6 seconds each in Survival. |
| Siphon | Take up to 5 whole seconds from the unshielded rival with the highest score in Relay or the most time in Survival. They keep at least one second. |

Survival clock gains stop at the room limit. An ability that has no eligible targets or cannot add time stays available. Challenges never award points, use a Rush charge or advance the shared sequence. Every problem still needs a correct answer.

## Development

With Node 22 or newer, run `npm ci`, then `npm start`. Open http://localhost:8787 in two tabs with different player names. Run `npm test` for game logic tests. With the dev server running and Chrome installed, run `npm run test:browser` for layout, delayed answers, mobile controls, disconnects and eight-player checks.

In multiplayer, the browser gets one upcoming question with each update. It can display that question immediately while the room verifies the answer and updates scores. If an incoming challenge changes the next question in transit, the room's question takes priority.

In solo, the tab and room generate the same problems from the round ID, settings and problem index. The tab keeps the next restart ID in session storage so it can accept input immediately on refresh. Connection retries resume the existing round and resend only unconfirmed answers. The room independently verifies them while the clock is running. After expiry, offline points count toward local records only.

Where supported, a service worker serves the bundled page locally on ordinary refreshes from active solo tabs. The worker keeps only a short-lived tab marker in memory. New visits, lobby refreshes and multiplayer fetch the page normally. If the worker is unavailable, the same immediate restart runs once the document arrives.

The voxel animation is pre-rendered. Run `npm run art` after editing `scripts/render-duel.js` to regenerate the WebP loop and the still frame for reduced motion.

Wrangler builds the files in `docs` into `dist` for development and deployment. The HTML includes the game code and styles so the browser can render the board in one request. Each room uses a Cloudflare Durable Object with WebSockets. The first remaining player inherits start controls. Refreshing restores your seat for 30 seconds. **Exit lobby** releases it immediately. Rooms exist in memory and end when empty or when the Worker restarts.

Deploy with `npx wrangler login` and `npm run deploy`. The configuration uses SQLite-backed Durable Objects for Free plan compatibility.
