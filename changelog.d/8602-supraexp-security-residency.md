### Changed

- Residency slice 8 first sub-slice (#8602): ApiKeysPanel, ServiceTokensPanel, apiKeysApi and serviceTokensApi move from src/client to src/supra/supraexp/hubs/exphub/security, consumed through the @supra/exp barrel and consuming SupraSec doors over the typed HTTP client only. No behaviour change.
