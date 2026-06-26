# Domain 3 — Design High-Performing Architectures (24%)

> Covers storage (3.1), compute (3.2), database (3.3), network (3.4), and data ingestion/transformation (3.5).
> Sources: [`../notes/05-storage-and-databases.md`](../notes/05-storage-and-databases.md), [`../notes/04-compute.md`](../notes/04-compute.md), [`../notes/03-vpc-networking.md`](../notes/03-vpc-networking.md), [`../notes/08-edge-and-content-delivery.md`](../notes/08-edge-and-content-delivery.md), [`../notes/09-hybrid-and-migration.md`](../notes/09-hybrid-and-migration.md), [`../notes/11-serverless-and-app-integration.md`](../notes/11-serverless-and-app-integration.md).

---

# Task 3.1 — High-performing & scalable storage

## The 4 storage paradigms
| Type | Service | Trait |
|---|---|---|
| **Block** | EBS, EC2 instance store | Low latency, fine-grained edits |
| **File** | EFS, FSx | Multi-instance shared mounts |
| **Object** | S3, Glacier | Massive scale, durability |
| **Database** | RDS, DynamoDB… | Query language, indexes |

## Block — EBS & Instance Store
- **EBS** — durable, detachable (same AZ), survives termination, auto-replicated within AZ, live-modifiable, KMS encryption, **incremental snapshots to S3**. AZ-bound.
- **EBS volume types:**
  | Type | Use | Max IOPS | Notes |
  |---|---|---|---|
  | **gp3** | General (preferred) | 16,000 | **3,000 IOPS baseline free**, independent of size |
  | **gp2** | Older general | 16,000 | IOPS tied to size (3 IOPS/GB) |
  | **io2 Block Express / io1** | Mission-critical, latency-sensitive | 256,000 | Multi-Attach (max 16, same AZ) |
  | **st1** (HDD) | Big data, log processing, throughput | 500 | Sequential |
  | **sc1** (HDD) | Lowest cost, infrequent | 250 | Cold |
- **Instance Store** — ephemeral, physically attached, very fast (NVMe), **free**; wiped on stop/terminate (only reboot preserves). Use for cache/scratch/replicated cluster data.

## File — EFS & FSx
- **EFS** — managed POSIX (Linux), auto-scales, connects thousands of instances, **Multi-AZ** (Standard). Classes: Standard / Standard-IA / One Zone / One Zone-IA.
- **FSx variants:**
  | Variant | Use |
  |---|---|
  | **FSx for Windows** | SMB, Active Directory |
  | **FSx for Lustre** | HPC, ML training, very high throughput (S3-integrated) |
  | **FSx for NetApp ONTAP** | Drop-in NetApp |
  | **FSx for OpenZFS** | Drop-in ZFS/Linux |

## Object — Amazon S3
- Bucket (globally unique name) + object + key; **11 nines durability**, 99.99% availability; object ≤ 5 TB, unlimited objects; multipart upload > 5 GB.
- **Storage classes:**
  | Class | Retrieval | Use |
  |---|---|---|
  | **Standard** | ms | Frequently accessed |
  | **Intelligent-Tiering** | ms | Unknown/changing patterns (auto-tier) |
  | **Standard-IA** | ms | Infrequent, rapid retrieval |
  | **One Zone-IA** | ms | Single AZ, re-creatable data |
  | **Express One Zone** | ms | Single-AZ ultra-low latency, very frequent |
  | **Glacier Instant Retrieval** | ms | Archive, ms retrieval |
  | **Glacier Flexible Retrieval** | 1-5 min / 5-12 h | 1-2x/year access |
  | **Glacier Deep Archive** | 12 h | 7-10 yr retention, cheapest |
- **Lifecycle policies** auto-move between tiers; **versioning** (can't disable, only suspend; + MFA Delete); **replication** CRR (DR) / SRR (log aggregation).

## Hybrid storage (Storage Gateway types)
| Gateway | Protocol | Use |
|---|---|---|
| **S3 File Gateway** | NFS/SMB | Files as S3 objects, local cache |
| **Volume Gateway — Cached** | iSCSI | Primary in S3, hot data cached locally |
| **Volume Gateway — Stored** | iSCSI | All data local + async EBS snapshots to S3 |
| **Tape Gateway (VTL)** | iSCSI VTL | Replace physical tape backups |

> 💡 "Need X IOPS (≤3,000), cost-effective" → **gp3**. "Shared persistent storage across AZs for containers" → **EFS**. "ML training high throughput" → **FSx for Lustre**.

---

# Task 3.2 — High-performing & elastic compute

## Compute spectrum: control ↔ convenience
`EC2 → Containers (ECS/EKS on EC2) → Fargate → Lambda`

## EC2
- Instance naming `c6g.xlarge`: family `c` / generation `6` / properties `g` (Graviton) / size `xlarge`.
- **Families:** General (M,T) · Compute optimized (C) · Memory optimized (R,X) · Accelerated/GPU (P,G) · Storage optimized (I,D) · HPC.
- **Compute Optimizer** — ML rightsizing recommendations.
- **Placement groups:** **Cluster** (low latency, pack together) · **Spread** (distinct hardware, max uptime) · **Partition** (groups on distinct racks — Hadoop/Cassandra/Kafka).

## Containers
- **ECS** (AWS-native), **EKS** (Kubernetes), **Fargate** (serverless containers), **ECR** (registry, image scanning via Inspector).
- **EC2 launch type** (full control, GPU, bin-pack) vs **Fargate** (no instance mgmt). Mix in one cluster.
- Placement strategies: **bin pack** (utilization) vs **spread** (availability).
- Stateful storage: **EFS** spans AZs (best for shared); EBS AZ-bound; instance store needs same-instance placement.

## Serverless
- **Lambda** — event-driven, scales 1→thousands, pay per ms, **15-min max**, **10 GB max memory**, cold starts (mitigate with provisioned concurrency). Triggers: API Gateway, S3, EventBridge, SQS, DynamoDB Streams.
- **Fargate** — serverless containers; define CPU/memory.

## Auto Scaling (elasticity)
- **Scale out/in** (horizontal) vs **up/down** (vertical). Auto Scaling = primarily horizontal.
- **AWS Auto Scaling** (multi-resource) vs **EC2 Auto Scaling** (EC2 fleets).
- Strategies: scheduled / dynamic / predictive. **ASG + ALB** = canonical elastic web tier.

## Decoupling for independent scaling
- **SQS/SNS/EventBridge/Step Functions** decouple components so each scales independently (detail in Domain 2.1). Scale consumers off **SQS queue depth** (CloudWatch → ASG).

> 🕳️ Gaps: **AWS Batch**, **Amazon EMR** (not yet covered).

---

# Task 3.3 — High-performing database solutions

## Relational vs NoSQL
- **Relational (RDS, Aurora)** — strict schema, ACID, vertical scale.
- **NoSQL (DynamoDB, DocumentDB, Neptune…)** — flexible schema, horizontal scale, extreme read/write.

## Amazon RDS
- Engines: Oracle, SQL Server, MySQL, PostgreSQL, MariaDB, **Aurora**.
- AWS manages: provisioning, patching, **automated backups (PITR)**, Multi-AZ failover, read replicas, KMS encryption, monitoring.
- Storage: gp2/gp3, Provisioned IOPS (io1/io2 up to 40,000 IOPS), Magnetic.

## ⭐ Multi-AZ vs Read Replicas (critical)
| | **Multi-AZ** | **Read Replica** |
|---|---|---|
| Purpose | **HA/DR** | **Scale reads** |
| Replication | **Synchronous** | **Asynchronous** |
| Standby readable? | ❌ | ✅ |
| Failover | Automatic, same DNS | Manual promotion |
| Region | Same | Same or **cross-Region** |
| Max | 1 standby | 5 (15 Aurora) |
- Combine both: Multi-AZ (HA) + Read Replicas (read scaling).

## Aurora
- MySQL/PostgreSQL-compatible; **5x MySQL / 3x PostgreSQL** faster; storage auto-scales to 128 TiB, **6 copies across 3 AZs**; up to **15 replicas**; single-digit-ms lag.
- **Global Database** (<1s cross-Region), **Backtrack** (rewind without restore). HA built-in.
- **Aurora Serverless v2** — auto-scales in <1s via **ACUs** (min/max); pay per consumption (up to 90% savings); mixed provisioned+serverless clusters. Use for variable/unpredictable/dev workloads.

## DynamoDB + DAX
- Managed NoSQL, serverless, ms latency, multi-AZ, SSD. Components: table/item/attribute/primary key/secondary index.
- **Capacity modes:** **on-demand** (unpredictable) vs **provisioned** (predictable, cheaper at scale).
- **DAX** = in-memory cache **for DynamoDB** → ms → **microseconds**, read-heavy, API-compatible. (Don't confuse with general ElastiCache.)

## ElastiCache & caching strategies
- **Redis** (HA, replication, backups, pub/sub, sorted sets, semi-durable) vs **Memcached** (simple, multi-threaded, pure cache).
- **MemoryDB** = durable in-memory primary DB (vs ElastiCache = non-durable cache).
- **Caching strategies:** **Lazy loading** (cache on miss; stale risk) vs **Write-through** (write on DB update; never stale, may cache unread data). Combine with **TTL**; aim ~80%+ hit ratio. Eviction: **LRU**.

## Purpose-built databases
| Service | Type | Best for |
|---|---|---|
| **DocumentDB** | Document (Mongo) | Content/profiles |
| **Keyspaces** | Cassandra | High-volume simple access |
| **Neptune** | Graph | Recommendations, fraud, social |
| **Timestream** | Time series | IoT, metrics |
| **QLDB** | Ledger | Immutable audit |
| **Redshift** | Data warehouse | OLAP/MPP analytics |

## Database migration (DMS & SCT)
- **DMS** — migrate with minimal downtime via replication. **Homogeneous** (same engine, auto) vs **Heterogeneous** (different engine, needs **SCT** for schema/code conversion).
- DMS task: full load / full load + **CDC** / CDC only. CDC keeps source live during migration.
- DMS targets include non-DBs: Redshift, S3, DynamoDB, OpenSearch, **Kinesis**, Kafka/MSK.
- Pattern: huge DB → **Snowball Edge** for bulk + **DMS CDC** for changes.

> 🕳️ Gap: **RDS Proxy** (connection pooling) not yet covered.

---

# Task 3.4 — High-performing & scalable network architectures

## VPC, subnets, routing
- **VPC** Region-scoped, spans AZs; CIDR `/16`–`/28`; up to 5 CIDR blocks; IPv4 mandatory.
- **Subnets** bound to one AZ; **public** = route `0.0.0.0/0 → IGW`; AWS reserves 5 IPs.
- **Route tables** — destination + target; immutable `local` route; **longest prefix match** wins.
- **CIDR planning:** can't resize — add secondary block or migrate; plan non-overlapping ranges org-wide.

## ⭐ Gateway family
| Gateway | Direction | IP | Cost | Connects |
|---|---|---|---|---|
| **IGW** | Bidirectional | v4+v6 | Free | Internet |
| **NAT Gateway** | Outbound | v4 | $$ | Internet (from private subnet) |
| **Egress-Only IGW** | Outbound | v6 | Free | Internet |
| **Virtual Private Gateway (VGW)** | Bidirectional | v4+v6 | Low | On-prem (VPN/DX) |
| **Transit Gateway (TGW)** | Bidirectional | v4+v6 | $$$ | Many VPCs + on-prem (hub-spoke) |
- **NAT Gateway** in public subnet, **one per AZ for HA**, 5→100 Gbps, per-GB cost. **Egress-Only IGW** = IPv6 equivalent, free.

## VPC connectivity
| Option | Use | Overlap CIDR? |
|---|---|---|
| **VPC Peering** | 1:1, cross-Region/account | ❌ (not transitive) |
| **Transit Gateway** | Many VPCs centrally (up to 5,000) | ❌ |
| **PrivateLink** | Expose specific service via ENI | ✅ |
| **VPN / Direct Connect** | On-prem | ❌ |
- **Peering not transitive**; full mesh = n(n−1)/2 connections → use **TGW** at scale (custom route tables, black-hole routes for isolation).

## ⭐ VPC Endpoints (private AWS service access)
| | **Gateway Endpoint** | **Interface Endpoint (PrivateLink)** |
|---|---|---|
| Services | **S3 & DynamoDB only** | Most (SSM, KMS, SQS, Secrets Manager…) |
| Mechanism | Route-table prefix list | ENI + private IP + DNS |
| Route change? | ✅ | ❌ |
| Security group? | ❌ | ✅ (check if calls time out) |
| Cost | **Free** | Hourly + per-GB |
> Hook: **G**ateway = the two **G**iants (S3, DynamoDB), free.

## Hybrid: VPN vs Direct Connect
| | **Site-to-Site VPN** | **Direct Connect (DX)** |
|---|---|---|
| Medium | IPsec over **internet** | **Dedicated private fiber** |
| Encryption | ✅ default | ❌ (layer VPN) |
| Bandwidth | ~1.25 Gbps/tunnel | 1/10/100 Gbps |
| Setup | Minutes | Weeks/months |
- "Consistent low latency/dedicated" → **DX**. "Quick encrypted cheap" → **VPN**. "DX + encryption" → **DX + VPN**. Multi-Region → **DX Gateway + TGW**.

## Load balancing
| Type | Layer | Use |
|---|---|---|
| **ALB** | L7 | HTTP/HTTPS, path/host routing, Lambda target, WebSocket |
| **NLB** | L4 | TCP/UDP, ultra-low latency, **static IP**, tens of millions req/s |
| **GWLB** | L3 | Third-party firewall/IDS appliances |

## Edge networking
- **CloudFront** — CDN, caches at edge, AWS backbone routing, TLS 1.3, multi-tier cache, Origin Shield. Origins: S3, ALB, EC2, HTTP.
- **Global Accelerator** — **2 static Anycast IPs**, routes over AWS backbone to optimal Regional endpoint (ALB/NLB/EC2/EIP); instant failover.
| | **CloudFront** | **Global Accelerator** |
|---|---|---|
| Purpose | Cache & deliver content | Route to optimal endpoint |
| Layer | L7 (HTTP) | L4 (TCP/UDP) |
| Caching | ✅ | ❌ |
| IP | edge DNS | **static Anycast IPs** |
- "Cache content" → CloudFront. "Static IP / TCP-UDP / gaming / instant Regional failover" → Global Accelerator. Route 53 failover slower (DNS TTL) than Global Accelerator.

---

# Task 3.5 — High-performing data ingestion & transformation

## Covered today
- **DataSync** — automated/scheduled copy/sync on-prem↔AWS (NFS/SMB/HDFS/S3) → S3/EFS/FSx.
- **Transfer Family** — managed **SFTP/FTPS/FTP/AS2** endpoint into S3/EFS (partner file exchange, B2B EDI).
- **Snow Family** — offline TB-PB transfer.
- **DMS targets** — Kinesis, S3, OpenSearch, Kafka (ingestion pipelines).

## 🕳️ Major gap (entire task largely uncovered)
- **Kinesis** (Data Streams, Firehose) — streaming ingestion · **Glue** (ETL) · **Athena** (query S3) · **Lake Formation** (data lakes) · **QuickSight** (visualization) · **csv → parquet** transformation.
> Action: complete the "Data-Driven Architecture" course.

---

## 🎯 Domain 3 exam keyword cheat sheet
| Keyword | Answer |
|---|---|
| "Persistent disk, one EC2" | **EBS** |
| "X IOPS ≤3,000, cost-effective" | **gp3** |
| "Mission-critical predictable IOPS" | **io2** |
| "Shared POSIX filesystem, many Linux EC2" | **EFS** |
| "Windows file shares + AD" | **FSx for Windows** |
| "HPC/ML training high throughput" | **FSx for Lustre** |
| "Unknown access pattern, auto-tier" | **S3 Intelligent-Tiering** |
| "Archive 7-10 yr, 12h retrieval" | **Glacier Deep Archive** |
| "Microservices, AWS-native containers" | **ECS** |
| "Don't manage cluster nodes" | **Fargate** |
| "Event-driven, scale to zero, ≤15min" | **Lambda** |
| "GPU ML training" | EC2 **P/G** |
| "HA / auto failover relational" | **RDS Multi-AZ** |
| "Offload reporting reads" | **Read Replicas** |
| "Key-value + microsecond reads" | **DynamoDB + DAX** |
| "Variable/new app DB, pay per use" | **Aurora Serverless v2** |
| "Graph (fraud/social)" | **Neptune** · "time series" → **Timestream** · "ledger" → **QLDB** |
| "Cache OK to lose" | **ElastiCache** · "durable in-memory" → **MemoryDB** |
| "Migrate DB minimal downtime" | **DMS** · different engine → **DMS + SCT** |
| "Private S3/DynamoDB access, free" | **Gateway VPC Endpoint** |
| "Private SSM/KMS/SQS access" | **Interface Endpoint (PrivateLink)** |
| "Overlapping CIDRs but need connection" | **PrivateLink** |
| "50+ VPCs without full mesh" | **Transit Gateway** |
| "Dedicated low-latency to on-prem" | **Direct Connect** |
| "HTTP path routing" | **ALB** · "static IP/TCP-UDP" → **NLB** · "firewall appliances" → **GWLB** |
| "Cache content globally" | **CloudFront** |
| "Static IP + gaming/TCP, instant failover" | **Global Accelerator** |
| "Automated on-prem→AWS sync" | **DataSync** · "partner SFTP" → **Transfer Family** |
| "Streaming ingestion" | **Kinesis** (gap) |

## 🤔 Common gotchas
1. **gp3 baseline 3,000 IOPS free**; gp2 ties IOPS to size.
2. **Instance Store wipes on stop**; EBS is AZ-bound (snapshot to move).
3. **EFS = Linux**; Windows → FSx for Windows.
4. **Multi-AZ standby not readable**; Read Replicas alone aren't HA.
5. **DAX is DynamoDB-specific**; ElastiCache is general.
6. **Aurora Serverless uses ACUs**, not instance types.
7. **VPC peering not transitive**; can't resize CIDRs.
8. **Gateway endpoints free (S3/DynamoDB)**; interface endpoints cost + have SG.
9. **CloudFront caches; Global Accelerator doesn't.** NLB has static IP, ALB doesn't.
10. **DX not encrypted by default** — layer VPN.
