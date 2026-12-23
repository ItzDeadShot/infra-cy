# cyres: history

Dated log and snapshots moved verbatim from CLAUDE.md on 2026-11-23. The proxmon2/gpu01 text moved to `../gpu/CLAUDE.md`.

## Status log
- 2026-11-04: Checked access. No key of the user's was authorised for `iqrar` (default-key login denied).
  Created the dedicated key and SSH alias. User installed it with ssh-copy-id; `ssh pve6` works.
- 2026-11-04: `iqrar` is a Linux user in group `sudo`, but sudo needs a password, so no root yet.
  /etc/pve/storage.cfg, corosync.conf, user.cfg and guest configs are unreadable without root. The inventory below is
  what a non-root shell can see. Next step: an API token (or sudo) to read storage, cluster status and permissions.

- 2026-11-04: API token initially had no permissions. After the user fixed it, it has full admin (38 privs on `/`).
  `bin/pve-inventory` prints nodes/storage/guests/ISOs. Looked into proxmox4/proxmox3 (see Node health).

- 2026-11-05: Building VM 147 `cti` on proxmox5 (see "VMs we manage"). proxmox5 runs PVE **7.1-7**, so it has no
  `import-from` and cloud images can't be used without root. We use an unattended ISO install instead (`bin/build-autoinstall-iso`).

- 2026-11-05: First install of `cti` stuck: no DHCP lease on vmbr0 after 20+ min (subiquity looping on `CHANGE ens18`). VM stopped.
  proxmox3 came back online on 2026-11-05 (uptime 0h at ~10:45), so someone rebooted it.

### DHCP troubleshooting (2026-11-05)
- User: the pfSense that serves DHCP is **10.207.160.2** (MAC 58:9c:fc:10:de:cf, web UI "pfSense - Login"), on the same L2 as vmbr0.
- Test from VM 147 booted into Alpine live (`local:iso/alpine-virt-3.24.1-x86_64.iso` on proxmox5, root with no password, driven
  by `bin/pve-type` + `bin/pve-screenshot`):
  - `udhcpc -i eth0`: broadcasts DISCOVER, **no OFFER** (5x at ~10:44, 10x 10:54:47-10:55:17 +08).
  - `arping -D -I eth0 10.207.160.2` → reply in 0.46 ms; .1 (Cisco) replies too. So L2 broadcast VM→pfSense works.
  - Conclusion: pfSense receives the broadcast domain but no DHCP offer comes back. Cause is pfSense DHCP config (not enabled on
    that interface / no range / deny-unknown / pool full) or offers dropped on the way (e.g. Cisco DHCP snooping, pfSense port untrusted).
    Needs pfSense's DHCP log for MAC 2a:00:26:a3:44:6f at those times.

- **Root cause found (11:40):** pfSense Kea (interfaces igc0, bridge0; DMZ = subnet id 2, 10.207.160.0/23, pool
  10.207.161.1-250, 250 addresses) has a **full pool: 232 declined + 18 active**. `v4-allocation-fail-subnet` = every
  `pkt4-discover-received`, `offer-sent` 0. Existing clients only renew, so their lease times look fresh.
- All DECLINEs in /var/log/dhcpd.log (116 lines) come from **one client: MAC 8e:70:64:10:b8:37** = **VM 106 `pitchv2` on
  proxmox3** (10.207.161.125, Debian 11 cloned from the 2022 "Debian 11 Base-VM Template", eth0 DHCP, firewall=1, no guest agent,
  snapshot "Apr12" = WordPress themes). Its client-id DUID carries the template's MAC 8a:22:48:ea:f3:94. Why it declines every
  offer is unknown without a login (ARP probe conflict at its end).
- Free pool addresses ARP-probed from VM 147: only 10.207.161.40 answers (fe:76:25:e0:2d:c5, no lease), so the pool overlaps static users.
- Kea has `lease_cmds` loaded, so declined leases can be deleted over the control socket /var/run/kea/kea4-ctrl-socket.

- **Fixed 2026-11-05 ~12:10:** the user stopped VM 106 (11:44) and deleted the 232 declined leases with `lease4-del` over the
  Kea socket (PHP in Diagnostics → Command Prompt → Execute PHP Commands; tcsh breaks `!` in shell one-liners).
  DHCP worked right away (VM 147 got 10.207.161.10, then .13 after install).
  Timeline: declines ran from roughly 11:50-13:01 to 22:23:55 on 4 Nov, while proxmox3 was hung but VM 106 kept running; 22:23 is when the pool ran out.
  VM 106 history (tasks + RRD): ran continuously from at least 1 Oct; started 5 Nov 09:54 by proxmox3's startall; stopped 11:44:03 by iqrar@pam.
  Still open: why VM 106 declines (owner to check; give it a static IP / pfSense mapping before restarting it);
  Kea `decline-probation-period` is 86400 by default (runtime `config-set` to 3600 offered, but pfSense regenerates the config);
  the pool 10.207.161.1-250 overlaps static hosts (.40, .86, .125, .244, ...).

## Node health (checked via API 2026-11-04 ~17:20)
Cluster `NAv6Cloud`, quorate. corosync.conf nodelist: proxmox3 (id 2, .174), proxmox5 (id 4, .176), proxmox6 (id 5, .177),
proxmox7 (id 6, .178), proxmon (id 7, 10.202.13.46). Node IDs 1 and 3 are missing, probably proxmox1 and proxmox4 (inferred).

- **proxmox4 (.175): not a cluster member.** Absent from corosync.conf. Its /etc/pve/nodes dir (created 2022-02-24) holds only
  empty subdirs: no pve-ssl.pem and no lrm_status, which every joined node writes. So the 2022 join never completed and the node
  was later removed (`pvecm delnode`), leaving the dir behind. The box is still up: ping, SSH, and 8006 accepts TCP but the TLS
  handshake hangs. It's probably still running pve-cluster with stale cluster config. Root on .175 is needed to confirm (`pvecm status`,
  `journalctl -u pve-cluster -u corosync`). To use it: either re-join it cleanly or reinstall and join.
- **proxmox3 (.174): dropped out today, 2026-11-04 10:20:00** (`KNET host 2 link 0 is down` → `Members[4]: 4 5 6 7`). Before that it
  was a steady member. Since then the host still answers ping/SSH, but its pveproxy hangs (API via pve6 times out). This looks like a
  hung node (storage/IO or pmxcfs stuck) rather than a power-off. Its 6 VMs + 4 CTs (100 105 106 108 117 133 / 103 115 116 136) are
  unmanaged and probably down. Before today it also failed `apt-get update` daily (exit 100, likely repo config).
- **proxmon (id 7, other subnet)** flaps: it leaves and rejoins several times a day (e.g. today 10:31, 11:49-12:40). corosync logs constant
  `Retransmit List` and `Token has not been received`, so the cluster network is lossy. With 5 votes and quorum at 3,
  losing proxmox3 plus a proxmon flap still leaves 3, but there's no margin left.
- **Backups are down:** storage `pbs` (PBS at 10.207.161.86:8007, datastore zfs_datastore) → `No route to host` every 10s.
- proxmox1: last lrm_status 2025-07-14; removed from the cluster, not in DNS.

## Inventory (as of 2026-11-04, from a non-root shell on proxmox6)
### Cluster nodes (domain `nav6.usm.my`)
| Node | IP | VMs (qemu) | Containers (lxc) |
|---|---|---|---|
| proxmon | 10.202.13.46 (other subnet) | 104 118 119 132 134 139 144 148 154 | 109 110 111 114 123 125 127 155 |
| proxmox1 | not in DNS | none | none (removed from cluster, leftover dir) |
| proxmox3 (OFFLINE) | 10.207.160.174 | 100 105 106 108 117 133 | 103 115 116 136 |
| proxmox4 | 10.207.160.175 | none | none (not a cluster member, see Node health) |
| proxmox5 (PVE 7.1-7, vmbr0 is /22 vs /23 on pve6) | 10.207.160.176 | 101 107 112 113 121 122 124 129 131 | 142 |
| proxmox6 | 10.207.160.177 | 120 137 150 | 102 (template) 126 128 135 140 141 146 |
| proxmox7 | 10.207.160.178 | 138 149 | 130 143 145 |

Used IDs run 100-155. Unused gaps: 147, 151, 152, 153; the next new ID after them is 156.

### proxmox6 hardware
- 2x Xeon E5-2670 (Sandy Bridge, 2012): 32 threads; 125 GiB RAM (~86 used, ~38 available).
- Disk: `local-lvm` thin pool 703G is **88% full** (618G); a second pool `local-lvm-pve6` (VG pve6-data) has 1118G at 63%. Use the latter.

### ISOs and templates on proxmox6 (`local`, /var/lib/vz/template)
- ISO: ubuntu-22.04.2-live-server-amd64, alpine-virt-3.24.1, securityonion-2.4.110-20241010, securityonion-2.3.130 (`.iso.1`, leftover wget), gparted-live-1.5.0
- CT templates: debian-11-standard_11.0-1, Alpine-3.23.4-miniroot
- These are node-local: a VM on another node won't see them unless shared storage exists.

### Networks on proxmox6
| Bridge | Port | Notes |
|---|---|---|
| vmbr0 | eno1 (up) | 10.207.160.177/23, gw 10.207.160.1: the main LAN, the only bridge with a live uplink |
| vmbr1 | eno4 (down) | no IP, no link |
| vmbr2 | eno2 (down) | VLAN-aware 2-4094, "BitRanger Network Bridge", no link right now |

### Storage (storage.cfg)
| Storage | Type | Where | Notes |
|---|---|---|---|
| local | dir /var/lib/vz | every node | ISO, CT templates, backups (node-local) |
| local-lvm | lvmthin pve/data | every node | proxmon 33% of 3573G, proxmox5 77% of 703G, proxmox6 88% of 703G, proxmox7 89% of 430G |
| local-lvm-pve6 | lvmthin pve6-data/data | proxmox6 only | 63% of 1118G |
| pbs | PBS 10.207.161.86 | shared | **unreachable** |
No shared VM storage, so there's no live migration and ISOs must be on the target node.

### Capacity snapshot (2026-11-04)
| Node | CPU | RAM used/total | Best disk for new VM |
|---|---|---|---|
| proxmon | 16 | 24/31G | local-lvm ~2.4T free |
| proxmox5 | 32 | 44/126G | local-lvm ~160G free |
| proxmox6 | 32 | 87/126G | local-lvm-pve6 ~410G free |
| proxmox7 | 28 | 34/126G | local-lvm ~50G free |
Next free VMID (API): 147. Pools: JaisanPool. Full guest list: run `bin/pve-inventory`.

- 2026-11-23 (read-only API, token `iqrar@pam!readonly`): all 5 nodes online and quorate. Uptimes: proxmon 105d,
  proxmox3 18d, proxmox5 97d, proxmox6 90d, proxmox7 100d. VM 147 cti running (up ~18d). Next free VMID 151.
