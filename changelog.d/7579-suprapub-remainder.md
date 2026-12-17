### SupraPub agent/service-resident remainder consolidation (#7579 slice 5)

Moved the remaining delivery/publishing implementation into the
SupraPub home: research publish/dispatch, deliver jobs and
pipeline jobs, screening/followup/workflow delivery, screener
publishers, channel recipient verification, tenant channel gate,
delivery identity and claims door, order-execution notifications,
saga outcome notices, and the social approval/ledger/brief/goal/
pipeline remainder now live in
`src/supra/suprapub/{core,ports,adapters,doors}/` behind
`@supra/pub` and the `@supra/pub/{delivery,jobs,research,screen,report,brief}` composition entries;
document publish/index legs moved to SupraDoc
(`src/supra/supradoc/adapters/`, `@supra/doc`). Old homes are
archived path-mirrored under `archive/` with zero old-path imports
pinned by test. No behaviour change; deploy held, no live proof
claimed. Config/UX convergence remains slice 6.
