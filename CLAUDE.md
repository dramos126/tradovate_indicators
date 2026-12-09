# Trading indicators

Chart indicators, one directory per platform:

- `tradovate/`: Tradovate custom indicators (JavaScript). Read
  `tradovate/CLAUDE.md` before touching it.
- `tradingview/`: TradingView indicators (Pine Script). Read
  `tradingview/CLAUDE.md` before touching it.

Strategy scripts that plot potential entries may join later, under each
platform's directory.

## Rules for every platform

- One indicator per file, and every file stands alone. The owner pastes each
  file whole into the platform's editor, so there are no shared modules of our
  own.
- After any change, give the owner the full updated file to paste, never a
  changed block. Only they can see it on a real chart, so say what was and
  wasn't verified.
- The same indicator on two platforms keeps the same rules (what counts as a
  zone, a touch or a break), so the two read the same. Each file's header
  comment states them, and a rule change goes into both or says why not.

## Commits

The repo is public. Commit with the owner's GitHub no-reply address, never a
personal one: `git -c user.email=31302537+dramos126@users.noreply.github.com
commit ...` (the checkout's own git config may still hold a personal address,
and can't be changed from a chat). `main` is protected by a ruleset that the
owner bypasses; Outpost's push lands on `main` through that bypass.
