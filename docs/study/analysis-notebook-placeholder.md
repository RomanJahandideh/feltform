# Analysis notebook (placeholder, no data, no results)

This file reserves the structure of a reproducible analysis. It contains **no data and no results**. It must not be filled
with simulated or example numbers presented as findings.

1. **Load**: read each `feltform-study-*.json`; validate each `tasks[].bundle` with the same migration as the researcher
   console (`migrateSession`).
2. **Integrity**: run `reconstruct` per task; list integrity warnings; apply the preregistered exclusion rules.
3. **Derive** the variables in [data-dictionary.md](data-dictionary.md) from frames (never from mutated logs).
4. **Manipulation checks**: per-condition tables.
5. **Primary analyses**: as preregistered.
6. **Secondary / exploratory**: clearly labelled.
7. **Qualitative**: export coded segments, agreement statistic.
8. **Report**: deviations from the preregistration.

Implementation language and environment to be chosen with the analysis plan (for example Python with pandas and
statsmodels, or R). Any environment file must pin versions.
