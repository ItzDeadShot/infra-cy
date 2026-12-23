---
name: cluster-plan
description: Read-only preview of an infrastructure change on the cluster in the current folder; changes nothing. Use when the user says "plan", "dry run", "preview", "what would change", "can we fit a VM", "plan a new VM", "check before I create, resize or delete a VM", "is this VMID or IP free", or before /provision. Flags destroys, replacements and VMID or IP conflicts.
argument-hint: <change, e.g. "new VM 2 vCPU 8G RAM 80G disk, static IP">
allowed-tools: Read Grep Glob Bash(cat cluster.yaml) Bash(../../bin/target-check *) Bash(bin/pve GET *) Bash(bin/pve-inventory) Bash(ping -c *) Bash(dig *) Bash(arp -n *)
---

# Plan a change (read-only)

Change to plan: $ARGUMENTS

## Target cluster (./cluster.yaml)
!`cat cluster.yaml`

## Target check
!`../../bin/target-check --report`

## Steps
1. If the target check says FAIL, stop and report it. Don't work around it (no `PVE_HOST` changes, no other cluster's tools).
2. Load the provider skill named by `provider` above (`provider-<provider>`) with the Skill tool, and read the sections of
   its reference.md that this change needs. If that skill doesn't exist, stop and say so.
3. If no change was given, ask what to plan. If a detail is missing (node, size, IP, OS), propose a default from cluster.yaml
   and mark it "assumed".
4. Gather the current state with read-only commands only. Never run a mutating command in this skill.
5. Run the checks that apply:
   - **Scope**: every guest touched is in `managed_vms` (or is the new one); none in `protected_vmids`.
   - **VMID**: free in this cluster, inside `vmid_range` if set (provider reference, "VMID allocation").
   - **IP**: free per the provider reference, "IP allocation and conflict checks", including the `managed_vms` of every
     `../*/cluster.yaml`. Don't query another cluster's API without asking.
   - **Capacity**: target node free RAM and CPU, storage free space after the change.
   - **Name**: no guest with the same name.
6. Write the plan in this shape:

```
PLAN for <name> (<environment>) via <host>: <one-line summary>
Flags: DESTROY / REPLACE / CONFLICT / OUT OF SCOPE / ASSUMED, each with one line why; or "none"
Steps (what /provision will run, in order):
  1. <exact command, e.g. bin/pve POST /nodes/pve1/qemu --data-urlencode 'vmid=101' ...>  - create | modify | REPLACE | DESTROY - reversible? how
Checks: VMID ..., IP ..., capacity ..., name ...  (what was checked and the result)
Not checked / TODO: ...
```

7. End with: "Nothing was changed. To apply, run `/provision <same change>`." Don't offer to apply it yourself.
