### Changed

- OODA stage execution settings now expose durability as an explicit per-stage axis. Research stages accept only `durable`; attempts to select `in-memory` are rejected because research resume/replay requires durable checkpoints. This is the first focused slice of the broader OODA configuration externalization work (#6333).
