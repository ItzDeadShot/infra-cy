# br: BitRanger Proxmox cluster

Machine-readable facts (endpoint, nodes, storage, network, managed VMs) are in `cluster.yaml`; this file holds access notes,
rules and quirks. Dated history (status log, the 2026-11-19 10 Mb/s NIC incident, capacity snapshots) is in `history.md`:
read it when debugging this cluster.
Siblings: the NAv6Cloud department cluster is `../cyres` (shared LAN facts, install method); the GPU host is `../gpu`.

**Environment: prod.** Before any change, name this cluster (`br`) and get the user's explicit go-ahead.

## Access
| What | Value |
|---|---|
| Nodes | `pve` = 10.207.160.173 `pve.bitranger.io` (alias `br-pve`); `pve1` = 10.207.160.172 `pve1.bitranger.io` (alias `br-pve1`) |
| Cluster | Own 2-node cluster (pve, pve1), **not** NAv6Cloud. Owner BR. Both PVE 8.4.x |
| Hardware | Both Dell PowerEdge R740, 1x Xeon Silver 4110 (16 threads), 125 GiB RAM |
| Web UI | https://10.207.160.172:8006 or https://10.207.160.173:8006 (self-signed cert) |
| SSH | `ssh br-pve` / `ssh br-pve1` as `iqrar` with the shared infra key `~/.ssh/infra_ed25519` (IdentitiesOnly), added by the user 2026-11-05 |
| sudo | Needs the user's password (not stored). No root, so guest configs, storage.cfg and .members are unreadable and `lvs`/`pvesm` are unavailable |
| API helper | `bin/pve [METHOD] /path [curl args]`: default host 10.207.160.172 (override with `PVE_HOST`) |
| API tokens | Keychain `pve-br-readonly` (`iqrar@pam!readonly`, PVEAuditor) and `pve-br-admin` (`iqrar@pam!iqrar`, Administrator on `/`, asks for the password on use). Legacy file `~/.br-proxmox/token` until migrated. See provider-proxmox reference, "Tokens and auth" |
| Secrets folder | `~/.br-proxmox/` (mode 700): per-VM `<vm>-iqrar.password` files (and legacy token files until migrated). Never in this folder |

Rules:
- Never put the personal key (`~/.ssh/id_ed25519`) on this cluster; use the infra key.
- Passwords are typed by the user and never stored in this folder.
- Don't touch the BR guests below (102, 103, 101, 200, 201) without the user's say-so.

## Tools (copied from cyres-proxmox 2026-11-19, retargeted to BR)
`bin/pve` (API), `bin/pve-inventory`, `bin/pve-screenshot <node> <vmid> out.png` (VNC over API, needs `.venv`),
`bin/pve-type <node> <vmid> 'text\n'` (sendkey), `bin/build-autoinstall-iso <vm> <official.iso> <out.iso>` (reads `vms/<vm>/user-data.yaml`
and `~/.br-proxmox/<vm>-iqrar.password`). Install method: see "Install method" in `../cyres/CLAUDE.md` and the provider-proxmox skill's reference.md.

`.venv` is built on Apple's `/usr/bin/python3` (3.9.6), with pins in `requirements.txt`. Rebuilt 2026-11-19 14:38: the first build
resolved to Xcode on the external `/Volumes/Tools` drive and died when that drive was ejected; now it resolves to the Command Line
Tools (`/Library/Developer/CommandLineTools/.../3.9`) on the internal disk. If `.venv/bin/python` is "no such file", check `readlink -f`.

## Docs
`docs/proxmox-10mbps-cluster-troubleshooting.docx`: anonymised blog write-up of the 2026-11-19 incident (IPs → 10.0.10.11/.12/.15,
user → admin, token → admin@pam!automation, VM names omitted; screenshots in `docs/images/`, metadata stripped). Rebuild with
`node docs/build-blog-docx.js <out.docx> docs/images` (needs `npm install docx@9.5.1` in the working dir). Homebrew python@3.15.2 is broken on this Mac:
its pyexpat links the system libexpat (`Symbol not found: _XML_SetAllocTrackerActivationThreshold`), so `platform.mac_ver()` is empty and
pip/ensurepip crash. `brew reinstall python@3.15` (done by the user 2026-11-19) does **not** help: the only bottle is `arm64_tahoe`, built on a
later Tahoe whose /usr/lib/libexpat has that symbol, but this Mac runs macOS 26.1. Real fix: update macOS (Tahoe 26.7.3 offered by
softwareupdate, needs a restart; user's call), then re-test with `python3 -I -c "import pyexpat"`. CLT is 26.0 but `xcrun` SDK reports 15.0
(expat 2.6.1 headers), so `--build-from-source` is a gamble too. The cyres-proxmox `.venv` was rebuilt on /usr/bin/python3 the same way.
Rebuild here with: `/usr/bin/python3 -m venv .venv && .venv/bin/pip install -r requirements.txt`.

## Network
- vmbr0 on both nodes = eno3, on the server LAN 10.207.160.0/23 (gw 10.207.160.1 Cisco, DNS 10.207.160.116/.117, pfSense DHCP 10.207.160.2,
  pool 10.207.161.1-250 which overlaps static hosts). pve also has vmbr1 = eno2 (no IP), used by CT 101.
- New VMs: static IP from the network admin, or DHCP with a pfSense reservation.
## Open items (moved from the status log, last updated 2026-11-27)
- Still open: upgrade pve (8.4.1 → 8.4.21, corosync 3.1.9 → 3.1.10, kernel; needs reboot, VMs 102/103/CT 101 down briefly);
  comment out pve1's pve-enterprise.list; proxmox4 (.175) corosync noise (iptables DROP only on pve, lost on pve1 at reboot);
  ~~build the user's VM on pve1~~ (done 2026-11-19: VM 100 br-vm01).
- 2026-11-25, VM 104 owlsight-mra (user or syazwan, who has sudo there since 2026-11-27): finish `apt full-upgrade` (stalled on
  my.archive.ubuntu.com over HTTP; consider an HTTPS mirror + `Acquire::http::Timeout`/`Acquire::Retries`), install `qemu-guest-agent`,
  reboot into kernel 6.8.0-151, set a console password for iqrar if wanted (`sudo passwd iqrar`). syazwan as root can read /home/iqrar
  and remove the infra key; recovery would be via Proxmox (cloud-init/rescue). Consider a snapshot of 104 (needs /provision).
- 2026-11-25, CT 105 fs-domainvalidator (user doing these): apt mirror fix + upgrade, `systemctl restart proxmox-regenerate-snakeoil.service`
  (failed on first boot), confirm the falconsight-vm key is in /root/.ssh/authorized_keys, set a root password if console login is wanted.
- Network admin: confirm .106 and .107 as allocated (only checked as free: no ping/ARP/PTR, not in br configs; cyres configs not checked).
- Read-only token lacks VM.Monitor, so guest-agent calls (IPs, host key) give 403. Add the privilege if agent reads are wanted.
- Repos: pve uses pve-no-subscription (lists last fetched 2026-08-20; upgradable: corosync 3.1.10-pve2~bpo12+1, pve-cluster 8.1.3,
  pve-manager 8.4.21, proxmox-kernel-6.8 6.8.12-43). **pve1 has only the enterprise pve + ceph-quincy lists (no subscription) and no
  no-subscription repo, so it never got PVE updates** (pve-cluster 8.1.0). Plan: switch pve1 to pve-no-subscription (disable enterprise
  + ceph lists), then upgrade both nodes one at a time in a maintenance window (kernel needs a reboot). Not done yet.
  **2026-11-25: pve1 now reports pve-manager 8.4.21 and kernel 6.8.12-43, so it may have been updated since; re-check its repos.**

## VMs we manage
| VMID | Name | Node | Spec | Disk | Network | OS / login |
|---|---|---|---|---|---|---|
| 100 | br-vm01 | pve1 | 2 vCPU (cpu=host), 8 GB, onboot=1, agent=1 | local-lvm 80G (root 77G), virtio-scsi-single, iothread, discard, ssd=1 | vmbr0, **static 10.207.160.103/23** gw .1, DNS .116 .117, search nav6.usm.my, MAC BC:24:11:7E:1B:5E, firewall=1, `ssh br-vm01` | Ubuntu 24.04.5 (noble cloud image + PVE cloud-init), kernel 6.8.0-149. User **falconsight**, keys `falconsight-vm` (user's) + `iqrar-infra`, **NOPASSWD sudo** (as requested), no password |
| 104 | owlsight-mra (**syazwan's project VM**) | pve1 | 4 vCPU (cpu=host), 8 GB, onboot=1, agent=1 (qemu-guest-agent **not installed** yet), serial console (vga=serial0) | local-lvm 100G (root 96G), virtio-scsi-single, iothread, discard, ssd=1 | vmbr0, **static 10.207.160.106/23** gw .1, DNS .116 .117, search nav6.usm.my, MAC BC:24:11:76:D1:3D, firewall=1 | Ubuntu 24.04.5 (noble cloud image + PVE cloud-init, ciupgrade=0), kernel 6.8.0-147 at build. User **iqrar**, key `iqrar-infra` only, **NOPASSWD sudo** (root access as requested), no password at build (console login needs one: user sets it via `sudo passwd iqrar`). User **syazwan** (added by the user, reported done 2026-11-27, **not verified**): key `kwachey@LAPTOP-VCBIHCB3` (ED25519 SHA256:vqUJ7i1w3kwzc9JJFzD74sQMykgWnA2wHYgdpJi/Pe4) only, **full sudo with his own password** via `/etc/sudoers.d/90-syazwan` (`ALL=(ALL:ALL) ALL`, no expiry), initial password expired so he sets his own at first login. Revoke: `sudo rm /etc/sudoers.d/90-syazwan`. Host key ED25519 SHA256:gHbkRMsg3u1MCAwGPmlb19CWKZcxpcRGGaAEuEGoCnc (TOFU, agent check not possible with the read-only token) |
| 105 | fs-domainvalidator | pve1 | **LXC**, unprivileged, nesting=1, 2 cores, 16 GB + 512 MB swap, onboot=1 | local-lvm **40G** rootfs (grown from 10G online 2026-11-27) | vmbr0, **static 10.207.160.107/23** gw .1, DNS .116 .117, search nav6.usm.my, MAC BC:24:11:4A:5D:B4, firewall=1 | Ubuntu 24.04 LTS (template `ubuntu-24.04-standard_24.04-2`). **root** with key `iqrar-infra`; `falconsight-vm` (user's, ED25519 SHA256:DEIGHQL/3AfHngzXAdRpcG0+vW2GVtfgUdHnH+6w3ag) requested 2026-11-25, added by the user (**not verified**); no password. Host key ED25519 SHA256:rqcLtz20d9lUBAO9KXQxugur6QYyrsr0oX4n7JauaeY (matches the create log) |
| 106 | volery-stg-ca | pve1 | 2 vCPU (cpu=host), 2 GB, onboot=1, agent=1 (qemu-guest-agent installed), serial console (vga=serial0) | local-lvm 20G (root 19G), virtio-scsi-single, iothread, discard, ssd=1 | vmbr0, **static 10.207.160.153/23** gw .1, DNS .116 .117, search nav6.usm.my, MAC BC:24:11:F9:B5:DB, firewall=1. Host name to be: ca.stg.volery.bitranger.io (no DNS record yet) | Ubuntu 24.04 (noble cloud image + PVE cloud-init + vendor snippet `local:snippets/volery-stg-vendor.yaml`), kernel 6.8.0-155, Docker CE 29.10.2. User **iqrar**, key `iqrar-infra` only, **sudo with password** (set by the user via cipassword, NOPASSWD removed by the snippet), SSH password login off. Host key ED25519 SHA256:0JgQ4qV6l4h9CNVjABjh3kaMjj45ejz5wMrpyGQr394 (TOFU) |
| 107 | volery-stg-fleet | pve1 | 2 vCPU (cpu=host), 2 GB, onboot=1, agent=1 (qemu-guest-agent installed), serial console (vga=serial0) | local-lvm 20G (root 19G), virtio-scsi-single, iothread, discard, ssd=1 | vmbr0, **static 10.207.160.154/23** gw .1, DNS .116 .117, search nav6.usm.my, MAC BC:24:11:A1:9E:0F, firewall=1. Host name to be: fleet.stg.volery.bitranger.io (no DNS record yet) | Ubuntu 24.04 (noble cloud image + PVE cloud-init + vendor snippet `local:snippets/volery-stg-vendor.yaml`), kernel 6.8.0-155, Docker CE 29.10.2. User **iqrar**, key `iqrar-infra` only, **sudo with password** (set by the user via cipassword, NOPASSWD removed by the snippet), SSH password login off. Host key ED25519 SHA256:DZ1XQJ6ls7I3ESCOSRfnOKHp39EDgzgMKaBYamk+XdY (TOFU) |
| 108 | volery-stg-core | pve1 | 4 vCPU (cpu=host), 8 GB, onboot=1, agent=1 (qemu-guest-agent installed), serial console (vga=serial0) | local-lvm 60G (root 58G), virtio-scsi-single, iothread, discard, ssd=1 | vmbr0, **static 10.207.160.155/23** gw .1, DNS .116 .117, search nav6.usm.my, MAC BC:24:11:CB:3A:09, firewall=1. Host name to be: core.stg.volery.bitranger.io (no DNS record yet) | Ubuntu 24.04 (noble cloud image + PVE cloud-init + vendor snippet `local:snippets/volery-stg-vendor.yaml`), kernel 6.8.0-155, Docker CE 29.10.2. User **iqrar**, key `iqrar-infra` only, **sudo with password** (set by the user via cipassword, NOPASSWD removed by the snippet), SSH password login off. Host key ED25519 SHA256:xzDXQaGxx5CGpbRAr18n34ikBaADQ+KvaJTEqRUR/u8 (TOFU) |

Volery staging VMs 106-108 built 2026-12-21 via `/provision` (details in history.md). After first boot they are set up by the Ansible playbook in `vms/volery-stg/ansible/` (README there: run order, what it reads on the laptop). Vendor snippet `vms/volery-stg/vendor-data.yaml`: HTTPS Ubuntu mirrors, apt IPv4 + retries, chrony with 10.207.160.1, qemu-guest-agent, Docker CE (key fingerprint checked), one reboot at the end of first boot, and **sudo needs the user's password: set `cipassword` on a VM before its first start**, or sudo can't be used at all (that is why 106 was rebuilt). pve1 after the build: RAM 17.7/125.5 GiB, local-lvm 96.0/425 GiB used, thin allocations 80+100+40+8+20+20+60 = 328G.

owlsight-mra (104) built 2026-11-24/25, fs-domainvalidator (105) built 2026-11-25, both via `/provision` (details in history.md).
Status 2026-11-25 (API): both running on pve1; 104 up 4.8h (not rebooted since build), 105 up 0.1h, 0.9/10G used. pve1 RAM 13.0/125.5 GiB,
local-lvm 33.6/425 GiB used (thin allocations 80+8+8+100+10 = 206G). Follow-ups for both are under "Open items".
Update 2026-11-27 (API): CT 105 rootfs grown to 40G (2.8/39.3 GiB used); pve1 local-lvm 43.2/425 GiB used, thin allocations 80+8+8+100+40 = 236G.

br-vm01 built 2026-11-19 14:50-15:20. Image: `local:import/noble-server-cloudimg-amd64.qcow2` (sha256 04e8f246…6c94 verified;
added `import` content to storage `local`). IP .103 checked first: no ping/ARP from pve1, no PTR on .116/.117, not in any of the
59 guest configs on NAv6Cloud + BR (not confirmed with the network admin). Host key ED25519
SHA256:r5lYN3TFKH0cYUZozOYQZAn3+XQyOm7MNDkirgI6tRE (matched via guest agent). 49 packages upgraded, rebooted, verified.
**Network quirks on this LAN (apply to any new Ubuntu VM):** plain HTTP to archive.ubuntu.com is reset after the GET (also from
pve1/cti), http://security.ubuntu.com times out; IPv6 is handed out by RA (2402:2200:2600:160::/64) but has no internet route.
Fix used: ubuntu.sources → `http://my.archive.ubuntu.com/ubuntu` + `https://security.ubuntu.com/ubuntu` (original saved as
ubuntu.sources.orig) and `/etc/apt/apt.conf.d/99force-ipv4`. cloud-init status "degraded done" because its first-boot apt step
was killed after hanging 20 min on that. Caveat: changing PVE cloud-init settings changes the instance-id, and cloud-init may
rewrite ubuntu.sources back to archive.ubuntu.com. For the next VM, set the mirror via a cicustom vendor snippet instead.
