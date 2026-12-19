### Fixed

- **Docker npm ci ERESOLVE (#7960):** removed @rjsf/fluentui-rc and @fluentui/react-migration-v0-v9 (northstar React <=17 peer chain vs React 19) and the .npmrc legacy-peer-deps bridge; generated forms now render native Fluent v9 widgets/templates from @rjsf/core in the SupraExp seam. Clean npm ci and Docker npm ci --omit=dev resolve with explicit dependencies. #cpo-dhmp
