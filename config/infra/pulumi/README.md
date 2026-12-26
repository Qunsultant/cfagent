# Pulumi — SupraHub infrastructure as code

One IaC home, in TypeScript (the platform language). Foundation only:
no cloud resources are declared and Wrangler remains the deploy path.
Adopt per-resource (registry, networking, secrets, cluster) in its own
issue/PR with `pulumi preview` evidence; state backend and credentials
are operator decisions, never committed. Run: `npm install && pulumi preview`
with the Pulumi CLI 3.280.0.
