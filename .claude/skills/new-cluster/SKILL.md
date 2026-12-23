---
name: new-cluster
description: Scaffold a new cluster folder clusters/<name>/ with cluster.yaml and CLAUDE.md from the repo template, and check its VMID range and subnet against existing clusters. Use when the user says "add a cluster", "new cluster", "onboard a Proxmox host or cluster", "set up a folder for <name>", or "scaffold <name>".
argument-hint: <name> [provider, default proxmox]
arguments: [name, provider]
allowed-tools: Read Grep Glob Bash(git rev-parse --show-toplevel) Bash(ls *)
---

# New cluster: $name

Repo root: !`git rev-parse --show-toplevel`

This skill can run from the repo root or any cluster folder; it never touches an existing cluster folder.

## Steps
1. If no name was given, ask for one. Names are short, lowercase, `[a-z0-9-]` (e.g. `br`, `gpu`). Stop if
   `<root>/clusters/$name` already exists.
2. Provider: `$provider`, or `proxmox` if empty. Load the `provider-<provider>` skill with the Skill tool; if it doesn't exist,
   stop and say that a provider skill must be added first (root CLAUDE.md, "Extending this setup").
3. Read every `<root>/clusters/*/cluster.yaml` and `<root>/templates/cluster/cluster.yaml`.
4. Ask the user for the facts the template needs (name, description, environment, endpoint, nodes, network, token folder).
   Put TODO for anything they don't know; never guess.
5. Checks, report before writing:
   - **VMID range**: VMIDs are per Proxmox cluster, so a `vmid_range` may only clash with clusters that have the same
     `proxmox.cluster_name` or a node IP in common. Flag any overlap with those.
   - **Same cluster twice**: flag if the endpoint, a node IP or the cluster name already appears in another cluster.yaml.
   - **Network**: flag a subnet shared with another cluster (IPs must then be checked across both).
6. Write `<root>/clusters/$name/cluster.yaml` and `CLAUDE.md` from `<root>/templates/cluster/`, and create the symlink that
   makes the shared permission rules load in this folder:
   `mkdir <root>/clusters/$name/.claude && ln -s ../../../.claude/settings.json <root>/clusters/$name/.claude/settings.json`
7. Tell the user what's still needed to use the workflow skills, per the provider reference (for Proxmox: API tokens in
   the token folder, and `bin/` copied from another cluster and retargeted). Don't create tokens or call the new cluster's API.
8. Finish with how to start: `cd clusters/$name && claude`, then `/cluster-status`.
