# ZetaDuel

Race 2–8 players through independently randomized arithmetic problems in two minutes by default. Hosts can change ranges, operations, duration and shared questions in the lobby. Correct answers advance automatically. Highest score wins, including shared wins.

Run `npm ci` and `npm start` with Node 22 or newer. Open http://localhost:8787 in two tabs, create a room, then join with another name. Each guest clicks **Ready up** before the host clicks **Start match**. Run `npm test` for game logic.

Cloudflare Workers serves the assets in docs. Each room uses a Durable Object with WebSockets. The first remaining player inherits start controls. Refreshing restores your seat for 30 seconds. Exit lobby releases it immediately. Rooms exist in memory and end when empty or when the Worker restarts.

Deploy with `npx wrangler login` and `npm run deploy`. Uses SQLite-backed Durable Objects for Free plan compatibility.
