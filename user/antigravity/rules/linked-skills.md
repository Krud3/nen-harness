---
trigger: always_on
description: What to do when read_file refuses a skill's SKILL.md because the skill's folder is a link.
---

# Skills installed as links

Some skill installers (such as `npx skills add`) keep a skill in `~/.agents/skills/` and leave a symlink to it in `~/.gemini/config/skills/`. `read_file` refuses a path that goes through such a link, with `Permission denied for read_file(<real path>)`. The skill itself is fine: read the real path that refusal names, usually `.agents/skills/<skill>/SKILL.md` under the home folder, and follow the skill from there. Don't put a command or steps of your own in the skill's place because its first read failed.
