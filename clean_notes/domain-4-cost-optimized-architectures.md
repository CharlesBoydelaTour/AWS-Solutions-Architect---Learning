# Domain 4 — Design Cost-Optimized Architectures (20%)

> Covers cost-optimized storage (4.1), compute (4.2), database (4.3), and network (4.4).
> Sources: [`../notes/10-cost-management.md`](../notes/10-cost-management.md), [`../notes/04-compute.md`](../notes/04-compute.md) (pricing), [`../notes/05-storage-and-databases.md`](../notes/05-storage-and-databases.md) (classes), [`../notes/03-vpc-networking.md`](../notes/03-vpc-networking.md) (network cost), [`../notes/09-hybrid-and-migration.md`](../notes/09-hybrid-and-migration.md) (Outposts).

---

## 🧭 Recurring theme — cost management tools appear in EVERY task
> 💡 **Heuristic (from mock test):** I reach for the *premium* option (Provisioned IOPS, CloudFront, ElastiCache) when the *cost-effective purpose-built* option wins (gp3, Snowball, DAX). For cost questions, ask: **"what's the MINIMUM service/option that meets the requirement?"**

### The cost toolset
| Tool | Purpose | Exam keyword |
|---|---|---|
| **Cost Explorer** | **Visualize/analyze** historical cost & usage; RI/Savings Plan + rightsizing recommendations | "analyze past spend / recommendations" (first load ≤24h) |
| **AWS Budgets** | **Plan & alert** on cost/usage thresholds; RI/SP utilization & coverage budgets | "alert when spend crosses threshold / guard the future" (≤3×/day) |
| **Cost allocation tags** | Break down bill by team/project/env (AWS-generated + user-defined; **must activate**) | "break down cost by team/project" (~1 day to appear) |
| **Cost & Usage Report (CUR)** | **Most granular** line-item data → S3 (Athena/QuickSight) | "most detailed billing data" |
| **Consolidated Billing (Organizations)** | One bill across accounts + **volume discounts** + RI/SP sharing | "one bill for many accounts" |
| **Trusted Advisor** | Cost/security/fault-tolerance/perf/limits checks (idle resources) | "find idle/wasted resources" |
| **Compute Optimizer** | ML rightsizing for EC2/EBS/Lambda | "rightsize compute" |

> **Cost Explorer = analyze the past; Budgets = guard the future.**

---

# Task 4.1 — Cost-optimized storage

## S3 cost levers
- **Storage classes by access frequency:** Standard → Standard-IA → One Zone-IA → Glacier Instant → Glacier Flexible → **Glacier Deep Archive** (cheapest).
- **Intelligent-Tiering** for unknown/changing patterns (small monitoring fee, auto-moves).
- **Lifecycle policies** auto-transition by age (e.g., Standard → IA 30d → Glacier 90d → Deep Archive 1yr → expire 7yr).
- **One Zone-IA** for re-creatable infrequent data (single AZ, cheaper).
- ⚠️ Standard-IA / Glacier have **retrieval fees** — costly if read often.

## EBS cost
- **gp3** baseline **3,000 IOPS free** (independent of size) → cheapest for ≤3,000 IOPS. gp2 ties IOPS to size. Provisioned IOPS (io1/io2) only when truly needed.
- HDD (**st1/sc1**) cheaper for throughput/cold workloads.

## Data transfer to/from storage
- **Snowball Edge** for TB-PB bulk transfer — **cheaper than internet egress** at scale (e.g., 60 TB monthly → Snowball beats CloudFront egress ~2x).
- **DataSync** for ongoing online sync; **Storage Gateway** for hybrid access.

> 🕳️ Gap: **S3 Requester Pays** not covered.

---

# Task 4.2 — Cost-optimized compute

## ⭐ Purchasing options (cost levers)
| Option | Commitment | Savings | Best for |
|---|---|---|---|
| **On-Demand** | None | Baseline (most expensive) | Spiky/unpredictable, short-term |
| **Savings Plans** | 1/3 yr | up to ~72% | Steady, flexible (EC2/Fargate/Lambda) |
| **Reserved Instances (RI)** | 1/3 yr | up to ~72% | Steady, specific instance commitment |
| **Spot** | None (interruptible) | **up to 90%** | Fault-tolerant, stateless (batch, CI, big data) |
| **Dedicated Hosts** | — | — | Licensing/compliance physical isolation |
- **Compute Savings Plan** — most flexible (EC2 + Fargate + Lambda, any family/Region). **EC2 Instance Savings Plan** — cheaper but locked to instance family in a Region.
- **Spot** interruption: price exceeded or capacity unavailable (**2-min warning**). Use **Spot Fleet** + diversify. Mix On-Demand baseline + Spot burst in an ASG.

## Right-sizing & utilization
- Match instance **family/size** to workload; **Compute Optimizer** for ML rightsizing.
- **Containers/serverless** improve utilization; **Fargate** = pay per resource used; **Lambda** scales to zero (pay per ms).
- ⚠️ Fargate isn't always cheapest — for high constant utilization, **EC2 + Savings Plan** often wins.

## Scaling for cost
- **Auto Scaling** (scale in to remove idle capacity); availability tiering (prod vs non-prod).
- 🕳️ Gap: **EC2 hibernation** not covered.

## Hybrid compute
- **Outposts** — AWS infra on-prem for **data residency** / **low-latency local processing** (same APIs). Rack (96U) or servers (1U Graviton / 2U Intel). Managed by AWS; no host OS access.

---

# Task 4.3 — Cost-optimized database

## Cost levers
- **Aurora Serverless v2** — auto-scales via **ACUs** (min/max); pay per consumption (up to ~90% savings for variable/infrequent workloads). Provisioned for steady production.
- **DynamoDB capacity modes** — **on-demand** (spiky, pay per request) vs **provisioned** (predictable, cheaper at scale). Auto-scaling available.
- **Read Replicas** to offload reads (avoid oversizing primary). **Right-size RDS instance class + storage type**.
- **Backup/retention policies** — tune snapshot frequency + lifecycle to control cost.
- **Caching** (ElastiCache/DAX) reduces DB load → smaller/cheaper DB tier.
- **Purpose-built/cost-effective types** — DynamoDB vs RDS, time-series (Timestream), columnar (Redshift).

## Migration cost
- **DMS + SCT** — heterogeneous migration to a cheaper/cloud-native engine (e.g., Oracle → Aurora). **DMS CDC** keeps source live during cutover.

---

# Task 4.4 — Cost-optimized network

## ⭐ Data transfer cost model (the hidden trap)
| Path | Cost |
|---|---|
| **Inbound to AWS** | Usually **free** |
| **Same AZ, private IP** | **Free** |
| **Cross-AZ** (within Region) | **Charged** both ways |
| **Cross-Region** | **Charged** |
| **Outbound to internet (egress)** | **Charged** (most expensive, tiered) |
| **Via CloudFront** | Cheaper egress (+ cached) |
| **Via Gateway Endpoint (S3/DynamoDB)** | **Free** — avoids NAT charges |
| **Via NAT Gateway** | Hourly + **per-GB processing** |

## Cost-optimization patterns
- **Gateway VPC Endpoints (S3/DynamoDB) are free** → avoid NAT data-processing cost (interface/PrivateLink endpoints cost hourly + per-GB).
- **NAT Gateway: single shared (cheaper) vs one-per-AZ (HA)** — classic cost-vs-resilience trade-off.
- Keep chatty components in the **same AZ** to avoid cross-AZ charges (trade-off vs HA).
- **CloudFront** to cut egress cost for content delivery; **Snowball Edge** beats internet egress for huge transfers.
- **VPN vs Direct Connect cost:** VPN = per-hour connection + DTO (first 100 GB free, nothing when idle). DX = **port hours charged even when idle** + DTO per GB.
- **NAT instance** (self-managed) can be cheaper than NAT Gateway but you manage it (rarely the exam answer).

---

## 🎯 Domain 4 exam keyword cheat sheet
| Keyword | Answer |
|---|---|
| "Visualize/analyze historical cost" | **Cost Explorer** |
| "Rightsizing / RI / Savings Plan recs" | **Cost Explorer** (compute → **Compute Optimizer**) |
| "Alert when spend crosses threshold" | **AWS Budgets** |
| "Break down cost by team/project/env" | **Cost allocation tags** |
| "Most granular billing line-item data" | **Cost & Usage Report** |
| "One bill many accounts + volume discounts" | **Consolidated Billing (Organizations)** |
| "Find idle/wasted resources" | **Trusted Advisor** |
| "Cheapest compute, interruptible batch" | **Spot** |
| "Steady predictable, lowest commit cost" | **Savings Plan** |
| "Discount across EC2/Lambda/Fargate" | **Compute Savings Plan** |
| "Spiky unpredictable, no commitment" | **On-Demand** |
| "Variable/new DB, pay per use" | **Aurora Serverless v2** |
| "Spiky DynamoDB workload" | **On-demand capacity** |
| "Cheapest for ≤3,000 IOPS" | **gp3** |
| "Move 60 TB to AWS cheapest" | **Snowball Edge** (not CloudFront) |
| "Auto-tier unknown access" | **S3 Intelligent-Tiering** |
| "Archive cheapest" | **Glacier Deep Archive** |
| "Avoid NAT cost for S3 access" | **S3 Gateway Endpoint** |
| "Cut content egress cost" | **CloudFront** |
| "On-prem for data residency, same APIs" | **Outposts** |
| "Migrate to cheaper engine" | **DMS + SCT** |

## 🤔 Common gotchas
1. **Cost Explorer = past; Budgets = future.**
2. **Cost allocation tags must be activated** (~1 day delay).
3. **Cross-AZ traffic is charged**; same-AZ private is free (HA has a transfer cost).
4. **Gateway endpoints (S3/DynamoDB) free**; interface endpoints cost hourly + per-GB.
5. **Budgets refresh ≤3×/day** — not real-time.
6. **DX port hours charged even when idle** (vs VPN charges nothing idle).
7. **For cost questions, pick the MINIMUM sufficient option**, not the premium one (gp3 over io2, Snowball over CloudFront, DAX over ElastiCache, Spot over On-Demand for interruptible).
