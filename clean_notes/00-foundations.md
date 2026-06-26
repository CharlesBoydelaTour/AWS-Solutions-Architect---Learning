# Foundations — Cross-Cutting Fundamentals

> Concepts that underpin all four domains: the Well-Architected Framework, AWS global infrastructure, the shared responsibility model, IP/CIDR basics, RPO/RTO, and requirements gathering.
> Source: [`../notes/01-fundamentals-of-architecting.md`](../notes/01-fundamentals-of-architecting.md).

---

## 1. The Solutions Architect role
- Senior technical role bridging **business requirements ↔ technical cloud solutions**.
- Responsibilities: cloud strategy, solution design, technology selection, migration planning, security/compliance, cost optimization, mentorship.
- **Communication is the biggest part of the job** — gathering requirements and translating between business and technical teams.
- Business impact to remember: **20–40% infra cost reduction**, CapEx→OpEx shift, deployment time weeks/months → hours/minutes.

---

## 2. ⭐ The Well-Architected Framework

### Core idea: **Learn → Measure → Improve** (a risk-quantification tool)
- **Learn** best practices, **Measure** your architecture against them, **Improve** by fixing issues.
- Components: **6 Pillars** (best-practice themes), **Design Principles**, **Lenses** (measurement method), **Questions** (per pillar).

### ⭐ The 6 Pillars (memorize)
| # | Pillar | One-liner |
|---|---|---|
| 1 | **Operational Excellence** | Run/monitor systems to deliver value; continuously improve |
| 2 | **Security** | Protect info, systems, assets; risk assessment & mitigation |
| 3 | **Reliability** | Workload performs correctly & consistently; recovers from disruption |
| 4 | **Performance Efficiency** | Use resources efficiently; adapt as demand/tech evolve |
| 5 | **Cost Optimization** | Deliver value at the lowest price point |
| 6 | **Sustainability** | Reduce energy consumption, increase efficiency |

> ⚠️ **Trade-offs:** Security and Operational Excellence are generally *not* traded off. You may trade reliability for cost (dev) or pay more for reliability (mission-critical).

### Well-Architected Tool (WA Tool) vocabulary
- **Workload** — components delivering business value · **Milestone** — key architecture change point · **Lens** — consistent measurement method · **HRI/MRI** — High/Medium-Risk Issue.
- Insight: most problems aren't bad decisions — they're **neglected decisions** (e.g., backups never discussed).

### Best practices per pillar (quick hits)
- **Security:** defense in depth, IAM least privilege, encrypt at rest + in transit, SG/NACL/WAF/Shield, Config + Security Hub.
- **Cost:** right-size, Reserved/Savings Plans, Spot for interruptible, Cost Explorer + Budgets, S3 lifecycle.
- **Reliability:** multi-AZ/Region, Auto Scaling, design for auto-recovery, **test recovery (DR)**, loose coupling.
- **Performance:** right-size, managed services, caching (ElastiCache/CloudFront), correct storage, serverless.
- **Operational Excellence:** IaC (CloudFormation), monitoring (CloudWatch/X-Ray/CloudTrail), CI/CD, runbooks/playbooks.
- **Sustainability:** maximize utilization, sustainable Regions, managed services, optimize code.

---

## 3. ⭐ RPO and RTO (the two recovery metrics)
- **RPO (Recovery Point Objective)** — *how much data loss is acceptable* (measured in time; driven by backup frequency / replication lag). **P = Past.**
- **RTO (Recovery Time Objective)** — *how long can we be down* (driven by recovery process speed). **T = Time.**
- Lower RPO/RTO = higher cost. (Deep DR strategy detail → Domain 2.)

---

## 4. Requirements gathering
- Start at the **30,000-ft view** (open business questions), then peel layers: business → operational/security → technical → growth.
- Use the **"why" chain** to find the *real* requirement (e.g., "more storage" → really "compliance auditing").
- **Functional** = *what* the product does (features, use cases). **Non-functional** = *how* it works (performance, usability, security — quality attributes).
- 💰 Non-functional requirements drive most of the cost — but cutting too many ruins UX.

---

## 5. ⭐ AWS Global Infrastructure
**Mental model:** Data centers → AZs → Regions, plus Local Zones and Edge Locations.

| Component | Key facts |
|---|---|
| **Data center** | Undisclosed locations; thousands of servers; never targeted directly |
| **Availability Zone (AZ)** | 1+ discrete data centers; isolated, redundant power/network; interconnected via low-latency private links; naming `us-east-1a`. **Use multiple AZs for HA** |
| **Region** | Geographic area with **multiple isolated AZs (3+)**; independent (no auto cross-Region replication); naming `us-east-1` |
| **Local Zone** | Extension of a Region closer to users; runs compute/storage/DB; ultra-low latency (gaming, streaming, ML) |
| **Edge Location** | Hundreds of PoPs; runs **CloudFront** + **Route 53**; caches content close to users |

### ⭐ 4 factors for choosing a Region
1. **Latency** (proximity to users) · 2. **Cost** (varies by Region) · 3. **Governance/Compliance** (data sovereignty) · 4. **Service availability**.

> **Trick:** If creating a resource asks for an **AZ** → AZ-scoped (replicate yourself for HA). If it only asks for a **Region** → Region-scoped, likely already multi-AZ (e.g., S3, DynamoDB).

> **Local Zone vs Edge Location:** Local Zone = "mini-AZ" running *workloads* closer to users. Edge Location = "CDN PoP" *caching content* closer to users.

---

## 6. ⭐ Shared Responsibility Model
- **AWS = security OF the cloud** — physical infra, global network backbone, hardware/software running services, EC2 host + hypervisor.
- **Customer = security IN the cloud** — your data, guest OS patching, encryption (transit + rest), firewalls (SG/NACL), IAM access control, network config.

| Category | Example | Customer still owns |
|---|---|---|
| **Infrastructure services** | EC2 | OS, app platform, data encryption/protection |
| **Abstracted services** | S3, DynamoDB | Customer data, encryption choices, network firewalls/backups |

> The line shifts as services get more managed (serverless = AWS takes more), but **you always own your data, IAM, and code**.

---

## 7. ⭐ IP / CIDR fundamentals (networking baseline)
- **CIDR notation** `IP/N`: bigger N = smaller network. `2^(32−N)` addresses. `/32` = 1 IP, `/16` = 65,536 IPs, `/28` = 16 IPs. `0.0.0.0/0` = all IPv4; `::/0` = all IPv6.
- **IPv4** = 32-bit dotted decimal; **IPv6** = 128-bit, 8 hex groups; IPv6 subnets always `/64`.
- **VPC CIDR range:** `/16` (largest) to `/28` (smallest). IPv4 mandatory, IPv6 optional. Up to **5 CIDR blocks** per VPC (no overlap within a VPC).
- **AWS reserves 5 IPs per subnet** (network, VPC router, DNS, future, broadcast).

*(Full VPC/subnet/routing/gateway detail → Domain 3.4; security layers → Domain 1.2.)*

---

## 🎯 Foundations recall checklist
1. Six pillars (and which two aren't traded off).
2. Region vs AZ vs Edge Location vs Local Zone.
3. Shared responsibility: *of* vs *in* the cloud.
4. RPO (past/data loss) vs RTO (time/downtime).
5. CIDR: bigger N = smaller network; VPC `/16`–`/28`; 5 reserved IPs per subnet.
6. AZ-scoped vs Region-scoped resource trick.
