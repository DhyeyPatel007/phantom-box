# Contributing to PHANTOM-BOX

- Engine changes must keep the zero-hallucination rule: every claim cites
  observed wire bytes by probe number; undiscovered parameters stay
  `UNKNOWN`, never guessed.
- Run `npm run lint` and `npm run build` before opening a PR.
- New protocol targets need a verified run (10,000 held-out sessions)
  reported honestly, including NOT PROVEN results at low budgets.
