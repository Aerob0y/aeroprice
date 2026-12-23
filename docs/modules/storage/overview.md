# Storage: overview

**Takes in:** the app state and a password. **Gives out:** an `.aero` file; and the reverse.

The file is JSON with a readable header (format version, engine version, encryption settings) and the encrypted
state: every uploaded file's raw cells, column markings, hierarchies, settings, saved charts and the edit log. It
uses the browser's own Web Crypto: PBKDF2-SHA-256 (600,000 rounds) turns the password into a key, AES-256-GCM
encrypts and seals the content. A lost password cannot be recovered.

A file can also be saved without a password (STO-PLAIN-001), readable by anyone and by other tools: the same header
with the state in `state` and `encrypted: false`. It has no seal against changes, and the signing key is left out.

Opening a file brings it up to date: each format version has a step in `src/state/app.ts` (`upgradeState`), and
any setting a new model has but the file lacks is added with its default, shown to the user and logged as an edit.
When the saved state changes shape, bump `FORMAT_VERSION` in `src/storage/aero.ts` and add a step.

## Share files

`src/storage/share.ts` makes a file for one audience from the full model's results. Restriction comes from what the
file holds, not from hiding things in the UI: each audience has a fixed list of tables and columns, and nothing else
is written. Only the chosen versions go in.

- **Airline view:** prices and revenue per charge, published charges, average price, building blocks (revenue
  requirement by block), charge volumes, the asset roll by asset class (asset lines only when chosen) and opex by
  pool, plus the saved charts the file can draw.
- **Published view:** published charges, price per charge, and average price per passenger. No charts.
- **Reviewer view:** the model itself (inputs, settings, scenarios and chosen Key charts) for the chosen versions and
  their parents, with no edit log or signing key. It is recalculated on open and shown read-only on every story tab.

The file is signed with the airport's key (Web Crypto ECDSA P-256, SHA-256). It carries the public key and a key id
(SHA-256 of the public key); the airport gives the key id to its airlines by another route, and the receiver checks
it on open. A changed file, or one signed with another key, is refused.

The private key is made on the first share and kept in the model state, so the encrypted save file carries it
(STO-SIGNKEY-001); it sits outside the edit log so Undo never drops it. The Data menu makes and opens share files (UI-SHARE-001
to 003, `src/app/share.ts`, `src/app/components/ShareDialogs.tsx`).
