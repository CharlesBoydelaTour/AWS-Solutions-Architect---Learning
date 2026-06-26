# SAA-C03 In-Scope Services — Glossary

> Every service listed as in-scope in the official [SAA-C03 Exam Guide](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/saa-03-in-scope-services.html), with a one-line definition and exam relevance.
> Organized by the same categories as the exam guide. ⭐ = high-frequency exam service.

> **Legend:** 📗 covered in my notes · 🆕 gap (study needed) · ⭐ exam-critical

---

## 📊 Analytics

| Service | What it is | Exam relevance |
|---|---|---|
| **Amazon Athena** ⭐🆕 | Serverless, interactive SQL query directly on data in S3. Pay per query/data scanned. | Query S3 without a database; pairs with Glue Data Catalog. "Run SQL on S3" → Athena |
| **AWS Data Exchange** 🆕 | Find, subscribe to, and use third-party datasets in the cloud. | Niche; recognize the name |
| **Amazon Data Firehose** ⭐🆕 | (formerly Kinesis Data Firehose) Serverless delivery of streaming data to S3, Redshift, OpenSearch, Splunk. Near-real-time, no code. | "Load streaming data into S3/Redshift" → Firehose |
| **Amazon EMR** 🆕 | Managed big data platform (Hadoop, Spark, Hive, Presto) on EC2 clusters. | Big data processing, ETL at scale. "Spark/Hadoop" → EMR |
| **AWS Glue** ⭐🆕 | Serverless ETL + Data Catalog. Discovers, transforms, catalogs data (e.g., csv→parquet). | "Serverless ETL / data catalog / transform formats" → Glue |
| **Amazon Kinesis** ⭐🆕 | Real-time streaming data platform. Data Streams (custom processing), Video Streams. | "Real-time streaming ingestion" → Kinesis Data Streams |
| **AWS Lake Formation** 🆕 | Build, secure, and manage data lakes on S3 with centralized permissions. | "Build/secure a data lake" → Lake Formation |
| **Amazon MSK** 🆕 | Managed Apache Kafka. | Managed Kafka for streaming; alternative to Kinesis when Kafka-compatible needed |
| **Amazon OpenSearch Service** 🆕 | Managed search & log analytics (Elasticsearch-based). | Log analytics, full-text search, dashboards |
| **Amazon Quick** (QuickSight) ⭐🆕 | Serverless BI / data visualization dashboards. | "Visualization / dashboards / BI" → QuickSight |
| **Amazon Redshift** 📗⭐ | Petabyte-scale data warehouse (columnar, MPP) for OLAP analytics. | "Data warehouse / complex analytical queries" → Redshift |

---

## 🔗 Application Integration

| Service | What it is | Exam relevance |
|---|---|---|
| **Amazon AppFlow** 🆕 | No-code data transfer between SaaS apps (Salesforce, etc.) and AWS. | SaaS integration; recognize the name |
| **AWS AppSync** 🆕 | Managed GraphQL API service (real-time, offline sync for apps). | GraphQL backend for mobile/web |
| **Amazon EventBridge** 📗⭐ | Serverless event bus; route events from AWS/SaaS/custom to targets with rules. | "Event-driven / route events / decouple" → EventBridge |
| **Amazon MQ** 🆕 | Managed message broker (ActiveMQ, RabbitMQ). | Migrating existing apps using standard messaging protocols (AMQP, MQTT). "Migrate from existing message broker" → MQ (not SQS) |
| **Amazon SNS** ⭐📗 | Pub/sub notifications; fan-out one message to many subscribers (email, SMS, SQS, Lambda). | "Pub/sub / fan-out notifications" → SNS |
| **Amazon SQS** ⭐📗 | Fully managed message queue; decouples producers/consumers. Standard + FIFO. | "Decouple / async queue / buffer" → SQS |
| **AWS Step Functions** ⭐📗 | Serverless workflow orchestration (state machines) coordinating multiple services. | "Orchestrate a workflow / coordinate Lambdas" → Step Functions |

---

## 💰 AWS Cost Management

| Service | What it is | Exam relevance |
|---|---|---|
| **AWS Budgets** ⭐📗 | Set custom cost/usage budgets with alerts when thresholds are exceeded. | "Alert when spend exceeds X" → Budgets |
| **AWS Cost and Usage Report (CUR)** ⭐📗 | Most granular cost & usage data, delivered to S3 for analysis. | "Most detailed billing data" → CUR |
| **AWS Cost Explorer** ⭐📗 | Visualize, analyze, forecast costs and usage over time. | "Analyze/forecast cost trends" → Cost Explorer |
| **Savings Plans** 📗⭐ | Flexible pricing commitment (1 or 3 yr) for compute (EC2, Fargate, Lambda) at a discount. | "Lowest cost for steady compute" → Savings Plans |

> 🔴 **Whole category is a gap for me** — Domain 4 (Cost) tests these heavily and they're in all 4 cost tasks.

---

## 🖥️ Compute

| Service | What it is | Exam relevance |
|---|---|---|
| **AWS Batch** 🆕 | Fully managed batch computing at any scale (runs jobs on EC2/Fargate). | "Run large batch jobs" → Batch |
| **Amazon EC2** 📗⭐ | Resizable virtual servers (instances). Most flexible compute. | Core service; instance families, pricing, placement |
| **Amazon EC2 Auto Scaling** 📗⭐ | Automatically add/remove EC2 instances to match demand. | "Scale fleet automatically / self-healing" → ASG |
| **AWS Elastic Beanstalk** 📗 | PaaS — deploy/manage apps without managing infra (handles capacity, scaling, LB). | "Deploy app without managing infra, but keep control" → Beanstalk |
| **AWS Outposts** 📗 | AWS hardware in your on-prem datacenter (hybrid; run AWS services locally). | "AWS services on-premises / low-latency local + compliance" → Outposts |
| **AWS Serverless Application Repository** 🆕 | Discover/deploy prebuilt serverless apps. | Niche; recognize the name |
| **VMware Cloud on AWS** 🆕 | Run VMware workloads natively on AWS infrastructure. | "Migrate VMware without re-architecting" → VMware Cloud on AWS |
| **AWS Wavelength** 🆕 | Run apps at the 5G network edge for ultra-low latency to mobile users. | "Ultra-low latency for 5G/mobile" → Wavelength |

---

## 📦 Containers

| Service | What it is | Exam relevance |
|---|---|---|
| **Amazon ECR** 📗 | Managed container image registry (private/public), with image scanning. | "Store container images" → ECR |
| **Amazon ECS** 📗⭐ | AWS-native container orchestration. Tasks, services, clusters. | "AWS-native container orchestration" → ECS |
| **Amazon ECS Anywhere** 🆕 | Run ECS on your own on-prem infrastructure. | Hybrid container orchestration |
| **Amazon EKS** 📗⭐ | Managed Kubernetes. | "Kubernetes / portability" → EKS |
| **Amazon EKS Anywhere** 🆕 | Run EKS on-prem. | Hybrid Kubernetes |
| **Amazon EKS Distro** 🆕 | AWS distribution of open-source Kubernetes. | Niche; recognize the name |

> Compute platforms for containers (EC2 vs **Fargate**) — Fargate is under Serverless below.

---

## 🗄️ Database

| Service | What it is | Exam relevance |
|---|---|---|
| **Amazon Aurora** 📗⭐ | Cloud-native relational DB, MySQL/PostgreSQL-compatible. 5x MySQL, 3x PostgreSQL. | "High-performance relational, MySQL/Postgres compatible" → Aurora |
| **Amazon Aurora Serverless** 📗⭐ | On-demand auto-scaling Aurora (ACUs). Pay for capacity consumed. | "Variable/unpredictable relational workload" → Aurora Serverless |
| **Amazon DocumentDB** 📗 | Managed document DB (MongoDB-compatible). | "MongoDB-compatible document DB" → DocumentDB |
| **Amazon DynamoDB** 📗⭐ | Serverless NoSQL key-value/document DB. Single-digit ms (microsecond with DAX). | "Key-value, massive scale, serverless NoSQL" → DynamoDB |
| **Amazon ElastiCache** 📗⭐ | Managed in-memory cache (Redis/Memcached). Sub-ms latency. | "Cache layer / reduce DB load" → ElastiCache |
| **Amazon Keyspaces** 📗 | Managed Apache Cassandra-compatible DB. | "Cassandra-compatible / CQL" → Keyspaces |
| **Amazon Neptune** 📗 | Managed graph database. | "Graph / relationships / social network / fraud" → Neptune |
| **Amazon RDS** 📗⭐ | Managed relational DB (MySQL, PostgreSQL, MariaDB, Oracle, SQL Server, Aurora). | "Managed relational DB" → RDS; Multi-AZ (HA) vs Read Replicas (scaling) |
| **Amazon Redshift** 📗⭐ | Data warehouse (also in Analytics). | "Data warehouse / OLAP" → Redshift |

> 🆕 Not in my notes yet: **DynamoDB DAX** (microsecond cache), **RDS Proxy** (connection pooling), **Timestream** (time series), **QLDB** (ledger) — note DAX/RDS Proxy/Timestream/QLDB aren't in the in-scope list verbatim but appear in task statements.

---

## 🛠️ Developer Tools

| Service | What it is | Exam relevance |
|---|---|---|
| **AWS X-Ray** 📗⭐ | Distributed tracing — visualize requests across microservices, find bottlenecks. | "Trace requests / find latency across services" → X-Ray |

---

## 📱 Front-End Web and Mobile

| Service | What it is | Exam relevance |
|---|---|---|
| **AWS Amplify** 🆕 | Build/deploy full-stack web & mobile apps (hosting, auth, APIs). | Front-end app dev platform |
| **Amazon API Gateway** ⭐📗 | Managed service to create/publish/secure REST, HTTP, WebSocket APIs. | "Managed API front door / serverless API" → API Gateway |
| **AWS Device Farm** 🆕 | Test mobile apps on real devices in the cloud. | Niche; recognize the name |

---

## 🤖 Machine Learning

> Mostly "recognize the use case" services. The exam tests *which ML service for which task*, not how to build models.

| Service | What it is | Exam relevance |
|---|---|---|
| **Amazon Comprehend** 🆕 | NLP — extract sentiment, entities, key phrases from text. | "Analyze text sentiment/entities" → Comprehend |
| **Amazon Kendra** 🆕 | Intelligent enterprise search (ML-powered). | "Intelligent document search" → Kendra |
| **Amazon Lex** 🆕 | Build chatbots / conversational interfaces (voice & text). | "Chatbot / conversational" → Lex |
| **Amazon Polly** 🆕 | Text-to-speech. | "Convert text to lifelike speech" → Polly |
| **Amazon Rekognition** 🆕 | Image & video analysis (object/face detection, moderation). | "Analyze images/video / facial detection" → Rekognition |
| **Amazon SageMaker AI** 🆕 | Build, train, deploy ML models (full platform). | "Train/deploy ML models" → SageMaker (relevant to my DS background) |
| **Amazon Textract** 🆕 | Extract text/data from scanned documents (OCR+). | "Extract text from documents/forms" → Textract |
| **Amazon Transcribe** 🆕 | Speech-to-text. | "Convert audio to text / transcription" → Transcribe |
| **Amazon Translate** 🆕 | Neural machine translation between languages. | "Translate languages" → Translate |

---

## ⚙️ Management and Governance

| Service | What it is | Exam relevance |
|---|---|---|
| **AWS Auto Scaling** 📗⭐ | Unified scaling across multiple resources (EC2, ECS, DynamoDB, Aurora). | Scaling plans across services |
| **AWS CLI** 📗 | Command-line tool to manage AWS services. | Programmatic/scripted management |
| **AWS CloudFormation** 📗⭐ | Infrastructure as Code (IaC) via templates (JSON/YAML). | "Repeatable infra / IaC / automate provisioning" → CloudFormation |
| **AWS CloudTrail** 📗⭐ | Records all API calls (who did what, when, from where). Audit log. | "Who deleted/changed X / audit API activity" → CloudTrail |
| **Amazon CloudWatch** 📗⭐ | Metrics, logs, alarms, dashboards for monitoring. | "Monitor metrics / trigger on threshold" → CloudWatch |
| **AWS Compute Optimizer** 📗 | ML recommendations for right-sizing EC2/EBS/Lambda. | "Right-size / cost-perf recommendations" → Compute Optimizer |
| **AWS Config** 📗⭐ | Resource inventory, config history, compliance rules. | "Config history / detect non-compliant resources" → Config |
| **AWS Control Tower** 📗 | Set up & govern secure multi-account environments (landing zone). | "Govern multi-account / landing zone" → Control Tower |
| **AWS Health Dashboard** 🆕 | Visibility into AWS service health & events affecting you. | Service status awareness |
| **AWS License Manager** 🆕 | Manage software licenses (BYOL) across AWS and on-prem. | "Track/manage licenses (Oracle, MS)" → License Manager |
| **Amazon Managed Grafana** 🆕 | Managed Grafana for observability dashboards. | Visualization of metrics |
| **Amazon Managed Service for Prometheus** 🆕 | Managed Prometheus for container/infra monitoring. | Kubernetes/container metrics |
| **AWS Management Console** 📗 | Web UI for AWS. | General |
| **AWS Organizations** 📗⭐ | Centrally manage multiple AWS accounts; SCPs, consolidated billing. | "Multi-account management / SCPs / consolidated billing" → Organizations |
| **AWS Service Catalog** 🆕 | Curated catalog of approved IT products for self-service deployment. | "Approved products for self-service" → Service Catalog |
| **AWS Systems Manager** 🆕 | Operational management (patching, run command, Parameter Store, Session Manager). | "Patch fleet / store config params / SSH without keys" → Systems Manager |
| **AWS Trusted Advisor** 📗⭐ | Best-practice checks (cost, security, fault tolerance, performance, limits). | "Find idle resources / open ports / service limits" → Trusted Advisor |
| **AWS Well-Architected Tool** 📗 | Self-service review of workloads against the 6 pillars. | "Review architecture against best practices" → WA Tool |

---

## 🎬 Media Services

| Service | What it is | Exam relevance |
|---|---|---|
| **Amazon Elastic Transcoder** 🆕 | Media transcoding (convert video formats). | "Transcode video" → Elastic Transcoder |
| **Amazon Kinesis Video Streams** 🆕 | Stream video from devices to AWS for analytics/ML. | "Ingest video streams" → Kinesis Video Streams |

---

## � Migration and Transfer

| Service | What it is | Exam relevance |
|---|---|---|
| **AWS Application Migration Service** 🆕 | Lift-and-shift on-prem servers to AWS (rehost). | "Rehost / lift-and-shift servers" → Application Migration Service |
| **AWS DataSync** 📗⭐ | Online data transfer/sync between on-prem (NFS/SMB) and AWS (S3, EFS, FSx). | "Ongoing online file sync to AWS" → DataSync |
| **AWS DMS** 📗 | Database Migration Service — migrate DBs (homogeneous & heterogeneous with SCT). | "Migrate database / change engine" → DMS (+ SCT for heterogeneous) |
| **AWS Snow Family** 📗⭐ | Physical devices (Snowball Edge, Snowmobile) for offline bulk data transfer. | "Transfer TB-PB offline / limited bandwidth" → Snow Family |
| **AWS Transfer Family** 📗 | Managed SFTP/FTPS/FTP/AS2 into/out of S3 and EFS. | "Managed SFTP to S3 / B2B file transfer (AS2)" → Transfer Family |

---

## 🌐 Networking and Content Delivery

| Service | What it is | Exam relevance |
|---|---|---|
| **AWS Client VPN** 🆕 | Managed VPN for remote users to access AWS/on-prem. | "Remote user VPN access" → Client VPN |
| **Amazon CloudFront** 📗⭐ | Global CDN — cache content at edge locations. | "Cache content / reduce latency for global users" → CloudFront |
| **AWS Direct Connect** 📗⭐ | Dedicated private network connection from on-prem to AWS. | "Dedicated/private/consistent bandwidth to AWS" → Direct Connect |
| **Elastic Load Balancing (ELB)** 📗⭐ | Distributes traffic: ALB (L7), NLB (L4), GWLB (L3). | "Distribute traffic / HA" → ELB; ALB vs NLB vs GWLB |
| **AWS Global Accelerator** 📗⭐ | Static Anycast IPs + AWS backbone routing to optimal endpoint. | "Static IP / non-HTTP / fast Region failover" → Global Accelerator |
| **AWS PrivateLink** 📗 | Private connectivity to services without internet (interface endpoints). | "Access service privately / overlapping CIDRs" → PrivateLink |
| **Amazon Route 53** 📗⭐ | DNS + 7 routing policies + health checks + domain registration. | "DNS / failover / latency/geo routing" → Route 53 |
| **AWS Site-to-Site VPN** 📗⭐ | Encrypted IPsec tunnel between on-prem and VPC (over internet). | "Encrypted on-prem to AWS connection" → Site-to-Site VPN |
| **AWS Transit Gateway** 📗⭐ | Hub-and-spoke connecting many VPCs + on-prem. | "Connect many VPCs centrally" → Transit Gateway |
| **Amazon VPC** 📗⭐ | Isolated virtual network. Subnets, route tables, gateways, SG/NACL. | Core service; everywhere |

---

## 🔐 Security, Identity, and Compliance

| Service | What it is | Exam relevance |
|---|---|---|
| **AWS Artifact** 🆕 | Self-service portal for AWS compliance reports (SOC, PCI, ISO). | "Download compliance/audit reports" → Artifact |
| **AWS Audit Manager** 🆕 | Automate evidence collection for audits/compliance. | "Automate audit evidence" → Audit Manager |
| **AWS Certificate Manager (ACM)** 📗⭐ | Provision/manage/renew SSL/TLS certificates (free public certs). | "TLS certs / encryption in transit / auto-renew" → ACM |
| **AWS CloudHSM** 🆕 | Dedicated hardware security module for key management (single-tenant). | "Dedicated HSM / strict compliance key control" → CloudHSM |
| **Amazon Cognito** 📗⭐ | App user authentication/authorization (user pools + identity pools). | "Auth/user management for web/mobile app" → Cognito |
| **Amazon Detective** 🆕 | Analyze/investigate security findings (root cause). | "Investigate security issue root cause" → Detective |
| **AWS Directory Service** 🆕 | Managed Microsoft Active Directory in AWS. | "Managed AD / connect on-prem AD" → Directory Service |
| **AWS Firewall Manager** 🆕 | Centrally manage WAF/Shield/security rules across accounts. | "Central firewall mgmt across accounts" → Firewall Manager |
| **Amazon GuardDuty** 📗⭐ | ML threat detection (analyzes VPC logs, CloudTrail, DNS). | "Detect threats/anomalies/compromise" → GuardDuty |
| **AWS IAM Identity Center** 📗⭐ | (formerly SSO) Centralized SSO access to multiple accounts & apps. | "SSO across accounts / workforce identity" → IAM Identity Center |
| **Amazon Inspector** 🆕 | Automated vulnerability scanning of EC2, containers (ECR), Lambda. | "Scan for vulnerabilities/CVEs" → Inspector |
| **AWS KMS** 📗⭐ | Managed encryption key creation/control (at rest). | "Encrypt data at rest / manage keys" → KMS |
| **Amazon Macie** 🆕⭐ | ML-based discovery of sensitive data (PII) in S3. | "Discover/classify PII in S3" → Macie |
| **AWS Network Firewall** 🆕 | Managed stateful network firewall for VPCs. | "Managed network firewall for VPC" → Network Firewall |
| **AWS Resource Access Manager (RAM)** 🆕 | Share AWS resources across accounts (subnets, TGW, etc.). | "Share resources across accounts" → RAM |
| **AWS Secrets Manager** 📗⭐ | Store/rotate secrets (DB credentials, API keys). | "Store/rotate credentials/secrets" → Secrets Manager |
| **AWS Security Hub** 📗 | Central dashboard aggregating security findings. | "Central view of security posture" → Security Hub |
| **AWS Shield** 📗⭐ | DDoS protection (Standard free; Advanced paid). | "DDoS protection" → Shield |
| **AWS WAF** 📗⭐ | Web app firewall (L7) — blocks XSS, SQL injection, OWASP. | "XSS / SQL injection / L7 filtering" → WAF |
| **IAM** 📗⭐ | Identity & Access Management — users, groups, roles, policies. | Core; access to AWS resources |

---

## ⚡ Serverless

| Service | What it is | Exam relevance |
|---|---|---|
| **AWS AppSync** 🆕 | Managed GraphQL (also in App Integration). | GraphQL APIs |
| **AWS Fargate** 📗⭐ | Serverless compute for containers (ECS/EKS) — no instances to manage. | "Containers without managing servers" → Fargate |
| **AWS Lambda** 📗⭐ | Serverless functions — run code without servers, pay per invocation. | "Run code without servers / event-driven" → Lambda |

---

## 💾 Storage

| Service | What it is | Exam relevance |
|---|---|---|
| **AWS Backup** 📗⭐ | Centralized, automated backup across AWS services. | "Centralize/automate backups" → AWS Backup |
| **Amazon EBS** 📗⭐ | Block storage volumes for EC2. gp3/gp2/io2/io1/st1/sc1. | "Persistent disk for EC2" → EBS; gp3 = 3,000 IOPS free baseline |
| **Amazon EFS** 📗⭐ | Managed elastic NFS file system (Linux, multi-AZ, shared). | "Shared POSIX filesystem across instances/AZs" → EFS |
| **Amazon FSx (all types)** 📗 | Managed file systems: Windows, Lustre, NetApp ONTAP, OpenZFS. | "Windows file shares" → FSx Windows; "HPC/ML high throughput" → FSx Lustre |
| **Amazon S3** 📗⭐ | Object storage. 11 nines durability. Storage classes for tiering. | "Object storage / data lake / static site / backup" → S3 |
| **Amazon S3 Glacier** 📗⭐ | Archival storage classes (Instant, Flexible, Deep Archive). | "Archive / long-term retention / cheapest" → Glacier |
| **AWS Storage Gateway** 📗 | Hybrid storage — on-prem access to AWS storage (File/Volume/Tape). | "On-prem app needs cloud storage / hybrid" → Storage Gateway |

---

## 🎯 Top services to know cold for the exam

The highest-frequency services (⭐) you'll see repeatedly:

**Compute/Containers:** EC2, Auto Scaling, Lambda, Fargate, ECS, EKS
**Storage:** S3, EBS, EFS, S3 Glacier, AWS Backup
**Database:** RDS, Aurora, DynamoDB, ElastiCache, Redshift
**Networking:** VPC, ELB, Route 53, CloudFront, Global Accelerator, Direct Connect, VPN, Transit Gateway
**Security:** IAM, KMS, WAF, Shield, GuardDuty, Cognito, Secrets Manager, ACM
**Integration:** SQS, SNS, EventBridge, API Gateway, Step Functions
**Monitoring:** CloudWatch, CloudTrail, Config, X-Ray, Trusted Advisor
**Cost:** Cost Explorer, Budgets, CUR, Savings Plans
**Analytics:** Athena, Glue, Kinesis, QuickSight, EMR
**Migration:** DataSync, Snow Family, DMS

---

## 📌 My biggest study gaps (🆕 services NOT in my notes)

| Priority | Services |
|---|---|
| ✅ **Cost** | ~~Cost Explorer, Budgets, CUR, cost allocation tags~~ covered ([notes/10](../notes/10-cost-management.md)). Remaining: Requester Pays (light) |
| ✅ **Data security** | ~~KMS, ACM, Secrets Manager~~ covered (notes/02 §11–15). Remaining: **CloudHSM**, **Macie** (light) |
| 🔴 **Analytics/ingestion** | Athena, Glue, Kinesis, Firehose, Lake Formation, QuickSight, EMR, MSK |
| ✅ **Integration** | ~~SQS, SNS, EventBridge, API Gateway, Step Functions~~ covered ([notes/11](../notes/11-serverless-and-app-integration.md)). Remaining: **MQ** (light) |
| 🟡 **Security/identity** | Inspector, Macie, Detective, Directory Service, Network Firewall, RAM (~~IAM Identity Center~~ §15, ~~Firewall Manager~~ §14 covered) |
| ✅ **Migration** | ~~DMS, Transfer Family~~ covered ([notes/09](../notes/09-hybrid-and-migration.md), [05](../notes/05-storage-and-databases.md) §3). Remaining: Application Migration Service (light) |
| 🟢 **Management** | ~~Control Tower~~ covered (§15), Systems Manager, Service Catalog, License Manager |
| 🟢 **ML (recognize use case)** | Comprehend, Rekognition, Polly, Transcribe, Translate, Textract, Lex, Kendra, SageMaker |
| 🟢 **Niche** | ~~Outposts~~ covered ([09 §2](../notes/09-hybrid-and-migration.md)), Wavelength, VMware Cloud, Amplify, AppSync, AppFlow |
