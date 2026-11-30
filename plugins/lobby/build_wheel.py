"""Builds rimewright_lobby-<version>-py3-none-any.whl without pip/setuptools (a wheel is a zip with a dist-info folder).
Usage: python build_wheel.py <out-dir>"""
import base64
import hashlib
import sys
import zipfile
from pathlib import Path

VERSION = "0.2.0"
HERE = Path(__file__).parent
out = Path(sys.argv[1] if len(sys.argv) > 1 else HERE)
name = f"endstone_rimewright_lobby-{VERSION}-py3-none-any.whl"
di = f"endstone_rimewright_lobby-{VERSION}.dist-info"
files = {
    "rimewright_lobby/__init__.py": (HERE / "rimewright_lobby" / "__init__.py").read_bytes(),
    f"{di}/METADATA": f"Metadata-Version: 2.1\nName: endstone-rimewright-lobby\nVersion: {VERSION}\nSummary: Server list for console players (Rimewright Console Connect)\nRequires-Python: >=3.10\nRequires-Dist: endstone\n".encode(),
    f"{di}/WHEEL": b"Wheel-Version: 1.0\nGenerator: rimewright\nRoot-Is-Purelib: true\nTag: py3-none-any\n",
    f"{di}/entry_points.txt": b"[endstone]\nrimewright_lobby = rimewright_lobby:RimewrightLobby\n",
    f"{di}/top_level.txt": b"rimewright_lobby\n",
}
rec = []
for p, data in files.items():
    h = base64.urlsafe_b64encode(hashlib.sha256(data).digest()).rstrip(b"=").decode()
    rec.append(f"{p},sha256={h},{len(data)}")
rec.append(f"{di}/RECORD,,")
files[f"{di}/RECORD"] = ("\n".join(rec) + "\n").encode()
out.mkdir(parents=True, exist_ok=True)
with zipfile.ZipFile(out / name, "w", zipfile.ZIP_DEFLATED) as z:
    for p, data in files.items():
        z.writestr(p, data)
print(out / name)
