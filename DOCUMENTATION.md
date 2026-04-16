# Chain Walker — Project documentation

This document describes the **blockchain-game** project as implemented in this repo: goals, architecture, files, data flows, and how to run or troubleshoot it.

---

## 1. What this project is

**Chain Walker** is a browser-based “explorer game” built on top of **real Bitcoin block data**. The map is an **isometric 2.5D grid** where each tile represents a **real block** at a given height. There is no server-side game database in the shipped HTML: block facts come from a **public API**, progress is stored **locally**, and **multiplayer presence** uses **Waku peer-to-peer messaging** (no gas).

Primary entry point for the full experience: **`cursor.html`**.

---

## 2. Files in the repo

| File | Role |
|------|------|
| **`cursor.html`** | Main game: lazy-loaded blocks, wallet or guest identity, loot, Waku P2P presence, MetaMask/ethers for optional signed login. |
| **`map.html`** | Separate **2D** full-screen map with lazy loading (historical overview); different UI from the isometric game. |
| **`index.html`** | Older / alternate **2.5D** build (if present); `cursor.html` is the maintained Chain Walker variant. |
| **`contracts/ChainWalkerPresence.sol`** | **Deprecated.** Was an optional on-chain presence contract; multiplayer was moved to **Waku** to avoid gas. Kept for reference only. |
| **`DOCUMENTATION.md`** | This file. |

---

## 3. External services (no API keys required)

### 3.1 Bitcoin data — mempool.space

- **Base URL:** `https://mempool.space/api`
- **Used for:** tip height, block-by-height lookup, full block JSON (transactions count, size, fees, pool, hash, timestamp, etc.).
- **Local dev / CORS:** When you open the game via **`node server.js`** (e.g. `http://localhost:3001/cursor.html`), the page loads block data through the same-origin path **`/api/mempool/*`**, which the server forwards to `https://mempool.space/api/*`. Opening `cursor.html` as **`file://`** still talks to mempool.space directly (and may hit browser CORS limits for that origin).
- **Limits:** Subject to mempool.space public rate limits; the client batches and lazy-loads to stay reasonable.

### 3.2 Waku — decentralized messaging (multiplayer)

- **Docs:** [https://docs.waku.org/](https://docs.waku.org/)
- **SDK (browser):** `@waku/sdk` loaded dynamically from **unpkg** (`bundle/index.js`, version pinned in `cursor.html`).
- **Content topic used:** `/chain-walker/1/presence/json`
- **Purpose:** Players broadcast **JSON** messages with their **identity string** and **grid coordinates** (`gx`, `gy`). Relays carry traffic; **no blockchain transaction** is required for presence.
- **Failure mode:** If Waku fails to start (network, browser, relay availability), the game continues in **solo** mode; a warning is logged in the console.

### 3.3 Ethereum libraries (wallet path only)

- **ethers v6** (UMD) from jsDelivr — used only to talk to an **injected EIP-1193 provider** (`window.ethereum`) for address + **off-chain** `signMessage`. No contract calls for presence anymore.

---

## 4. Map geometry and lazy loading

### 4.1 Grid ↔ chain height

- The world uses integer grid coordinates **`(gx, gy)`**.
- **`GRID_COLS`** (default `12`) defines how “rows” of the chain are laid out.
- **Chain position:** `chainPos = gx + gy * GRID_COLS`
- **Block height at a cell:** `height = tipHeight - chainPos` (with validity checks so heights stay in range).

So moving along **+gx** walks **newer → older** blocks along a row; **+gy** moves to the next “row” of older blocks.

### 4.2 Lazy fetch

- **`blockCache`:** `Map(height → block object)` — only heights that were requested are stored.
- **Viewport:** Screen corners are converted to approximate world bounds; cells in view are collected and **missing heights** are queued for fetch.
- **Placeholders:** Tiles without data yet draw a **loading slab** until the API returns.
- **Parallelism:** A small cap (e.g. 4) limits concurrent fetches.

### 4.3 Tip height

- On load, the client reads **`/blocks/tip/height`** and sets **`tipHeight`**, then centers the camera and seeds nearby blocks.

---

## 5. Identity: wallet vs guest

### 5.1 Wallet (recommended)

- Uses **`getInjectedProvider()`** to resolve `window.ethereum` (supports **multiple injected providers** — e.g. MetaMask when several wallets are present).
- User connects → optional **signMessage** with a fixed session string including **chainId** and **address**.
- **Loot seeding** uses `block.id + address` (and related helpers).
- **Save key:** `localStorage` key `cw_game_${address}`.

### 5.2 Guest (no wallet)

- If **no EIP-1193 provider** is injected (common when opening **`file://`** or without an extension), the user can click **“Play as guest”**.
- A stable id is stored: `localStorage` key **`cw_guest_vid`**, value like `guest:<uuid>`.
- Same game systems apply; loot uses that string as the “address” for deterministic rolls.
- **Waku** still sends this string as `a` in the JSON payload so others see a guest orb.

### 5.3 “MetaMask not found” / wallet not detected

Typical causes:

1. **No wallet extension** installed — install MetaMask, Rabby, Coinbase Wallet, Brave wallet, etc.
2. **`file://` URL** — many wallets **do not inject** `window.ethereum` on local files. **Fix:** serve the folder with a local HTTP server (e.g. `npx serve .` or VS Code Live Server) and open **`http://localhost:...`**, or deploy to **https**.
3. **Multiple wallets** — the code prefers **`isMetaMask`** among `ethereum.providers` when multiple are present.

The UI explains this and links to MetaMask’s download page; **guest mode** always remains available.

---

## 6. Gameplay systems

### 6.1 Camera and input

- **Drag:** pan (also drives which blocks get fetched).
- **Wheel:** zoom.
- **Hover:** tooltip with block metadata.
- **Click (after identity):** **Manhattan path** to the clicked tile (column-first, then row), with prefetch of block data for the path.

### 6.2 Visual mapping of block data

- **Tower color (hue):** driven primarily by **transaction count** (busier → warmer end of the scale).
- **Tower height (floors):** scales with **tx count** (log-based cap).
- **Footprint:** scales with **block byte size** (sqrt-style normalization).

### 6.3 Loot (deterministic)

- Uses a **seeded PRNG** (mulberry32 + string hash) from **`block` data + player identity string**.
- Item types include: **sats-style score**, **fee crystal**, **block seal**, **pool badge** (known pools), **halving relic**, **epoch shard** (2016-boundary heights), **hash rune** (character from hash).
- **Rarity** affects inventory slot border styling.

### 6.4 Persistence

- **Visited heights**, **inventory**, **position** (`pgx`, `pgy`), totals — stored under the wallet or guest key in **`localStorage`**.

### 6.5 Multiplayer (Waku)

- Outgoing payload shape (conceptually): `{ ver: 1, a: "<identity>", gx, gy, ts }`.
- Incoming messages update a **peer map**; entries **expire** after a timeout if no refresh.
- **Other players** render as **orbs** on the isometric map (not full avatars).

**Security note:** Presence messages are **not cryptographically verified** on-chain; the `a` field is a **claimed** identity. For stronger assurances you could add signed payloads later (still without gas if done off-chain).

---

## 7. Deprecated on-chain presence contract

- **`ChainWalkerPresence.sol`** implemented `updatePresence` on an EVM chain (would cost **gas**).
- That approach was **replaced by Waku** so players are not charged to move.
- The Solidity file remains **deprecated** and is **not required** to run `cursor.html`.

---

## 8. How to run locally

1. Clone or copy the project folder.
2. **Do not rely on `file://` if you want a wallet** — use HTTP.
3. **Fastify (included):** from the project folder run `npm install` then `npm start`. Open **http://localhost:3000/** (redirects to `cursor.html`) or **http://localhost:3000/cursor.html**. Set `PORT` / `HOST` env vars if needed.
4. **Alternative:** `npx --yes serve .` then open **`cursor.html`** on the printed URL.
5. Allow **network access** (mempool.space, unpkg/Waku, jsDelivr/ethers).

---

## 9. Troubleshooting quick reference

| Symptom | Likely cause | What to try |
|--------|----------------|-------------|
| Wallet never appears | `file://` or no extension | Use `http://localhost`, install a wallet, or use **Play as guest** |
| “No browser wallet detected” | Same as above | Same |
| Blocks stay gray | API blocked / offline / rate limit | Check network, wait, pan slightly to retrigger fetch |
| No other players | Waku not connected / alone on topic / firewall | Check console; verify internet; two browsers on same topic |
| Loot different than expected | Different identity string | Wallet vs guest, or cleared `localStorage` |

---

## 10. Design goals (summary)

- **Real chain data** as the world.
- **No paid transactions** for playing or for multiplayer presence (Waku).
- **Optional** wallet + signature for identity; **guest** path for zero-install.
- **Explainable** loot tied to block fields and a stable identity string.
- **Single-file** playable game in **`cursor.html`** with minimal build tooling.

---

*Last updated to match the `cursor.html` implementation: wallet detection, guest mode, Waku presence, lazy grid, and deprecated Solidity presence contract.*
