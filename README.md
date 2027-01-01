# Ship Guard

Finds common launch-day dangers in an app and explains them in plain words.

- `/ship-guard:ship-check [folder]`: read-only review with a ranked list of problems.
- `/ship-guard:ship-fix 1 3`: fixes the findings you choose, one at a time.
- **Commit warning:** when Claude runs `git commit`, a hook looks for keys and `.env` files and asks you before continuing.

Needs Node.js 18 or later and Git.

## Limits

- It is not a penetration test and cannot prove that an app is secure.
- The scanner recognizes common key formats, not every one. It reads current files, not git history.
- The commit warning covers commits Claude makes, not ones you type in your own terminal. It can miss unusual forms, such as a commit inside a script or `git commit <file>` with unstaged changes.
- To accept a false alarm, add `ship-guard:allow` in a comment on that line.

The scanner and hook run on your computer and send nothing over the network. Keys are masked in their output.

## Install

In Claude Code (2.1.275 or later):

```
/plugin install ship-guard --marketplace JERBIgaith/ship-guard
```

Then start a new session.

## Test

```
node --test
```

## License

[MIT](LICENSE)
