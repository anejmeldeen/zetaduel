# ZetaDuel

[Play ZetaDuel](https://zetaduel.com/) in your browser. Create a room and share the invite link with up to seven friends. Everyone plays at once, with live scores. Type on a keyboard or use the phone keypad. A correct answer advances immediately.

## Games

| Mode | Players | Rules |
| --- | --- | --- |
| Classic | 1–8 | Solve as many arithmetic problems as you can. The default round lasts two minutes. |
| Primes | 1–8 | Split each number into prime factors in any order. For 30, enter `5*2*3` or tap `5×2×3`. |
| Relay | 2–8 | Each scoring solve sends the problem to a rotating rival. A player can have two routine deliveries waiting. Clearing one earns no points and never sends it back. |
| Survival | 2–8 | Start with 15 seconds. Each solve adds two seconds and takes one from a rival. Three solves within five seconds take four seconds on the third hit. The last player standing wins. If clocks expire together, the best score among the last players wins. |

Click your own lobby character to pick an available color. Only the host can change room settings. Guests can view the current rules. The host chooses a mode, time limit, arithmetic ranges, and whether to share a question sequence. Everyone progresses at their own pace. Changing the settings resets readiness. Guests ready up before the host starts.

In an empty room, choose **Classic** or **Primes** and click **Start solo**. Personal bests and the ten most recent solo scores for each configuration stay in this browser. No account needed.

Phones and tablets use the on-screen keypad automatically. On desktop, open **Game settings** in the lobby, check **Show keypad**, and save. This preference only affects your browser. Resizing the window never changes the input method.

Abilities are exclusive to Relay and Survival. Equip one in the lobby, then tap it or press **A** once during a multiplayer round. **+10 seconds** extends your clock, up to the round limit in Survival. **Multiply** sends a two-digit multiplication challenge to every active opponent after their current problem. Like a Relay delivery, this challenge doesn't score or consume the next shared problem.

## Development

With Node 22 or newer, run `npm ci`, then `npm start`. Open http://localhost:8787 in two tabs with different player names. Run `npm test` for the game logic tests.

Cloudflare Workers serves the assets in docs. Each room uses a Durable Object with WebSockets. The first remaining player inherits start controls. Refreshing restores your seat for 30 seconds. **Exit lobby** and **Main menu** release it immediately. Rooms exist in memory and end when empty or when the Worker restarts.

Deploy with `npx wrangler login` and `npm run deploy`. The configuration uses SQLite-backed Durable Objects for Free plan compatibility.
