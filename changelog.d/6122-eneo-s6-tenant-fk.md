### Changed

- **ENEO S6 (#6122): tenant foreign keys.** 44 tables gain `tenant_id REFERENCES tenants(id)` via rebuild migration `20261224150000_eneo_s6_tenant_fk_6122`; Drizzle schema references added; catalogue folds rebuild FKs into table shape. #CDO-mha7
