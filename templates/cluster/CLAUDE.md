# NAME: <one-line description>

Machine-readable facts are in `cluster.yaml`; this file holds access notes, rules and quirks (don't repeat cluster.yaml).
Dated history goes in `history.md`.

**Environment: TODO.** Before any change, name this cluster (`NAME`) and get the user's explicit go-ahead.

## Access
| What | Value |
|---|---|
| Web UI | TODO |
| SSH | TODO (shared infra key `~/.ssh/infra_ed25519`, IdentitiesOnly) |
| API tokens | TODO: Keychain `pve-NAME-readonly` and `pve-NAME-admin`; see provider reference "Tokens and auth" |

Rules:
- Never put the personal key (`~/.ssh/id_ed25519`) on this cluster; use the infra key.
- Passwords are typed by the user and never stored in this folder.

## Quirks

## VMs we manage
| VMID | Name | Node | Spec | Disk | Network | OS / login |
|---|---|---|---|---|---|---|
