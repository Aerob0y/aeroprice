# Engine core: overview

The engine core runs the calculation nodes in the right order and skips any node whose inputs have not changed.
It holds no pricing logic.

```mermaid
flowchart TD
  S[Model state] --> H{Input hash changed?}
  H -->|yes| R[Run node] --> C[Cache result and output hash]
  H -->|no| U[Reuse cached result]
  C --> N[Next node in order]
  U --> N
```

**Takes in:** the list of calculation nodes (once), then a model state on each run.
**Gives out:** one result Table per node, and a run report listing which nodes ran and which were reused.

**Large models:** a node marked `onDemand` (the line-by-line assets allocated) is left out of a run and built only
when a view asks for it, and a result of more than 200,000 cells takes its output hash from its inputs instead of
hashing its content (ENG-026, ENG-028). Each run reports the time every node took, shown on the Audit tab (ENG-027).
A run can also leave slow detail tables for after it (ENG-032): the app shows prices first and builds those next.
