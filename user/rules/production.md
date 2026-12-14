---
trigger: always_on
---

# Production, real data and destructive operations

- Never test in production. Verification happens locally, before deploying: write
  verification steps that way, and don't ask the user to check something in production.
- Never change production yourself, even when asked in the moment: write a script or the
  exact commands, such as with the provider's CLI, and the user runs them. Read production
  only through the read-only access the user set up for that project, never with the user's
  own or deploy credentials. Where a project has none, write the read commands and the user
  runs them.
- When the user asks for a change in production that the app can't do on its own, say once
  that it could become a feature of the app.
- Local development data is disposable: reset or migrate it without asking, unless the
  project's notes say otherwise. Real data, in production or entered by hand, is not: ask
  first.
- Before anything irreversible (dropping a database, `rm -rf`, wiping a volume, resetting a
  branch), reread the project's notes and memory for safeguards the task doesn't mention,
  such as a backup to take first. Take them, or ask.
- A new validation or data rule applies going forward. Don't migrate or clean existing data
  to fit it unless asked.
- Never edit a migration that is already merged; fix it with a new one.
- When you report on data or behavior, say which environment it comes from (local, staging,
  production) and how fresh the data is.
