### Fixed
- Sign-in `session_unreadable` (#8463): standalone-mode session resolution now consumes the existing SecHub remote verdict instead of reading the local store (login creates the session in sechubdb), fail-closed named on transport failure; the unreadable redirect logs candidate count + reason class; login verifies read-back of the created session before redirecting `signed_in`.
