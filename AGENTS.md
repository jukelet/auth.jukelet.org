# auth.jukelet.org – instructions for coding agents

This repository serves one page of the Jukelet project: the page a music service sends a sign-in back to
(`README.md`). The rules of `jukelet/jukelet`'s `AGENTS.md` apply here: a feature branch and a pull request against
`main`, Conventional Commits with a sign-off, no tool attribution, made-up addresses and identifiers in tests, and an
independent review before the owner is asked to merge.

- ADR 0039 of `jukelet/jukelet` is the contract with the node: the address `/callback`, the form of `state` and the
  hosts the page returns a browser to. A change of any of them is made there first.
- The page keeps nothing and makes no request of its own; `tests/callback.spec.ts` checks that. Keep its policy and
  `public/_headers` in step.
- Only the owner publishes.
