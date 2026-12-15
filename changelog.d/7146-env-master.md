### Changed

- **Master environment inventory is `.env.master.example` (Qunsultant/cfagent#7146):** the single environment-agnostic inventory (surface sections: application, CI/CD, GitHub, Cloudflare, Docker, bindings; placeholders only; config values as pointers) moves from `.dev.vars.example`, which is now a short pointer to it. The container entrypoint template path (`defaults.containerDev.devVarsTemplatePath`) and `.dockerignore` follow the master file.
