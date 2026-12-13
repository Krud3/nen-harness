---
trigger: always_on
---

# Code and design

- Extend what already exists instead of copying something similar: one form for create and
  edit, variants as configuration. Copies drift apart. Things that only look alike can stay
  separate.
- Write no code comments by default: names and types say what the code does. Two
  exceptions: doc comments on exported APIs where the project uses them (TSDoc, JSDoc,
  docstrings), which editors and doc tools read, and a why the code can't show, such as a
  workaround for a specific bug or a hidden constraint. Never comment on the change itself
  (what was there before, why you changed it): that goes in the commit or the PR. When you
  change code, update or delete any comment it makes false.
- Don't silence a linter or the typechecker inline (`eslint-disable`, `@ts-ignore`,
  `# noqa`) to make a check pass. Fix the cause; if the rule is wrong for that line, ask.
- Sample data the user shares (a spreadsheet, an export, a few records) is a test case, not
  the spec: don't let it shape the data model or cut scope. Before calling values
  duplicates or errors, check the domain's official source.
