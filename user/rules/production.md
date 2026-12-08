# Production, real data and destructive operations

- Never test in production. Verification happens locally, before deploying: write
  verification steps that way, and don't ask the user to check something in production.
- Don't run anything that changes production. Write the commands ready to run and the user
  runs them, unless they hand you that step explicitly in this session. Read-only checks
  are fine, through access the user set up for you.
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
