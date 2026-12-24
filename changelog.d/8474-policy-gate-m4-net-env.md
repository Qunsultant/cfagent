### Fixed
- Policy Gate (m4) counts direct env reads net across renames, matching (m1)/(m2), so a pure capability-home move does not fail as new env access (#8474).
