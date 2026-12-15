"""
Sonda ICMP usando el comando `ping` del sistema operativo.

Se usa el comando del sistema (y no sockets ICMP propios) porque funciona sin
privilegios de administrador en Windows y Linux. El resultado se interpreta
contando las respuestas con TTL, que es independiente del idioma del sistema
("Reply from", "Respuesta desde", "bytes from"…).

`Prober` es el contrato: en el futuro una sonda SNMP o por API de RouterOS
puede implementarlo sin tocar el motor.
"""
import asyncio
import ipaddress
import platform
import re
from dataclasses import dataclass
from typing import Protocol

IS_WINDOWS = platform.system() == "Windows"
# Una respuesta real siempre trae TTL; "host inaccesible" o "tiempo agotado" no.
REPLY_LINE = re.compile(r"ttl[=:]\s*\d+", re.IGNORECASE)
# Tiempo de la respuesta: "time=12.3 ms", "tiempo=10ms", "tiempo<1m" (Windows en español recorta "ms").
# El número debe ir seguido de "m"/"ms" para no confundirlo con "bytes=32" o "icmp_seq=1".
RTT_VALUE = re.compile(r"([=<])\s*(\d+(?:[.,]\d+)?)\s*m(?:s)?(?![a-z])", re.IGNORECASE)


@dataclass(frozen=True)
class ProbeOutcome:
    sent: int
    received: int
    rtts_ms: tuple[float, ...] = ()
    error: str | None = None

    @property
    def loss_pct(self) -> float:
        return 100.0 if self.sent == 0 else round((self.sent - self.received) * 100 / self.sent, 1)

    @property
    def reachable(self) -> bool:
        return self.received > 0

    @property
    def rtt_min(self) -> float | None:
        return min(self.rtts_ms) if self.rtts_ms else None

    @property
    def rtt_max(self) -> float | None:
        return max(self.rtts_ms) if self.rtts_ms else None

    @property
    def rtt_avg(self) -> float | None:
        return round(sum(self.rtts_ms) / len(self.rtts_ms), 2) if self.rtts_ms else None


class Prober(Protocol):
    method: str

    async def probe(self, ip: str) -> ProbeOutcome: ...


def parse_ping_output(output: str, sent: int) -> ProbeOutcome:
    """Cuenta respuestas válidas y extrae su tiempo. "<1 ms" se registra como 1 ms (cota superior)."""
    rtts: list[float] = []
    received = 0
    for line in output.splitlines():
        if not REPLY_LINE.search(line):
            continue
        received += 1
        match = RTT_VALUE.search(REPLY_LINE.sub(" ", line))
        if match:
            rtts.append(float(match.group(2).replace(",", ".")))
    received = min(received, sent)
    return ProbeOutcome(sent=sent, received=received, rtts_ms=tuple(rtts[:received]))


def build_ping_command(ip: str, count: int, timeout_ms: int) -> list[str]:
    version_flag = ["-6"] if ipaddress.ip_address(ip).version == 6 else []
    if IS_WINDOWS:
        return ["ping", *version_flag, "-n", str(count), "-w", str(timeout_ms), ip]
    timeout_s = max(1, round(timeout_ms / 1000))
    return ["ping", *version_flag, "-n", "-c", str(count), "-W", str(timeout_s), "-i", "0.2", ip]


class SystemPingProber:
    method = "icmp-system-ping"

    def __init__(self, count: int, timeout_ms: int):
        self.count = count
        self.timeout_ms = timeout_ms

    async def probe(self, ip: str) -> ProbeOutcome:
        command = build_ping_command(ip, self.count, self.timeout_ms)
        try:
            process = await asyncio.create_subprocess_exec(
                *command, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT,
            )
            # Margen generoso: count × timeout más el arranque del proceso.
            limit = self.count * (self.timeout_ms / 1000 + 1) + 5
            stdout, _ = await asyncio.wait_for(process.communicate(), timeout=limit)
        except FileNotFoundError:
            return ProbeOutcome(sent=self.count, received=0, error="No se encontró el comando ping en el servidor.")
        except asyncio.TimeoutError:
            process.kill()
            return ProbeOutcome(sent=self.count, received=0, error="El ping no terminó a tiempo.")
        return parse_ping_output(stdout.decode(errors="replace"), self.count)
