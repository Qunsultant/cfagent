### Screener

- Redefine the stock screener job definition onto the generic registries (#5827): the `screener` spec's enrich and analyze nodes now run `enrich.apply` (with the `handOff: true` param) and `analyze.apply` (`inputMode: "handOff"`), the 6d market refusal moved onto the generic steps, and the goal stock leg calls the same generic steps — the bespoke `enrich.screener` / `analyze.screener` steps no longer ride the definition (retained for slice 7, #5828, to retire).
