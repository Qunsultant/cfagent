/**
 * Node-side stub for the `cloudflare:workers` module.
 *
 * `src/server.ts` exports Durable Object classes, so importing the Worker in a
 * unit test resolves `cloudflare:workers` — a scheme Node's ESM loader rejects.
 * Vitest aliases that specifier here. Tests never instantiate a DO or a workflow; they only
 * need the module to resolve and the base classes to exist.
 */
export class DurableObject<TEnv = unknown> {
  protected ctx: any;
  protected env: TEnv;

  constructor(ctx: any, env: TEnv) {
    this.ctx = ctx;
    this.env = env;
  }
}

/**
 * Plain platform workflow host base (SupraFlo decoupling): the six
 * workflow classes extend it through PortThinkWorkflow. Shape only —
 * workflow tests exercise the flow functions with fake steps; nothing
 * instantiates a workflow under Node.
 */
export class WorkflowEntrypoint<Env = unknown, Params = unknown> {
  protected ctx: unknown;
  protected env: Env;
  constructor(ctx: unknown, env: Env) {
    this.ctx = ctx;
    this.env = env;
  }
  async run(_event: { payload: Params }, _step: unknown): Promise<unknown> {
    throw new Error("WorkflowEntrypoint stub: run() is not implemented under tests");
  }
}
