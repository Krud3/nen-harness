---
trigger: always_on
description: How to run a shell command that runs long or prints a lot, so its output doesn't wear the disk - output to a file, searches capped, background tasks ended.
---

# Long or chatty commands

While a command runs in the background, Antigravity keeps its output in a task log and writes the whole log again each second that brings new output ([issue 1641](https://github.com/google-antigravity/antigravity-cli/issues/1641)). The writes grow with the output's size times the run's length: megabytes for a test suite, and gigabytes of the disk's life for a server left running.

- **Send the output to a file.** A command that may run for more than a few seconds or print more than a screen, such as a test suite, a build, a server or a watcher, writes to a file outside the repo, and you read only what you need from it: `log=$(mktemp); scripts/check.sh > "$log" 2>&1; echo "exit $? - output in $log"; tail -c 4000 "$log"`. The command prints the file's path so that you can read an earlier part of it without running the command again.
- **Cap a search by line length and by bytes, not by line count.** One minified line can be megabytes, and `head -n` lets it through. Ask for file names with `-l`, or end the pipe with `| cut -c1-300 | head -c 65536`.
- **End what you start.** Kill a background task once you have what you need from it, and leave no server or watcher running when the work is done.
