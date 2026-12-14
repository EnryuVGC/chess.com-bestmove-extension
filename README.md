<p align="center">
  <img src="assets/logo.png" alt="Eclipse Chess" width="160">
</p>

<h1 align="center">Eclipse Chess</h1>

<p align="center">Stockfish move suggestions for chess.com, running locally in your browser.</p>

---

A Chrome extension that reads the position off a chess.com board, runs Stockfish 19 Lite (WebAssembly) on your machine, and shows the best move as an arrow on the board plus a small panel with the score and main lines.

The engine is bundled, so nothing is sent anywhere. Permissions are just `storage`, `offscreen` and `https://www.chess.com/*`.

## Install

1. Go to `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and pick this folder.
3. Open a game, puzzle or analysis board on chess.com. The panel shows up in the top right.

## Usage

The panel shows an eval bar, the suggested move and its score, the main line, and a couple of other candidate moves. The dot next to the title is the engine status: grey idle, amber thinking, green done, red error.

The header buttons open settings, collapse the panel, or hide it. Drag the header to move it; it remembers where you put it.

| Setting | |
| --- | --- |
| Strength | Full strength, or capped at an Elo between 1320 and 2800 (Stockfish's scale, not chess.com ratings) |
| Limit by | Stop the search on time or on depth |
| Time | 0.2 to 4 seconds per position |
| Depth | 6 to 30 plies. Anything past ~24 gets slow on a single thread |
| Lines | Number of candidate moves, 1 to 5 (in the toolbar popup) |
| Analyse automatically | Re-run whenever the position changes |
| Only on my move | Skip analysis on the opponent's turn |
| Show arrows | Green for the best move, blue for alternatives |

`Alt+A` analyses the current position. The toolbar popup has the same settings and is how you bring the panel back after hiding it.

## How it works

```
content/board.js    reads the board, builds a FEN
content/main.js     watches for moves, talks to the engine
content/overlay.js  panel and arrows (inside a shadow root)
background.js       relays messages
offscreen.js        runs Stockfish in a worker, speaks UCI
```

To get the position, `board.js` first replays the move list with `chess.js`, which gives an exact FEN including castling and en passant. It only trusts that if the pieces match what's actually on the board, which also means it follows along when you step back through a game. When there's no move list (puzzles, custom positions) it reads the pieces directly and guesses side to move from the clocks or last-move highlight.

The engine lives in an offscreen document because MV3 service workers get killed whenever Chrome feels like it. Every request carries a token, so a result from an old position never ends up shown for a new one.

## Tests

```bash
npm install
npm test
```

They cover FEN reading against fake chess.com markup, the panel and arrow geometry, the move-settling logic (no flicker while dragging a piece), and the engine wrapper against the real Stockfish build.

## Using a different engine

Edit `engine/engine.json`:

```json
{ "entry": "stockfish-19-lite-single.js", "eloRange": [1320, 3190] }
```

Drop in another build (the `.js` and its `.wasm`) and point `entry` at it. It has to be single-threaded: extension pages aren't cross-origin isolated, so there's no `SharedArrayBuffer`.

## Known limits

- Standard chess only, no Chess960.
- A hand-set position with no clocks, moves or highlights is assumed to be white to move.
- One board per page.
- One engine thread, so it's weaker per second than desktop Stockfish.

## Fair play

Getting engine help during rated games is against chess.com's rules. Use this for reviewing games, puzzles and the analysis board. It only draws on the page and never moves pieces for you.

## License

- Stockfish 19 Lite is GPLv3 (`engine/LICENSE-stockfish.txt`). If you redistribute this, you need to offer the engine source too: https://github.com/nmrugg/stockfish.js
- `chess.js` 0.13.4 is BSD-2-Clause (`vendor/chess.js`), patched only to expose `window.Chess`.
