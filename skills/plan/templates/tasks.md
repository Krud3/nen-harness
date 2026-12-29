# Tasks

## 1. <Group name>

- [ ] 1.1 <Task description>
  - type: tdd
  - model: sonnet
  - effort: medium
  - touches: <file or glob>, <test file or glob>
  - after: —
  - scenarios: <Scenario name>

## 2. Final verification

- [ ] 2.1 Full project check
  - type: integration
  - touches: —
  - after: 1.1
  - verify: scripts/check.sh passes
