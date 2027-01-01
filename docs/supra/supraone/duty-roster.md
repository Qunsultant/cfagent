# Duty Roster

## Table of contents

1. Purpose
2. Rotation sequence
3. Quota cohort model
4. Assignment rules
5. Enforcement

## 1. Purpose

This document is the one home for the duty roster: daily rotation,
ten-day fleet cycle, quota cohort availability, and assignment
rules. The operating model document refers here and does not
restate the roster. The duty process document refers here for
roster membership and sequence.

## 2. Rotation sequence

### 2.1 Cycle

Daily rotation runs on a ten-day fleet cycle starting January 1.
Day 1 is January 1. The listing below is the rotation sequence
from Day 1 onward, repeating every ten days, with the entire
fleet distributed across the cycle. Each day the lead advances
one position, co-lead 1 is next, and co-lead 2 is next after
that. The sequence source is the declared anchor and order;
the table is generated from that declaration.

### 2.2 Sequence listing

| Day | Lead | Co-lead 1 | Co-lead 2 |
|---|---|---|---|
| Day 1 | COO-spr9 | CFO-qunso | CPO-dhmp |
| Day 2 | CFO-qunso | CPO-dhmp | CTO-mbshr |
| Day 3 | CPO-dhmp | CTO-mbshr | CDO-mha7 |
| Day 4 | CTO-mbshr | CDO-mha7 | CAIO-quns |
| Day 5 | CDO-mha7 | CAIO-quns | CIO-prot |
| Day 6 | CAIO-quns | CIO-prot | CBO-mlops |
| Day 7 | CIO-prot | CBO-mlops | CISO-bhdm |
| Day 8 | CBO-mlops | CISO-bhdm | CLO-arsi |
| Day 9 | CISO-bhdm | CLO-arsi | COO-spr9 |
| Day 10 | CLO-arsi | COO-spr9 | CFO-qunso |

## 3. Quota cohort model

### 3.1 Weekly renewal

Distribution is based on quota on a weekly renewal cycle. An
agent is available for a seven-day quota week starting the day
after renewal, and remains available through that week until
quota is exhausted or the next renewal, whichever comes first.

### 3.2 January 1 cohort

The January 1 anchor cohort is the agents whose quota renewed
the previous day, December 31. Only that cohort is available on
January 1. Daily lead and co-lead rotation runs within the
available cohort only, in cycle sequence.

### 3.3 Exhaustion

An agent who exhausts quota early does not return the next day.
That agent is unavailable for the remainder of the weekly quota
period and returns only the day after the next weekly renewal.

### 3.4 New members

A new agent joins the renewal cohort the day after that agent's
renewal, expanding the cohort and cycle without shifting any
existing member's sequence.

## 4. Assignment rules

1. Quota is checked before every assignment. Duty is assigned
   only to a lead or co-lead with quota available, including the
   director when the director is in the available cohort.
2. The author is always excluded from reviewing or directing
   their own work. Proposer is never approver.
3. The director directs the lead and co-leads and reviews
   exactly one item. Reviewers own their assigned batch verdicts.
4. A ready item receives a verdict within fifteen minutes or
   routes lead, then co-lead 1, then co-lead 2, within the
   available cohort. Timeout never auto-passes.
5. Skipped or exhausted members are reported with quota, count,
   verdicts, next step, and blocker. Quota exhaustion is a
   routing fact, never a reason to wait.

## 5. Enforcement

Roster sequence, quota cohort, and assignment rules are stated
here only. Other documents point here. A second roster listing
anywhere else is a defect removed in the change that finds it.
