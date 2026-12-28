### Fixed

- Referrals load after baseline seeding (#8954): legacy seed transforms handle baseline-renamed new-shape legacy tables instead of querying old-shape `key` columns, so startup seeding reaches `referralRules` and Profile Referrals renders; `referralCodeRules` gateway operation schemas match handler bodies and referral route failures log their cause. #CAIO-quns
