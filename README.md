# ChessStation Web

ChessStation is a chess database and analysis system for studying games and positions, researching openings, and preparing for opponents and tournaments. The web client brings the catalog, board, PGN editor, and Stockfish analysis into one workspace. It uses ChessStation API to search and store games.

Version 1 supports the study and editing of individual games. Search the game catalog, replay a game from its initial position, analyze the position on the board, and edit the main line. The editor imports and exports PGN. The interface uses standard English chess terminology.

The ChessStation API repository is available at the following address:

[https://github.com/b0x009dev/chess-station-api](https://github.com/b0x009dev/chess-station-api)

## Demo

[ChessStation](http://201.34.159.85/chess-station/)

The demo includes player and event autocomplete, combined filters, date sorting, and a responsive board. Deep Patina is the default theme. The browser remembers the selected theme, Deep Patina or Walnut Dusk.

## Local setup

Use Node.js 24. Start ChessStation API with an initialized database before starting the client. The API repository includes 100 PGN files for populating the demo database.

~~~sh
npm ci
npm run dev
~~~

Open [http://127.0.0.1:5173/chess-station/](http://127.0.0.1:5173/chess-station/). Vite prints the actual address if it selects another port.

Vite forwards `/chess-station/api/v1` to `/api/v1` on `http://127.0.0.1:3001`. To use a different local API, copy `.env.example` to `.env` and set `API_PROXY_TARGET` to the API origin, including its port.

### Checking the connection

Open the catalog to confirm that the client can reach the API. After seeding an empty demo database, the header shows a total of 100 games. The list shows the range of records on the current page or the number of matches when filters are applied.

A newly initialized database can return an empty catalog. If the client reports a connection error, check that the API is listening on the expected port and can reach PostgreSQL. Verify the origin in `API_PROXY_TARGET` and restart Vite after changing the proxy target.

## Architecture

The catalog component owns the search, sort, and page state. The editor owns game history and the current position. It uses `chess.js` to determine legal moves and passes the selected position, permitted destinations, and square highlights to the board. The board handles pointer and keyboard input and calls the editor to select a square or request a move.

| Area | Source | Responsibility |
| --- | --- | --- |
| Application | `src/main.jsx`, `src/app.jsx`, `src/layout.jsx` | Hydrate the React app, handle navigation, share preferences, and coordinate imports. |
| Catalog | `src/catalog.jsx`, `src/controls.jsx` | Manage filter, pagination, and sort requests. Render results and suggestions. |
| Game editor | `src/editor.jsx`, `src/editor-workspace.jsx`, `src/board.jsx`, `src/pgn.js` | Track game history and metadata, validate moves, render positions, and handle PGN input and output. |
| Workspace layout | `src/dock-layout.js`, `src/dock-workspace.jsx`, `src/dock.css` | Arrange, resize, hide, and detach editor panels. Store the local layout and render detached panels in browser windows. |
| Engine | `src/engine.js`, `src/use-analysis.js`, `src/analysis.jsx` | Send UCI commands, manage search state and render scores, lines and board overlays. |
| Opening recognition | `src/openings.js` | Load the opening dataset, build a move-sequence index and match the current main line. |
| API client | `src/api.js` | Make API requests under the configured base path and convert stable error codes into English messages. |
| Theme | `src/themes.js`, `src/themes.css`, `src/theme-selector.jsx` | Define available themes, apply CSS variables and select the piece set. |

Vite bundles the client. A plugin adds the initial React layout to the HTML entry point, which React hydrates in the browser. A script applies the saved theme before the first render.

The API returns game data and structured error codes. The client supplies English labels, including accessible names for controls, and maps the error codes to messages.

### Routes

| URL fragment | View |
| --- | --- |
| Empty or `#/` | Game catalog |
| `#/new` | New game or imported draft |
| `#/game/{id}` | Saved game |

The client selects the view from the URL fragment after `#`. A saved game link opens the same HTML entry point as the catalog and loads the game identified by the fragment.

### Client and API boundaries

| Input or operation | Where it runs | Result |
| --- | --- | --- |
| Search, sort and page requests | PostgreSQL through the API | Metadata for the page and the exact number of matches |
| Open or save a game | HTTP API | The full game record, including PGN |
| Delete a game | HTTP API | `204 No Content` on success |
| Import and export a PGN file | Browser | A local draft or a downloaded file |
| Replay moves and check legality | Browser using `chess.js` | A position and legal destinations for the board |
| Evaluate the selected position | Stockfish in the browser | Search depth, evaluation and principal variations |

Opening a saved game requires an API request. Once the PGN is loaded, moving through the game history runs locally. The editor reports network failures when saving separately from local PGN validation errors.

## Catalog workflow

1. Find games by either player's name using the quick search. Use separate filters for White, Black, event, year range, and result. A game must match every applied filter.
2. Choose a suggestion by mouse, touch, or keyboard. The client requests suggestions after a 250 ms pause once the search text contains at least two characters. Selecting a suggestion fills the field. Submit the search to retrieve games. The menu can open above the field if it has more room there.
3. Sort by date added or game date, in ascending or descending order. The API sorts the results and returns up to 20 games per page. The header shows the size of the connected catalog. The results show the count for the active filters.
4. Open a result to fetch its PGN and show the initial position. When returning to the catalog, the client retains the search and page, restores the scroll position, and returns keyboard focus to the game if it is still listed.

The client cancels stale search and suggestion requests and applies each response only to the query that produced it. If a refresh fails, the client can keep the previous results visible and offer a retry.

### Quick search and filters

Player and event filters match literal substrings without regard to case. A fragment of a surname or event name is sufficient to search. Autocomplete looks for a prefix, which helps users choose the spelling used in the catalog before submitting the search.

The filter form keeps edits separate from the applied filters until submission. Users can remove an applied filter individually or use `Reset` to clear all filters and return to the first page in the current sort order. Year bounds are inclusive. The client reports a reversed range before sending a request.

## Game editor

### Position, history and result

The editor stores the complete main line and the current place in that line separately. Each move has a label in standard algebraic notation (SAN) and a resulting position in Forsyth-Edwards Notation (FEN). The user can also return to the initial position. The board, move validation, and engine analysis use the selected position. Saving and exporting always use the complete main line.

Playing a different move from an earlier position replaces the continuation after confirmation. The editor handles castling, en passant, and promotion. It sets the result on checkmate or stalemate, and the result field lets users record other outcomes, such as a resignation.

| Action | Control |
| --- | --- |
| Enter a move | Select the source and destination squares or drag a piece |
| Navigate the board by keyboard | Use the arrow keys to move focus and Space or Enter to select a square |
| Step through the game | Use the move controls, select a move in the list, or scroll over the board |
| Go to the initial or final position | Use `Start of game` or `End of game` |
| View the opposite side | Use `Flip board`. The board coordinates and analysis overlays follow the orientation. |

### PGN and game details

- Import one UTF-8 PGN file of up to 128 KiB, excluding an optional UTF-8 byte order mark. The client checks the headers and replays the main line before opening a draft. If import fails, the current game and edits remain available.
- The game details form shows the players, event, date, and result. Dates use `YYYY.MM.DD` with question marks for unknown components. The editor retains the draft after a validation error and highlights the field when the error identifies one. On the first successful save, the API assigns an ID and the client replaces the draft URL with the saved game's URL.
- The PGN dialog and export use the API's original PGN for an unchanged game. For an edited game, they use the current header fields and the entire main line, even when the board is showing an earlier position.
- If the editor cannot replay a stored game, users can still view or export its original PGN. The API retains the game record separately from the editor's replay model.

The editor asks for confirmation before leaving a game with unsaved edits. The client displays API errors in English based on the returned error code. If validation details identify the `Date` tag, the editor focuses the date field and displays its error.

### Game data and navigation

The heading shows the player names, event, round, and year when available.

Import opens a draft at `#/new`. Opening a saved game loads the ID in the route, and leaving that route cancels any in-flight request. If the game cannot be opened, the client offers to retry the request or return to the catalog.

## Position analysis and openings

### Stockfish

Stockfish 19 Lite runs in a Web Worker and receives commands through the Universal Chess Interface (UCI). Entering a move or stepping through the game updates the position to analyze. Analysis runs in the browser, alongside the board and move list.

The panel shows the evaluation from White's perspective, the search depth, and the principal variations. The evaluation bar represents the balance between White and Black. An arrow marks the first move of the main engine line. While a new search starts, the panel can retain the previous score and lines. The board shows arrows only for the current position.

`Analyze deeper` continues the search without the normal time limit. Selecting another position starts a new timed search. `Show threat` analyzes what the opponent could play if the side to move passed. The control is disabled in check and when the game position is already checkmate or stalemate. Engine controls operate independently of the board's move history.

The client ships a single-threaded WebAssembly build. Its performance depends on the device running the browser. The engine settings control the time limit for a normal search, the requested number of principal variations, and the size of the transposition table. Analysis settings are separate from the saved PGN.

### Engine lifecycle

The controller waits for Stockfish to complete UCI initialization. If the user changes position during a search, the controller sends `stop` and waits for `bestmove` before starting the latest request. It discards updates from superseded searches. This keeps the analysis aligned with the board when the user skips through several moves or replaces a continuation.

The engine receives moves in UCI notation. The client converts its lines to SAN for display and expresses scores from White's perspective. The evaluation bar reflects the position's main evaluation. Threat analysis can add a separate line and arrow. Turning analysis off terminates the worker. Opening recognition remains available.

### Opening recognition

The client builds an index from the bundled Lichess opening files. For the selected position, the panel shows the opening name associated with the longest matching sequence from the start of the game through the selected move. It updates when the user steps through the game or changes the main line. The `Opening` switch controls the panel independently of Stockfish.

The lookup identifies openings from the order in which the moves were played. Measuring opening popularity, recognizing transpositions, and comparing results by position will require a position index and data drawn from multiple games.

## Interface and accessibility

The default editor workspace puts game details to the left of the board, with analysis, opening recognition, and moves to its right. The coordinate labels sit outside the board and follow its orientation.

### Workspace layout

- Drag a panel by its header to an edge of another panel to dock it to the left, right, above, or below. Drag the divider between panels to resize them. The divider also supports the arrow keys.
- Use the `Layout` button in the site header to move panels with the position controls, show hidden panels, or restore the default layout. On narrow screens the panels stack in a single column.
- Use the window icon in a panel header to open the panel in a separate browser window. The window can be moved to another monitor. Close it or use its dock button to return the panel to the workspace.

The layout is a tree of horizontal and vertical splits. The browser stores the arrangement, divider ratios, and panel visibility in local storage. Detached windows belong to the current editor session and close when leaving the game.

On wide screens, the default layout sizes the board to the available height, keeps game details compact, and gives the remaining width to the analysis, opening, and move panels. Analysis reserves three lines for the principal variation (one when collapsed), and opening recognition reserves two lines. Turning off analysis or opening recognition collapses the corresponding panel to its header in the automatic layout. Moving a divider replaces automatic sizing with a saved user-selected size.

Detached panels are rendered through React portals into same-origin browser windows. All panels use the same editor state and Stockfish worker. Moves, position navigation, analysis settings, and theme changes are shared immediately between the main window and detached panels.

Deep Patina and Walnut Dusk use the same Staunty pieces and different colors for the interface, board, and analysis panel. Theme changes preserve filters, the current position, and unsaved edits. The header includes a sound toggle for moves and captures.

Tab moves focus to one square on the board. The arrow keys then move focus between squares. With focus outside the board and input controls, the left and right arrow keys step through the game. Autocomplete and select menus support keyboard navigation. The client uses the Popover API where available and falls back to native selects for selection controls on other browsers.

Theme choice is stored in the browser. CSS variables cover the board colors and interface surfaces, while the piece set is part of the theme definition. This makes additional themes possible without changing the catalog or move logic.

## Build and deployment

~~~sh
npm run lint
npm run build
~~~

Serve the contents of `dist/` at `/chess-station/`. The build uses this base path from `vite.config.js` for the entry point and asset URLs.

Nginx serves the deployed client from `/var/www/chess-station`. The client uses the same origin for requests to `/chess-station/api/v1`, which Nginx forwards to Express. The API host supplies the database settings.

Upload the assets before replacing `index.html` so the new page can load every file it references. Keep the previous HTML entry point and its assets for rollback.

## Verification

Use the local demo database for checks that create, edit, or delete games.

| Area | Check |
| --- | --- |
| Catalog | Use autocomplete with keyboard and touch. Combine filters, check the error for a reversed year range, sort by game date, and browse several pages. Open a game and check the restored list on return. |
| Board | Enter moves by clicking or dragging. Check castling, en passant, and promotion. Step through the history, replace a continuation, and verify the result field. |
| Saving and PGN | Import a valid PGN, save and reopen the game, edit its metadata, export from the middle of the game and confirm that the file contains the full line. Delete the test record. |
| Recoverable errors | Try an invalid import and enter an invalid date. Verify the message and check that the current draft remains available. |
| Engine and opening | Change position, flip the board, adjust the line count, pause deeper analysis, and toggle the opening panel independently. |
| Layout and preferences | Move, resize, hide, restore, and detach panels. Check navigation and engine settings in detached windows. Open a PGN or promotion dialog and check that other windows cannot change the position until the dialog closes. Reload to verify layout persistence and switch themes on wide and narrow screens. |

### After deployment

1. Confirm that the target API serves the expected route and game data.
2. Open a saved game directly from its URL. Confirm that the built site loads its fonts, pieces, opening files, and Stockfish worker from the deployment path.
3. On a narrow viewport, open filters and use autocomplete. Check that the selected option is readable and the menu fits in the viewport.
4. Switch themes and reload. Confirm that the chosen theme is restored. Open an unavailable game and confirm that the error message is in English.

## Version 1 limits

The editor supports a single main line of standard chess from the usual starting position. PGN imports exclude variations, comments, and annotations. Stockfish analyzes the selected position. Catalog search uses metadata, and opening classification uses the bundled opening sequences.

Catalog navigation, game editing, engine analysis, and opening recognition have separate state. The API owns persistent data, so additional clients can use the same catalog and views can evolve without changing how games are stored.

## Roadmap

### Catalog research and preparation

Expand the catalog with saved searches, collections, and source filters. Add search by position and move sequence when the API can index these fields. Build an opponent preparation view that compares opening choices and results by color, period, and opponent.

### Opening research and training

Extend the opening panel into an explorer with a tree of continuations, links between transpositions, and results for each line. Let users compare games with a personal repertoire and save positions for training.

Training tools will use the same positions and annotations as game study. Users will be able to revisit moves that departed from a prepared line, compare candidate moves with explanations, and organize opening, tactical, and endgame material for review.

### Editing and analysis

Add custom starting positions, alternative lines, comments, and annotated game trees. Integrate server-side validation with the editor so a rejected record can be corrected at the relevant move. Extend engine tools with full-game review, engine comparison, and endgame tablebase results. Store the engine settings alongside each analysis.

### Collaboration, events and other interfaces

Support shared collections and publishable studies once the API provides accounts and access control. Build event pages with rounds, pairings, and standings, then reuse those records for live boards and tournament coverage. Future interfaces can use the same HTTP contract.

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
