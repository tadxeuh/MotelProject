# SheetProjMotel · Product Decision Log

This file distinguishes approved baseline decisions from PM recommendations. Recommendations are not approved until Product Owner confirms them.

## Approved baseline
| ID | Decision | Source |
|---|---|---|
| PD-01 | One property; no multi-property SaaS in current scope | PRD |
| PD-02 | 50 regular rooms, eight route segments, one waiting position outside route | database.md / Q2 |
| PD-03 | React/Vite/TypeScript + Supabase; mobile-first | PRD Q1 |
| PD-04 | Issued invoice snapshots and historical rates are preserved | database.md / architecture.md |
| PD-05 | Owner chooses payment allocations; no automatic priority | database.md |
| PD-06 | Provisional water uses up to three eligible full-month actual periods; 8.67 rounds to 9; manual input requires reason without history | database.md / T28 |
| PD-07 | Persistent offline sync is not assumed in MVP | PRD / ui-ux |
| PD-08 | Manual private invoice sharing precedes automatic Zalo | PRD |
| PD-09 | Basic meter replacement must satisfy T33; broader METER-04/05 remains listed post-MVP pending scope confirmation | log / flows / database |

## PM recommendations awaiting PO approval
| ID | Recommendation | Rationale |
|---|---|---|
| REC-01 | Initial production scope: MT-01–06 plus MT-09 cutover gates | Complete owner-operated lifecycle and safe data transition |
| REC-02 | MT-07 may follow go-live if tenant self-service is not needed day one | Avoid blocking core operations |
| REC-03 | MT-08 may follow while manual messaging/payment verification is safe | Avoid unapproved cost/complexity |
| REC-04 | Prepare MT-09 dry-run early; cutover only after core/recovery gates | Detect data issues without premature source switch |
| REC-05 | Add MT-04 as a dependency for MT-06; coordinate MT-05/06 after shared contracts stabilize | Checkout needs reliable meter history |

## Open decisions
| ID | Question | Owner |
|---|---|---|
| Q-OPS-01 | Production hosting/domain and acceptable recurring cost | PO |
| Q-OPS-02 | Are tenant accounts/self-service required on day one? | PO |
| Q-OPS-03 | Backup frequency, retention and recovery target | PO |
| Q-OPS-04 | Cutover window and Sheet fallback process | PO |
| Q-OPS-05 | Confirm basic T33 only or broader meter management | PO |

Record each decision with date, owner, rationale, affected documents, migration impact and tests. Update source documents rather than maintaining conflicting copies.
