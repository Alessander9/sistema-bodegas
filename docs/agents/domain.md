# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- **`GLOSSARY.md`** at the repo root: defines the ubiquitous language of "Mi Bodega" (Peruvian bodega POS terminology, offline-first SQLite, integer centimos).
- **`docs/adr/`**: read ADRs that touch the area you are about to work in.

If any of these files don't exist, **proceed silently**. The `/domain-modeling` skill creates or updates them lazily when terms or decisions get resolved.

## File structure

Single-context repo:

```
/
├── GLOSSARY.md
├── docs/adr/
│   ├── 0001-offline-first-sqlite-architecture.md
│   └── 0002-integer-centimos-money-representation.md
└── src/
```

## Use the glossary's vocabulary

When naming a domain concept (in an issue title, a refactor proposal, a test name), use the term as defined in `GLOSSARY.md`. Don't drift to synonyms the glossary explicitly avoids.

## Flag ADR conflicts

If your output contradicts an existing ADR, surface it explicitly rather than silently overriding:
> _Contradicts ADR-0002 (integer céntimos), but worth reopening because…_
