# Deployment architecture

Deployment architecture: how the system is placed and run — units,
placement, scaling, release mechanics — inside infrastructure
architecture, vendor-neutral; vendor specifics in `technical/`.

## What belongs here

- Deployment units and topology of running components, environment
  structure, scaling and availability arrangement, release/rollback
  mechanics at architecture level.

## What does not belong here

- Vendor/product specifics — `docs/architecture/technical/`.
- Delivery process rules — gitops. CI/CD structure — `domains/cicd/`.

## Value

Value: operators and builders place and run the system the same way
everywhere. Consumer: platform/operations lanes. Failure without it:
each environment is invented separately and release behavior diverges.
