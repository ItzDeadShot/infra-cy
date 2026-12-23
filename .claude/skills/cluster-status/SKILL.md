---
name: cluster-status
description: Read-only inventory and health of the cluster in the current folder - nodes, quorum, storage usage, guests and our managed VMs. Use when the user asks "status", "cluster status", "health check", "is the cluster OK", "what's running", "inventory", "how much RAM or disk is free", "next free VMID", "is <vm> up", or "check our VMs".
argument-hint: "[vm name or vmid to focus on]"
allowed-tools: Read Grep Glob Bash(cat cluster.yaml) Bash(../../bin/target-check *) Bash(bin/pve GET *) Bash(bin/pve-inventory) Bash(ping -c *) Bash(dig *) Bash(arp -n *)
---

# Cluster status (read-only)

Focus: $ARGUMENTS

## Target cluster (./cluster.yaml)
!`cat cluster.yaml`

## Target check
!`../../bin/target-check --report`

## Steps
1. If the target check says FAIL, stop and report it. A FAIL caused by an unreachable node is itself a status finding: say
   which node and suggest trying another node from cluster.yaml (the user decides).
2. Load the provider skill named by `provider` above (`provider-<provider>`) with the Skill tool. If it doesn't exist, stop.
3. Collect with read-only commands only (provider reference, "Read-only"): cluster status, inventory, and for each
   `managed_vms` entry its state, uptime, and (if the token allows) guest-agent IPs.
4. Report, short:
   - **Health**: quorum, nodes online or offline, anything degraded (storage over 85%, unreachable storage, node RAM pressure).
   - **Our VMs**: one line each: vmid, name, node, state, IP, matches cluster.yaml? (flag mismatches).
   - **Capacity**: free RAM per node, free space per VM storage, next free VMID.
   - **Changes since CLAUDE.md/history.md**: anything that differs from what they record.
5. Don't fix anything. Suggest `/cluster-plan` for any change.
