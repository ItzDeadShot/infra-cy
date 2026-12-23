# Proxmox provider reference

How this repo talks to Proxmox VE. Cluster-specific facts are in each `clusters/<name>/cluster.yaml` and `CLAUDE.md`.

## Contents
1. Tooling
2. Tokens and auth
3. Read-only vs mutating API calls
4. VMID allocation
5. IP allocation and conflict checks
6. Install methods (cloud image, autoinstall ISO)
7. Storage and network conventions
8. Known pitfalls

## 1. Tooling
There is no Terraform, Ansible or Packer. Everything goes through small scripts in each cluster's `bin/` (one copy per
cluster; the copies differ only in the default host and the token folder).

| Command (run in the cluster folder) | What it does |
|---|---|
| `bin/pve [METHOD] /path [curl args]` | curl to `https://$HOST:8006/api2/json/path` with the token header. METHOD defaults to GET. Body: `--data-urlencode 'k=v'` (one per field) |
| `bin/pve [METHOD] --whoami` | prints `<host> <token source>` (Keychain service or file path, never the token) |
| `bin/pve-inventory` | nodes, storage, guests, ISOs/templates, pools, next free VMID (GET only) |
| `bin/pve-screenshot <node> <vmid> out.png` | console PNG over the VNC websocket; needs the cluster's `.venv` |
| `bin/pve-type <node> <vmid> 'text\n'` | types into a VM console with `sendkey` (PUT, one call per key) |
| `bin/build-autoinstall-iso <vm> <official.iso> <out.iso>` | local only: remasters an Ubuntu ISO with `vms/<vm>/user-data.yaml` |
| `../../bin/target-check [--report]` | confirms the folder, host, token file and cluster name agree |

`bin/pve` overrides: `PVE_HOST` (host), `PVE_TOKEN_FILE` (token file), `PVE_TOKEN_STDIN=1` (used by `bin/pve-type`). Don't set them to reach a different cluster: start
Claude in that cluster's folder instead. `bin/pve` refuses `-X`, `--request`, `-d`, `--data*`, `-F`, `--form`, `-T`, `--json`
with GET, so a GET can't be turned into a write.

New cluster: copy `bin/` and `requirements.txt` from an existing cluster, change the default host in `bin/pve` and
`bin/pve_screenshot.py`, the Keychain prefix (`KC`) and legacy token folder in `bin/pve` and `bin/pve_auth.py`, and the password folder in
`bin/build-autoinstall-iso`.
Build the venv with `/usr/bin/python3 -m venv .venv && .venv/bin/pip install -r requirements.txt` (not Homebrew Python; see
`clusters/br/CLAUDE.md`).

## 2. Tokens and auth
Tokens live in the macOS **login Keychain** of the user's Mac (local only, not synced to iCloud), never in the repo:
| Keychain service | Account | Secret | Access |
|---|---|---|---|
| `pve-<cluster>-readonly` | token id, e.g. `iqrar@pam!readonly` | token secret only | `/usr/bin/security` trusted: read without a prompt |
| `pve-<cluster>-admin` | token id, e.g. `iqrar@pam!iqrar` | token secret only | no app trusted: macOS asks for the login password on every read |

- `bin/pve` uses `-readonly` for GET and `-admin` for POST/PUT/DELETE, so every change needs the user at the Mac to approve
  the Keychain dialog. They must click **Allow**, never **Always Allow** (that would trust `security` and remove the gate).
- Fallback while migrating: legacy files `~/.<cluster>-proxmox/token-ro` and `token` (`id=secret`, mode 600).
  The target check reports `legacy file` while they are still in use.
- **Never** run `security find-generic-password -w` or `-g`, `security dump-keychain`, or read the legacy files yourself;
  `bin/pve` and `bin/pve_auth.py` do the lookups. Checking that an item exists (`security find-generic-password -s <service>`
  without `-w`) is fine: it shows only the service and account.
- `bin/pve-type` and `bin/pve-screenshot` use the admin token (they need `VM.Console`), so each run asks for the password once.
- Per-VM sudo passwords are still files: `~/.<cluster>-proxmox/<vm>-iqrar.password`.
- SSH to nodes and guests uses the shared infra key `~/.ssh/infra_ed25519` with `IdentitiesOnly yes`. Never the personal key.
- Naming rule: nothing created on a cluster (tokens, users, roles, comments, VM names, tags) mentions Claude, AI or an
  assistant. Use neutral, function-based names such as `readonly`.

### Creating the read-only token (the user does this; it changes the cluster)
On one node of the cluster as root (`sudo`), or in the web UI (Datacenter → Permissions → API Tokens):
```
pveum user token add iqrar@pam readonly --privsep 1 --comment "read-only API access"
pveum acl modify / --tokens 'iqrar@pam!readonly' --roles PVEAuditor
```
The secret is shown once. Store it (the command prompts for it, so it never appears on the command line):
```
security add-generic-password -s pve-<cluster>-readonly -a 'iqrar@pam!readonly' -T /usr/bin/security -w
```
Then from the cluster folder run `../../bin/target-check`: it should say `token=keychain:pve-<cluster>-readonly (read-only, Keychain)`.

### Storing the admin token
```
security add-generic-password -s pve-<cluster>-admin -a '<token id>' -T "" -w
```
`-T ""` trusts no app, which is what makes every read prompt. Consider an expiry on admin tokens
(`pveum user token modify <user> <tokenid> --expire <epoch>`) and rotate them. Lost or leaked token: remove it on the
cluster (`pveum user token remove <user> <tokenid>`), create a new one, store it again with `-U` to update the item.

### Permissions
`PVEAuditor` covers inventory, config, storage and cluster status. It does not cover guest-agent calls (IP lookup
via `agent/network-get-interfaces`): those need `VM.Monitor` on PVE 7/8 or the `VM.GuestAgent.*` audit privilege on
PVE 9 (check the privilege list on that version before adding a custom role). With privsep on, the token has only the
ACLs given to the token itself.

## 3. Read-only vs mutating API calls
Read-only (GET):
| Path | Use |
|---|---|
| `/version`, `/cluster/status` | version; cluster name, quorum, nodes online |
| `/cluster/resources` | every node, storage and guest with usage |
| `/cluster/nextid`, `/cluster/nextid?vmid=N` | next free VMID; with `vmid=N`, an error means N is taken |
| `/nodes/<n>/qemu/<id>/config`, `/status/current` | VM config (incl. `ipconfig0`, `net0` MAC), state |
| `/nodes/<n>/qemu/<id>/agent/network-get-interfaces` | guest IPs (needs agent + privilege, see 2) |
| `/nodes/<n>/network`, `/nodes/<n>/storage`, `/nodes/<n>/storage/<s>/content` | bridges, storage, ISOs/images |
| `/nodes/<n>/tasks`, `/nodes/<n>/tasks/<UPID>/status` | task list, task result |
| `/pools`, `/access/permissions` | pools; what the current token may do |

Mutating (only inside /provision after confirmation). **D** = destroys data, **R** = replaces/re-creates something:
| Call | Effect |
|---|---|
| `POST /nodes/<n>/qemu` | create VM (with `scsi0=<storage>:0,import-from=<volid>` to import a cloud image) |
| `POST` (async, UPID) / `PUT` (sync) `/nodes/<n>/qemu/<id>/config` | change config. Changing cloud-init fields (**R**) changes the instance-id, so cloud-init re-runs on next boot; replacing a disk key (**R/D**) detaches the old disk to `unusedN`; `delete=unusedN` (**D**) |
| `PUT /nodes/<n>/qemu/<id>/resize` | grow a disk (`size=+20G`). Shrinking is not supported |
| `POST /nodes/<n>/qemu/<id>/status/{start,shutdown,reboot,stop}` | power. `stop` is a hard power-off |
| `POST /nodes/<n>/qemu/<id>/clone` | clone (full clone copies disks) |
| `DELETE /nodes/<n>/qemu/<id>` | **D** delete VM (`purge=1`, `destroy-unreferenced-disks=1` remove more) |
| `POST /nodes/<n>/storage/<s>/upload` (`-F content=iso -F filename=@file`) | upload ISO |
| `DELETE /nodes/<n>/storage/<s>/content/<volid>` | **D** delete ISO/image/volume |
| `PUT /nodes/<n>/qemu/<id>/sendkey` (`bin/pve-type`) | types into the console |
| `pvesh create/set/delete`, `qm`, `pct`, `pvecm`, `pveum`, `systemctl`, apt (over ssh) | host changes; ssh commands can't be previewed, so treat all ssh as mutating |

## 4. VMID allocation
- VMIDs are unique per Proxmox cluster, not across clusters (`br`, `cyres` and `gpu` all have a VM 100, which is fine).
- If cluster.yaml `vmid_range` is set, pick the lowest free ID inside it; otherwise use `GET /cluster/nextid` and say so.
- Check the chosen ID with `GET /cluster/nextid?vmid=<id>` right before creating (a create with a taken ID fails, but a
  stale plan is still wrong).
- Never reuse `protected_vmids`. On shared clusters (`cyres`) most IDs belong to other teams.

## 5. IP allocation and conflict checks
`br` and `cyres` share the LAN 10.207.160.0/23, so a new IP must be checked against both.
1. Inside cluster.yaml `network.subnet`, not the gateway, DNS or DHCP server, and not inside a DHCP pool.
2. Not used by any `managed_vms` entry in any `../*/cluster.yaml` (reading sibling cluster.yaml files is allowed for this).
3. Not in any guest config of this cluster: `ipconfig0` in `GET /nodes/<n>/qemu/<id>/config` for each guest.
4. No answer to `ping -c 2 -t 2 <ip>`, and no entry in `arp -n <ip>` afterwards (only works from the same LAN).
5. No PTR: `dig +short -x <ip> @<dns>` for each DNS server in cluster.yaml.
6. Querying the other cluster's API is a command against a sibling cluster: ask the user first.
The network admin assigns static IPs; a free-looking IP is a candidate, not a confirmed allocation.

## 6. Install methods
**cloud-image** (PVE 8+, e.g. `br`, `gpu`): Ubuntu noble cloud image on storage `local` with the `import` content type
(`local:import/noble-server-cloudimg-amd64.qcow2`, sha256 checked). Create the VM with
`scsi0=<storage>:0,import-from=<image>`, `scsihw=virtio-scsi-single`, `iothread=1,discard=on,ssd=1`, `ide2=<storage>:cloudinit`,
`boot=order=scsi0`, `agent=1`, `cpu=host`, `net0=virtio,bridge=vmbr0,firewall=1`, then `ipconfig0`, `nameserver`, `searchdomain`,
`ciuser`, `sshkeys` (URL-encoded public key of `~/.ssh/infra_ed25519.pub`), then `resize` scsi0 to the target size, then start.
Keep the cloud-init drive: it holds the network config.

**autoinstall-iso** (PVE 7.1, no `import-from`, e.g. `cyres` proxmox5): write `vms/<vm>/user-data.yaml` with
`@@PASSWORD_HASH@@` and `@@SSH_PUBKEY@@` placeholders, run `bin/build-autoinstall-iso`, upload the ISO to the target node's
`local` storage, boot with CD first, wait for the installer to power off, set `boot=order=scsi0` and `ide2=none`, then delete the
custom ISO (it holds the password hash). Full notes: `clusters/cyres/CLAUDE.md`, "Install method".

There are no VM templates yet (`template: TODO` in cluster.yaml).

## 7. Storage and network conventions
- VM disks on `local-lvm` (thin LVM) unless cluster.yaml `storage_by_node` says otherwise. ISOs and images on `local`.
- No shared VM storage on any cluster: no live migration; ISOs/images are node-local, so put them on the target node.
- `pbs` backup storage appears on both LAN clusters and is unreachable: there are no working backups. Say so in plans that change disks.
- VMs attach to `vmbr0`. Static IPs are the norm. Firewall flag on (`firewall=1`).
- New Ubuntu VMs on the 10.207.160.0/23 LAN: plain HTTP to archive.ubuntu.com is reset and IPv6 has no internet route. Use
  `http://my.archive.ubuntu.com/ubuntu`, `https://security.ubuntu.com/ubuntu` and `/etc/apt/apt.conf.d/99force-ipv4` (best via
  a cicustom vendor snippet). Details: `clusters/br/CLAUDE.md`, "VMs we manage".

## 8. Known pitfalls
- Self-signed certificates: `bin/pve` uses `curl -k`.
- Tokens with privsep start with no permissions: `/access/permissions` returns `{}` and calls give 403 until the token has an ACL.
- Changing PVE cloud-init settings changes the instance-id: cloud-init re-runs and may rewrite apt sources and sudoers.
- Proxmox cloud-init gives the user `NOPASSWD:ALL` unless overridden (see `clusters/gpu/CLAUDE.md`).
- After restarting corosync on a node, also restart `pve-cluster` there, or pmxcfs stays out of sync (401 "invalid PVE ticket", `?` in the UI).
- A node NIC at 10 Mb/s keeps quorum but breaks pmxcfs sync; check `/sys/class/net/<nic>/speed` when a cluster acts up (`clusters/br/history.md`).
- An API call to a node whose pmxcfs is out of sync can give 401 or hang: try another node of the same cluster.
- proxmox5 (PVE 7.1-7) lacks `import-from`; proxmox6 `local-lvm` is nearly full. PVE 7.4 is end-of-life.
