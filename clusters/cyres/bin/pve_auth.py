"""Token lookup for the Python tools in bin/ (same order as bin/pve). Returns "id=secret"; never prints it."""
import os, re, subprocess

KC = "pve-cyres"                 # Keychain services pve-cyres-readonly / pve-cyres-admin (account = token id)
LEGACY_DIR = "~/.cyres-proxmox"        # fallback files token-ro / token while migrating


def _acct(svc):
    r = subprocess.run(["security", "find-generic-password", "-s", svc], capture_output=True, text=True)
    m = re.search(r'^\s*"acct"<blob>="(.*)"\s*$', r.stdout, re.M) if r.returncode == 0 else None
    return m.group(1) if m else None


def auth(kind):
    """kind: 'readonly' or 'admin'. Admin reads make macOS ask for the login password."""
    svc = f"{KC}-{kind}"
    acct = _acct(svc)
    if acct:
        r = subprocess.run(["security", "find-generic-password", "-s", svc, "-w"], capture_output=True, text=True)
        if r.returncode != 0:
            raise SystemExit(f"Keychain read of {svc} was refused or failed")
        return f"{acct}={r.stdout.strip()}"
    name = "token-ro" if kind == "readonly" else "token"
    with open(os.path.expanduser(f"{LEGACY_DIR}/{name}")) as f:
        return f.read().strip()
