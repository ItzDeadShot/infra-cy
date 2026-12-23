---
name: provision
description: Apply an infrastructure change (create, change or delete VMs) on the cluster in the current folder. Runs the cluster-plan preview first and waits for explicit confirmation before any change. Started only by the user with /provision.
disable-model-invocation: true
argument-hint: <change to apply, e.g. "new VM 2 vCPU 8G RAM 80G disk on pve1">
allowed-tools: Read Grep Glob Bash(cat cluster.yaml) Bash(../../bin/target-check *) Bash(bin/pve GET *) Bash(bin/pve-inventory) Bash(ping -c *) Bash(dig *) Bash(arp -n *)
---

# Provision a change

Change to apply: $ARGUMENTS

## Target cluster (./cluster.yaml)
!`cat cluster.yaml`

## Target check
!`../../bin/target-check --report`

## Steps
1. If the target check says FAIL, stop and report it.
2. Load the provider skill named by `provider` above (`provider-<provider>`) with the Skill tool. If it doesn't exist, stop.
3. **Plan first.** Read `${CLAUDE_SKILL_DIR}/../cluster-plan/SKILL.md` and follow its steps 3-6 for this change, with fresh
   read-only state even if a plan was made earlier in this conversation (VMIDs and IPs may have changed).
4. **Stop and wait for confirmation.** Show the plan and ask the user to confirm. Change nothing until they answer.
   - `environment: prod`: the answer must name this cluster, e.g. `apply br`. Anything else means no.
   - Each DESTROY, REPLACE or CONFLICT flag must be acknowledged on its own, e.g. `ok destroy 147`.
   - If the user changes the request, go back to step 3.
5. Apply the steps one at a time, exactly as planned. The mutating commands trigger a permission prompt each time; that is
   expected. After each step, poll the task (UPID) to completion and check the result. On the first error, or if reality
   differs from the plan, stop and report: don't improvise a fix.
6. Verify the end state with read-only calls and report it.
7. Update this cluster's records and show the diff: `managed_vms` in cluster.yaml (name, node, ip), and a row in CLAUDE.md
   "VMs we manage" for new VMs, plus a dated line in history.md. Never write secrets into these files.
