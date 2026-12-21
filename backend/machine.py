"""Is this computer heavy enough to run a language model of its own.

A church that wants nothing to leave the building can have the moments found by a model on
its own computer. On the right machine that takes a few minutes, on an ordinary laptop half
an hour or more, and on an old one it does not work at all. Ten gigabytes further on is the
wrong moment to find out, so this looks first and says it as it is.

What decides it is where the model fits. An Apple chip shares its memory with the graphics
part, so there it is the memory of the Mac that counts. An NVIDIA card has memory of its
own. Without either, the processor does it, from the ordinary memory and much slower.

The times are an order of magnitude, not a measurement: nobody has timed it on this machine.
"""

import os
import platform
import shutil
import subprocess
from dataclasses import dataclass
from functools import lru_cache

GIB = 1024 ** 3

# Two models, both read off ollama.com/library with the size it gives. The small one is what
# a machine with 16 GB can hold next to its ordinary work; the large one wants more room.
SMALL = "gemma4:e4b"
LARGE = "gemma4:12b"
SIZES = {SMALL: 6_600_000_000, LARGE: 7_700_000_000}

# A machine sold with 16 GB reports a little less, and one whose graphics borrow from it
# reports less still. Hence the odd numbers: just under what is printed on the box.
ENOUGH = 13 * GIB
PLENTY = 23 * GIB
CARD_ENOUGH = int(7.5 * GIB)
CARD_PLENTY = int(11.5 * GIB)

# What Ollama itself asks for (docs.ollama.com, Windows and macOS).
OLDEST_WINDOWS = 19045  # Windows 10 22H2
OLDEST_MAC = 14


@dataclass(frozen=True)
class Machine:
    system: str  # Windows, Darwin or Linux
    release: int = 0  # the Windows build or the macOS version; 0 when it could not be read
    apple_chip: bool = False
    memory: int = 0  # bytes; 0 when it could not be read
    card: str = ""  # the NVIDIA card, by the name its driver gives it
    card_memory: int = 0


@dataclass(frozen=True)
class Verdict:
    level: str  # good | slow | no
    says: str
    model: str = SMALL


def memory() -> int:
    """How much memory the machine has, in bytes, or 0 when it will not say."""
    try:
        if platform.system() == "Windows":
            return _windows_memory()
        if platform.system() == "Darwin":
            said = subprocess.run(["/usr/sbin/sysctl", "-n", "hw.memsize"], capture_output=True, text=True, timeout=5)
            return int(said.stdout.strip() or 0)
        return os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES")
    except (OSError, ValueError, AttributeError, subprocess.SubprocessError):
        return 0


def _windows_memory() -> int:
    import ctypes

    class Status(ctypes.Structure):  # MEMORYSTATUSEX
        _fields_ = [("dwLength", ctypes.c_ulong), ("dwMemoryLoad", ctypes.c_ulong)] + [
            (name, ctypes.c_ulonglong) for name in (
                "ullTotalPhys", "ullAvailPhys", "ullTotalPageFile", "ullAvailPageFile",
                "ullTotalVirtual", "ullAvailVirtual", "ullAvailExtendedVirtual")]

    status = Status()
    status.dwLength = ctypes.sizeof(Status)
    if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status)):
        return 0
    return int(status.ullTotalPhys)


def card() -> tuple[str, int]:
    """The NVIDIA card with the most memory, and how much that is. nvidia-smi comes with the driver."""
    smi = shutil.which("nvidia-smi")
    if smi is None:
        return "", 0
    try:
        said = subprocess.run([smi, "--query-gpu=name,memory.total", "--format=csv,noheader,nounits"],
                              capture_output=True, text=True, timeout=15)
    except (OSError, subprocess.SubprocessError):
        return "", 0
    return read_cards(said.stdout) if said.returncode == 0 else ("", 0)


def read_cards(said: str) -> tuple[str, int]:
    found = [("", 0)]
    for line in said.splitlines():
        name, _, megabytes = line.rpartition(",")
        try:
            found.append((name.strip(), int(float(megabytes)) * 1024 ** 2))
        except ValueError:
            continue  # "[N/A]", or a line that is not about a card
    return max(found, key=lambda one: one[1])


def release() -> int:
    """The one number Ollama's own requirements are about."""
    try:
        if platform.system() == "Windows":
            return int(platform.version().split(".")[2])
        if platform.system() == "Darwin":
            return int(platform.mac_ver()[0].split(".")[0])
    except (IndexError, ValueError):
        pass
    return 0


@lru_cache(maxsize=1)
def look() -> Machine:
    """What this computer is. Asked once: none of it changes while the app runs."""
    name, size = card()
    return Machine(system=platform.system(), release=release(),
                   apple_chip=platform.system() == "Darwin" and platform.machine() == "arm64",
                   memory=memory(), card=name, card_memory=size)


def printed(size: int) -> str:
    """Memory as it says on the box: 16 GB, never 15,7."""
    return f"{round(size / GIB)} GB"


def judge(machine: Machine) -> Verdict:
    """Good enough, slow, or not at all, in a sentence somebody can decide on."""
    if machine.system == "Windows" and 0 < machine.release < OLDEST_WINDOWS:
        return Verdict("no", "Ollama heeft Windows 10 versie 22H2 of nieuwer nodig, en deze computer heeft een "
                             "oudere. Werk Windows bij, of kies Claude.")
    if machine.system == "Darwin" and 0 < machine.release < OLDEST_MAC:
        return Verdict("no", f"Ollama heeft macOS {OLDEST_MAC} of nieuwer nodig en deze Mac draait macOS "
                             f"{machine.release}. Werk macOS bij, of kies Claude.")
    if machine.apple_chip and machine.memory >= ENOUGH:
        return Verdict("good", f"Deze Mac is er zwaar genoeg voor: een Apple-chip met {printed(machine.memory)} "
                               "geheugen. Reken op een paar minuten per dienst.",
                       LARGE if machine.memory >= PLENTY else SMALL)
    if machine.card_memory >= CARD_ENOUGH:
        return Verdict("good", f"Deze computer is er zwaar genoeg voor: een {machine.card} met "
                               f"{printed(machine.card_memory)} eigen geheugen. Reken op een paar minuten per dienst.",
                       LARGE if machine.card_memory >= CARD_PLENTY else SMALL)
    if not machine.memory:
        return Verdict("slow", "Hoeveel geheugen deze computer heeft, was niet te lezen. Met minder dan 16 GB "
                               "lukt het niet. Zonder zware videokaart duurt een dienst al gauw een half uur.")
    if machine.memory < ENOUGH:
        what = "Deze Mac" if machine.system == "Darwin" else "Deze computer"
        return Verdict("no", f"{what} heeft {printed(machine.memory)} geheugen. Een model dat een hele preek "
                             "in één keer kan lezen vraagt om 16 GB. Kies hier Claude, of gebruik een zwaardere computer.")
    why = ("Deze Mac heeft geen Apple-chip" if machine.system == "Darwin"
           else "Er is geen NVIDIA-kaart met genoeg geheugen gevonden")
    return Verdict("slow", f"Het lukt op deze computer, maar traag. {why}, dus het lezen gaat op de processor. "
                           "Reken op een half uur of langer per dienst, en in die tijd is de computer druk.")
