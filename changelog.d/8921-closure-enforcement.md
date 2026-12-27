### Fixed

- **Mechanical closure enforcement (Qunsultant/cfagent#8921):** one modular verdict core in `scripts/ci/pr_closure/` parameterized mode=door|watchdog|sweep, policy externalized in `config/ci/pr-closure.json` `enforcement.*`, hourly sweep cadence in `config/watchdogs.json`, standalone `closed_pr_sweep.py` retired into the package; an unproven manual PR closure auto-reopens with the blocked label and one idempotent marker comment, no label bypass, proof bound to head/main SHA.
