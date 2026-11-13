# PeerPass Project Rules & Guidelines

## 1. Feature & Function Preservation Invariant
* **Strict Preservation:** Never delete, disable, strip, deprecate, or remove any existing feature, function, workflow, or third-party integration from this codebase without explicit, prior user approval.
* **Resilient Debugging Over Feature Removal:** When encountering errors, external restrictions, or API rate limits (e.g., SMTP delivery issues, database schema mismatches), fix the underlying issue or provide graceful non-blocking fallbacks. Do NOT eliminate, bypass, or dumb down the feature itself.
* **Mandatory Confirmation for Deprecations:** If refactoring or restructuring code, always verify that all existing capabilities (auth steps, filters, modal triggers, database sync, storage caches) are preserved in the refactored architecture. If a feature appears obsolete or blocking, propose its modification or removal to the user and wait for explicit confirmation before making changes.

## 2. Minimalist UI & Information Density Invariant
* **Strict Minimalism:** Default to minimal, clean, and distraction-free UI interfaces. Display only the essential information, inputs, and primary actions necessary for the user to complete their task.
* **No Fluff or Decorative Redundancy:** Do NOT add unrequested marketing taglines, explanatory subtitles, verbose badge headers, or redundant tab toggles unless explicitly requested by the user.
* **Concise Action & Button Labels:** Keep button and action text short, direct, and imperative (e.g., `"Sign In"` instead of `"Sign In to Campus Hub"`, `"Send Code"` instead of `"Send 6-Digit Verification Code"`, `"Verify"` instead of `"Verify & Continue to Profile Setup"`).
* **Clean Input Labels:** Keep form field labels concise and self-explanatory without bracketed format or digit hints (e.g., `"Verification Code"` instead of `"Verification Code (6 to 8 digits)"`), unless validation feedback is triggered.

