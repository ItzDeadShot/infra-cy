# cyres: NAv6Cloud department Proxmox cluster

Machine-readable facts (endpoint, nodes, storage, network, managed VMs) are in `cluster.yaml`; this file holds access notes,
rules and quirks. Dated history (status log, the 2026-11-05 pfSense DHCP incident, node health and inventory snapshots of
2026-11-04) is in `history.md`: read it when debugging this cluster.
Siblings: the BitRanger cluster is `../br`; the standalone GPU host proxmon2 (gpu01) moved to `../gpu` on 2026-11-23.

**Environment: prod, shared with other teams.** Only touch the VMs listed in cluster.yaml `managed_vms`. Before any change,
name this cluster (`cyres`) and get the user's explicit go-ahead.

## Access
| What | Value |
|---|---|
| Web UI | https://10.207.160.177:8006 (self-signed cert) |
| Node at that IP | `proxmox6` |
| Version | Proxmox VE 7.4 (pve-manager 7.4-20, Debian 11 base, EOL upstream) |
| Login user | `iqrar` (realm not confirmed yet: `@pam` or `@pve`) |
| SSH | port 22 open; server accepts `publickey,password` |
| SSH alias | `ssh pve6` (in `~/.ssh/config`, `IdentitiesOnly yes`) |
| API helper | `bin/pve [METHOD] /path [curl args]`: default host 10.207.160.177 (override with `PVE_HOST`) |
| API tokens | Keychain `pve-cyres-readonly` (`iqrar@pam!readonly`, PVEAuditor) and `pve-cyres-admin` (`iqrar@pam!iqrar`, full admin, asks for the password on use). Legacy file `~/.cyres-proxmox/token` until migrated. See provider-proxmox reference, "Tokens and auth" |
| SSH key | `~/.ssh/infra_ed25519` (shared infra key, comment `iqrar-infra`, `SHA256:d5fST0+IfjXoCOm9jpNm9jZ3tevHVrU0W4lTYJDgxSU`). Replaced the dedicated `cyres_proxmox_ed25519` on 2026-11-05 (removed from pve6 + cti, old key files deleted). Private key backed up in the user's Bitwarden (confirmed 2026-11-05). |
| Host key | ED25519 `SHA256:4zUQBj8UUTw00PW9JZJtWjRNXACJr7TKulq5+sTes/0` |

Rules:
- Never put the personal key (`~/.ssh/id_ed25519`) on this cluster; use the infra key above.
- Passwords are typed by the user and never stored in this folder.

## Server LAN (10.207.160.0/23) facts
- Gateway 10.207.160.1 is a **Cisco** router (IOS-XE web UI at /webui/, MAC 74:e2:e7:78:5b:59), not pfSense.
- DNS: 10.207.160.116 (`cyresdns1`, recursive) and .117 (`cyresdns2`, authoritative for cyres/nav6.usm.my, bitranger.io). Search domain nav6.usm.my.
- Every server/container on vmbr0 uses a **static IP**. Nothing in the cluster uses DHCP here.
- Old DHCP: CT 126 `cyresdhcp` (10.207.160.130, ISC dhcpd, config carried over from an older server), shut down July 2026,
  "migrated to pfSense". pfSense isn't on this L2 segment, so DHCP here would need a relay (`ip helper-address`) on the Cisco
  plus a pfSense scope for 10.207.160.0/23. A new VM gets no lease, so one of those is missing (or only registered MACs are served).
  Network admin per the container notes: iznan@usm.my.
- Mixed prefixes in configs: most use /23, some /22 (proxmox5 vmbr0, CT 103) and /24 (CT 130/136/145).

## Quirks (summary of history.md, as of 2026-11-04/05)
- Most guests here belong to other teams (used VMIDs 100-155); full list: `bin/pve-inventory`.
- No shared VM storage: no live migration, and ISOs/templates are node-local, so upload to the target node.
- proxmox6 `local-lvm` was 88% full; use `local-lvm-pve6` on proxmox6.
- proxmox5 runs PVE 7.1-7: no `import-from`, so use the autoinstall ISO method below.
- `pbs` backup storage is unreachable (backups down). proxmon flaps (lossy cluster network). proxmox3 hung on 2026-11-04
  but is back (online, up 18d on 2026-11-23, so rebooted ~2026-11-05).
- proxmox4 (.175) is not a member but still sends corosync packets (see `../br/history.md`, 2026-11-19 12:27).
- pfSense DHCP pool 10.207.161.1-250 overlaps static hosts; prefer static IPs or a pfSense reservation.

## Open items (moved from the DHCP section, 2026-11-05)
- Still open: why VM 106 declines (owner to check; give it a static IP / pfSense mapping before restarting it);
  Kea `decline-probation-period` is 86400 by default (runtime `config-set` to 3600 offered, but pfSense regenerates the config);
  the pool 10.207.161.1-250 overlaps static hosts (.40, .86, .125, .244, ...).

## VMs we manage
| VMID | Name | Node | Spec | Disk | Network | OS / login |
|---|---|---|---|---|---|---|
| 147 | cti | proxmox5 | 4 vCPU (1 socket, cpu=host), 8 GB | local-lvm 80G (LVM root 77G), virtio-scsi-single, iothread, discard, ssd=1 | vmbr0, DHCP → **10.207.161.13**/23 (MAC 2a:00:26:a3:44:6f; dynamic lease, should be reserved in pfSense), `ssh cti` | Ubuntu 24.04.5; user `iqrar`, SSH key `infra_ed25519` only (was `cyres_proxmox_ed25519` until 2026-11-05); sudo password in `~/.cyres-proxmox/cti-iqrar.password` |

cti installed 2026-11-05 12:11-12:24 (autoinstall, ~300 MB of updates fetched). Verified: Ubuntu 24.04.5, kernel 6.8.0-147, 4 CPU,
7.8 GiB, root 77G, qemu-guest-agent active, SSH publickey only, sudo password works, DNS 10.207.160.116/10.202.1.1/10.207.160.2.
28 packages upgradable right after install. Host key ED25519 SHA256:1+dulXwWg+zyeowHsoEFAM4Bs0Mbod2ljrgpe64GQH8.
Second user `hanif` (uid 1001, groups sudo/users) created by the user 2026-11-05 13:27. Its `~/.ssh/authorized_keys` (700/600, owner hanif)
holds two ED25519 keys, installed 14:09: `bae workies@BAE` (SHA256:pg1xHEmESTASv7Qp8x7TKUXYjypF0qXWCjVVBuuf05I) and `hanifnzm@github`
(SHA256:EVMgIZmpo8UK6LkMP8sbJACm/yMU98hnKgWd6AWIiow). sshd: password auth off, so hanif can only log in with those keys.
Custom ISO deleted from proxmox5 afterwards. Kept on proxmox5 `local`: ubuntu-24.04.5-live-server, alpine-virt-3.24.1 (test VM boot).

Tools: `bin/pve` (API), `bin/pve-inventory`, `bin/pve-screenshot <node> <vmid> out.png` (VNC over API, needs `.venv`),
`bin/pve-type <node> <vmid> 'text\n'` (sendkey), `bin/build-autoinstall-iso`.
`.venv` rebuilt 2026-11-19 on Apple `/usr/bin/python3` 3.9.6 (the old one pointed at the removed Homebrew python@3.13); screenshot of VM 147 verified.
Rebuilt again 14:38: it had resolved to Xcode on the external `/Volumes/Tools` drive, which got ejected; now Command Line Tools on the internal disk.
Rebuild: `rm -rf .venv && /usr/bin/python3 -m venv .venv && .venv/bin/pip install -r ../br/requirements.txt`. Why not Homebrew python: see ../br/CLAUDE.md.

Install method (`vms/<vm>/user-data.yaml` + `bin/build-autoinstall-iso`): remaster the official ISO with `autoinstall
ds=nocloud;s=/cdrom/nocloud/` on the GRUB line, upload it to the node's `local` ISO storage, then boot with **CD first** if the disk
may already hold a bootloader. The installer powers off at the end; then set `boot=order=scsi0`, `ide2=none`. Then detach the ISO and delete the custom ISO (it holds the password hash).
proxmox5 disk is a hardware-RAID logical volume (`/dev/sda LOGICAL_VOLUME 900G`), so SSD vs HDD isn't visible via API.

## BR cluster on the same LAN
- The BitRanger cluster (`br-pve` 10.207.160.173, `br-pve1` 10.207.160.172) has its own project since 2026-11-19:
  **`../br`** (CLAUDE.md, bin/ retargeted to BR, secrets in `~/.br-proxmox/`). Keep BR details there.
- The user added the infra key for `iqrar` on .172, .173, .176 (proxmox5), .177; still refused on .174, .175, .178. `pve5` alias = proxmox5.
- sudo needs a password on all of them, so serials (dmidecode) need the user. Known serials: proxmox6 SGH251J2ST (user), proxmon2 CZ569R2.
- Asset register: /Volumes/Yeah/Repos/Work/asset-inventory/BR-CyRes Asset Inventory.xlsx (from the user's IT Asset Inventory template).
