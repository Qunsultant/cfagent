### SupraPod platform workers: tekhub worker behind one suprahub entry (#7631)

tekhub platform worker (own entry, health, SupraPub door) as an
internal Docker service with no subdomain; suprahub composition
routes by path over the HTTP contract resolved from
`config/platform-workers.json`. One public entry per owner ruling
2026-12-12; suprahub.md subdomain shape corrected.
