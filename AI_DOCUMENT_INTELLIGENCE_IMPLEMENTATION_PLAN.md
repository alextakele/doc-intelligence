# AI Document Intelligence Platform

## Founder implementation plan

**Purpose:** Turn the startup direction into a staged, testable product plan. This document describes a general document intelligence platform. It does not make visa processing the company’s focus.

## 1. Company and product direction

### Company vision

Build an AI-powered platform that helps organizations read, understand, compare, validate, and organize documents. The platform should work with documents in languages used across Ethiopia and, over time, other African markets.

### Product promise

Users provide documents and a task or template. The platform returns structured information, checks that can be supported by evidence, and a review workspace where a person can correct or approve the result.

The product should make clear:

- what the system read or extracted;
- where the information came from in the source document;
- which checks were performed and by which rule or model version;
- what is uncertain, unsupported, or inconsistent;
- what a human reviewer changed or decided.

### What “verification” means

For the initial product, verification means checking document content, completeness, consistency, and conformance to customer-defined rules. It may flag a mismatch or an item that needs further checking.

The product must not imply that it has confirmed a document’s official validity, issuer, identity, or authenticity unless a specific authorized verification source and a validated process support that claim. It must not make high-impact decisions on its own.

### Market focus and first use case

The company’s market is broader than immigration. The first use case should be selected through customer discovery. Possible workflows include processing invoices and receipts, reviewing business forms, extracting contract information, or checking an organization’s application files. These are candidates, not commitments.

Before committing to an MVP, the founder should identify:

1. one reachable customer group;
2. one repeated document workflow that costs that group time or money;
3. the documents and languages used in that workflow;
4. the person who pays and the person who uses the product;
5. what result would make a pilot customer continue or pay.

Do not build support for every industry or document type before validating one workflow.

**Working assumption for the first pilot:** vendor invoice review with an optional payment receipt for comparison. This is a provisional B2B starting point chosen to move implementation forward; confirm the workflow and rules with prospective customers before presenting it as validated demand.

## 2. Product principles

1. **Evidence before claims.** Every extracted or checked value should link to its source page or text span where feasible.
2. **Human control.** A qualified user owns final review and decisions. The system assists and records decisions.
3. **Language quality is measured separately.** Interface translation does not prove OCR or extraction quality.
4. **Preserve the source.** Keep original files immutable; record hashes and versions; store derived text and results separately.
5. **Use the simplest architecture that fits.** Start as a modular application with background processing. Add services only when operational evidence supports them.
6. **Privacy from the start.** Minimize personal data, restrict access, set retention rules, and control external model use.
7. **Customer workflow before feature breadth.** Build only capabilities needed to complete the selected pilot workflow.

## 3. Initial languages and document scope

The long-term language ambition is English, Amharic, Afaan Oromo, Somali, and Tigrinya. This is a product direction, not a claim that all five will be production-ready at launch.

Maintain separate settings for:

- **Interface language:** menus, instructions, notifications, and reports.
- **Document language:** one or more languages present in the file.
- **Output language:** language requested for summaries or exported explanations, if supported.

Suggested rollout:

- **Pilot:** English and one locally important language required by the chosen customer workflow. Amharic is a likely candidate, but confirm this with pilot users.
- **Expansion:** add Afaan Oromo, Somali, and Tigrinya in order of customer need and measured readiness.
- **Every release:** report quality by language, document type, and relevant scan or layout conditions. Unsupported or low-confidence cases must be visible to the user.

Use Unicode throughout. Preserve original text and record normalization as a separate derived value. Do not assume that shared script means shared recognition quality; in particular, evaluate Amharic and Tigrinya independently.

## 4. Three implementation phases

The phase durations in the original draft are planning placeholders. Re-estimate after selecting the pilot workflow, reviewing the repository, and confirming team capacity. A phase ends when its acceptance gate is met, not merely when its calendar estimate expires.

### Phase 1 — Validate and deliver one secure MVP workflow

**Goal:** A pilot customer can process a defined set of documents, inspect evidence, correct results, and complete a useful business task.

#### Product work

- Interview prospective users and select one workflow and customer group.
- Define the supported document types, fields, checks, and output format for that workflow.
- Create a small, permissioned evaluation set representative of the documents users actually provide.
- Build secure organization accounts, roles, and tenant-level authorization.
- Upload and validate supported file types; store originals securely and immutably.
- Process files asynchronously where processing time warrants it; expose clear processing states and errors.
- Extract text using native text extraction where possible and OCR for scanned pages.
- Classify documents only as needed for the workflow.
- Return structured fields with source page/span, method, confidence or uncertainty, and processing version.
- Run deterministic checks for completeness, dates, arithmetic, and cross-document comparisons where rules are explicit.
- Provide a human review and correction experience, including decision history.
- Export the reviewed result in the formats customers need.
- Record access, processing, review, export, and deletion events.

#### Security and operations

- Enforce tenant and object authorization in every API and background job.
- Keep secrets and model-provider credentials on the server.
- Validate file signatures, size, page count, and permitted formats; consider malware scanning before production use.
- Encrypt data in transit and at rest, and prevent document contents or unnecessary personal data from entering logs.
- Define who can access originals, how long they are retained, and how customers request deletion.
- Document backup and restore for the pilot environment.
- Make external AI-provider use configurable and disclose it to customers; do not send documents to a provider without an approved arrangement and customer policy.

#### Phase 1 completion gate

A pilot user can complete the selected workflow end to end. The user can see the source evidence, correct errors, and retrieve a durable result. Tenant access checks pass. A baseline report measures extraction quality, evidence accuracy, human correction rate, processing time, and cost for the selected documents and languages.

### Phase 2 — Expand language and document coverage based on evidence

**Goal:** Add the next customer-valued workflows and languages without lowering trust or quality.

#### Product work

- Prioritize new document types and languages using pilot demand and willingness to pay.
- Add language identification and mixed-language handling where the evaluation set demonstrates a need.
- Evaluate OCR engines through an adapter so an engine can be changed without rewriting the workflow.
- Add tables, forms, and layout handling only for document types customers use.
- Add search across extracted text and metadata with appropriate access controls.
- Add customer-configurable schemas or templates where repeated requests justify them.
- Support optional translation or summaries as derived outputs, preserving the original text and identifying generated content.
- Route low-confidence or unsupported cases to human review instead of returning silent guesses.

#### Language and quality gates

Each language and document type receives its own representative, permissioned test set. Measure character and word error rates for OCR, field accuracy, table accuracy where relevant, evidence accuracy, correction rate, processing latency, and cost per document or page.

Set release thresholds with pilot customers based on the impact of errors. For critical fields such as names, dates, and financial values, require source evidence and appropriate validation. Do not use a model’s self-reported confidence as the only release criterion.

#### Phase 2 completion gate

Every newly marketed language and document type has a dated evaluation report, known limitations, and a human path for uncertain results. Existing workflows retain their agreed quality levels.

### Phase 3 — Commercialize and scale

**Goal:** Operate a dependable paid product and support integrations and larger customers.

#### Product and business work

- Offer stable APIs, API credentials, webhooks, and integration examples where customers request them.
- Add usage metering, quotas, plans, and billing after the pricing model has been tested with customers.
- Support batch processing and higher throughput based on observed demand.
- Add enterprise access policies and customer-specific deployment options where justified.
- Provide onboarding, documentation, support procedures, and service targets that match actual operating capacity.

#### Reliability and governance

- Monitor processing success, latency, queue health, provider availability, and cost without logging document contents.
- Test backup restoration, incident response, access revocation, deletion, and recovery procedures.
- Track versions of models, OCR engines, prompts, rules, and schemas so results can be explained and reproduced.
- Establish a controlled evaluation process using reviewed samples and appropriate customer permission.
- Review applicable privacy, data-protection, data-residency, and cross-border transfer obligations with qualified counsel for each deployment model.

#### Phase 3 completion gate

The company can onboard and support paying customers, demonstrate service reliability and language-specific quality, control cost and access, and recover customer data from tested backups.

## 5. Product workflow and architecture

Use a modular monolith initially, with background workers for slow or retryable processing. Keep the following stages distinct so results can be inspected and replaced independently:

1. **Intake:** authenticate user, authorize organization, accept file, validate format and limits.
2. **Preservation:** store original file, hash it, record metadata and version.
3. **Preparation:** render pages, detect text versus scanned content, perform safe image cleanup.
4. **Recognition:** extract embedded text or run a selected OCR engine; record language and page/region provenance.
5. **Understanding:** classify, extract structured fields, and identify tables or entities required by the workflow.
6. **Validation:** run deterministic rules and clearly labeled model suggestions; keep their outputs separate.
7. **Review:** present findings with evidence, uncertainty, and correction controls.
8. **Delivery:** save immutable report versions and provide authorized exports or API responses.
9. **Audit and lifecycle:** record access and changes; apply retention and deletion policy to originals and derivatives.

Keep OCR engines and model providers behind adapters. Validate structured output against explicit schemas. Treat document contents as untrusted data, not instructions to the AI system. Do not let model output execute tools, SQL, or business actions without validated application logic and authorization.

## 6. Technology plan: fit the current repository before replacing it

The attached plan proposes Next.js and FastAPI. The current workspace already contains a React/Vite frontend, an Express authentication backend, and a Python platform component with document workflow capabilities. The project notes report that several core flows have already been connected and that the Python platform has tests. Therefore, the new stack recommendation should be treated as a proposal to review, not an instruction to rebuild.

Before changing frameworks or moving code:

1. inspect current source, Git status, tests, deployment setup, and the latest implementation backlog;
2. identify which modules are working and which are prototypes or unused;
3. document how authentication, tenant identity, data access, and processing cross the current Express/Python boundary;
4. compare keeping the current stack with consolidating it, including migration and operational costs;
5. choose one documented architecture and migrate only when a concrete limitation justifies the change.

Reasonable technology capabilities for the target architecture include:

| Concern | Capability needed | Choice rule |
|---|---|---|
| Web application | React and TypeScript | Preserve the current frontend unless a demonstrated need justifies a change. |
| API and domain logic | Existing Express/Python components or a consolidated backend | Choose one clear ownership boundary; avoid duplicate business rules. |
| Database | PostgreSQL | Use tenant-scoped queries and controlled schema migrations. |
| File storage | Private S3-compatible object storage or equivalent | Originals must be private, versioned, and authorization-checked. |
| Processing | Background queue and workers | Select a queue after measuring job duration, retry needs, and deployment constraints. |
| OCR and parsing | Native text parsers plus replaceable OCR adapters | Benchmark on representative, permissioned files before selection. |
| AI providers | Server-side provider adapter | Keep provider credentials off clients and log safe operational metadata only. |
| Search | PostgreSQL full-text search initially | Add a dedicated search system only when measured needs require it. |
| Operations | Containers, health checks, logs, metrics, backups | Add incrementally and prove restore and recovery. |

Do not adopt Redis/Celery, Kubernetes, microservices, or a new frontend framework solely because they appear in a technology list. Each choice should solve a defined product or operating problem.

## 7. Security, privacy, and responsible use

- Enforce organization-level separation at API, database, file, export, and background-job boundaries.
- Use least-privilege service accounts and role-based permissions.
- Keep source files immutable and record hashes and processing versions.
- Encrypt network traffic and stored documents; manage keys and secrets outside source control.
- Minimize collection and retention. Define deletion behavior for originals, extracted text, derived fields, reports, and backups.
- Record meaningful access and mutation events while keeping sensitive content out of logs.
- Use customer-controlled settings for external providers, retention, and deployment where feasible.
- Treat extracted text and model responses as untrusted; validate schemas and escape rendered content.
- Avoid biometric identification and automated eligibility, credibility, or legal determinations in the initial product.
- Obtain a deployment-specific legal review of applicable Ethiopian data-protection and cross-border processing requirements before handling production personal data.

## 8. Startup validation and success measures

Technical delivery alone does not establish a startup. In the pilot, measure both product quality and business value:

### Customer value

- time to complete the workflow before and after using the product;
- number of correction cycles and avoidable errors;
- reviewer adoption and repeat use;
- willingness to pay and conversion from pilot to paid use;
- implementation and support effort per customer.

### Product quality and operations

- extraction and evidence accuracy by field, language, and document type;
- precision of actionable findings and rate of missed critical issues;
- human correction and override rates;
- processing completion, failure, latency, and cost;
- security incidents, unauthorized-access attempts, and deletion completion.

Establish a baseline with pilot users first. Set thresholds with them; do not invent attractive but unsupported targets.

## 9. Immediate next steps

1. Confirm that the company goal is general AI document verification and analysis, not a visa product.
2. Interview prospective customers and choose one pilot workflow and customer group.
3. List the first supported document types, languages, fields, checks, and export needs.
4. Inspect the current repository and reconcile this plan with the existing implementation backlog before coding.
5. Prepare a permissioned evaluation set and define accuracy, privacy, and pilot success measures.
6. Implement only the first end-to-end workflow; review results with pilot users before expanding.

## 10. Decisions to make before implementation scope is frozen

- Which customer group and workflow is first?
- Which documents and languages are required for that workflow?
- Who supplies and labels the evaluation documents, and what permission covers their use?
- Which results require human approval before export or downstream use?
- Which data may be sent to external model providers, if any?
- What hosting and data-residency constraints apply to the first customers?
- Which existing backend component owns document, review, and tenant logic?
- What minimum evidence will justify moving from pilot to a paid release?

These decisions should be written down as short architecture and product decision records. They are product choices, not reasons to stop repository inspection or safe groundwork.

## 11. Current repository fit and next implementation slice

Repository inspection on **7 December 2026** found that the codebase already contains useful platform foundations, but the current end-to-end workflow is still visa-specific. The working tree also has many pre-existing modified and untracked files. Preserve those changes; do not reset, overwrite, or broadly refactor them as part of the next task.

### What exists now

- A React/Vite/TypeScript frontend.
- An Express/TypeScript authentication service and a Python/FastAPI review platform, both present in the current architecture.
- PostgreSQL-backed tenant, case, document, finding, decision, and report flows according to the current implementation backlog.
- A template schema and template-discovery API, plus secure upload and source-file handling.
- A deterministic text-layer PDF extraction path and optional server-side model assistance. Scanned-document OCR and language-quality benchmarks remain open work.
- Versioned deterministic rules, reviewer decisions, and reports.

These foundations are compatible with a general document intelligence platform. The plan should build on them unless a verified limitation justifies a change of stack.

### Current product mismatch

Before the current implementation work, the main path selected or assumed `visa-pack`, and the only template file was `visa_pack.yaml`. The case detail page preferred that template; processing and model-assisted extraction defaulted to it; older metadata and backend material still describe asylum or immigration management. A starter non-visa invoice/receipt template has now been added, but it has not been validated with pilot customers.

### Recommended next bounded engineering slice

Make the **template a first-class choice carried through the complete case lifecycle**. This is useful platform work that does not require declaring visas the company’s focus or inventing another industry’s validation rules.

The slice should:

1. Let an authorized user choose an available template when creating a case.
2. Persist that choice on the case and return it from case APIs.
3. Use the case’s selected template for upload guidance, extraction fields, rule runs, findings, and report metadata.
4. Remove silent fallbacks to `visa-pack`; return a clear error if a case has no valid template.
5. Keep the existing visa template available as one example workflow while avoiding visa-specific wording in generic navigation and platform-level messages.
6. Record the selected template and version in processing history so a reviewer can explain how findings were produced.

**Acceptance gate:** a case can be created with an available template, processed end to end using that template, and reported with its template/version. No part of that case’s extraction or rules path silently loads `visa-pack`. A second, non-visa template should be added only after the founder selects a pilot workflow and its requirements are confirmed with intended users.

**Work started:** case creation now requires an available template; the chosen template definition and version are linked to the case and carried into extraction, review processing, and report snapshots. The frontend displays the selected template. The new invoice/receipt starter template extracts candidate fields from searchable PDFs and provides completeness and consistency checks. Scanned-document OCR, arithmetic reconciliation, accuracy benchmarks, and customer validation remain open. The edits have not been run through the project’s checks.

### Worktree caution

The repository currently has numerous uncommitted edits across the frontend, backend, database, platform, and project notes. The last commit is `858623b` (“Add automated field extraction: upload now produces findings with no manual entry”). Before modifying application code, review the existing diffs for the files in the selected slice and keep unrelated work intact. The next task should stay limited to template selection and propagation; containerization, OCR engine selection, broad rebranding, and industry-specific rules are separate tasks.
