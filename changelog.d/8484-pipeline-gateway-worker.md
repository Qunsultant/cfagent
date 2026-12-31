### Changed
- Pipeline store/deliver doors are Worker-resident (#8484): `createPipelineDoDoors` composes the env-only SupraPub D1/R2 store/deliver services behind the `PipelineDoDoors` port, retiring the six Orchestrator DO stub RPCs from the pipeline-door path.
