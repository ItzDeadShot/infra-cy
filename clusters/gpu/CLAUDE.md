# gpu: proxmon2 standalone GPU host

Machine-readable facts are in `cluster.yaml`; this file holds access notes, rules and quirks. Text below moved verbatim
from `../cyres/CLAUDE.md` on 2026-11-23 (proxmon2 was documented there because it was set up during cyres work).

**Environment: prod.** Before any change, name this cluster (`gpu`) and get the user's explicit go-ahead.

**API access (set up 2026-11-23):** `bin/pve [METHOD] /path` (default host 10.202.13.47), plus `bin/pve-inventory`,
`bin/pve-type`, `bin/pve-screenshot` (needs a `.venv`, not built yet: see ../cyres/CLAUDE.md for the rebuild command).
Copied from `../br/bin` and retargeted; no `build-autoinstall-iso` (this host uses cloud images).
Tokens in Keychain: `pve-gpu-readonly` (`iqrar@pam!readonly`, privsep, PVEAuditor on `/`) and `pve-gpu-admin`
(`iqrar@pam!iqrar`, no privsep, so it has the user's Administrator role; asks for the password on use).
On PVE 9 PVEAuditor includes `VM.GuestAgent.Audit`, so guest-agent IP lookups work with the read-only token.
Existing secrets for this host stay where they are: gpu01's sudo password is `~/.cyres-proxmox/gpu01-iqrar.password`.

Rules:
- Never put the personal key (`~/.ssh/id_ed25519`) on this host; use the infra key.
- Passwords are typed by the user and never stored in this folder.
- `ssh proxmon2` is **root**: every command there is a change-capable command.

## proxmon2 (standalone GPU host, added 2026-11-05)
| What | Value |
|---|---|
| Address | 10.202.13.47/22 on vmbr0 (nic0), `proxmon2.cyres.usm.my`, web UI https://10.202.13.47:8006 |
| SSH | `ssh proxmon2` = root, shared key `~/.ssh/infra_ed25519` (SHA256:d5fST0+IfjXoCOm9jpNm9jZ3tevHVrU0W4lTYJDgxSU); user installed it with ssh-copy-id 2026-11-05 |
| Login user | `iqrar` (Linux user + `iqrar@pam`, Administrator on `/`, created by the user 2026-11-23); infra key in its authorized_keys: `ssh iqrar@proxmon2` |
| Host key | ED25519 SHA256:L0QuawxeRcoJ6YtL71YxrdaZrIYmC8XMmowSvY7PUiI (old RSA entry for this IP removed from known_hosts) |
| Version | PVE 9.2.25 (Debian trixie, pve-no-subscription), kernel 7.0.14-28-pve (was 9.2.2 / 7.0.2-6 at install), UEFI + GRUB (not proxmox-boot-tool), LVM root |
| Cluster | **Standalone**, not in NAv6Cloud (no corosync.conf). Don't join without the user's say-so. |
| Hardware | Dell, 2x Xeon Silver 4110 (32 threads), 31 GiB RAM, PERC H730P RAID 7.3T (rotational); local-lvm 7.3T empty |
| GPU | NVIDIA A10 24 GB `af:00.0` [10de:2236], NUMA node 1, alone in IOMMU group 7, 32G BAR mapped (above-4G decoding on), no audio function. Onboard Matrox G200eW3 at 03:00.0 stays with the host. |

Host changes 2026-11-05 (14:40-14:58):
- DNS: installer had 10.207.160.116, which **refuses** queries from 10.202.12.0/22 (rcode 5); .117 too. Now 10.202.1.1 + 8.8.8.8
  (`pvesh set /nodes/proxmon2/dns`). 10.202.1.1 resolves internet names but not cyres/nav6.usm.my (NXDOMAIN). Old file: /root/resolv.conf.bak-20261105.
- Repos: pve-enterprise.sources + ceph.sources set `Enabled: false`; added proxmox.sources (pve-no-subscription). Originals in
  /root/apt-sources.bak-20261105/. full-upgrade: 209 packages → pve-manager 9.2.25, kernel 7.0.14-28-pve.
- Passthrough: IOMMU is on by default (no GRUB change). /etc/modules-load.d/vfio.conf (vfio, vfio_iommu_type1, vfio_pci);
  /etc/modprobe.d/vfio.conf (`options vfio-pci ids=10de:2236 disable_vga=1` + softdeps); /etc/modprobe.d/blacklist-nvidia-host.conf
  (nouveau, nova_core, nvidiafb, nvidia); initramfs rebuilt. After reboot the A10 is on `vfio-pci`.
- NUMA: node0 = even CPUs, 15.7 GB; node1 = odd CPUs, 16.1 GB (the A10's node). A 24 GB VM can't fit in node1's RAM.
- Ubuntu noble cloud image (sha256 checked) kept in /var/lib/vz/import/ for future VMs.

## VMs we manage
| VMID | Name | Node | Spec | Disk | Network | OS / login |
|---|---|---|---|---|---|---|
| 100 | gpu01 | **proxmon2** | 8 vCPU (cpu=host, affinity = node1 CPUs 1,3,…,31), 24 GB fixed (balloon 0), q35 + OVMF (Secure Boot off), **hostpci0 = A10 af:00.0, pcie=1** | local-lvm 200G (HDD RAID), virtio-scsi-single, iothread, discard | vmbr0, **static 10.202.13.225/22** gw 10.202.15.254, DNS 10.202.1.1 8.8.8.8, MAC BC:24:11:79:D6:CD, `ssh gpu01` | Ubuntu 24.04.5 cloud image + Proxmox cloud-init; user `iqrar`, `infra_ed25519` only; sudo password in `~/.cyres-proxmox/gpu01-iqrar.password` |

gpu01 built 2026-11-05 15:00-15:18. Verified: `nvidia-smi` shows NVIDIA A10, 23028 MiB, driver **595.91.07** (CUDA 13.2), no NVRM errors;
packages `nvidia-headless-no-dkms-595-server-open` + `linux-modules-nvidia-595-server-open-generic` (via `ubuntu-drivers install --gpgpu`)
+ `nvidia-utils-595-server`. No CUDA toolkit/Docker yet (user: driver only for now). qemu-guest-agent active, onboot=1, TZ Asia/Kuala_Lumpur.
SSH: password and keyboard-interactive auth off. Host key ED25519 SHA256:jokzzqEHO5P5fv7VZ2Z6P5P3Y+Gz1Td2L4nBzYjBogs (checked via guest agent).
Proxmox cloud-init gave iqrar `NOPASSWD:ALL`; replaced with password sudo (/etc/sudoers.d/90-cloud-init-users) and
/etc/cloud/cloud.cfg.d/99-sudo-password.cfg so a cloud-init re-run (instance-id changes when PVE cloud-init settings change) keeps it.
Recovery if locked out: `qm guest exec 100 -- <cmd>` on proxmon2 runs as root. Keep the cloud-init drive (ide2): it holds the network config.
Sudo password is fed from the file (`sudo -S -p "" … < ~/.cyres-proxmox/gpu01-iqrar.password`), never printed.
The old `~/.ssh/config` entry `Host 10.202.13.225 / ForwardAgent yes` (a previous machine) and its host key were removed.
