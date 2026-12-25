### Fixed

- Profile loads again (#8456): accountProfile response schema is now SupraSec-owned and derived from the agentUserProfiles Drizzle table via drizzle-zod, so response projection no longer strips userLogin and the full profile view.
