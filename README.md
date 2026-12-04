# Bloodkeep

A browser first-person shooter (Three.js). Everything is built into one double-clickable HTML file — no install, no server.

## Play / download

- **Play:** open [`bloodkeep-textured.html`](bloodkeep-textured.html), press the download button (↓ "Download raw file"), then double-click the downloaded file. It opens in your web browser (Chrome works best).
- **Whole project:** [`downloads/bloodkeep_project.zip`](downloads/bloodkeep_project.zip), or the green **Code** button → **Download ZIP**.

## Desktop app (Windows EXE)

The Electron wrapper lets one player's PC host the match. Their app starts the
small game server in the background, and friends join with the address shown in
the lobby.

```
npm install
npm run pack      # quick unpacked build in release/win-unpacked/Bloodkeep.exe
npm run package   # installer + portable EXE in release/
```

The packaged files are `release/Bloodkeep Setup 1.0.0.exe` (installer) and
`release/Bloodkeep 1.0.0.exe` (portable, no install).

- The first time the host runs the EXE, Windows may ask to allow it through the
  firewall. Allow it for private networks.
- Friends on the same Wi-Fi use the address shown on the host's lobby screen.
- Internet play still needs port forwarding on the host's router.

## Build from source

```
npm install
node build.mjs
```

Project notes for Claude Code are in [`CLAUDE.md`](CLAUDE.md).
