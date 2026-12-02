# Contributing

Thanks for helping. Bug reports, ideas and pull requests are all welcome.

## Getting set up

```bash
pnpm install
pnpm build
pnpm dev
```

`pnpm mock` starts a Videohub simulator on `127.0.0.1:9990`, so you can work
without a router. Please test against the simulator or a router that isn't in
use: macros change live routing.

## Before opening a pull request

- `pnpm test` passes. Add tests for protocol, macro or server changes.
- `pnpm --filter @videohub/desktop typecheck` passes.
- Keep changes focused, one topic per pull request, with a short description of
  what changed and why.
- Only add pictures, fonts or logos you have the rights to share.

## Reporting a bug

Include the app version (About card), how you run it (Windows, macOS, Docker
or browser), your Videohub model, and the steps to reproduce. The Diagnostics
item in the gear menu shows the protocol log, which often helps.

## License

By contributing, you agree that your contribution is released under the
project's [license](LICENSE).
