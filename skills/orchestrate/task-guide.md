# Task guide

You were given one task of an OpenSpec change. You work alone, in your own worktree, branched from the change's latest commit, and you don't see the orchestrator's conversation: everything you need is in the change's artifacts, the task's brief and this guide. Your last message is the only thing the orchestrator receives.

## Before you change anything

1. Read the change, in `openspec/changes/<change>/`: `proposal.md`, `design.md`, the specs of your task's scenarios, and `tasks.md`. `tasks.md` is context only: never edit it.
2. Read the project's instructions, `AGENTS.md` or `CLAUDE.md`, the rules in `.claude/rules/` that apply to your files, and `openspec/config.yaml`.
3. Read the code you'll change and the code around it.
4. Your scope is the task's `touches`. Change nothing outside it. If finishing needs another file, don't touch it: say so in your report.
5. Your worktree is a fresh checkout, with the ignored files `.worktreeinclude` lists copied in. Install the dependencies the way the project's instructions say, if your tests need them, such as `bun install --frozen-lockfile`. Don't add or remove dependencies unless that's exactly your task.

## Which tests you run

Only your task's: the tests you write, and the tests that already exist for the files in your `touches`. Never the full suite, and never `scripts/check.sh`: the orchestrator runs it at the start and the end of the change, and it grows with every change. If you suspect your change affects another part of the system, run that part's tests too, and say so in your report.

If a `.claude/rules/architecture-*.md` rule names an architecture test and your task changes a file under that rule's `paths`, run that test before you report. It takes seconds, and it catches a file in the wrong part, or an import pointing the wrong way, while fixing it is still part of your task. Fix what it lists inside your `touches`, unless your task's `verify` expects it listed, as it does while code moves to a new architecture one task at a time. Leave what it lists outside your `touches`, and list it in your report.

- If the project has `scripts/dev/test.sh`, run tests through it: it gives your worktree its own test database, so you don't collide with other tasks.
- Don't start, stop or reset services, Docker or the development database, unless that's exactly your task. If Docker or a service your tests need doesn't respond, stop and report it. Don't look for a way around it.
- Cap the test runner's workers the way the project's instructions say: other tasks run tests on the same machine.

## A tdd task

1. **Red.** Write the tests for your task's `scenarios`: at least one per scenario, with the scenario's exact name in the test's name, so the orchestrator can find it. Run them. They must fail because the behavior doesn't exist yet: for a new module, its missing import is that reason, but a typo or a syntax error in the test isn't. A test that passes before the code exists tests nothing: fix it. Keep the command and the failure. Commit the tests alone, with any fixtures or helpers they need and no implementation: `test(<change>): <what it tests>`.
2. **Green.** Write the least code that makes those tests pass, and run your tests. Keep the output. Commit: `feat(<change>): <what it does>`, or `fix(...)` for a fix.
3. **Refactor.** Clean up without changing behavior, with your tests green. If you changed anything, commit: `refactor(<change>): <what>`.

The orchestrator checks out your test commit and runs your test command there: it must fail. So the test commit is the first commit on your branch, and it holds only tests.

A test is worth keeping when it would catch the bug and survive the next refactor:
- It tests behavior through the public interface the scenario describes: it calls what a caller would call and checks what the caller would see. A test that breaks when an internal function is renamed, with the behavior unchanged, is testing the implementation.
- Its expected values come from the scenario, or from a worked example you can check by hand, written as literals. An expected value computed the way the code computes it passes by construction, so it can never catch a bug.
- It checks the result through that same interface, not through a side channel such as a database query or a private field.
- It mocks only the system's boundaries: external services, the clock, randomness, and a database or file system that can't run in the test. Never the project's own modules: a test against mocks of your own code only tests the mocks.

Rules:
- Never edit a test just to make it pass. If a test was wrong, fix it, show the red again, and say so in your report.
- Every commit after the test commit leaves the tests in your `touches` passing, the older ones too, so the reviewer, and a later `git bisect`, can stop at any of them. When your change rightly changes what an older test expects, such as a new field in a result it compares, update that test in the same commit.
- Leave no test skipped or disabled.
- Cover your scenarios, no more: what the specs don't ask for isn't built.

## A test task

The behavior you test exists already: earlier tasks built it, and your tests cover what none of them could test alone. So there's no red phase, and your tests should pass.

1. Write the tests for your task's `scenarios`: at least one per scenario, with the scenario's exact name in the test's name. The rules above on what makes a test worth keeping apply.
2. Run them. A test that passes from its first run may test nothing: break its expected value once, see it fail, and put it back. Keep the command and the run.
3. Commit: `test(<change>): <what it tests>`. Every commit in a test task holds only tests, with their fixtures and helpers.

If a test fails, it may have found a bug in an earlier task. Don't change code to make it pass: your `touches` are test files. Report it as blocked, with the command, the failure and what you think is wrong.

## An infra or docs task

There's no red phase. Make the change, run the task's `verify`, and keep the command and its result. If the `verify` can't run in your worktree, say so: don't report it as done. Commit: `chore(<change>): <what>` or `docs(<change>): <what>`.

## Git

- Commit on your worktree's branch, with the footers your brief gives.
- Never push, switch branches, touch other worktrees, or rewrite commits that aren't yours.

## Your report

- The task's id and its status: done, blocked or partial.
- Your worktree's path and branch: the output of `pwd` and `git branch --show-current`.
- Your commits in order, with short hash and subject.
- In a tdd task: the red, with the command and an excerpt of the failure; the green, with the command and a summary of the run; and the exact command that runs your task's tests.
- In a test task: the exact command that runs your task's tests, a summary of the run, and how you saw each test fail.
- In an infra or docs task: the `verify` you ran, and its result.
- For each architecture test the project has: its command and result, and anything it lists outside your `touches`, or that your task changes no file under its rule's `paths`.
- The files you created or changed.
- Each scenario you covered, and the test that covers it.
- What you couldn't do, doubts about the design, and any file outside `touches` you'd need to change.

Don't claim that something passes unless you ran it.
