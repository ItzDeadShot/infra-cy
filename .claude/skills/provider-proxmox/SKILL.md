---
name: provider-proxmox
description: Background knowledge for Proxmox VE clusters in this repo (cluster.yaml provider proxmox) - the bin/pve API helper, tokens, which API calls are read-only or mutating, VMID and IP allocation, install methods (cloud image, autoinstall ISO), storage and network conventions, known pitfalls. Loaded by the cluster-plan, cluster-status, provision and new-cluster skills before they touch a Proxmox cluster.
user-invocable: false
---

# Proxmox provider

Provider contract (every `provider-<name>` skill offers the same three things):
1. **Target check**: `scripts/target-check`, run through `../../bin/target-check` from the cluster folder.
2. **Read-only vs mutating** list for this provider (below, with details in reference.md).
3. **How to do things**: [reference.md](reference.md). Read only the sections the task needs.

## Essentials
- Talk to the API only through **`bin/pve [GET|POST|PUT|DELETE] /path [curl args]`** in the cluster folder (the current
  directory). It picks the host and the token itself: Keychain item `pve-<cluster>-readonly` for GET, `pve-<cluster>-admin`
  for changes (macOS then asks the user for their password). Never call curl with a token, never run
  `security find-generic-password -w`/`-g` or `security dump-keychain`, never read the legacy token folder
  (`proxmox.token_dir`), never change `PVE_HOST` to reach another cluster.
- `bin/pve` with no method is GET, and GET uses the read-only token, so reads can't change anything.
- **Read-only**: `bin/pve GET ...`, `bin/pve-inventory`, `bin/pve-screenshot` (its POST only opens a console ticket),
  `../../bin/target-check`, `ping`, `dig`, `arp -n`.
- **Mutating** (only inside /provision, after the user's confirmation): `bin/pve POST|PUT|DELETE ...`, `bin/pve-type`
  (types into a console), uploads, and **anything over `ssh`** to a node or guest.
- Only touch guests in cluster.yaml `proxmox.managed_vms` (`scope: managed_vms_only`); never `protected_vmids`.
- Mutating calls return a task id (UPID). Poll `bin/pve GET /nodes/<node>/tasks/<UPID>/status` until `status: stopped`, and check
  `exitstatus: OK` before the next step.
- If `bin/pve` is missing (cluster.yaml `api_helper: TODO`), stop: the cluster has no API access set up yet.
