### Fixed
- Docker images install optional dependencies explicitly (`npm ci --include=optional`, runtime `--omit=dev --include=optional`) and fail the image build if the platform `@cloudflare/workerd-linux-*` binary is absent, instead of crash-looping at container runtime (#8679).
