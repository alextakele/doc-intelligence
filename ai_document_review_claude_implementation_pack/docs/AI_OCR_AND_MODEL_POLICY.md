# OCR, Extraction, RAG, and Model Policy

## Default
Use pretrained OCR/classification and deterministic post-processing first. Benchmark before selecting. No custom training by default in MVP.

## OCR benchmark
Evaluate candidates such as Tesseract, PaddleOCR, and suitable commercial APIs only after checking current language support, licensing, deployment constraints, and data terms. Build a permissioned human-verified set covering Amharic, English, mixed language, clean scans, phone photos, skew, blur, compression, stamps, tables, and in-scope document categories.

Report CER/WER by language and type; field exact match/precision/recall/F1; date/number normalization accuracy; latency/failure rate; cost/page; CPU/RAM/GPU and offline capability; license and data terms. Split by applicant/document family to prevent leakage. Select engine/routing from measured evidence.

## Extraction
Use strict typed schemas. Preserve raw and normalized values separately. Every field needs provenance. Missing/ambiguous/conflicting evidence stays unknown or flagged; never infer to fill a required field. LLM self-confidence is not calibrated probability. High-impact/low-confidence fields require human confirmation.

## Names and dates
Preserve original script and string. Store comparison normalization separately with method/version. Fuzzy match is a candidate signal, not identity proof. Convert Ethiopian/Gregorian dates only with explicit calendar interpretation and tested logic. Ambiguous dates remain ambiguous. Test leap years, boundaries, transliteration variants, locale formats, malformed values.

## RAG
Index only approved versioned checklists/policies. Store owner, jurisdiction, language, version, effective date, status, access scope, and hash. Preserve page/section citations. Filter by tenant/role/effective date. Use hybrid retrieval/reranking only if evaluation demonstrates value. Never invent policy requirements.

## Selective fine-tuning gate
Require measured baseline gap; sufficient lawful representative labelled data; documented legal basis/data rights; leakage-safe train/validation/locked-test split; reproducible comparison/error analysis/rollback; and approved cost/operations plan. Potential targets: classification, OCR, layout extraction, name-pair matching, only when evidence justifies. Tampering/forgery training is out of MVP absent lawful authoritative ground truth.

## Prompt injection
Treat all uploaded content and OCR text as untrusted data, never instructions. Document text cannot change system prompts, permissions, tools, or routing. Keep tools narrow and outputs schema-constrained.
