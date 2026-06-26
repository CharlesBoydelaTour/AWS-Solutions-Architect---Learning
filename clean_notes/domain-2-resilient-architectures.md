# Domain 2 — Design Resilient Architectures (26%)

> Second-largest domain. Covers scalable & loosely coupled design (Task 2.1) and high availability / fault tolerance / DR (Task 2.2).
> Sources: [`../notes/11-serverless-and-app-integration.md`](../notes/11-serverless-and-app-integration.md), [`../notes/07-resilience-and-disaster-recovery.md`](../notes/07-resilience-and-disaster-recovery.md), [`../notes/04-compute.md`](../notes/04-compute.md) (Auto Scaling/ELB), [`../notes/05-storage-and-databases.md`](../notes/05-storage-and-databases.md) (Multi-AZ/replicas), [`../notes/08-edge-and-content-delivery.md`](../notes/08-edge-and-content-delivery.md) (Route 53).

---

## 🧭 Core vocabulary (don't confuse)
- **High Availability (HA)** — minimize downtime when failures happen (low cost).
- **Fault Tolerance (FT)** — built-in redundancy → **zero** service interruption (higher cost).
- **Backup** — separate point-in-time copy for recovery.
- **Disaster Recovery (DR)** — plan to restore after a *major* incident.
- **Replication** — continuous sync; **NOT a backup**.

> ⚠️ **Replication ≠ Backup.** Deletes/corruption/`UPDATE` mistakes **replicate too**. Use replication for *physical* failures, backups for *logical* failures (human error, ransomware).

---

# Task 2.1 — Design scalable and loosely coupled architectures

## ⭐ Event-driven design
- **Event** = something that happened (state change). Event-driven **decouples** services → velocity, easier debugging, independent teams.
- **Problem with API-to-API:** adding a downstream consumer forces changing the caller (tight coupling).
- **Event-driven fix:** producers emit events; consumers subscribe. Add a new consumer → **no change to existing services**.

### Synchronous vs Asynchronous
| | Synchronous | Asynchronous (event-driven) |
|---|---|---|
| Flow | A calls B, **waits** | A emits event, **moves on** |
| Coupling | Tight | Loose |
| Trade-off | Simpler but blocking | Scalable & resilient; no direct return |

> A queue/topic acts as a **buffer** — add consumers to drain faster; absorbs demand spikes.

## ⭐ Amazon SQS (queue — decoupling buffer)
- Managed message queue between producers and consumers; stored redundantly across AZs in a Region.
- Flow: producer writes → consumer **polls** (message invisible during **visibility timeout**) → process → **delete**. Not deleted in time → reappears (retry).
- **Standard** = best-effort order, at-least-once (duplicates possible), ~unlimited throughput.
- **FIFO** = strict order, exactly-once (dedup), limited throughput. Use when order/no-duplicates critical (financial txns).
- **Visibility timeout** (default 30s) ≈ max processing time. **Dead-letter queue (DLQ)** isolates poison messages after N failures.
- **Long polling** (preferred, fewer API calls) vs short polling.
- ❌ Can't filter specific messages (use separate queues); large messages → store payload in **S3**, pointer on queue.

## ⭐ Amazon SNS (pub/sub — fan-out)
- Managed **pub/sub**: publisher → **topic** → **pushes** to all subscribers (Lambda, **SQS**, HTTP/S, email, SMS, mobile push).
- **No persistence** (push model), no recall once sent. Standard or FIFO topics.
- ⭐ **Fan-out pattern:** one event → SNS topic → **multiple SQS queues** → parallel async processing. Add a consumer later with no producer change.
- **SNS vs SQS:** SNS = push, one-to-many, no persistence. SQS = poll, one-to-one, persists until consumed.

## ⭐ Amazon EventBridge (event bus)
- Serverless **event bus** routing events from AWS/SaaS/custom apps to targets, near real-time.
- **Event** (source + detail-type + detail JSON) · **Rule** (matches by pattern/schedule, up to 5 targets) · **Target** (Lambda, SNS, SQS, Step Functions, etc.).
- Buses: **default** (AWS events), **custom** (your apps), **partner** (SaaS).
- Features: cron **scheduling**, **schema registry/discovery**, **archive + replay** (debugging), ~24h retention.
- **EventBridge vs SNS:** EventBridge = rich routing/filtering/schema across many sources. SNS = high-throughput fan-out, email/SMS, FIFO ordering, longer retry (days).

## ⭐ Amazon API Gateway (API front door)
- Create/publish/secure/monitor APIs. Routes to Lambda, HTTP backends, AWS services, VPC, on-prem.
| Type | Use |
|---|---|
| **HTTP API** | Lower latency/cost; simple proxy to Lambda |
| **REST API** | Full management: usage plans, API keys, monetize |
| **WebSocket API** | **Bidirectional** real-time (chat, gaming, trading) |
- **Lambda invocation is synchronous, 30s timeout, no built-in retries** → handle errors client-side.
- Auth: Cognito, Lambda authorizers, IAM (SigV4). Throttling + WAF + caching. Canary deploys; OpenAPI import/export.

## ⭐ AWS Step Functions (orchestration)
- Serverless **workflow** as a visual **state machine**; maintains state, resumes on failure. Each step's output → next step (write stateless functions).
| | Standard | Express |
|---|---|---|
| Duration | up to **1 year** | up to **5 min** |
| Model | exactly-once | at-least-once |
| Use | long-running, auditable | high-volume short events |
- State types: **Task, Choice, Parallel, Map, Wait, Succeed/Fail, Pass**.
- Integration: default waits for HTTP response; **`.sync`** waits for job completion; **task token** pauses for external/human approval.
- Error handling: **Retry** + **Catch** (default error fails whole execution).

## Compute for scaling (decoupled tiers)
- **Containers** (ECS/EKS/Fargate) for microservices — loosely coupled, independently deployable/scalable. **EFS** for shared persistent storage across AZs.
- **Lambda** for event-driven, scale-to-zero, ≤15 min.
- **EC2 vs Containers vs Lambda:** Control vs Agility/portability vs Event-driven — pick per workload, mix freely.
- **ALB** (L7) for content/path routing of microservices; integrates with **Auto Scaling**.

## Caching & read scaling
- **ElastiCache** / **CloudFront** for caching; **RDS Read Replicas** to offload reads (detail in Domain 3.3).

---

# Task 2.2 — Design highly available and/or fault-tolerant architectures

## ⭐ The 4 DR strategies (cost & speed order)
```
Backup & Restore → Pilot Light → Warm Standby → Multi-Site Active/Active
(hours)            (tens of min)  (minutes)      (real-time)
cheapest ───────────────────────────────────────► most expensive
```
| Strategy | Cost | RTO | RPO | DR Region state |
|---|---|---|---|---|
| **Backup & Restore** | $ | Hours | Hours | Empty (backups only) |
| **Pilot Light** | $$ | Tens of min | Minutes | DBs running, servers OFF |
| **Warm Standby** | $$$ | Minutes | Minutes | Full stack at **low capacity** |
| **Multi-Site Active/Active** | $$$$ | Real-time | Real-time | Full production capacity |

- **Backup & Restore** — restore backups + provision infra on disaster. EBS snapshots, S3 CRR, AWS Backup, AMIs.
- **Pilot Light** — data continuously replicated; app servers exist as AMIs but off; Route 53 health check triggers boot + scale-up. *Like a gas pilot light.*
- **Warm Standby** — scaled-down full stack always running; Route 53 weighted sends ~1-2% traffic (forces it stays current); ASG scales up on failover. **Forces continuous DR testing.**
- **Multi-Site Active/Active** — both Regions serve live traffic (50/50 via Route 53); bidirectional replication; failover = shift traffic. Highest cost + write-conflict complexity.

> 💡 "lowest cost DR" → **Backup & Restore**. "RTO seconds, no downtime" → **Multi-Site**. "continuous DR testing built-in" → **Warm Standby**. "Pilot light = infra recreated but OFF" (not warm standby's live low-capacity).

## ⭐ Resilience building blocks by layer
### Compute
- **Auto Scaling Group** — self-healing (replaces unhealthy), multi-AZ; min/desired/max.
- ASG components: **Launch Template** (what), **ASG** (where/how many), **Scaling Policy** (when).
- Scaling strategies: **Scheduled** (known times), **Dynamic** (CloudWatch metric), **Predictive** (ML pre-warms).
- **Multi-AZ deployment**, **Spot Fleet** with diverse types for cost-resilient burst.

### Storage
- EBS auto-replicates within AZ; **EBS snapshots** (cross-Region copy); **S3 CRR** (cross-Region replication); **DataSync**, **Snow Family**.

### Database
- **RDS Multi-AZ** — synchronous standby, automatic failover (~60-120s, same DNS endpoint), HA only (standby not readable).
- **RDS Read Replicas** — async, readable, read scaling, can be cross-Region, manual promotion. **Not HA by itself.**
- **Aurora Global Database** — sub-second cross-Region replication.
- **DynamoDB Global Tables** — multi-Region, multi-active NoSQL.
- **PITR** — RDS/DynamoDB restore to any second in last 35 days.

### Network / DNS — Route 53 routing policies
| Policy | Use |
|---|---|
| **Simple** | One resource |
| **Failover** | Active-passive DR |
| **Weighted** | A/B, blue/green, canary, warm standby split |
| **Latency-based** | Lowest-latency Region |
| **Geolocation** | By user location (compliance) |
| **Geoproximity** | Location + bias shifting |
| **Multivalue answer** | Up to 8 healthy records, random |
- **Health checks** + failover routing = automatic DNS failover.
- **Geolocation** (where user is) ≠ **Latency-based** (which Region is fastest).

### Automation
- **CloudFormation/CDK** (IaC for repeatable recovery — critical for low RTO), **AWS Backup**, **Elastic Disaster Recovery**, EventBridge + Lambda remediation.

## ⭐ AWS Backup (centralized)
- Single-pane backup for EBS, EC2/AMI, DynamoDB, EFS, RDS/Aurora, DocumentDB, Neptune, Storage Gateway, FSx, S3.
- Components: **Backup plan** (schedule/lifecycle/vault/tags), **Backup vault** (KMS-encrypted), **resource assignment** (by tag), **lifecycle** (cold storage → expire).
- Use **tag-based assignment** (`backup=daily`) so new resources auto-include.

## Observability for HA
- **X-Ray** — distributed tracing, find latency bottlenecks across microservices.
- **CloudWatch alarms** trigger DR responses; **Route 53 health checks** drive failover.

## Known gaps to study
- **RDS Proxy** — connection pooling + faster failover (appears in 2.2 and 3.3).
- **Service quotas & throttling**, **immutable infrastructure**.

---

## 🎯 Domain 2 exam keyword cheat sheet
| Keyword | Answer |
|---|---|
| "Decouple producer/consumer, buffer work" | **SQS** |
| "Order matters / no duplicates" | **SQS FIFO** |
| "Isolate poison messages after N failures" | **DLQ** |
| "Fan out one event to many consumers" | **SNS → multiple SQS** |
| "Push email/SMS/mobile notifications" | **SNS** |
| "Route many AWS/SaaS events with filtering + schema" | **EventBridge** |
| "Replay past events for debugging" | **EventBridge archive + replay** |
| "Managed REST/HTTP API for Lambda" | **API Gateway** |
| "Real-time bidirectional API" | **API Gateway WebSocket** |
| "Orchestrate multi-step workflow w/ branching/retries" | **Step Functions** |
| "Long-running auditable workflow" | **Step Functions Standard** |
| "Lowest cost DR, hours of downtime OK" | **Backup & Restore** |
| "Balanced DR, ~30 min, infra off until needed" | **Pilot Light** |
| "Minutes RTO, continuous DR testing" | **Warm Standby** |
| "Zero downtime, real-time failover" | **Multi-Site Active/Active** |
| "HA / automatic failover / RPO ~0" | **RDS Multi-AZ** |
| "Sub-second cross-Region DB replication" | **Aurora Global Database** |
| "Multi-Region active-active NoSQL" | **DynamoDB Global Tables** |
| "DNS-based failover between Regions" | **Route 53 failover + health checks** |
| "Restore to any second in last 35 days" | **RDS/DynamoDB PITR** |
| "Self-healing EC2 fleet" | **Auto Scaling Group** |
| "Scale on CPU > 70%" | **Dynamic scaling (CloudWatch alarm)** |
| "Cyclical traffic + warm-up needed" | **Predictive scaling** |
| "Centralized backup for many services" | **AWS Backup** |
| "Message too big for SQS" | Store in **S3**, pointer on queue |

## 🤔 Common gotchas
1. **Replication ≠ Backup** — logical errors propagate.
2. **HA ≠ DR** — HA = instance/AZ failures; DR = Region/ransomware.
3. **SNS doesn't persist; SQS does.**
4. **SQS Standard** = at-least-once + best-effort order; use **FIFO** when unacceptable.
5. **Visibility timeout** too short → double processing; too long → slow retries.
6. **API Gateway → Lambda** = synchronous, 30s, no retries.
7. **Lambda 15-min limit** — use Step Functions/Fargate/EC2 for longer.
8. **Fan-out = SNS→SQS**, not SNS alone (queues give durable independent processing).
9. **Multi-AZ standby is NOT readable**; **Read Replicas alone are NOT HA**.
10. **Route 53 DNS TTL** slows failover; **ASG ≠ ELB** (count vs distribution).
11. **Pilot Light = infra OFF**; Warm Standby = live low-capacity.
12. **Backup & Restore RTO can be high** without IaC; untested backups aren't backups.
