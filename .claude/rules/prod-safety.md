---
paths:
  - "clusters/br/**"
  - "clusters/cyres/**"
  - "clusters/gpu/**"
---

# Production cluster safety

The clusters `br`, `cyres` and `gpu` are production (`environment: prod` in their cluster.yaml). Other people depend on
their guests, and there are no working backups (`pbs` is unreachable).

Before any change to one of them (any mutating API call, anything over ssh, any change to a guest or a node):
1. Run the target check and show its one-line result.
2. Show the plan: exact commands, and every DESTROY, REPLACE or CONFLICT.
3. Ask for confirmation **naming the cluster**, e.g. "Apply this to **cyres** (prod)? Reply `apply cyres`."
   Anything other than a reply that names this cluster is a no.
4. Prefer the least disruptive option: shutdown over stop, grow over replace, add over delete. Never delete a disk,
   VM or volume without its own explicit confirmation.
5. Don't batch changes across clusters. One cluster per session.

Keep the `environment` in cluster.yaml and the `paths` list above in sync when a cluster is added or changes environment.
