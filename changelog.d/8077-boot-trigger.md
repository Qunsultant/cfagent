### Fixed
- Docker entrypoint boot trigger (#8077): polls liveness read-only, then one token POST fires startup migration+seeding once at boot; gate no longer stays pending until manual /__scheduled. Ephemeral token when none configured; named failure, container stays up.
