### Fixed
- Migration runner already-achieved skip now strips leading SQL comments before shape matching, so comment-prefixed `ALTER TABLE ... ADD COLUMN` (#7530 stock_copilot_activity mode) converges on existing DBs instead of wedging startup gate with duplicate-column 503. #CISO-bhdm

