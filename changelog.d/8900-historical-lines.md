### Fixed

- Superseded-PR closure (#8900, under Qunsultant/cfagent#8112) now proves historical-lines absorption in `bundle_mechanical`: every substantive old added line present at the same path in current main or its ancestor history, with current main evolved to a different blob, is `main-absorbed`. Never-on-main delta, deletion-only delta, absent current main, unknown history, and sensitive absent-import outcomes still fail closed under zero approval (#8818). #8070 remainder after #8882 was 190 discard exceptions. Scripts-only; `pr-closed.yml` unchanged.
