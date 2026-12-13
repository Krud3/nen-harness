---
trigger: always_on
---

# Secrets

- Never put keys, tokens or passwords in commits, memory, logs or anything that leaves the
  machine, and don't show them in chat unless the user asks: refer to them by file and
  variable name. `.env*` files stay git-ignored, except a committed example such as
  `.env.example`, which lists the variables with no values.
- Use a credential you find (in a `.env`, a config file, memory) only for what the user
  asked it for.
