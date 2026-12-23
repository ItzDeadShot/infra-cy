# infra: clusters we manage

Provisioning notes, tooling and Claude Code skills for the clusters the user manages. One folder per cluster under
`clusters/`; shared skills, rules and permission settings under `.claude/` at the repo root. Today every cluster runs on
Proxmox VE, but nothing shared may assume that (see "Extending this setup").

## How to work here
Start Claude in a cluster folder: `cd clusters/<name> && claude`.

**The current working directory is the target cluster. Read cluster.yaml first. Never edit files in, or run commands
against, sibling cluster folders unless I ask.** Reading a sibling's `cluster.yaml` to check for VMID or IP conflicts is fine.

If Claude was started at the repo root, there is no target cluster: ask which one, and suggest restarting in its folder.

## Layout
```
CLAUDE.md                  this file
bin/target-check           provider-agnostic target check (run from a cluster folder: ../../bin/target-check)
templates/cluster/         cluster.yaml and CLAUDE.md templates for /new-cluster
.claude/settings.json      shared permission rules (ask before anything that changes infra)
.claude/rules/             prod-safety.md
.claude/skills/            workflow skills + provider skills
clusters/<name>/
  cluster.yaml             machine-readable, non-secret facts (read first)
  CLAUDE.md                access notes, rules, quirks for that cluster
  history.md               dated status log and snapshots (read when debugging)
  .claude/settings.json    symlink to the root settings (settings are only read from the folder Claude starts in)
  bin/                     provider tooling for that cluster (Proxmox: bin/pve etc.)
```
Clusters today: `br` (BitRanger, 2 nodes), `cyres` (NAv6Cloud department cluster, shared with other teams),
`gpu` (proxmon2, standalone GPU host). `br` and `cyres` share the 10.207.160.0/23 LAN.

## Skills
| Skill | What | Who starts it |
|---|---|---|
| `/cluster-status` | read-only inventory and health of this cluster | user or Claude |
| `/cluster-plan <change>` | read-only preview; flags destroys, replacements, VMID/IP conflicts | user or Claude |
| `/provision <change>` | plans, waits for confirmation, then applies | **user only** |
| `/new-cluster <name>` | scaffolds `clusters/<name>/` from `templates/cluster/` | user or Claude |
| `provider-<name>` | background knowledge for one provider, loaded by the skills above | Claude only |

The workflow skills are named `cluster-status` and `cluster-plan` because a project skill named `status` or `plan` would
replace Claude Code's built-in `/status` and `/plan`.

## Tooling
- Proxmox: `bin/pve` (API helper) and friends in each cluster's `bin/`; details in `.claude/skills/provider-proxmox/reference.md`.
- Ansible: one playbook so far, `clusters/br/vms/volery-stg/ansible/` (Volery staging VMs; see its README). ansible-core 2.22.1
  via uv in `/Volumes/Yeah/dev/uv/bin` (not on PATH). `ansible-playbook` is an ask rule; on br it follows the prod rules below
  (preview with `--check --diff`, then an explicit `apply br`). No Terraform or Packer yet. Python tools use a per-cluster `.venv` built on `/usr/bin/python3`.
- SSH: shared infra key `~/.ssh/infra_ed25519` with `IdentitiesOnly yes`. Never the personal `~/.ssh/id_ed25519`.

## Safety
- **Preview before every change.** Infra changes happen only through `/provision`, after `/cluster-plan` output and the
  user's explicit confirmation. Outside `/provision`, use read-only commands only.
- **Never read, print or copy secrets** (API tokens, passwords, private keys, `.env` contents). Refer to them by file path
  or environment variable name only. API tokens live in the macOS login Keychain (`pve-<cluster>-readonly`,
  `pve-<cluster>-admin`); never run `security ... -w`. Legacy token files in `~/.<cluster>-proxmox/` are off-limits too.
- Run the target check (`../../bin/target-check`) before acting on a cluster. If it fails, stop.
- Only touch guests listed in that cluster's `managed_vms`; everything else belongs to someone else unless the user says otherwise.
- All current clusters are `environment: prod`: before any change, name the cluster and get an explicit go-ahead.
- Don't commit; the user reviews diffs.

## Extending this setup
- **Workflow skills are provider-agnostic.** They inject `cluster.yaml` with !`cat cluster.yaml`, run
  `../../bin/target-check --report`, read `provider` from cluster.yaml, and load the `provider-<provider>` skill before acting.
  They never contain provider commands themselves.
- **Provider-specific knowledge lives only in `provider-<name>` skills**: `SKILL.md` (short, `user-invocable: false`),
  `reference.md` (details), and `scripts/target-check` (read-only; prints one `TARGET CHECK: OK|FAIL ...` line, exits 0 or 1).
- **Adding a provider** = add `.claude/skills/provider-<name>/` with those three files, add its mutating commands as `ask`
  rules in `.claude/settings.json`, and use `provider: <name>` (with a nested `<name>:` block) in cluster.yaml.
- **Adding a capability** = add a workflow skill that follows the same pattern as `cluster-status`: the two injections,
  load the provider skill, read-only `allowed-tools`, a description with the phrases the user would say, and
  `disable-model-invocation: true` if it changes anything. Don't name it after a built-in command (`status`, `plan`, `config`, ...).
- **Adding a cluster** = `/new-cluster <name>`.
