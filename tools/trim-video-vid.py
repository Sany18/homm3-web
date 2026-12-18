#!/usr/bin/env python3
"""Trim the HoMM3 VIDEO.VID (629 MB) to the small in-game .BIK clips (town screens, tavern, spells).

    tools/trim-video-vid.py <full VIDEO.VID> <out VIDEO.VID> [max_mb=2]

VID layout: u32 count, count x (char[40] name, u32 absolute offset), then the data; a size is the gap to the next offset.
The archive holds every clip twice (.SMK and .BIK); we keep only .BIK below max_mb: the intro, endings and campaign movies
(30-67 MB each) would make the launcher read the whole file into memory.
"""
import os, struct, sys

src, dst = sys.argv[1], sys.argv[2]
limit = float(sys.argv[3]) * 1e6 if len(sys.argv) > 3 else 2e6
with open(src, 'rb') as f:
    size = os.fstat(f.fileno()).st_size
    n, = struct.unpack('<I', f.read(4))
    ents = [(f.read(40), struct.unpack('<I', f.read(4))[0]) for _ in range(n)]
    offs = [o for _, o in ents] + [size]
    keep = [(i, nm) for i, (nm, _) in enumerate(ents)
            if nm.split(b'\0')[0].lower().endswith(b'.bik') and offs[i + 1] - offs[i] < limit]
    pos = 4 + 44 * len(keep)
    head, body = [struct.pack('<I', len(keep))], []
    for i, nm in keep:
        head.append(nm + struct.pack('<I', pos))
        f.seek(offs[i]); data = f.read(offs[i + 1] - offs[i])
        body.append(data); pos += len(data)
with open(dst, 'wb') as out:
    out.write(b''.join(head)); out.write(b''.join(body))
print(f"{len(keep)} of {n} clips, {pos / 1e6:.1f} MB")
