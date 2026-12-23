# br: history

Dated log and snapshots moved verbatim from CLAUDE.md on 2026-11-23. Newest entries at the bottom.
The open items from the end of the log are also kept in CLAUDE.md.

## Guests and capacity (snapshot 2026-11-19, iqrar shell via `ps`/`lsblk`)
| Node | Free RAM | Thin pool pve/data | Running | Stopped |
|---|---|---|---|---|
| pve (.173), up 30d | ~70G available | 3.5T, ~2.56T provisioned | VM 102 darkweb-scanner (4 vCPU, 16G, 1T disk), VM 103 nest-searcher1 (4 vCPU, 16G, 1.5T disk), CT 101 (32G disk, vmbr1) | none |
| pve1 (.172), up 96d | ~123G free | 425G (disk 558.9G), ~24G provisioned | **nothing** | VM 200 (2x 8G disks), VM 201 (8G disk); purpose unknown |

pve1 is the best place for new LAN VMs. Actual thin-pool usage needs root or the API token.

## Status log
- 2026-11-05: First seen from cyres-proxmox work; infra key added for iqrar on both nodes.
- 2026-11-19: Folder created (split out of cyres-proxmox). Next: user creates the API token, then build the requested VM
  (2 vCPU, 8 GB RAM, 80 GB disk, IP on 10.207.160.0/23) on pve1. OS, name and static vs DHCP still to decide. Next free VMID: check `/cluster/nextid`.

- 2026-11-19: **Cluster has no quorum since 2026-10-29 01:51:02.** corosync on pve1 was OOM-killed then (Result=oom-kill, SIGKILL,
  never restarted; it had used 1d15h CPU in 2.5 months, suggests a leak). pve's corosync (up since 19 Oct boot) is alone with 1/2 votes, so
  /etc/pve is read-only on both nodes and the user couldn't create the API token. Network fine (0.65 ms ping), corosync.conf identical
  (ring0 = vmbr0 IPs, cluster_name BitRanger), corosync 3.1.9-pve1 / libknet 1.30-pve2 on both; pve-cluster 8.1.0 (pve1) vs 8.1.1 (pve).
  No HA fencing happened (pve didn't reboot), so restarting corosync is low-risk. Fix needs the user's sudo on pve1:
  `sudo systemctl restart corosync` then `pvecm status` (expect Quorate: Yes, 2 votes). Afterwards watch corosync RSS for growth.
- 2026-11-19 11:31: user restarted corosync on pve1 → **quorate again, 2 votes**. pve1 corosync RSS 136 MB right after start.
  **pve's corosync (PID 1123, up since 19 Oct) RSS = 31.6 GB, 19h CPU** → leak ~1 GB/day; oom_score_adj 0, so an OOM could hit the VMs.
  Recommended: restart corosync on pve too (user's sudo). Then compare pve1 RSS after ~1h to measure the leak rate.
- 2026-11-19 ~11:38: user restarted corosync on pve too. Baselines (both paired): pve 164,876 kB flat over 11:39-11:41;
  pve1 135,944 kB flat from 1.5 to 10 min uptime. No steady leak while both are up. Old CPU totals (~30-38 min/day) match the new
  rate (~19 min/day), so CPU was not the anomaly. Cause still unknown: needs root logs (OOM line on pve1 2026-10-29 01:51 for corosync's
  anon-rss at kill time; `journalctl -u corosync` on both for link down/up, membership changes, retransmits). Re-check RSS over days.
- 2026-11-19 ~11:47: web UI "401 invalid PVE ticket" on pve1 guests. Cause: pve1's pmxcfs (up since 14 Aug) never reattached after
  corosync came back. pve rotated authkey at 11:31:33, pve1 still saw the 14 Aug key and 0440 modes. User restarted pve-cluster on pve1
  at 11:56. **Still broken ~12:18**: pve1 node shows "?" in the UI; a `find /etc/pve` on pve1 hangs in D state (iterate_dir), so pve1's
  pmxcfs is stuck (likely waiting on sync with pve's pmxcfs, which has run since 19 Oct across pve's 11:35 corosync restart). pve1 has
  **no pveproxy process** (unit "activating" since 14 Aug) and pvestatd from 14 Aug. Next: pve-cluster logs on both, restart pve-cluster
  on pve then pve1, then pvedaemon/pveproxy/pvestatd on both. Lesson: on this cluster, after restarting corosync also restart pve-cluster.
- 2026-11-19 11:49-12:25: user ran `apt upgrade` on pve1 (after adding pve-no-subscription; pve-enterprise.list still enabled).
  Installed: pve-manager 8.4.21, pve-cluster 8.1.3, corosync 3.1.10 (old 3.1.9 binary still running), kernel 6.8.12-43 (initrd built
  11:53; old 6.8.12-9 kept). Stuck in pve-ha-manager trigger (`systemctl reload-or-try-restart pve-ha-lrm`, systemd job queue behind
  pveproxy's hung stop job); pve-ha-manager iF, systemd/initramfs-tools/libc-bin/ca-certificates etc. "it". Don't reboot before
  triggers + update-grub finish. pve-cluster restarted on pve 12:22:20 and pve1 12:23 (and ~12:24): **still no sync** (pve1 authkey
  still 14 Aug), and now **pve also has D-state pvestatd + pvescheduler** → both pmxcfs stuck waiting on DFSM sync. Need root:
  corosync-cfgtool -s / corosync-cpgtool / journalctl -u corosync -u pve-cluster on both. Planned fix: stop pve-cluster on both,
  restart corosync on both, confirm quorate, start pve-cluster on pve then pve1.
- 2026-11-19 12:27 root diagnostics (user ran): both quorate 2 votes, link connected, BUT pve logs `TOTEM Retransmit List: c d 32 33
  43 44` every second (never acked) and **pve1's CPG view is stale** (dcdb lists only pve's old pmxcfs PID 1057; kvstore lists 1057 +
  pve1's old 2433685) while pve sees current PIDs 3655574 + 2435353 → pmxcfs sync deadlock. Also **10.207.160.175 (proxmox4, the
  orphaned ex-NAv6Cloud node) sends corosync packets to both BR nodes ~1/s** → `nsscrypto: Digest does not match` / `Unable to decrypt
  packet from 10.207.160.175:5405`. Suspect for leak/CPU (unproven). Gave user: iptables DROP udp 5405-5412 from .175 on both
  (non-persistent), stop pve-cluster both, restart corosync both, verify no Retransmit, start pve-cluster pve then pve1.
  Permanent: stop corosync on proxmox4 (needs its root; iqrar key refused on .175) or a persistent PVE firewall rule.
- 2026-11-19 12:36-12:45: apt upgrade on pve1 **finished 12:36:14**, all packages ii, grub.cfg regenerated 11:53:47. pve1's pmxcfs
  had been restarted 12:34:59 (with pve-ha-crm, likely by apt) BEFORE its corosync restart 12:36:10, so it was orphaned again
  (`/etc/pve/nodes/pve1` hung on pve1; pve1 rotated its own authkey 12:35:13). pve fine at 12:39 (D=0).
- 12:42: user created API token **`iqrar@pam!iqrar`** on pve (user.cfg 12:41:27), saved to ~/.br-proxmox/token. On pve: /version 200,
  but `/access/permissions` = {} and /cluster/status 403 (Sys.Audit) → token has privsep with no ACL; user to untick privsep or add
  API Token Permission / Administrator. On pve1: 401 (out-of-sync copy didn't know the token).
- ~12:47: pve1 rebooting (slow shutdown, "System is going down"). pve meanwhile: /etc/pve/nodes/pve hangs, D-state pvestatd
  (PID 1146), pveproxy worker, pvescheduler. pve corosync RSS 169 MB (12:39) → 196 MB (12:56 elapsed 20 min): watch the growth.
- ~13:05: user added API Token Permission `/` → `iqrar@pam!iqrar` → Administrator (privsep kept). **Token verified on pve: 42 privs
  on / (Sys.Audit, VM.Allocate, SDN.Use)**; /cluster/status: BitRanger quorate, 2 nodes online. pve1 API gives no JSON: pve1 **stuck
  in shutdown since ~12:47** (nologin "System is going down", corosync + pveproxy still up, ping 3-822 ms). Told user to force it:
  iDRAC warm reset, or `ssh root@10.207.160.172 'sync; systemctl reboot --force --force'` (root bypasses pam_nologin), or sysrq s/u/b.
- 13:20:30: pve1 rebooted via power button. Now kernel 6.8.12-43, corosync 3.1.10, pve-cluster 8.1.3, pve-manager 8.4.21. **Still not
  synced** (pve1 authkey 12:35:13 vs pve 11:31:33; pve1 user.cfg 2026-03-05 vs pve 13:04:05; pveproxy activating, stat hangs).
- **ROOT CAUSE (13:30): pve1 eno3 (enp1s0f0, onboard BCM5720 tg3, FW FFV20.8.4) negotiates at 10 Mb/s full duplex** (pve's eno3 =
  1000 Mb/s, same NIC/driver/FW; 0 errors/drops both; still 10 Mb/s after cold boot). Ping pve1<->pve: 56 B 0.6 ms; 1000-1472 B
  3-26 ms with up to 67% loss; 20 KB frag 33-67% loss; 60 KB 100% loss. pve6→pve 1472 B 0.3 ms, pve6→pve1 3-15 ms. Effects: heartbeats
  OK (quorate) but pmxcfs sync bursts dropped at the switch → endless TOTEM retransmits → sync deadlock, D-state procs, 401s, "?" in UI,
  stuck apt; retransmit queue growth = the corosync "leak" (pve RSS 169→278 MB in 48 min; pve1's OOM on 29 Oct likely same).
  Fix: replace pve1 eno3 cable / try another switch port / check switch port speed config; verify `cat /sys/class/net/eno3/speed` = 1000,
  then restart pve-cluster on both and re-verify. Don't place VMs on pve1 until fixed.
- **~13:55 FIXED:** user fixed pve1's eno3 cabling/port → 1000 Mb/s full (carrier_changes 3). pve1→pve: 56 B 0.2 ms, 1472 B 0.33 ms,
  60 KB 1.4 ms, 0% loss. pmxcfs synced by itself (authkey 11:31:33 + user.cfg 13:04:05 identical on both, lrm_status fresh, no
  D-state). API token works via both nodes (42 privs on /). /cluster/resources: VM 200 = vpn-gateway, VM 201 = metasploitable2
  (both stopped, pve1), CT 101 = prometheus. Storage `pbs` exists here too and is `unknown` (unreachable). Next VMID 100.
  pve1 local-lvm real usage 6/425G. corosync RSS after fix: pve 320 MB (backlog, kept), pve1 226 MB → watch; if flat, optionally
  restart corosync on pve once to reclaim.
- Still open: upgrade pve (8.4.1 → 8.4.21, corosync 3.1.9 → 3.1.10, kernel; needs reboot, VMs 102/103/CT 101 down briefly);
  comment out pve1's pve-enterprise.list; proxmox4 (.175) corosync noise (iptables DROP only on pve, lost on pve1 at reboot);
  build the user's VM on pve1 (OS/name/IP pending).
- Repos: pve uses pve-no-subscription (lists last fetched 2026-08-20; upgradable: corosync 3.1.10-pve2~bpo12+1, pve-cluster 8.1.3,
  pve-manager 8.4.21, proxmox-kernel-6.8 6.8.12-43). **pve1 has only the enterprise pve + ceph-quincy lists (no subscription) and no
  no-subscription repo, so it never got PVE updates** (pve-cluster 8.1.0). Plan: switch pve1 to pve-no-subscription (disable enterprise
  + ceph lists), then upgrade both nodes one at a time in a maintenance window (kernel needs a reboot). Not done yet.

- 2026-11-23 (read-only API): both nodes online, quorate. pve up 34d (8.4.1 upgrade still pending), pve1 up 4d.
  VM 100 br-vm01 running. local-lvm pve 44%, pve1 5%. pbs still unknown. Next free VMID 104.
- 2026-11-24/25 (/provision, admin token): **VM 104 owlsight-mra** created on pve1 (4 vCPU, 8 GB, 100G, noble cloud image,
  static .106, ciuser iqrar + infra key, NOPASSWD sudo, ciupgrade=0). Apt fix applied (ubuntu.sources → my.archive over HTTP +
  https security, .orig kept, 99force-ipv4), but `apt full-upgrade` stalled downloading from my.archive.ubuntu.com (HTTP) and was
  killed by a 20 min timeout before installing anything (dpkg --audit clean). ~70 updates incl. kernel 6.8.0-151 left to the user;
  qemu-guest-agent not installed; not rebooted. Read-only token lacks VM.Monitor, so agent calls give 403.
- 2026-11-25: **CT 105 fs-domainvalidator** created on pve1 (unprivileged LXC, nesting, 2 cores, 16 GB, 10G rootfs, static .107,
  root + infra key only). Template `local:vztmpl/ubuntu-24.04-standard_24.04-2_amd64.tar.zst` downloaded to pve1 (checksum OK;
  the older ubuntu-24.10 template is still there). First boot: `proxmox-regenerate-snakeoil.service` failed (debconf lock race),
  harmless; apt fix and upgrade left to the user. .108 answers ping (in use, unknown owner).
  Note: pve1 now reports pve-manager 8.4.21 and kernel 6.8.12-43, so the "pve1 never got PVE updates" note above looks stale: re-check repos.
- 2026-11-25 (read-only API): VM 104 running, up 4.8h (not rebooted since build), 1.5/8 GiB used; CT 105 running, up 0.1h, 0.9/10G
  rootfs. falconsight-vm key (SHA256:DEIGHQL/3AfHngzXAdRpcG0+vW2GVtfgUdHnH+6w3ag) requested for root on CT 105; user adds it themselves,
  not verified by Claude. pve1: RAM 13.0/125.5 GiB, local-lvm 33.6/425 GiB, local 17.3/97.9 GiB.
- 2026-11-27: VM 104 owlsight-mra is **syazwan's project VM**. The user created account `syazwan` (key-only, key kwachey@LAPTOP-VCBIHCB3,
  ED25519 SHA256:vqUJ7i1w3kwzc9JJFzD74sQMykgWnA2wHYgdpJi/Pe4) and gave him full sudo with his own password (`/etc/sudoers.d/90-syazwan`,
  visudo-checked; initial password expired with `passwd -e`), so he can install Docker etc. Commands written by Claude, run by the user over
  ssh as iqrar; result not verified by Claude. Root password not shared (root stays locked).
- 2026-11-27 (/provision, admin token): CT 105 fs-domainvalidator rootfs grown 10G → 40G online
  (`PUT /nodes/pve1/lxc/105/resize disk=rootfs size=40G`, LV 2560 → 10240 extents, resize2fs online, TASK OK, no restart).
  Now 2.8/39.3 GiB used. pve1 local-lvm 43.2/425 GiB used; thin allocations 206G → 236G.
- 2026-12-15 (read-only API): **pve's thin pool pve/data won't activate.** pve rebooted ~08:15 (uptime 7.2h at 15:25; still 8.4.1,
  kernel 6.8.12-11, so not the planned upgrade; previous boot 2026-12-09 13:14 started fine). The 08:18 startall failed for CT 101,
  VM 102 and VM 103 with `Activation of logical volume pve/data is prohibited while logical volume pve/data_tmeta is active`; the user's
  qmstart 103 at 15:22 failed the same way. pve local-lvm `unknown` (active 0); pool data 3.48 TiB, **metadata 15.9 GiB**, VG free 16.2 GiB.
  Likely cause: boot-time pool activation/thin_check left the hidden data_tmeta (component) LV active (unconfirmed: the read-only
  token lacks Sys.Syslog). Fix given to the user, to run as root on pve: deactivate data_tmeta (and data_tdata if active), then
  `lvchange -ay pve/data`, then `pvesm status`. pve1 unaffected.
- 2026-12-15 (read-only API, upgrade risk review): pve 8.4.1 (repos: bookworm + pve-no-subscription, enterprise + ceph lists disabled),
  pve1 8.4.21. PVE 8 is EOL since 2026-08-31; latest is 9.3 (Debian 13). **No backup jobs configured** and storage `pbs` still unknown,
  so 101/102/103 (1 TB + 1.5 TB disks) have no backups. No HA resources, no QDevice: while one node is down the other is not quorate
  (/etc/pve read-only, running guests unaffected). Advised: fix pool and reboot cause first, back up, 8.4.1 → 8.4 latest, then 8 → 9 per node.
- 2026-12-15 15:35 (read-only API): **pool fixed by the user** (lvchange steps, no reboot). pve/data active, local-lvm available:
  data 1.67/3.83 TB (44%), metadata 0.62/17.0 GB (3.7%). VM 103 started 15:35:18 (root@pam, TASK OK), running. CT 101 and VM 102 still
  stopped (owners' call). Boot-time cause still unconfirmed; a controlled reboot is needed to prove the pool comes up by itself.
- 2026-12-15 15:44 (user's screenshot, run as iqrar on pve): `last -x` shows boots 2026-12-09 13:14 and 2026-12-15 08:17 with **no
  shutdown record before either**, so both look like unclean stops (power loss, hard reset, panic or watchdog), not clean reboots.
  `sudo lvchange -ay pve/data` took **94 s** (15:33:12 → 15:34:46), consistent with a long thin_check at activation; supports (does
  not prove) the theory that boot-time activation was cut short and left data_tmeta active. User's journalctl ran without sudo, so it
  showed no system messages. lvm.conf not changed. CT 101 and VM 102 left stopped (not critical, per the user).
- 2026-12-15 15:48 (read-only ssh as iqrar on pve, no sudo): `last -x -F` confirms no shutdown record before the 2026-12-09 13:14:33
  and 2026-12-15 08:17:20 boots (unclean stops). **`systemd-analyze`: kernel phase 3min 6.7s** (+ 51 s userspace), which is abnormal and close
  to udev's default 180 s event timeout: fits boot-time pool activation/thin_check being killed (unconfirmed). No failed units; lvm.conf has
  no thin_check options (defaults); EDAC ce/ue 0 this boot; /var/lib/systemd/pstore empty (no saved panic); BIOS 1.4.5 (very old);
  apt history.log empty. Not readable as iqrar: system journal (persistent in /var/log/journal, needs root/adm), dmesg (dmesg_restrict=1),
  /dev/ipmi0, pstore. No iDRAC access recorded for Claude.
- 2026-12-15 16:05 (user's sudo journal on pve + read-only API RRD): **both nodes went down together, likely a power event.** pve's previous
  boot journal ends 2026-12-14 17:41:51 (only routine noise: proxmox4 .175 corosync decrypt errors, pbs 10.207.161.86 "No route to host");
  node RRD for both pve and pve1 stops ~17:30-18:00 Dec 14 and resumes 08:30-09:00 Dec 15; both booted 08:14:14 / 08:14:16. 2026-12-09
  boots also simultaneous (startall pve 13:14:55, pve1 13:14:21; gap < 3 h, not visible at week RRD resolution). So guests on both nodes
  (incl. 100/104/105) were down ~14.5 h on Dec 14-15. Cause (site power, PDU/UPS, someone powering off) unknown: check iDRAC SEL / facilities.
  Boot journal (sudo, short-monotonic): systemd first logs at 194.5 s (initramfs ~190 s, which does not log to the journal); "VG pve is
  complete" 201.6 s; first pool error 226.8 s (pve-guests), then pvestatd every ~10 s. No thin_check, pvscan or udev timeout lines, so the
  mechanism is still unproven. pve1 has pve-enterprise.list ENABLED (no subscription); pve's is disabled. Both boot UEFI, Secure Boot off.
- 2026-12-16 (Phase 1 of the 8 → 9 plan, run by the user as root; read-only API check after): `apt full-upgrade` on pve done (217 pkgs).
  pve-manager 8.4.1 → 8.4.21, corosync 3.1.10, pve-cluster 8.1.3, qemu-server 8.4.10, pve-qemu-kvm 9.2.0-8, kernel 6.8.12-43 installed
  (6.8.12-11 still running, kept as fallback). **Reboot pending.** VM 103 still running on the old QEMU binary. Cluster quorate, both online.
  Done without Phase 0 (no backups, power cause unknown), the user's choice.
- 2026-12-16 ~11:20 (read-only API + ssh as iqrar): **Phase 1 done on pve.** Clean shutdown 10:48:27 (103 shut down 10:46:42, stopall OK),
  booted kernel 6.8.12-43, pve-manager 8.4.21. **Pool pve/data activated by itself** (data 1.67/3.83 TB, meta 0.62/17.0 GB), local-lvm
  active. startall 10:51:27: CT 101, VM 102, VM 103 all started OK. Cluster quorate seen from both nodes, no failed units.
  systemd-analyze: kernel 1min 44s + userspace 1min 21s (was 3min 07s + 51 s after the power loss). Only a clean reboot was tested;
  the failure followed an unclean power loss, so it is not proven fixed. Next: pve1 Phase 1, then Phase 0 items before Phase 2 (8 → 9).
- 2026-12-21 (by the user as root on pve1; read-only API check after): storage `local` content now `iso,vztmpl,backup,import,snippets`
  (cluster-wide, seen on pve and pve1). Snippet `local:snippets/volery-stg-vendor.yaml` copied to /var/lib/vz/snippets on pve1 from
  `vms/volery-stg/vendor-data.yaml` (the version deployed hashes b7f17584…dfe1c; 599c9b74…, noted here earlier, was a draft). The read-only token can't list snippets (needs
  Datastore.Allocate), so `GET .../content?content=snippets` returns [] for it. IPs .153-.155 picked for the Volery staging VMs
  (cluster.yaml network.reserved_ips; network admin informed by the user). NTP and HTTPS Ubuntu mirrors tested OK from the LAN.
- 2026-12-21 (/provision, admin token; verified via read-only API + ssh as iqrar): **Volery staging VMs built on pve1**: 106 volery-stg-ca
  (2c/2G/20G, .153), 107 volery-stg-fleet (2c/2G/20G, .154), 108 volery-stg-core (4c/8G/60G, .155), noble cloud image, cicustom
  vendor=local:snippets/volery-stg-vendor.yaml, user iqrar + infra key, onboot=1, serial console. All: cloud-init done (no errors), one reboot,
  kernel 6.8.0-155, Docker 29.10.2, qemu-guest-agent/chrony/docker active, password-only sudo (the user tested 106). The snippet was edited
  after the plan (e91eb39e… → b7f17584…) to require a sudo password; the first 106 booted without cipassword, so iqrar had no usable sudo.
  106 was destroyed (user's `ok destroy 106`) and recreated; the user then set cipassword on 106-108 before their first start.
  Lesson: check a snippet's hash right before /provision, not just its size (both versions were 4590 bytes).
  pve1 after: RAM 17.7/125.5 GiB, local-lvm 96.0/425 GiB used. reserved_ips moved to managed_vms in cluster.yaml.
