### Fixed
- Declared Doors import cycle (#8421): door-framework consumers (trading, options, reports) import `defineDoor`/`registerDoors` via the narrow `@supra/via/doors` entrypoint instead of the whole `@supra/via` barrel, whose route-dispatch graph could execute top-level door declarations against a partially initialized barrel (`defineDoor is not a function`). Behaviour unchanged.
