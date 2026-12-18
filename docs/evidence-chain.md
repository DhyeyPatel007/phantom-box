# Evidence chain

Every probe, falsification and the freeze commit are appended to a
SHA-256 hash-chained log (`src/engine/hashChain.ts`). The replica is
frozen under SHA-256 commitment before evaluation, and the test seed is
derived as `SHA256(replica || target || timestamp)`, so the 10,000
held-out sessions cannot be tuned against in advance.

A verdict is only VERIFIED when replica agreement is measured on those
post-commit sessions; running out of probe budget reports NOT PROVEN
with the undiscovered parameters left as UNKNOWN.
