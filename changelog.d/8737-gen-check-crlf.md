### Fixed

- **Docker build no longer fails gen:check on a CRLF Windows checkout (Qunsultant/cfagent#8737):** all six gen:check generators now compare generated output through one EOL-normalizing compare, and .gitattributes keeps generated outputs LF at checkout. Content drift still fails closed; line endings alone do not.
