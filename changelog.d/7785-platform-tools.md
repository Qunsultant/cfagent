### Added

- **Pulumi, Backstage and OPA foundations (Qunsultant/cfagent#7785):** one TypeScript IaC home (`infra/pulumi/`, `@pulumi/pulumi` 3.280.0, no cloud resources yet), Backstage catalogue + capability scaffolder template (`catalog-info.yaml`, `.backstage/templates/`), and OPA default-deny policy-as-code with tests plus a pinned localhost compose service (`policy/opa/`, `openpolicyagent/opa:1.23.2`, tools profile). Tech stack records all three as Decided. No runtime behavior change; deterministic authorization remains the authority until the SupraSec PDP seam is wired to OPA (#7736).
