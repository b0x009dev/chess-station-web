# ChessStation Web

ChessStation is a chess database and analysis system for studying games, researching openings, and preparing for opponents and tournaments. In the first release, players can search a shared catalog, replay and edit games, and analyze positions with Stockfish.

The React editor has seven panels that can be rearranged, resized, or opened in separate windows. A player can keep the board and move list on one monitor and review engine lines and opening information on another. All windows follow the same game and position. The browser handles PGN import and export, move validation, opening recognition, and engine analysis. The ChessStation API provides read-only access to the demo catalog. New games and edited copies are saved on the user's computer as PGN files.

The ChessStation API repository is available at the following address:

[https://github.com/b0x009dev/chess-station-api](https://github.com/b0x009dev/chess-station-api)

## Demo

[ChessStation](https://201.34.159.85/chess-station/)

Search by player or event with autocomplete, combine filters, and sort by game date or date added. The demo catalog starts with 100 games.

## Local setup

Use Node.js 24. Start ChessStation API with an initialized database before starting the client. The API repository includes 100 PGN files for populating the demo database.

~~~sh
npm ci
npm run dev
~~~

Open [http://127.0.0.1:5173/chess-station/](http://127.0.0.1:5173/chess-station/). Vite prints the actual address if it selects another port.

Vite forwards `/chess-station/api/v1` to `/api/v1` on `http://127.0.0.1:3001`. To use a different local API, copy `.env.example` to `.env` and set `API_PROXY_TARGET` to the API origin, including its port.

### Checking the connection

Open the catalog to check the connection. After loading the demo games into an empty database, the header should show 100 games and the first page should list games 1 through 20.

A newly initialized database can return an empty catalog. If the client reports a connection error, check that the API is listening on the expected port and can reach PostgreSQL. Verify the origin in `API_PROXY_TARGET` and restart Vite after changing the proxy target.

## Architecture

The application keeps the catalog mounted while a game is open. Returning to the list therefore preserves the current search, sort order, and page. The editor owns the game record and the selected position. All seven panels read from the same editor state, including panels rendered in separate browser windows.

| Area | Source | Responsibility |
| --- | --- | --- |
| Application | `src/main.jsx`, `src/app.jsx`, `src/layout.jsx` | Hydrate the React app, handle navigation, share preferences, and coordinate imports. |
| Catalog | `src/catalog.jsx`, `src/controls.jsx` | Manage filter, pagination, and sort requests. Render results and suggestions. |
| Game editor | `src/editor.jsx`, `src/editor-workspace.jsx`, `src/board.jsx`, `src/pgn.js` | Track game history and metadata, validate moves, render positions, and handle PGN input and output. |
| Workspace layout | `src/dock-layout.js`, `src/dock-workspace.jsx`, `src/dock.css` | Arrange, resize, hide, and detach editor panels. Store the local layout and render detached panels in browser windows. |
| Engine | `src/engine.js`, `src/use-analysis.js`, `src/analysis.jsx` | Send UCI commands, manage search state and render scores, lines and board overlays. |
| Evaluation graph | `src/evaluation-graph.jsx` | Evaluate the main line in a separate worker, plot the results, and navigate to a position from the chart. |
| Opening recognition | `src/openings.js` | Load the opening dataset, build a move-sequence index and match the current main line. |
| API client | `src/api.js` | Send requests to the versioned API, handle timeouts, and map error codes to messages. |
| Theme | `src/themes.js`, `src/themes.css`, `src/theme-selector.jsx` | Define available themes, apply CSS variables and select the piece set. |

A Vite plugin renders the initial React layout into `index.html`. The browser applies the saved theme before the first render, then React hydrates the layout. The selected route determines which data to request.

### Routes

| URL fragment | View |
| --- | --- |
| Empty or `#/` | Game catalog |
| `#/new` | New game or imported draft |
| `#/game/{id}` | Saved game |

All routes use the same HTML entry point. Opening a saved game by URL requests its record from the API. Navigating away cancels a pending request. If the record cannot be loaded, the user can retry or return to the catalog.

### Client and API boundaries

| Input or operation | Where it runs | Result |
| --- | --- | --- |
| Search, sort and page requests | PostgreSQL through the API | Metadata for the page and the exact number of matches |
| Open a catalog game | HTTP API | The full game record, including PGN |
| Import and save a PGN file | Browser | A game in the editor or a local PGN file |
| Replay moves and check legality | Browser using `chess.js` | A position and legal destinations for the board |
| Evaluate the selected position | Stockfish in the browser | Search depth, evaluation and principal variations |
| Evaluate the main line | Stockfish in a separate Web Worker | Position scores for the evaluation graph |

The HTTP client allows 5 seconds for suggestions, 30 seconds for a catalog page, and 15 seconds for other game requests. Navigating through a loaded game does not issue additional game requests.

## Catalog

### Search and autocomplete

Quick search matches either player. The expanded form adds separate fields for White, Black, event, year range, and result. A game must match all applied filters. Player and event searches match literal substrings without regard to case. Both year bounds are inclusive. Games with an unknown year are excluded when either bound is set.

After a pause of 250 ms, the client requests up to eight suggestions for a prefix of at least two characters. Autocomplete matches the beginning of a name or event. A submitted search also finds the same text in the middle of a value. Choosing a suggestion fills the field. Submit the form to apply it.

The form keeps unsubmitted edits separate from active filters and reports a reversed year range before sending a request. Remove a single active filter or use `Reset` to clear all filters and return to the first page in the current sort order.

### Sorting and navigation

The default order lists recently added games first. Both date fields support ascending and descending order. Unknown years sort last by game date, with unknown months and days last within the corresponding year and month.

The API sorts the complete result set before returning a page of up to 20 games. The header shows the size of the catalog. The results show the visible range and the total matching the active filters.

The client cancels superseded queries and ignores stale responses. If a refresh fails, the previous results can remain visible while the user retries. On return from the editor, the catalog restores the scroll position and returns focus to the selected game if it is still listed.

## Game editor

### Position, history and result

Saved and imported games open at the starting position. The editor keeps the full main line and a separate index of the selected move. Each entry contains the move in standard algebraic notation (SAN) and the position after it in Forsyth-Edwards Notation (FEN). Selecting a move updates the board, legal destinations, opening name, engine position, and captured pieces without changing the saved line.

The editor uses `chess.js` to validate moves, including castling, en passant, and promotion. Replaying the next recorded move advances through the existing line. Choosing a different move prompts for confirmation before replacing the remaining moves. When the main line ends in checkmate or stalemate, the editor sets and locks the result. For games that end in other circumstances, the result field accepts outcomes such as resignation or an agreed draw.

| Action | Control |
| --- | --- |
| Enter a move | Select the source and destination squares or drag a piece |
| Navigate the board by keyboard | Use the arrow keys to move focus and Space or Enter to select a square |
| Step through the game | Use the move controls, select a move in the list, or scroll over the board |
| Go to the initial or final position | Use `Start of game` or `End of game` |
| View the opposite side | Use `Flip board` in the Board panel header. The board coordinates and analysis overlays follow the orientation. |

### PGN and game details

The editor accepts one game per UTF-8 PGN file, up to 128 KiB excluding an optional byte order mark. The client validates the headers and replays the main line before opening a draft at `#/new`. It accepts `SetUp "0"` for the standard starting position and rejects a declared result that contradicts checkmate or stalemate. An invalid import leaves the current game and edits intact. Imported games remain in the editor and can be saved as local PGN files.

The game heading shows the players, event, round, and year when available. The details form edits `White`, `Black`, `Event`, `Date`, and `Result`. Dates use `YYYY.MM.DD` with question marks for unknown components. Known years must fall between 1400 and the current UTC year. A validation error leaves the draft open and directs focus to the affected field when the error identifies one.

| Operation | Behavior |
| --- | --- |
| Create a draft | Use `New game` from the catalog or the Game panel. Confirm before discarding unsaved changes. |
| View or save an unchanged catalog or imported game | Use the original PGN text, including its formatting. |
| View or save a draft or edited game | Rebuild the PGN from the header fields and all moves, even when viewing an earlier position. Preserve additional header tags. |
| Save a game locally | Use `Save PGN` to choose a file and write the complete game. Browsers without the file picker use a download. The catalog record and its URL remain unchanged. |
| Reopen a local game | Use `Import PGN` and select the previously saved file. |

If a stored game cannot be replayed, the original PGN remains available for viewing and saving. Opening a local PGN file establishes the initial saved state. The editor asks for confirmation before discarding changes made since the last successful file write. A canceled or failed save leaves these changes intact. When the browser falls back to a download, the editor cannot verify that the file was saved, so the confirmation remains active for modified games.

## Position analysis and openings

### Stockfish

Stockfish 19 Lite runs in a Web Worker as a single-threaded WebAssembly module. The client communicates with the engine through the Universal Chess Interface (UCI). Analysis starts automatically when the editor opens a playable position.

The panel shows the evaluation from White's perspective, search depth, and principal variations. A positive score favors White. A negative score favors Black. The board shows the first move of the principal variation as an arrow. The evaluation bar uses a nonlinear scale and follows the board orientation.

| Setting | Default | Available values |
| --- | --- | --- |
| Search time per position | 3 seconds | 1, 3, 8, or 15 seconds |
| Principal variations | 1 | 1 to 5, limited by the number of legal moves |
| Hash size | 16 MB | 16, 32, or 64 MB |

`Analyze deeper` starts an untimed search. Use `Pause analysis` to stop it. Moving to a different position resumes timed analysis. `Show threat` evaluates the opponent's possible reply if the side to move could pass. The threat has its own line and arrow. The evaluation bar continues to show the actual position. Threat analysis is unavailable in check, checkmate, or stalemate.

### Engine lifecycle

The controller waits for UCI initialization before starting a search. When the position changes during a search, it sends `stop`, waits for `bestmove`, and starts the most recent request. It discards late updates from earlier searches and converts the engine's moves to SAN. While a new search starts, the previous score and lines can remain visible. Arrows always refer to the current position.

Turning off analysis terminates the worker. Hiding or detaching the panel changes the layout and leaves the engine setting intact. Evaluations and engine settings are separate from the PGN.

### Evaluation graph

The play button in the graph header evaluates the main line with a separate Stockfish worker using a 150 ms search per position. The chart plots scores from White's perspective, with a fixed range of -10 to +10 pawns. Mate scores reach the corresponding edge of the chart. Select a point to navigate to its position. The stop button interrupts the search, and changing the main line clears the previous graph.

### Opening recognition

The five bundled tables in `public/openings/` contain 3,865 opening lines. The client indexes their SAN move sequences in memory. At each move, the `Opening` panel displays the name of the longest matching sequence from the start of the game. It retains the last match when play leaves the reference line. Opening recognition works independently of Stockfish.

## Workspace

On wide screens, `Game` sits to the left of `Board`. The right column contains `Analysis` and `Opening` above `Moves`, with `Captures` and `Evaluation graph` stacked to its right. The board scales with the available height. When the arrangement requires more horizontal space than is available, the panels stack in a single column.

The `Captures` panel initially sits above `Evaluation graph`. Two horizontal rows display the pieces captured up to the selected move. Fixed columns for pawns, knights, bishops, rooks, and queens align the corresponding types across both colors. Multiple captures of a type are represented by a count. The rows follow the board orientation and scroll together when narrow.

| Action | Control |
| --- | --- |
| Move a panel | Drag its header to an edge of another panel, or choose the panel, target, and relative position in `Layout`. |
| Resize a panel | Drag a divider or focus it and use the arrow keys. |
| Hide or restore a panel | Close the panel in its header or change its visibility in `Layout`. |
| Open a separate window | Select the window icon in the header. The browser must allow pop-ups. |
| Return a panel | Close the separate window or select its dock button. |
| Restore the default arrangement | Choose `Reset layout` in `Layout`. |

### Sizing and persistence

A tree of horizontal and vertical splits describes the layout. In the default wide layout, `Analysis` reserves three lines for the main variation, or one when collapsed. `Opening` reserves two lines. Switching either feature off collapses its automatically sized panel to the header when the settings are closed. Dragging a divider replaces automatic sizing for that split with a user-selected ratio.

The browser stores the arrangement, divider ratios, panel visibility, and theme in local storage. Detached windows close when the user leaves the game.

React portals render detached panels in same-origin windows. The windows share one game record and one selected position. While the PGN dialog or promotion chooser is open, the position remains locked in every window.

### Appearance and keyboard controls

Deep Patina is the default theme. Both Deep Patina and Walnut Dusk use Staunty pieces. Each theme defines the piece set and CSS variables for the interface, board, and analysis overlays. Changing themes preserves the current position, unsaved edits, and catalog filters. The sound button in the header controls move and capture sounds.

Press Tab to reach the board, then use the arrow keys to navigate its squares. Outside the board and form controls, the left and right arrow keys step through the game. Autocomplete and selection menus support keyboard navigation. Browsers without the Popover API use native select elements.

## Build and deployment

~~~sh
npm run lint
npm run build
~~~

Serve the contents of `dist/` at `/chess-station/`. The build uses this base path from `vite.config.js` for the entry point and asset URLs.

Nginx serves the deployed client from `/var/www/chess-station`. The client uses the same origin for requests to `/chess-station/api/v1`, which Nginx forwards to Express.

Upload the assets before replacing `index.html` so the new page can load every file it references. Keep the previous HTML entry point and its assets for rollback.

## Verification

Use the local demo database for catalog checks and temporary PGN files for editor checks.

| Area | Check |
| --- | --- |
| Catalog | Use autocomplete with keyboard and touch. Combine filters, check the error for a reversed year range, sort by game date, and browse several pages. Open a game and check the restored list on return. |
| Board | Enter moves by clicking or dragging. Check castling, en passant, and promotion. Step through the history, replace a continuation, and verify the result field. |
| Saving and PGN | Import a valid PGN, save it locally and reopen the file. Edit its metadata, save from the middle of the game, and confirm the file contains the full line. Cancel a save and verify that the editor still warns about unsaved changes. Verify that the catalog remains unchanged. |
| Recoverable errors | Try an invalid import and enter an invalid date. Verify the message and check that the current draft remains available. |
| Engine and opening | Change position, flip the board, adjust the line count, start and pause an untimed search, and toggle the opening panel independently. |
| Captures and evaluation graph | Check captured pieces while replaying and editing a game. Run and stop full-game evaluation, navigate from the graph, and verify that changing the main line clears the scores. |
| Layout and preferences | Move, resize, hide, restore, and detach panels. Check navigation and engine settings in detached windows. Open a PGN or promotion dialog and check that other windows cannot change the position until the dialog closes. Reload to verify layout persistence and switch themes on wide and narrow screens. |

### After deployment

1. Confirm that the target API serves the expected route and game data.
2. Open a saved game directly from its URL. Confirm that the built site loads its fonts, pieces, opening files, and Stockfish worker from the deployment path.
3. On a narrow viewport, open filters and use autocomplete. Check that the selected option is readable and the menu fits in the viewport.
4. Switch themes and reload. Verify that the chosen theme and panel layout are restored. Open an unavailable game and check the retry and return controls.

## Version 1 limits

- The editor supports one main line of standard chess from the initial position. It cannot import variations, comments, annotations, or games with a custom starting position.
- The demo catalog is read-only. Personal games are managed as individual local PGN files. The system has no accounts, server-side personal collections, or per-user access controls.
- Search uses header fields. Opening recognition depends on move order and does not resolve transpositions. The reference tables contain opening names and lines, with no popularity or performance statistics.
- The engine analyzes the selected position and can produce a quick full-game evaluation graph. Search depth depends on the device and the chosen settings. The application does not store analysis results with the game.

## Roadmap

### Catalog research and preparation

Expand the catalog with saved searches, collections, and source filters. Add search by position and move sequence when the API can index these fields. Build an opponent preparation view that compares opening choices and results by color, period, and opponent.

### Opening research and training

Extend the opening panel into an explorer with a tree of continuations, links between transpositions, and results for each line. Let users compare games with a personal repertoire and save positions for training.

Training tools will use the same positions and annotations as game study. Users will be able to revisit moves that departed from a prepared line, compare candidate moves with explanations, and organize opening, tactical, and endgame material for review.

### Editing and analysis

Add custom starting positions, alternative lines, comments, and annotated game trees. Integrate server-side validation with the editor so a rejected record can be corrected at the relevant move. Extend engine tools with detailed full-game review, engine comparison, and endgame tablebase results. Store the engine settings alongside each analysis.

### Collaboration, events and other interfaces

Support shared collections and publishable studies once the API provides accounts and access control. Build event pages with rounds, pairings, and standings, then reuse those records for live boards and tournament coverage. The same HTTP contract will support additional clients.

A desktop client can offer denser game lists and more tools alongside the board. A mobile client can prioritize playback, analysis, and quick search. A command-line client can use catalog queries and PGN export in scripts. An interactive terminal client can render the board as text and support move entry and navigation.

### Research and publication

Link saved searches, annotations, and analyses to the source games and engine settings. A study export should include enough context for a reader to find the original games, recover the search criteria, and run the analysis with the same settings.

## Third-party assets

| Component | License and attribution |
| --- | --- |
| React, React DOM and Scheduler | MIT. See `public/licenses/react-MIT.txt`. |
| `chess.js` | BSD-2-Clause. See `public/licenses/chess.js.txt`. |
| Stockfish.js 19.0.1, Stockfish 19 Lite build | GPL-3.0. Release, corresponding source and license are listed in `public/engine/NOTICE.txt`. |
| Staunty chess pieces by sadsnake1 | CC BY-NC-SA 4.0. See `public/pieces/staunty/README.md`. |
| ChessStation Navigation and Lichess chess notation fonts | SIL OFL 1.1 and GPL-3.0, respectively. See `public/fonts/NOTICE.txt` for credits, source and license files. |
| Move and capture sounds | CC0 1.0. See `public/sounds/NOTICE.txt`. |
| Lichess opening dataset | CC0 1.0. See `public/openings/NOTICE.txt`. |
