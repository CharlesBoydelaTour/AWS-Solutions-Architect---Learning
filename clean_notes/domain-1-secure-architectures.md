# Domain 1 — Design Secure Architectures (30%)

> Largest domain. Covers identity & access (Task 1.1), workload/application protection (Task 1.2), and data security controls (Task 1.3).
> Sources: [`../notes/02-fundamentals-of-security.md`](../notes/02-fundamentals-of-security.md), [`../notes/03-vpc-networking.md`](../notes/03-vpc-networking.md) (security layers), [`../notes/06-monitoring-and-observability.md`](../notes/06-monitoring-and-observability.md) (security logging).

---

## 🧭 Guiding principles
- **"Security is Job Zero"** — highest priority, never optional.
- **Identity is the new perimeter** — in cloud, secure *who can do what*, not just the network edge.
- **Strategic framework — Prevent / Detect / Respond / Remediate:**
  - Prevent: IAM, KMS, SG, NACLs · Detect: CloudTrail, CloudWatch, GuardDuty, Config · Respond: EventBridge+Lambda, Security Hub · Remediate: Lambda, Systems Manager, Config Rules.

### ⭐ The 7 Security Design Principles (Well-Architected)
1. **Least privilege** (deny by default; reduce long-term credentials).
2. **Traceability** (monitor, alert, audit in real time).
3. **Secure all layers** (defense in depth — network + app + data).
4. **Automate security** (build into IaC; auto-detect/respond; game days).
5. **Protect data in transit and at rest** (TLS + KMS; tag by sensitivity).
6. **Prepare for security events** (incident response plan, game days).
7. **Minimize attack surface** (Auto Scaling + CloudFront absorb DDoS; fewer exposed endpoints).

---

# Task 1.1 — Design secure access to AWS resources

## IAM — the core
- Controls **who can access what**. **Authentication** = "are you who you say?" · **Authorization** = "are you allowed?"
- **IAM is globally scoped** (not Region-specific) — same identities/policies everywhere.

### The 4 building blocks
| Component | What it is |
|---|---|
| **User** | Person or app; long-term credentials (password, access keys) |
| **Group** | Collection of users sharing permissions. *Cannot* be a principal |
| **Role** | Set of permissions *assumed temporarily* by users/services; **no long-term creds** (uses STS) |
| **Policy** | JSON document defining allow/deny on actions/resources |

### Protecting the root user
- Root = unrestricted access (email + password for console; access keys for CLI/API).
- Best practices: **strong password, enable MFA, never share, delete root access keys, create IAM user for daily admin, lock root away**.
- **MFA** = combine 2+ of: something you *know* (password), *have* (TOTP/token), *are* (biometric). AWS recommends **FIDO security keys** as most secure.

## ⭐ IAM Policies (JSON)
### Evaluation logic (memorize)
1. **Explicit DENY** always wins → 2. **Explicit ALLOW** grants (if no deny) → 3. **Implicit DENY** by default.

### Policy elements
| Element | Required? | Purpose |
|---|---|---|
| **Effect** | ✅ | `Allow` / `Deny` |
| **Action** | ✅ | e.g., `ec2:DescribeInstances` |
| **Resource** | ✅ | ARN or `*` |
| **Principal** | ⚠️ resource policies only | Who it applies to |
| **Condition** | ❌ optional | When it applies (e.g., `aws:SourceIp`, `aws:MultiFactorAuthPresent`) |

### Policy types
| Type | Attached to | Use case |
|---|---|---|
| **Identity-based** | users/groups/roles | "What can this identity do?" |
| **Resource-based** | resource (S3, SNS, Lambda) | "Who can access this resource?" (needs `Principal`) |
| **Service Control Policy (SCP)** | Org OU/account | **Max permission ceiling** — constrains even root |
| **ACL** | S3/network | Cross-account; not JSON |

## ⭐ IAM Roles — temporary access (preferred)
- Flow: **trust policy** (who can assume) + **permission policy** (what it can do) → caller calls **STS `AssumeRole`** → temporary credentials that auto-expire.
- Patterns: temporary elevated access, **service-to-service** (Lambda→S3), **cross-account**, **federated user**, programmatic.
- **Trust policy** = "WHO can assume?" (has `Principal`); **Permission policy** = "what can it DO?" (has `Action`+`Resource`).

### Service-to-service access (same account)
- **Resource-based policy** on target — simpler, but only for services that support it.
- **IAM role on caller** — works with all services, no creds in code → **AWS-preferred** (e.g., Lambda execution role, EC2 instance role).

### Cross-account access
- **Resource policy** approach — needs **both** sides (resource policy in B grants + identity policy in A allows). Use `aws:SourceAccount` to prevent the **confused deputy** problem.
- **Role assumption** approach — B trusts A; A calls `sts:AssumeRole` → temp creds. Works with all services.
- Mental model: resource policy = "I let you in"; role assumption = "become someone with access."

## Federation (external IdPs)
- Use existing corporate identities (AD, Okta, Entra ID) — no separate IAM users.
- **SAML 2.0** (enterprise) or **OIDC** (cloud-native). Map IdP attributes → IAM roles per job function.
- Benefits: no credential proliferation, fine-grained access, compliance (HIPAA/GDPR), temp creds via STS.

## ⭐ Multi-account strategy & governance
- **Why multiple accounts:** security isolation, reduce blast radius, compliance, env boundaries, data sovereignty. **Group by security context, NOT org chart.**
- **3-core-OU baseline:** Infrastructure/Shared Services · Dev & Test · Production.
- **AWS Organizations** — central multi-account management, grouped into OUs; **consolidated billing**.
- **SCPs** — max permission **ceiling**; **even root is constrained**; SCPs *filter*, don't *grant* → effective perms = **SCP ∩ IAM**. Use to restrict Regions/services, prevent `cloudtrail:StopLogging`.
- **Control Tower** — automated, governed **multi-account landing zone** (account vending, baseline guardrails).
- **IAM Identity Center** (formerly SSO) — central **workforce SSO** across many accounts + SaaS; integrates with Organizations + external IdPs.
- **Cloud Adoption Framework (CAF)** — Governance + Security perspectives; governance = guardrails that let you move *faster* safely.

### Policy evaluation chain (a request must pass ALL)
`Request → SCP (org max) → Permissions boundary (max) → Identity/resource policy (grant) → ✅`. Any explicit **Deny** anywhere → ❌.

### Identity decision tree
- Human, single account → **IAM User** · many/external → **Federated (SAML/OIDC)**.
- AWS service → **IAM Role** with service trust policy.
- Cross-account → resource policy (one resource) or **role assumption** (many).
- Workforce SSO across accounts → **IAM Identity Center**.

---

# Task 1.2 — Design secure workloads and applications

## VPC network security (defense in depth)
| | **Security Group (SG)** | **Network ACL (NACL)** |
|---|---|---|
| Level | Instance (ENI) | Subnet |
| Stateful? | ✅ Yes (return auto-allowed) | ❌ No (allow inbound *and* outbound separately) |
| Rules | Allow only | Allow + Deny |
| Default | Block inbound, allow outbound | Default NACL allow all; custom NACL deny all |
| Evaluation | All rules together | Numbered, lowest # wins |
| Reusable | ✅ (SG-to-SG references) | One per subnet |

- **Security Group chaining (3-tier):** ALB-SG (80/443 from 0.0.0.0/0) → Web-SG (from ALB-SG) → App-SG (from Web-SG) → DB-SG (from App-SG). Each tier only accepts the layer above → breach isn't lateral.
- **NACL** best as secondary defense (can **deny** specific IPs subnet-wide; SGs can't deny).
- **Subnets are routing boundaries, NOT isolation boundaries** — isolation comes from SGs.
- **L7 filtering** (HTTP method, URL paths, request body) → **AWS WAF**, not SG/NACL.

## ⭐ Application protection — WAF, Shield, Firewall Manager
### DDoS by OSI layer
- **L7** flood HTTP/API · **L6** SSL handshake exhaustion · **L4** SYN flood · **L3** UDP reflection (amplified).

### AWS Shield
| | **Standard** | **Advanced** |
|---|---|---|
| Cost | **Free, automatic (all customers)** | Paid |
| Protects | Common **L3/L4** DDoS | Enhanced L3/4/7, diagnostics, **24/7 DDoS Response Team**, cost protection |
| Best with | **CloudFront + Route 53** | Large/regulated workloads |

### AWS WAF (Layer 7)
- Inspect/filter **HTTP/HTTPS** by content. Attach to **CloudFront, ALB, API Gateway, AppSync, Cognito, App Runner**.
- **Web ACL** = rulebook · **WCU** (start 1,500) · actions **Allow / Block / Count** (Count = test safely).
- Rule statements: geo-match, **rate-based**, IP/CIDR, regex, **SQLi/XSS**, AND/OR/NOT.
- Rule sources: AWS Managed Rules, Marketplace Rules, customer-managed. (Bot Control + Fraud Control are separate paid.)
- Logging: CloudWatch metrics → sampled logs → full logs (CloudWatch Logs/S3/Firehose).
- **GuardDuty + WAF auto-remediation:** GuardDuty detects bad IP → EventBridge → Lambda updates WAF block rule (hours → seconds).

### AWS Firewall Manager
- **Centrally manage WAF/Shield rules across many accounts** (Organizations).

## ⭐ Amazon Cognito (app authentication) — exam trap
- **Cognito = auth/user management for your WEB & MOBILE app end-users** (not AWS resource access).
- **User pools** — user directory, sign-up/sign-in, federated login (Google/Facebook/SAML/OIDC).
- **Identity pools** — grant app users temporary AWS credentials.
- **IAM** = AWS resource access · **Cognito** = app end-users · **IAM Identity Center** = workforce SSO.

## ⭐ AWS Secrets Manager (app credentials)
- Securely store/rotate/retrieve secrets (DB creds, API keys). App fetches via **API call at runtime** → secret not in code.
- **Automatic rotation** via built-in Lambda (Aurora/MySQL/MariaDB/PostgreSQL/Oracle). Staging labels: `AWSPENDING` (new, tested) → `AWSCURRENT` → `AWSPREVIOUS`.
- Canonical pattern: `Client → API Gateway → Lambda → (pull creds) → RDS`.
- **vs SSM Parameter Store:** Secrets Manager = built-in rotation + generation (paid). Parameter Store = simple config/secret storage, no rotation, no extra cost.

## Threat detection services
- **GuardDuty** — ML threat detection on VPC Flow Logs, CloudTrail, DNS logs, EKS/S3 events; detects compromised instances, crypto mining, recon, account compromise.
- **Macie** — discover/classify sensitive data (PII) in S3.
- **VPC endpoints** — private access to AWS services (detail in Domain 3.4); keep traffic off the internet.
- **VPN / Direct Connect** — secure on-prem connections (detail in Domain 3.4).

---

# Task 1.3 — Determine appropriate data security controls

## ⭐ Encryption in transit — ACM & Private CA
- **TLS certificates** establish encrypted HTTPS via **PKI** (trust a shared Certificate Authority).
- **AWS Certificate Manager (ACM)** — create/store/deploy/**auto-renew** public & private TLS certs.
  - Deploys to **ELB (ALB/NLB), CloudFront, API Gateway**; offloads TLS termination.
  - ⭐ **Automatic renewal + redeploy** → no "cert expired" outages.
- **AWS Private CA** — be your own internal CA (root + subordinate); issue private certs for internal apps/IoT; secured by HSMs (FIPS 140-2 L3); IAM-controlled; publishes CRLs to S3.
  - **ACM vs Private CA:** ACM = manage/deploy/auto-renew certs; Private CA = *issue* the private certs (ACM uses it under the hood).

## ⭐⭐ Encryption at rest — AWS KMS
- **KMS = create & control encryption keys**, integrated with most services (S3, EBS, RDS, DynamoDB). Keys in **FIPS 140-2 HSMs**. **Every key use → CloudTrail logged**.
- **Envelope encryption:** root key (never leaves KMS) encrypts a **data key (DEK)**; DEK encrypts your data; store encrypted data + encrypted DEK together.
  - Decrypt: encrypted DEK → KMS → plaintext DEK returned → decrypt data (seamless with right permissions).

### Key types
| Type | Use |
|---|---|
| **Symmetric** (default) | Most AWS encryption; key never leaves AWS unencrypted |
| **Asymmetric** | Public/private (RSA/ECC); sign/verify or encrypt outside AWS |
| **HMAC** | Verify integrity & authenticity (JWTs, tokens) |

### Policies vs Grants
- **Key policies** — resource-based JSON; who can manage / encrypt/decrypt (steady-state).
- **Grants** — temporary, granular, programmatic delegation (time-limited).

### Other KMS features
- **Aliases** auto-point to newest backing key after rotation.
- **Automatic rotation** creates a new backing key; **data is NOT re-encrypted** (old key kept for decrypt).
- **Import your own key material** (BYOK) · **Multi-Region keys (MRK, `mrk-`)** — encrypt in one Region, decrypt in another, no cross-Region calls · MFA enforcement via key policy.
- **KMS vs CloudHSM:** KMS = managed, multi-tenant, default. CloudHSM = **single-tenant** dedicated HSM you fully control (sole-control compliance).

## Data security on storage services
- **S3 encryption:** SSE-S3 (default, AES-256, free), SSE-KMS (control/audit/rotation), SSE-C (customer key), client-side.
- **S3 access control:** IAM identity policies, **bucket policies** (cross-account), ACLs (legacy), **Block Public Access** (on by default), **Access Points**, **Access Analyzer for S3**, **Macie** for PII, PrivateLink for S3.
- **RDS encryption:** KMS (AES-256); covers data, backups, snapshots, replicas. ⚠️ **Can't encrypt an existing unencrypted DB** — migrate via snapshot/replica.

## ⭐ Logging & monitoring for security/compliance
- **Operational vs Security monitoring** — system health (CloudWatch CPU) vs threats/anomalies (GuardDuty). Need both.
- **Security Tooling account (AWS SRA):** dedicated account hosts GuardDuty/Security Hub/CloudTrail as **delegated admins** → attackers in a workload account can't disable detection.
- **Logging requirements:** accurate timestamps (**Amazon Time Sync**), **log integrity** (CloudTrail log file validation + S3 versioning + **Object Lock**), retention (often 1yr+), context enrichment (tags), access controls (separate log reviewers from system managers).
- **Centralized logging:** dedicated logging account; CloudWatch Logs + **Kinesis Data Firehose** subscription filters → **S3** (long-term) + **OpenSearch** (searchable); **SCPs** block disabling logging.
- **Compliance → logging:** PCI DSS (log all access to cardholder data), HIPAA (audit PHI activity), SOC 2 (monitor for violations). CloudTrail + VPC Flow Logs + CloudWatch help satisfy.
- **Tiered logging pattern:** "hundreds of Lambdas, balance visibility vs cost" → full logs only for sensitive-data functions.

---

## 🎯 Domain 1 exam keyword cheat sheet
| Keyword | Answer |
|---|---|
| "EC2 needs S3 access" | **IAM Role on EC2** (not keys in code) |
| "On-prem app needs AWS access" | **IAM Role + STS** / federation |
| "Allow only specific source IPs" | IAM policy **Condition** `aws:SourceIp` |
| "Max permission ceiling across accounts" | **SCP (Organizations)** |
| "SCP grants access" | **FALSE** — SCP is a ceiling; IAM grants |
| "Governed multi-account landing zone" | **Control Tower** |
| "SSO across many accounts for employees" | **IAM Identity Center** |
| "Mobile/web app user sign-in" | **Cognito user pools** |
| "Hospital staff use existing logins" | **SAML 2.0 federation** |
| "Encrypt data at rest / manage keys" | **KMS** |
| "Encrypt in transit / auto-renew TLS certs" | **ACM** |
| "Run our own private CA" | **AWS Private CA** |
| "Auto-rotate DB credentials" | **Secrets Manager** |
| "Store config/secret cheaply, no rotation" | **SSM Parameter Store** |
| "Block SQLi/XSS / geo / rate-limit HTTP" | **WAF** |
| "Free automatic DDoS protection" | **Shield Standard** |
| "Managed DDoS + 24/7 team" | **Shield Advanced** |
| "Centrally manage WAF/Shield across accounts" | **Firewall Manager** |
| "Detect public S3 buckets" | **Access Analyzer / Block Public Access** |
| "Discover PII in S3" | **Macie** |
| "Who deleted this resource?" | **CloudTrail** |
| "Tamper-proof logs" | **CloudTrail log validation + S3 Object Lock** |
| "Single-tenant dedicated HSM" | **CloudHSM** (vs KMS) |
| "Block specific IP subnet-wide" | **NACL** (SGs can't deny) |

## 🤔 Common gotchas
1. **DENY always wins**; default is implicit deny.
2. **SCPs don't grant** — effective perms = SCP ∩ IAM; even root is bound.
3. **Cognito ≠ IAM** — Cognito for app users, IAM for AWS resources.
4. **KMS rotation does NOT re-encrypt** existing data; root key never leaves KMS.
5. **Can't encrypt an existing unencrypted RDS DB** — migrate via snapshot/replica.
6. **CloudTrail must be enabled in all Regions** (or org trail); data events are off by default.
7. **Subnets aren't isolation** — use Security Groups.
8. **Secrets Manager rotates; Parameter Store doesn't** (build it yourself).
