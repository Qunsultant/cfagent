### Fixed
- Superseded proof bundle (#8112) now emits a kind=obsolete absorption entry for every old functional file carrying a structured Obsolete-Evidence claim with no other absorption entry (#8416), so structured evidence is carried in the bundle itself; the verifier still enforces equivalence and approver != proposer on sensitive paths.
