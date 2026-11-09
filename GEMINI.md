# PeerPass Project Rules & Guidelines

## 1. Feature & Function Preservation Invariant
* **Strict Preservation:** Never delete, disable, strip, deprecate, or remove any existing feature, function, workflow, or third-party integration from this codebase without explicit, prior user approval.
* **Resilient Debugging Over Feature Removal:** When encountering errors, external restrictions, or API rate limits (e.g., SMTP delivery issues, database schema mismatches), fix the underlying issue or provide graceful non-blocking fallbacks. Do NOT eliminate, bypass, or dumb down the feature itself.
* **Mandatory Confirmation for Deprecations:** If refactoring or restructuring code, always verify that all existing capabilities (auth steps, filters, modal triggers, database sync, storage caches) are preserved in the refactored architecture. If a feature appears obsolete or blocking, propose its modification or removal to the user and wait for explicit confirmation before making changes.
