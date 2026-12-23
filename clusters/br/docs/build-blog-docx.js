const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, ImageRun,
  Table, TableRow, TableCell, WidthType, ShadingType, BorderStyle, LevelFormat,
  Footer, PageNumber, TableOfContents,
} = require("docx");

const OUT = process.argv[2];
const IMG = process.argv[3];
const MONO = "Consolas";
const BODY = "Calibri";
const CONTENT_W = 9026; // A4 minus 1" margins, DXA

// ---------- helpers ----------
function runs(text, base = {}) {
  // `code` → monospace, **bold** → bold
  const out = [];
  const re = /(`[^`]+`|\*\*[^*]+\*\*)/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(new TextRun({ text: text.slice(last, m.index), ...base }));
    const t = m[0];
    if (t.startsWith("`")) out.push(new TextRun({ text: t.slice(1, -1), font: MONO, size: 19, shading: { type: ShadingType.CLEAR, fill: "EFEFEF", color: "auto" }, ...base }));
    else out.push(new TextRun({ text: t.slice(2, -2), bold: true, ...base }));
    last = m.index + t.length;
  }
  if (last < text.length) out.push(new TextRun({ text: text.slice(last), ...base }));
  return out;
}
const P = (text, opts = {}) => new Paragraph({ children: runs(text), spacing: { after: 140, line: 288 }, keepNext: /:\s*$/.test(text), ...opts });
const H1 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(t)] });
const H2 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(t)] });
const H3 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun(t)] });
const bullet = (t, level = 0) => new Paragraph({ numbering: { reference: "bullets", level }, children: runs(t), spacing: { after: 80, line: 276 } });
const num = (t, ref = "steps") => new Paragraph({ numbering: { reference: ref, level: 0 }, children: runs(t), spacing: { after: 80, line: 276 } });

function code(block, label) {
  const lines = block.replace(/^\n/, "").replace(/\n\s*$/, "").split("\n");
  const border = { style: BorderStyle.SINGLE, size: 4, color: "C8C8C8", space: 6 };
  const paras = [];
  if (label) paras.push(new Paragraph({ children: [new TextRun({ text: label, font: BODY, size: 17, color: "666666", italics: true })], spacing: { before: 60, after: 40 }, keepNext: true }));
  lines.forEach((ln, i) => {
    paras.push(new Paragraph({
      children: [new TextRun({ text: ln.length ? ln : " ", font: MONO, size: 17, color: "1F1F1F" })],
      shading: { type: ShadingType.CLEAR, fill: "F4F4F4", color: "auto" },
      border: { left: border, right: border, top: i === 0 ? border : undefined, bottom: i === lines.length - 1 ? border : undefined },
      spacing: { before: 0, after: i === lines.length - 1 ? 200 : 0, line: 240 },
      keepLines: true, keepNext: i !== lines.length - 1,
    }));
  });
  return paras;
}

function table(header, rows, widths) {
  const total = widths.reduce((a, b) => a + b, 0);
  const cellBorder = { style: BorderStyle.SINGLE, size: 4, color: "BFBFBF" };
  const borders = { top: cellBorder, bottom: cellBorder, left: cellBorder, right: cellBorder };
  const mk = (text, i, head) => new TableCell({
    width: { size: widths[i], type: WidthType.DXA },
    borders,
    shading: head ? { type: ShadingType.CLEAR, fill: "1F3864", color: "auto" } : undefined,
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    children: [new Paragraph({ children: runs(text, head ? { bold: true, color: "FFFFFF" } : {}), spacing: { after: 0, line: 252 } })],
  });
  return new Table({
    width: { size: total, type: WidthType.DXA },
    columnWidths: widths,
    rows: [
      new TableRow({ tableHeader: true, children: header.map((h, i) => mk(h, i, true)) }),
      ...rows.map((r) => new TableRow({ children: r.map((c, i) => mk(c, i, false)) })),
    ],
  });
}
const gap = () => new Paragraph({ children: [], spacing: { after: 120 } });

function image(file, pxW, pxH, caption) {
  const w = 600, h = Math.round((pxH / pxW) * w);
  return [
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 120, after: 60 }, keepNext: true,
      children: [new ImageRun({ type: "png", data: fs.readFileSync(path.join(IMG, file)), transformation: { width: w, height: h },
        altText: { title: caption, description: caption, name: file } })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 220 }, children: [new TextRun({ text: caption, italics: true, size: 18, color: "555555" })] }),
  ];
}
function callout(title, text, fill = "EAF1FB", edge = "2E74B5") {
  const b = { style: BorderStyle.SINGLE, size: 18, color: edge, space: 8 };
  return [
    new Paragraph({ shading: { type: ShadingType.CLEAR, fill, color: "auto" }, border: { left: b }, spacing: { before: 120, after: 0 }, keepNext: true,
      children: [new TextRun({ text: title, bold: true })] }),
    new Paragraph({ shading: { type: ShadingType.CLEAR, fill, color: "auto" }, border: { left: b }, spacing: { after: 200, line: 276 }, children: runs(text) }),
  ];
}

// ---------- content ----------
const c = [];

c.push(new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun("The 10 Mb/s Cable That Broke a Proxmox Cluster")] }));
c.push(new Paragraph({ spacing: { after: 240 }, children: [new TextRun({ text: "Debugging lost quorum, a 30 GB corosync process, “invalid PVE ticket” errors and a hung upgrade on a two-node Proxmox VE 8 cluster, and finding the real cause in the network link.", italics: true, size: 24, color: "444444" })] }));

c.push(H1("TL;DR"));
c.push(P("A two-node Proxmox VE 8.4 cluster had been read-only for three weeks. We couldn’t create an API token, the web UI threw `permission denied - invalid PVE ticket (401)`, one node showed a grey question mark, and an `apt upgrade` hung with failing service jobs. On the surface it looked like several separate corosync/pmxcfs bugs."));
c.push(P("**The real cause was physical:** one node’s 1 GbE uplink had auto-negotiated at **10 Mb/s**. Small corosync heartbeats still got through, so the cluster even reported itself as quorate. The larger messages that pmxcfs (the `/etc/pve` cluster filesystem) uses to sync were dropped. corosync retransmitted them forever, its memory grew until the kernel killed it, and every service that touched `/etc/pve` got stuck behind it."));
c.push(P("Replacing the cable/port brought the link back to 1000 Mb/s, and the cluster synced **by itself** within seconds. Everything else was a symptom."));
c.push(...callout("Check this first next time", "`cat /sys/class/net/<nic>/speed` on every cluster node, and a ping with a large packet that isn't allowed to fragment: `ping -M do -s 1472 <other-node>`. If small pings are fast and big ones are slow or lost, the network is the problem, not corosync."));

c.push(H1("The environment"));
c.push(table(["Item", "Details"], [
  ["Cluster", "2 nodes, `pve` (10.0.10.11) and `pve1` (10.0.10.12), Proxmox VE 8.4, Debian 12 (bookworm)"],
  ["Hardware", "2 × Dell PowerEdge R740, 16 threads, 125 GiB RAM each"],
  ["Cluster network", "corosync over knet, single link (ring0) on the main LAN bridge `vmbr0`"],
  ["Uplink NIC", "Onboard Broadcom BCM5720 1 GbE (`tg3` driver), port `eno3` on both nodes"],
  ["Workload", "`pve` runs two production VMs and one LXC container; `pve1` was empty and meant to host a new VM"],
], [2200, 6826]));
c.push(gap());
c.push(P("With only two nodes, each one has one vote and quorum needs both. If the nodes can’t talk to each other, **both** go read-only. Running VMs keep running, but nothing in `/etc/pve` can be changed: no new VMs, users, tokens or permissions."));

c.push(H1("Timeline"));
c.push(table(["When", "What happened"], [
  ["Aug", "`pve1` booted. Its link was probably already at 10 Mb/s, but we can't tell exactly when it degraded."],
  ["29 Oct 01:51", "corosync on `pve1` was **killed by the kernel for running out of memory (OOM)** and never restarted. The cluster lost quorum, and `/etc/pve` went read-only on both nodes."],
  ["19 Nov 11:31", "Restarted corosync on `pve1`: the cluster was quorate again."],
  ["11:35", "Found corosync on `pve` using **30 GB of RAM** and restarted it."],
  ["11:47", "The web UI showed `invalid PVE ticket (401)` for anything on `pve1`."],
  ["11:49", "Started `apt upgrade` on `pve1`; it hung near the end with failing service jobs."],
  ["11:56–12:24", "Restarted pve-cluster on each node in turn: still no sync."],
  ["12:27", "corosync diagnostics: endless retransmits, an out-of-date view of the cluster on `pve1`, and a stray node sending packets."],
  ["12:34–12:38", "Coordinated restart of both nodes. apt restarted pmxcfs too early, so `pve1` was orphaned again."],
  ["12:47–13:20", "`pve1` hung during shutdown and had to be power-cycled."],
  ["13:30", "**Root cause found:** `pve1` `eno3` was at 10 Mb/s."],
  ["13:55", "Cable/port fixed, link at 1000 Mb/s, cluster synced on its own. Done."],
], [1700, 7326]));
c.push(gap());

// ---- Symptom 1
c.push(H1("Symptom 1: can't create an API token (the cluster is read-only)"));
c.push(P("Creating an API token failed with a quorum error. Both nodes had been up for weeks, so the first question was why they couldn’t see each other."));
c.push(...code(`
$ systemctl is-active corosync pve-cluster        # on pve1
failed
active

$ systemctl show corosync -p Result,ExecMainStatus,ExecMainExitTimestamp
Result=oom-kill
ExecMainStatus=9
ExecMainExitTimestamp=Thu 2026-10-29 01:51:02 +08
`, "pve1: corosync was killed by the OOM killer three weeks earlier"));
c.push(P("`pve`’s corosync was still running but had only its own vote. `systemctl status` wasn't obvious at first: it showed the unit as failed “since” the boot date, so read `ExecMainExitTimestamp` to see when the process actually died."));
c.push(...code(`
$ sudo systemctl restart corosync          # on pve1
$ sudo pvecm status | grep -E "Quorate|Total votes"
Total votes:      2
Quorate:          Yes
`, "Fix for the immediate quorum problem"));

// ---- Symptom 2
c.push(H1("Symptom 2: corosync using 30 GB of RAM"));
c.push(P("After quorum came back, the other node's corosync turned out to be enormous:"));
c.push(...code(`
$ ps -o pid,rss,vsz,etime,time,args -C corosync      # on pve
    PID      RSS      VSZ     ELAPSED     TIME COMMAND
   1123 31633556 32026696 30-19:13:18 19:22:41 /usr/sbin/corosync -f
`, "RSS is in KiB: about 30 GB after 30 days"));
c.push(P("That’s roughly 1 GB per day, and it explains `pve1`’s OOM kill as well. corosync runs with `oom_score_adj 0`, so the OOM killer could just as easily have picked one of the production VMs. Restarting it brought it down to about 165 MB. Measured over a few minutes with both nodes up, memory stayed flat, so it **wasn’t a constant leak**. It grew when something went wrong. We’ll come back to what that was."));
c.push(...code(`
p=$(pgrep -x corosync)
grep -E "VmRSS|Threads" /proc/$p/status
`, "Quick way to watch corosync memory over time"));

// ---- Symptom 3
c.push(H1("Symptom 3: “permission denied - invalid PVE ticket (401)”"));
c.push(...image("01-invalid-pve-ticket.png", 2210, 810, "Figure 1: the web UI rejects the login ticket for a VM on pve1, even for a full administrator"));
c.push(P("This is **not** a permissions problem. When you log in, Proxmox gives the browser a ticket signed with a cluster-wide key, `/etc/pve/authkey.key`. It rotates that key, and it did so as soon as quorum came back. When the UI shows a guest on the other node, the request is passed to that node, which checks the ticket against **its** copy of the key."));
c.push(...code(`
pve : /etc/pve/authkey.pub  2026-11-19 11:31:33  640
pve1: /etc/pve/authkey.pub  2026-08-14 11:54:05  440
`, "stat -c '%n %y %a' /etc/pve/authkey.pub on both nodes"));
c.push(P("The two nodes had different keys, and `pve1`’s files were mode 440 (read-only). So `pve1`’s pmxcfs **had never reattached to corosync** after corosync was restarted underneath it. Restarting corosync alone isn't enough."));
c.push(...callout("Gotcha", "After restarting corosync on a node, also restart `pve-cluster` (pmxcfs) on that node, then check that `/etc/pve/authkey.pub` has the same timestamp on every node.", "FFF4E5", "C55A11"));

// ---- Symptom 4
c.push(H1("Symptom 4: the upgrade hangs and service jobs fail"));
c.push(P("While this was going on, `pve1` was upgraded from 8.4.1 to 8.4.21. Its apt sources had pointed at the enterprise repository with no subscription, so it had never received updates. The upgrade installed almost everything, then printed this and stopped:"));
c.push(...image("02-apt-upgrade-service-failures.png", 2276, 482, "Figure 2: pve-manager's install step can't restart pvedaemon, pveproxy, pvestatd or pvescheduler"));
c.push(P("The packages themselves were fine. The service restarts failed because the old daemons were stuck in **uninterruptible sleep (D state)** waiting on `/etc/pve`, which can't be killed:"));
c.push(...code(`
$ ps -eo pid,etime,stat,args | awk '$3 ~ /D/'
   1141 96-20:04:55 Ds   pve-firewall
   1143 96-20:04:55 Ds   pvestatd
2435122       02:35 D    /usr/bin/perl /usr/bin/pvecm updatecerts --silent
2435152       01:43 D    pvescheduler

$ dpkg -l | awk '$1 !~ /^(ii|rc)$/ && NR>5 {print $1, $2}'
it ca-certificates
iF pve-ha-manager
it systemd
...
`, "Processes stuck on the cluster filesystem, and packages not yet fully configured"));
c.push(P("A stuck `pvestatd` is also why the node shows a **grey question mark** in the UI. It's the daemon that reports node status, and it couldn't report anything."));
c.push(...callout("Don't do this", "Don't Ctrl-C the upgrade and don't reboot while packages show `iF`/`it`. The bootloader update for the new kernel runs in those pending steps. Fix the cluster filesystem, let apt finish, then reboot.", "FDECEC", "C00000"));

// ---- Digging into corosync
c.push(H1("Digging into corosync"));
c.push(P("Restarting pve-cluster on each node in turn didn't help. The next step was to look at corosync itself on both nodes:"));
c.push(...code(`
sudo corosync-cfgtool -s
sudo corosync-cpgtool
sudo corosync-quorumtool -s | grep -E "Quorate|Total votes"
sudo journalctl -u corosync -u pve-cluster --since "12:15" --no-pager | tail -30
`, "Read-only diagnostics, run on each node"));
c.push(P("Three things stood out:"));
c.push(H3("1. Messages that never get acknowledged"));
c.push(...code(`
pve corosync[3647636]: [TOTEM ] Retransmit List: c d 32 33 43 44
pve corosync[3647636]: [TOTEM ] Retransmit List: c d 32 33 43 44
pve corosync[3647636]: [TOTEM ] Retransmit List: c d 32 33 43 44
`, "The same six messages, retransmitted every second"));
c.push(H3("2. The two nodes disagree about who's in the cluster"));
c.push(P("`corosync-cpgtool` lists the processes in each corosync process group. pmxcfs uses two groups, `pve_dcdb_v1` and `pve_kvstore_v1`:"));
c.push(table(["Group", "What pve sees", "What pve1 sees"], [
  ["pve_dcdb_v1", "pve 3655574 + pve1 2435353 (current)", "only pve 1057, a pmxcfs process that had exited hours earlier"],
  ["pve_kvstore_v1", "3655574 + 2435353", "1057 + 2433685, both exited"],
], [1900, 3400, 3726]));
c.push(gap());
c.push(P("`pve1`’s corosync had stopped processing cluster membership changes. Its new pmxcfs never joined the sync group, so each side waited for the other forever. Both nodes still reported `Quorate: Yes`."));
c.push(H3("3. A stray node sending packets to both nodes"));
c.push(...code(`
[KNET  ] nsscrypto: Digest does not match. Check crypto key and configuration.
[KNET  ] rx: Unable to decrypt packet from 10.0.10.15:5405 (size 80)!
`, "About once a second, on both nodes"));
c.push(P("10.0.10.15 was an old node from a different cluster. It had been removed from that cluster but was still running corosync with stale settings. Its packets are rejected before they reach corosync's messaging layer, so it wasn't the cause, but it's noise worth removing. As a temporary measure we dropped it with a firewall rule; the proper fix is to stop corosync on that machine."));
c.push(...code(`
sudo iptables -I INPUT -s 10.0.10.15 -p udp --dport 5405:5412 -j DROP
`, "Temporary: block the stray node's corosync traffic (lost on reboot)"));

// ---- Coordinated restart
c.push(H1("Attempt: a coordinated restart"));
c.push(P("The standard recovery is to restart the whole stack on both nodes in a fixed order. VMs keep running throughout:"));
c.push(...code(`
# 1. stop the cluster filesystem on both nodes
ssh -t pve  'sudo systemctl stop pve-cluster'
ssh -t pve1 'sudo systemctl stop pve-cluster'
# 2. fresh corosync on both
ssh -t pve1 'sudo systemctl restart corosync'
ssh -t pve  'sudo systemctl restart corosync'
# 3. check: quorate, 2 votes, no new "Retransmit" lines
ssh -t pve  'sleep 15; sudo corosync-quorumtool -s | grep -E "Quorate|Total votes"'
# 4. start the cluster filesystem, pve first, then pve1
ssh -t pve  'sudo systemctl start pve-cluster'
ssh -t pve1 'sudo systemctl start pve-cluster && sleep 5 && sudo corosync-cpgtool'
`, "Coordinated restart order"));
c.push(P("It still didn't sync, partly because of a nasty interaction. The upgrade finished in the background during step 1, and its install steps restarted `pve-ha-crm`, which **pulled pve-cluster back up** before corosync had been restarted. pmxcfs attached to the old corosync, rotated its own login key, and lost its connection when corosync restarted 71 seconds later. That's the same failure as before."));
c.push(P("A reboot of `pve1` was due anyway for the new kernel, but the node then hung in shutdown for over 20 minutes. Non-root SSH was refused with `System is going down`, because systemd was waiting on processes in D state that will never exit. A power-button reset was the only way out. That's safe on an empty node; on a loaded node, use `sync; systemctl reboot --force --force` as root, or the sysrq trigger."));
c.push(P("**After a clean boot on the new kernel, the cluster still wouldn't sync.** That ruled out stale software state and pointed somewhere else."));

// ---- Root cause
c.push(H1("The root cause: a 1 GbE link running at 10 Mb/s"));
c.push(P("If quorum works but syncing doesn't, look at what's different between the two kinds of traffic: **heartbeats are tiny, sync messages are big**. So test with big packets:"));
c.push(...code(`
for s in 56 1000 1472 1473; do ping -M do -c 3 -s $s 10.0.10.11; done   # don't fragment
for s in 20000 60000;      do ping -c 3 -s $s 10.0.10.11; done          # fragmented
`, "Path test between the nodes (1472 = 1500 MTU minus 28 bytes of headers)"));
c.push(table(["Packet size", "Round trip", "Loss"], [
  ["56 bytes", "0.6 ms", "0%"],
  ["1000–1472 bytes (full frame)", "3–26 ms (5–40× slower)", "up to 67%"],
  ["20 KB (fragmented)", "34 ms", "33–67%"],
  ["60 KB (fragmented)", "—", "100%"],
], [3400, 3200, 2426]));
c.push(gap());
c.push(P("MTU was 1500 everywhere, so it wasn't an MTU mismatch. Next, the link itself:"));
c.push(...code(`
$ cat /sys/class/net/eno3/speed     # pve
1000
$ cat /sys/class/net/eno3/speed     # pve1
10

$ ethtool eno3 | grep -E "Speed|Duplex|Auto-neg"    # pve1
        Speed: 10Mb/s
        Duplex: Full
        Auto-negotiation: on
`, "Same NIC, same driver, same firmware. One link at gigabit, the other at 10 Mb/s"));
c.push(P("Interface error counters were all zero, so nothing in the usual stats looked wrong. A gigabit port that negotiates down to 10 Mb/s almost always means a **bad cable** (gigabit needs all four pairs), a **bad or misconfigured switch port**, or a port hard-set to 10 Mb/s. It survived a cold boot, which ruled out a driver glitch."));

c.push(H2("Why one slow link explains every symptom"));
c.push(bullet("**Quorum looked fine:** heartbeats are small enough to fit through 10 Mb/s."));
c.push(bullet("**pmxcfs never synced:** sync bursts arrive from the gigabit side, the switch's buffer for the 10 Mb/s port overflows, packets are dropped, and corosync retransmits the same messages forever."));
c.push(bullet("**corosync's memory growth:** messages that are never acknowledged pile up in corosync's queues. After the fix, `pve`’s corosync had grown from 169 MB to 320 MB in under 90 minutes while stuck. Months of this most likely led to the OOM kill on 29 Oct. This is our best explanation, not a confirmed corosync bug."));
c.push(bullet("**401 invalid ticket, D-state processes, the grey “?” and the hung upgrade:** all of them are things that wait on a cluster filesystem that can't finish syncing."));

// ---- Fix
c.push(H1("The fix"));
c.push(num("Replace the patch cable on `pve1` `eno3` (on the R740, the first port of the onboard 4-port 1 GbE card), and/or move it to another switch port."));
c.push(num("Check the link: `cat /sys/class/net/eno3/speed` should show `1000`."));
c.push(num("Nothing else. The cluster synced **by itself** within seconds of the link coming back."));
c.push(...code(`
eno3 speed=1000 duplex=full
to pve DF 56:    0% packet loss  rtt avg 0.207 ms
to pve DF 1472:  0% packet loss  rtt avg 0.329 ms
to pve 20000:    0% packet loss  rtt avg 0.651 ms
to pve 60000:    0% packet loss  rtt avg 1.370 ms

pve : /etc/pve/authkey.pub  2026-11-19 11:31:33     pve1: same
pve : /etc/pve/user.cfg     2026-11-19 13:04:05     pve1: same
D-state processes: none on either node
`, "After the fix: full speed, no loss, cluster filesystem identical on both nodes"));
c.push(P("Finally, log out of the web UI and back in to get a fresh ticket. Both nodes show green again."));

// ---- API token permissions
c.push(H1("Side note: API token with Privilege Separation"));
c.push(P("Once the cluster was writable, the new token authenticated but `/access/permissions` returned `{}` and `/cluster/status` returned `403 Permission check failed (/, Sys.Audit)`. That's expected. A token created with **Privilege Separation** ticked gets only the permissions you give the token itself, capped at what its user has. Give it its own ACL entry:"));
c.push(...code(`
sudo pveum acl modify / --tokens 'admin@pam!automation' --roles Administrator
sudo pveum acl list
`, "Or in the UI: Datacenter > Permissions > Add > API Token Permission, path /, role Administrator, Propagate on"));

// ---- Lessons
c.push(H1("Lessons learned"));
c.push(bullet("**Check the physical layer first.** One `cat /sys/class/net/*/speed` would have saved hours. Add link speed to your monitoring and alert on anything below the expected speed."));
c.push(bullet("**“Quorate: Yes” doesn't mean the cluster is healthy.** Also check for `Retransmit List` in the corosync journal, compare `corosync-cpgtool` output across nodes, and check that `/etc/pve/authkey.pub` has the same timestamp everywhere."));
c.push(bullet("**Watch corosync memory.** A corosync that grows steadily is a sign that messages aren't getting through, and it can take a node down through the OOM killer."));
c.push(bullet("**After restarting corosync, restart pve-cluster too,** and make sure nothing (apt, HA services) brings pmxcfs back up in the middle of a coordinated restart."));
c.push(bullet("**Two-node clusters are fragile.** Any problem between the nodes makes both read-only. A QDevice (a small third vote on another machine) lets the surviving node keep quorum."));
c.push(bullet("**Point every node at a repository it can actually use.** One node had only the enterprise repo and no subscription, so it silently fell months behind the other."));
c.push(bullet("**Clean up removed nodes.** A decommissioned node that still runs corosync keeps sending packets to its old peers' addresses."));
c.push(bullet("**Processes in D state can't be killed.** If shutdown hangs on them, only a forced reboot clears them, so plan for that before you start."));

// ---- Cheat sheet
c.push(H1("Command cheat sheet"));
c.push(...code(`
# Link and path health
cat /sys/class/net/eno3/speed /sys/class/net/eno3/duplex
ethtool eno3 | grep -E "Speed|Duplex|Auto-neg"
ip -s -s link show eno3
ping -M do -c 5 -s 1472 <peer>          # full frame, don't fragment
ping -c 5 -s 60000 <peer>               # large, fragmented

# corosync / quorum
sudo pvecm status
sudo corosync-quorumtool -s
sudo corosync-cfgtool -s
sudo corosync-cpgtool                   # compare across nodes
sudo journalctl -u corosync --since -1h | grep -E "Retransmit|decrypt|link"
systemctl show corosync -p Result,ExecMainExitTimestamp
grep -E "VmRSS" /proc/$(pgrep -x corosync)/status

# pmxcfs (/etc/pve) sync state
stat -c "%n %y %a" /etc/pve/authkey.pub /etc/pve/user.cfg   # must match on all nodes
timeout -s KILL 5 ls /etc/pve/nodes/$(hostname)            # hangs = not synced
ps -eo pid,etime,stat,args | awk '$3 ~ /D/'                 # stuck processes

# Recovery (VMs keep running)
sudo systemctl restart corosync && sudo systemctl restart pve-cluster
sudo systemctl restart pvedaemon pveproxy pvestatd

# Upgrade state
dpkg -l | awk '$1 !~ /^(ii|rc)$/ && NR>5'
`));

// ---------- document ----------
const doc = new Document({
  creator: "admin",
  title: "The 10 Mb/s Cable That Broke a Proxmox Cluster",
  description: "Troubleshooting a two-node Proxmox VE cluster: quorum loss, corosync memory growth, invalid PVE ticket, hung upgrade; root cause a 10 Mb/s link.",
  styles: {
    default: { document: { run: { font: BODY, size: 22 } } },
    paragraphStyles: [
      { id: "Title", name: "Title", basedOn: "Normal", next: "Normal", run: { font: BODY, size: 48, bold: true, color: "1F3864" }, paragraph: { spacing: { before: 0, after: 120 }, keepNext: true } },
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: BODY, size: 32, bold: true, color: "1F3864" }, paragraph: { spacing: { before: 360, after: 140 }, keepNext: true, outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: BODY, size: 26, bold: true, color: "2E74B5" }, paragraph: { spacing: { before: 240, after: 100 }, keepNext: true, outlineLevel: 1 } },
      { id: "Heading3", name: "Heading 3", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: BODY, size: 23, bold: true, color: "404040" }, paragraph: { spacing: { before: 200, after: 80 }, keepNext: true, outlineLevel: 2 } },
    ],
  },
  numbering: {
    config: [
      { reference: "bullets", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 270 } } } }] },
      { reference: "steps", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 300 } } } }] },
    ],
  },
  sections: [{
    properties: { page: { margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], size: 18, color: "808080" })] })] }) },
    children: c,
  }],
});

Packer.toBuffer(doc).then((buf) => { fs.writeFileSync(OUT, buf); console.log("wrote", OUT, buf.length, "bytes"); });
