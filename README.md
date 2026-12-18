# Workshop Wipeout

A real-time 60-second holiday trivia sprint with Socket.IO rooms for up to 16 players and solo games with up to 15 bot opponents. Every player can choose from 16 workshop portraits plus a wreath and festive pin accessory.

## Run locally

Requires Node.js 20 or later.

```bash
npm ci
PORT=61002 npm start
```

Open `http://localhost:61002`. The `PORT` variable is optional locally (the app defaults to port 3000); `61002` is the configured preview port for this workspace.

## Test

```bash
npm test
npm run test:socket
```

The live Socket.IO check starts an isolated temporary server on port `61003` and verifies a 16-human-player room, rejection of a 17th player, private per-player questions, independently paced 15-question sprint progress, the authoritative 60-second deadline, validated wreath and festive-pin accessories, and solo play with 15 bots.

## Deploy to Render

1. Create a new GitHub repository, commit this source directory, and push it to GitHub. Do not commit `node_modules`.
2. In Render, select **New → Blueprint** and choose the repository. The included `render.yaml` provisions a Node web service.
3. Confirm the service uses `npm ci` as the build command and `npm start` as the start command, then deploy.
4. Render supplies `PORT` automatically; no environment variables are required.

Alternatively, create a **Web Service** manually with those same commands. The server listens on `0.0.0.0` and uses `process.env.PORT`, which meets Render's web-service requirements.

## Project layout

- `src/server.js` — Express and Socket.IO server
- `src/game-service.js` — server-authoritative game rules and scoring
- `src/main.js` — browser client
- `public/avatars/` — the 16 portrait assets
- `test/` — unit tests and live Socket.IO verification
