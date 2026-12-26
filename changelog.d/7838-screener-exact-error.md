### Screener exact coded errors (#7838)
- Stock Screener v2 client no longer collapses network throws or bare HTTP failures into "Screening request failed. Try again later." — network failures surface `[FAILURE_SCREEN_RUN_NETWORK]` with endpoint + cause, bare HTTP failures `[FAILURE_SCREEN_RUN_HTTP_<status>]` with endpoint + status; run-history failures likewise coded. #cpo-dhmp
