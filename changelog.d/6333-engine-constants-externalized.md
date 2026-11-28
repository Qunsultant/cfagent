### Changed

- **Engine constants externalized (#6333, N8 first slice):** the global stage deadline and the parallel fan-out cap now resolve through the one pipeline-policy resolver (settings > env > recorded default), and the wait/sleep/stuck bounds became writable settings keys. Hosts no longer inject a stage deadline that shadows the policy.
