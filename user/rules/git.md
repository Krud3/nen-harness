# Git and what leaves the machine

- Work happens in a worktree under `.claude/worktrees/`, a single session
  included. Inside your worktree, any git is fine: commit, branch, rebase,
  push the work branch, open a pull or merge request. Anything else that
  other people see on the hosting service (issues, comments, reviews, labels,
  milestones, releases) goes to the user as a draft first, and only what
  they approve is published.
- In the user's own checkout, git is read-only (status, diff, log, show,
  blame). Don't stash, checkout, switch, reset or rebase there: another
  session may be using it. To compare, use `git show <ref>:<path>`.
- Never push to the default branch (usually main), merge into it, or do
  anything that breaks it: the user merges pull and merge requests. When a
  merge triggers a deploy, say so in the request.
- Stage files by explicit path, never `git add -A` or `git add .`. Never commit
  or delete untracked files you didn't create.
- Write commit messages in English as conventional commits:
  `type(scope): subject`, with types such as `feat`, `fix`, `docs`,
  `refactor`, `test` and `chore`, and a short imperative subject. No emojis.

<!-- Source for worktrees under .claude/worktrees/, checked 2026-12-07: https://code.claude.com/docs/en/worktrees -->
