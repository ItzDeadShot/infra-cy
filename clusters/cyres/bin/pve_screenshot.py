"""Minimal RFB client over the Proxmox vncwebsocket: one full framebuffer -> PNG. See bin/pve-screenshot."""
import asyncio, json, os, ssl, struct, sys, urllib.parse, urllib.request

import websockets
from Crypto.Cipher import DES
from PIL import Image

HOST = os.environ.get("PVE_HOST", "10.207.160.177")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # -I drops the script dir
from pve_auth import auth  # noqa: E402
TOKEN = auth("admin")  # vncproxy needs VM.Console, which the read-only token lacks
CTX = ssl.create_default_context()
CTX.check_hostname = False
CTX.verify_mode = ssl.CERT_NONE
AUTH = {"Authorization": f"PVEAPIToken={TOKEN}"}


def api_post(path, data):
    req = urllib.request.Request(f"https://{HOST}:8006/api2/json{path}", data=urllib.parse.urlencode(data).encode(),
                                 headers=AUTH, method="POST")
    return json.load(urllib.request.urlopen(req, context=CTX))["data"]


class Stream:
    def __init__(self, ws):
        self.ws, self.buf = ws, b""

    async def read(self, n):
        while len(self.buf) < n:
            msg = await self.ws.recv()
            self.buf += msg if isinstance(msg, bytes) else msg.encode()
        out, self.buf = self.buf[:n], self.buf[n:]
        return out


def vnc_des(password, challenge):
    key = bytes(int(f"{b:08b}"[::-1], 2) for b in password.encode()[:8].ljust(8, b"\0"))
    return DES.new(key, DES.MODE_ECB).encrypt(challenge)


async def grab(node, vmid, out):
    vp = api_post(f"/nodes/{node}/qemu/{vmid}/vncproxy", {"websocket": 1})
    q = urllib.parse.urlencode({"port": vp["port"], "vncticket": vp["ticket"]})
    url = f"wss://{HOST}:8006/api2/json/nodes/{node}/qemu/{vmid}/vncwebsocket?{q}"
    async with websockets.connect(url, ssl=CTX, additional_headers=AUTH, subprotocols=["binary"],
                                  max_size=None) as ws:
        s = Stream(ws)
        await s.read(12)
        await ws.send(b"RFB 003.008\n")
        ntypes = (await s.read(1))[0]
        types = await s.read(ntypes)
        if 2 in types:
            await ws.send(bytes([2]))
            await ws.send(vnc_des(vp["ticket"], await s.read(16)))
        else:
            await ws.send(bytes([1]))
        if struct.unpack(">I", await s.read(4))[0] != 0:
            sys.exit("VNC auth failed")
        await ws.send(bytes([1]))  # shared
        w, h = struct.unpack(">HH", await s.read(4))
        await s.read(16)
        await s.read(struct.unpack(">I", await s.read(4))[0])
        # 32bpp little-endian BGRX
        await ws.send(struct.pack(">BxxxBBBBHHHBBBxxx", 0, 32, 24, 0, 1, 255, 255, 255, 16, 8, 0))
        await ws.send(struct.pack(">BxHi", 2, 1, 0))  # raw only
        await ws.send(struct.pack(">BBHHHH", 3, 0, 0, 0, w, h))
        img = Image.new("RGB", (w, h))
        while True:
            mtype = (await s.read(1))[0]
            if mtype == 0:
                await s.read(1)
                nrect = struct.unpack(">H", await s.read(2))[0]
                for _ in range(nrect):
                    x, y, rw, rh, enc = struct.unpack(">HHHHi", await s.read(12))
                    if enc == -223:  # DesktopSize
                        w, h = rw, rh
                        img = Image.new("RGB", (w, h))
                        continue
                    data = await s.read(rw * rh * 4)
                    img.paste(Image.frombytes("RGB", (rw, rh), data, "raw", "BGRX"), (x, y))
                break
            elif mtype == 1:
                await s.read(1)
                _, n = struct.unpack(">HH", await s.read(4))
                await s.read(n * 6)
            elif mtype == 2:
                continue
            elif mtype == 3:
                await s.read(3)
                await s.read(struct.unpack(">I", await s.read(4))[0])
        img.save(out)
        print(f"saved {out} ({w}x{h})")


if __name__ == "__main__":
    node, vmid, out = sys.argv[1:4]
    asyncio.run(grab(node, vmid, out))
