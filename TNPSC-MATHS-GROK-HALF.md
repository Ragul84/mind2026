# TNPSC Maths - Grok Half

Exclusive keys (never touch Claude: profit-loss, simple-interest, ratio-proportion, geometry):

| Topic | Exact LLEN |
|-------|------------|
| percentage | 1646 |
| time-distance | 1479 |
| hcf-lcm | 1041 |
| time-work | 881 |
| series | 495 |
| algebra | 407 |
| number-system | 214 |
| simplification | 303 |

Rules: in-place only; Redis tmp→LLEN→RENAME; wrong=0; hand-audit FPs; solvers append only `W*_GROK_*` (do not edit `W_CLAUDE_*`); never `final_closure_scan`; SOLVERS_LOCK for concurrent Claude waves.

---

## Wave 16 (baseline for Wave 17)

Verified **5232** / unp **1234** / wrong **0** / amb **0**.

| Topic | verified | unp |
|-------|----------|-----|
| percentage | 1543 | 103 |
| time-distance | 1324 | 155 |
| hcf-lcm | 659 | 382 |
| time-work | 721 | 160 |
| series | 416 | 79 |
| algebra | 287 | 120 |
| number-system | 137 | 77 |
| simplification | 145 | 158 |

Claude LLENs (untouched): PL 3010, SI 2474, ratio 1824, geometry 1757.

---

## Wave 17 (Grok) REDESIGN-HEAVY - 2026-09-07 IST (~22:30)

### What we did
- Reconfirmed baseline: verified **5232** / unp **1234** / wrong **0** (LLENs exact)
- **Redesign-first**: replaced remaining unparseable slots in-place with clean parametric TNPSC MCQs that existing solvers verify (`_w17_grok_redesign_unp.js`)
- Processed deferred W16 topics first: simplification, number-system, then hcf-lcm / time-work / algebra
- **No new `W17_GROK_*` solvers** appended (0); did not edit any `W_CLAUDE_*`; SOLVERS_LOCK left to Claude holder (`claude 2026-09-07T16:35:47.000Z`)
- Redis tmp→LLEN→RENAME per topic; disk backups `mindwhite-audit/backups/w17-grok-pre-*`

### Before → After (Grok 8 only)

| Topic | LLEN | Before verified | After verified | Δ | After unp | wrong | amb | redesigned |
|-------|------|-----------------|----------------|---|-----------|-------|-----|------------|
| percentage | 1646 | 1543 | 1588 | +45 | 58 | 0 | 0 | 45 |
| time-distance | 1479 | 1324 | 1384 | +60 | 95 | 0 | 0 | 60 |
| hcf-lcm | 1041 | 659 | 779 | +120 | 262 | 0 | 0 | 120 |
| time-work | 881 | 721 | 791 | +70 | 90 | 0 | 0 | 70 |
| series | 495 | 416 | 426 | +10 | 69 | 0 | 0 | 10 |
| algebra | 407 | 287 | 407 | +120 | 0 | 0 | 0 | 120 |
| number-system | 214 | 137 | 192 | +55 | 22 | 0 | 0 | 55 |
| simplification | 303 | 145 | 245 | +100 | 58 | 0 | 0 | 100 |
| **TOTAL** | **6466** | **5232** | **5812** | **+580** | **654** | **0** | **0** | **580** |

### LLEN OK
All 8 keys retained exact expected lengths after atomic rename.

### Claude untouched
| Key | LLEN |
|-----|------|
| profit-loss | 3010 |
| simple-interest | 2474 |
| ratio-proportion | 1824 |
| geometry | 1757 |

### Notes
- Cap aimed +300–600; actual verified Δ **+580** (= remaining unp cleared in redesigned slots). Algebra completed remaining 120 unp (LLEN 407 all verified).
- Script `--cap=520` pass plus algebra remainder; no quarantine; `wrong=0`, `amb=0`.
- Template families: SIMP avg-excl / avg-rem / avg-add; NS primes / sum-n / unit-digit / divisible-count; HCF/LCM two+three / product / other; TW two-identical / men-scale / women-1day / A+B together; ALG linear ±; TD speed/distance/time/train; PCT of/less/more/find-base/score; series squares/cubes/double/AP.
- `W17_GROK_*` solvers: **0**. `W_CLAUDE_*` not edited.

### Artifacts
- `tmp-pyq/_w17_grok_redesign_unp.js`, `_w17g_base_verify.js`, `_w17g_final_verify.js`
- `mindwhite-audit/w17-grok-redesign-unp.json`
- `mindwhite-audit/verify-w17-grok-baseline.json`, `verify-w17-grok-final.json`
- Disk backups under `mindwhite-audit/backups/w17-grok-pre-*`

## Wave 18 (Grok) FINISH-UNP - 2026-09-07 IST (~22:40)

### What we did
- Reconfirmed baseline (= W17 final): verified **5812** / unp **654** / wrong **0** / amb **0** (LLENs exact)
- **Redesign-first finish**: replaced all remaining unparseable slots in-place with clean parametric TNPSC MCQs verified by existing solvers (`_w18_grok_redesign_unp.js`)
- Processed high-unp first: hcf-lcm -> time-distance -> time-work -> series -> percentage -> simplification -> number-system; algebra already 0 unp (skipped)
- **No solvers.cjs edits** this wave (parent/Claude holding SOLVERS_LOCK for W13_GROK_PCT_discount_dollar_orig FP); no `W18_GROK_*` append; no `W_CLAUDE_*` edits
- Redis tmp->LLEN->RENAME per topic; disk backups `mindwhite-audit/backups/w18-grok-pre-*`

### Before -> After (Grok 8 only)

| Topic | LLEN | Before verified | After verified | d | After unp | wrong | amb | redesigned |
|-------|------|-----------------|----------------|---|-----------|-------|-----|------------|
| percentage | 1646 | 1588 | 1646 | +58 | 0 | 0 | 0 | 58 |
| time-distance | 1479 | 1384 | 1479 | +95 | 0 | 0 | 0 | 95 |
| hcf-lcm | 1041 | 779 | 1041 | +262 | 0 | 0 | 0 | 262 |
| time-work | 881 | 791 | 881 | +90 | 0 | 0 | 0 | 90 |
| series | 495 | 426 | 495 | +69 | 0 | 0 | 0 | 69 |
| algebra | 407 | 407 | 407 | +0 | 0 | 0 | 0 | 0 |
| number-system | 214 | 192 | 214 | +22 | 0 | 0 | 0 | 22 |
| simplification | 303 | 245 | 303 | +58 | 0 | 0 | 0 | 58 |
| **TOTAL** | **6466** | **5812** | **6466** | **+654** | **0** | **0** | **0** | **654** |

### LLEN OK
All 8 keys retained exact expected lengths after atomic rename.

### Claude untouched
| Key | LLEN |
|-----|------|
| profit-loss | 3010 |
| simple-interest | 2474 |
| ratio-proportion | 1824 |
| geometry | 1757 |

### Notes
- Goal: finish remaining unp toward 0 on exclusive 8 keys. Achieved **unp=0** / **verified=6466** / **wrong=0** / **amb=0**.
- Dry-run then `--apply --cap=700`; per-topic caps matched remaining W17 unp; no quarantine.
- Template families (same as W17, expanded pools + seed 1800): HCF/LCM two+three / product / other; TD speed/distance/time/train; TW two-identical / men-scale / women-1day / A+B; series squares/cubes/double/AP; PCT of/less/more/find-base/score; SIMP avg-excl / avg-rem / avg-add; NS primes / sum-n / unit-digit / divisible-count.
- `W18_GROK_*` solvers: **0**. `solvers.cjs` not edited (SOLVERS_LOCK held by parent for PCT FP). `W_CLAUDE_*` not edited.

### Artifacts
- `tmp-pyq/_w18_grok_redesign_unp.js`, `_w18g_base_verify.js`, `_w18g_final_verify.js`
- `mindwhite-audit/w18-grok-redesign-unp.json`
- `mindwhite-audit/verify-w18-grok-baseline.json`, `verify-w18-grok-final.json`
- Disk backups under `mindwhite-audit/backups/w18-grok-pre-*`
