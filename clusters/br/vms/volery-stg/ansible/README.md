# Volery staging VMs: Ansible

Sets up the three Volery staging VMs on **br** (106 volery-stg-ca, 107 volery-stg-fleet,
108 volery-stg-core) after cloud-init's first boot (`../vendor-data.yaml`). After this,
doco-cd on each VM deploys from git; nobody copies files to the VMs by hand.

| Tag | What it does | Runs |
|---|---|---|
| `base` | `/etc/hosts` names for the 3 VMs; ufw (SSH in, everything else refused); age; the VM's own age key in `/etc/volery/age.key` (root 600, never leaves the VM); its public half saved to `age-recipients/<vm>.txt` on the laptop | by default |
| `doco-cd` | doco-cd as compose project `/opt/doco-cd`: polls `BitRangerHQ/volery` main every 60 s and deploys this VM's part of `deploy/staging`. Git as the GitHub App, images as the `bitranger-deploy` machine account | by default |
| `certs` | Each service's first TLS certificate into its volume (the sidecars renew them after that). Skips volumes that already have one | only with `--tags certs` |

Docker's published ports (step-ca 9000, Keycloak 8443, core 8080/9444, Fleet Health 9443)
don't go through ufw: Docker puts its own rules first. That is on purpose: they are meant to
be reachable on the LAN, and each is TLS or mutual TLS. Postgres publishes no port.

## What it reads on the laptop

All under `~/.config/volery/` (mode 600), never in this folder or in git:

| File | For |
|---|---|
| `volery-deploy-read.2026-12-21.private-key.pem` | the GitHub App, copied to the VMs as `/etc/volery/doco-cd/github-app.pem` |
| `ghcr-pull-token` | the machine account's read:packages token (expires 2027-12-21), copied as `/etc/volery/doco-cd/registry.env` |
| `staging-ca/services-password` | `certs` only: the CA's `services` provisioner password; it stays on the laptop |

The `certs` tag also needs `step` on the laptop and the CA root in the volery clone
(`deploy/staging/ca/step/certs/root_ca.crt`). The CA is reached by IP from the laptop, so
its certificate must list `10.207.160.153` (CA ceremony).

## Set-up (once per laptop)

```sh
cd infra/clusters/br/vms/volery-stg/ansible
export PATH=/Volumes/Yeah/dev/uv/bin:$PATH     # ansible-core 2.22.1, installed with uv
ansible-galaxy collection install -r requirements.yml -p collections
```

## Running it

br is prod: preview first, every time. `-K` asks for your sudo password once.

```sh
ansible-playbook site.yml -K --check --diff [--tags ...] [--limit ...]   # preview, changes nothing
ansible-playbook site.yml -K [--tags ...] [--limit ...]                  # apply
```

A preview on a VM that has never had a step skips what it can't check yet (ufw, the age key,
starting doco-cd) instead of failing. Keys and tokens never show in the output, even with `--diff`.

## First deploy, in order

doco-cd deploys as soon as it starts, so it starts on a VM only once that VM's secrets
and certificates exist.

1. `--tags base`: all three VMs. Then, in the volery repo, add the three
   `age-recipients/*.txt` keys to `.sops.yaml` (one per folder: ca, core, fleet) and run
   `sops updatekeys` on any file already encrypted.
2. CA ceremony (P5): the CA's secrets and each VM's `.env`, SOPS-encrypted and pushed.
3. `--tags doco-cd --limit volery-stg-ca`: the CA comes up.
4. `--tags certs --limit volery-stg-core,volery-stg-fleet`: first certificates.
5. `--tags doco-cd --limit volery-stg-core,volery-stg-fleet`: core and Fleet Health come up.

After that, deploys are git pushes: a release tag moves the digests in `deploy/staging`,
and each VM picks it up within a minute. Rerunning the playbook is safe: it changes nothing
that is already right, and recreates doco-cd only when its key, token or settings changed.

## Tested

2026-12-22, against Ubuntu 24.04 containers standing in for a VM (SSH, sudo with a password,
Docker) and a throwaway step-ca: preview on a new and a set-up VM, apply, rerun with no changes;
ufw blocks a host port and lets Docker's published ports through; doco-cd healthy and polling
(GitHub refused the lab's fake App key, as it should); certificates issued with the right names,
owners and key modes, and skipped on the second run. Not tested here: the real App key and
token from a VM (the first real run shows it in `docker logs doco-cd-doco-cd-1`).
