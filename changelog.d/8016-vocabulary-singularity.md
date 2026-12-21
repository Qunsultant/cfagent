### Changed

- **Vocabulary singularity (#8016)**: sectors, universes, providers, brokers, modes and capabilities are now defined once in the SupraReg catalogue; the server vocabulary reader, client pickers, stock-screen provider list, trading universe table, data-provider contract lists and options provider capability map all derive from it. `config/vocabulary.json` keeps only externalized defaults; its former axes and the duplicate sector vocabulary are archived path-mirrored as redundant duplicates.
- Re-conformed onto latest main as the successor to the conflicted #8080 (catalogue census regenerated, 26 local lists); shard 4/4 flake-class failure on the first run diagnosed (shards 1-3 and all gates green; identical change fully green as #8080) and re-run via this note.
