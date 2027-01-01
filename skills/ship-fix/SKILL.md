---
name: ship-fix
description: Fixes problems found by ship-check, one at a time, only the ones the user approves. Use when the user asks to fix numbered Ship Guard findings or says to fix the launch problems just reported.
argument-hint: "[finding numbers]"
---

# Ship fix

Findings to fix: $ARGUMENTS

Work from the ship-check report in this conversation. If there is none, run the `ship-check` skill first. If the user did not say which findings, ask. "Fix everything" covers all reported findings.

For each approved finding, in order of severity:

1. Re-read the code. Confirm the problem is still there.
2. Make the smallest change that fixes the cause. Match the project's style and leave unrelated code alone.
3. Look for the same mistake elsewhere. Report other places; fix them only if they are part of the approved finding.
4. Test it. For access problems, check both sides: the wrong person is refused **and** the right person still gets in. Add a test if the project has tests.
5. Say in one or two sentences what changed and how you checked it.

## Ask first

Get a clear yes before you:
- change a live database, security rule or hosting setting; write the migration or rule file and let the user review it
- rewrite git history or force-push
- delete data, or upgrade a package across a major version

## Exposed keys

Removing a key from the code is not enough. Tell the user to:
1. Create a new key in the provider's dashboard.
2. Put it in the hosting provider's environment settings and a local ignored `.env`.
3. Revoke the old key once the new one works.

The user does this themselves. Never ask them to paste a key into the chat. Until the old key is revoked, list the finding as **not fixed**.

Finish with three short lists: fixed and tested, changed but not tested, and waiting on the user.
