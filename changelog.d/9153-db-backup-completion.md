### Optimized

- DB backup completion (#9153): scheduled `--backup` entrypoint with verify-restore, external copy (`DB_BACKUP_EXTERNAL_DIR`), retention rotation (externalized config, newest kept), `backup-status.json` + `--status`, and standalone `--verify-restore` in the one db-evolution mechanism, wired into the Docker entrypoint consumer (DB_BACKUP_OK on boot and on the externalized cadence interval), fail-closed externalized retention/cadence config, handDoor census category removed with baseline regenerated in-diff.
