import * as pulumi from "@pulumi/pulumi";

// Foundation program: declares no cloud resources yet. It establishes the
// one TypeScript IaC home so infrastructure (registries, networking,
// secrets, clusters) is provisioned from here as stacks are adopted,
// instead of a second configuration language. Configuration is external:
// stack config values, never hardcoded environment values.
const config = new pulumi.Config();
export const environment = config.get("environment") ?? "dev";
export const stack = pulumi.getStack();
export const project = pulumi.getProject();
