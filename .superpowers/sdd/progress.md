# SDD ledger — plan: docs/superpowers/plans/2026-08-06-claude-api-console-usage-tracking.md

**Status:** In progress

## Tasks

- [ ] Task 1: Console API Types & Client
- [ ] Task 2: Credential Storage & Auth Integration
- [ ] Task 3: Integrate Console Polling into Rate-Limit Service
- [ ] Task 4: Renderer State & Redux Integration
- [ ] Task 5: Console Balance UI Component for Rate-Limit Panel
- [ ] Task 6: Console Credentials Settings Component
- [ ] Task 7: Integration Testing & Manual Verification

## Progress

### Task 1: Console API Types & Client

Implementer: ✓ DONE (commit 08a3d4ad3)
Reviewer: ❌ Critical + Important findings

**Fix Round 1/5:**
Findings:
1. CRITICAL: URL construction with leading slash drops endpoint path segment
   - `new URL('/organizations/balance', 'https://console.claude.ai/api')` → `https://console.claude.ai/organizations/balance` (loses `/api`)
   - Fix: build path relative to base with trailing slash
2. IMPORTANT: ConsoleBalanceFetcher not tested; only type structure tested
   - Add test mocking net.fetch, verify URL/headers/timeout/response mapping per claude-fetcher.test.ts pattern
3. IMPORTANT: Unchecked String()/Number() coercion hides malformed responses
   - Validate required fields, throw on type mismatch instead of coercing undefined/NaN

Implementer fixed all issues (commit cbd824b74)
Re-reviewer: ✅ All findings addressed, no regressions

**Task 1: complete** (commits 08a3d4ad3..cbd824b74, review clean)

---

### Task 2: Credential Storage & Auth Integration

Implementer: ✓ DONE (commit 619853363)
Reviewer: ❌ Critical + Important findings

**Fix Round 1/5:**
Findings:

CRITICAL:
1. keytar not installed in package.json - feature is silent no-op
   - setConsoleCredential silently fails (no-op via optional chaining)
   - Use Electron's safeStorage instead (like openai-api-key-store.ts, minimax-cookie-store.ts, plugin-secrets-store.ts)
2. Reinvents credential storage instead of following proven codebase pattern
   - Codebase uses safeStorage.encryptString/decryptString with atomic file write
   - Recommend refactor to match openai-api-key-store.ts pattern

IMPORTANT:
3. PreloadApi type contract not extended
   - No console entry in src/preload/api-types.ts
   - Need to add console to PreloadApi and annotate preload block with satisfies PreloadApi['console']
4. IPC channel naming wrong
   - Used: console.setCredential (dot)
   - Should use: consoleCredentials:setCredential (colon, matching codebase convention)
   - 342 other handlers use namespace:action pattern
5. No test coverage
   - minimax-credentials has test file
   - Add tests for the handlers and safeStorage fallback path

Implementer fixed all critical issues (commit dc045231a)
Re-reviewer: ✅ Findings 1-4 fully addressed, ⚠️ Finding 5 partially addressed

**Fix Round 2/5:**
Finding 5 follow-up: Handler tests added, but storage layer tests missing
- Missing: safeStorage.isEncryptionAvailable() === false path test
- Missing: encrypt/decrypt round-trip test
- Missing: empty apiKey validation test
- Also minor: no atomic write (writeFileAtomically) like sibling code

Implementer added 10 storage layer tests (commit 2dd682ada)
Final re-reviewer: ✅ All 6 missing paths covered, no regressions

**Task 2: complete** (commits 619853363..2dd682ada, review clean - after 2 fix rounds)
