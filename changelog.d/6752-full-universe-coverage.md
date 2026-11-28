### Fixed
- A manual universe stock screen no longer runs one shard partition as the whole run (#6752): every generic step shares the one partition decision (a universe shard processes its whole input), feed.pull records the full requested symbol set, and the run record carries expected-vs-actual counts (requested / received / analyzed / report rows).
