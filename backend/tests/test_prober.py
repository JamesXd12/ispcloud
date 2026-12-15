"""Interpretación de la salida de `ping` en distintos sistemas e idiomas."""
from app.modules.monitoring.prober import build_ping_command, parse_ping_output

WINDOWS_ES_OK = """
Haciendo ping a 1.1.1.1 con 32 bytes de datos:
Respuesta desde 1.1.1.1: bytes=32 tiempo=10ms TTL=57
Respuesta desde 1.1.1.1: bytes=32 tiempo=12ms TTL=57
Tiempo de espera agotado para esta solicitud.
Respuesta desde 1.1.1.1: bytes=32 tiempo=14ms TTL=57

Estadísticas de ping para 1.1.1.1:
    Paquetes: enviados = 4, recibidos = 3, perdidos = 1
    (25% perdidos),
Tiempos aproximados de ida y vuelta en milisegundos:
    Mínimo = 10ms, Máximo = 14ms, Media = 12ms
"""

WINDOWS_ES_LOCAL = "Respuesta desde 127.0.0.1: bytes=32 tiempo<1m TTL=128\n"

WINDOWS_EN_UNREACHABLE = """
Pinging 10.0.0.99 with 32 bytes of data:
Reply from 10.0.0.1: Destination host unreachable.
Reply from 10.0.0.1: Destination host unreachable.
Request timed out.
Request timed out.

Ping statistics for 10.0.0.99:
    Packets: Sent = 4, Received = 2, Lost = 2 (50% loss),
"""

LINUX_OK = """
PING 1.1.1.1 (1.1.1.1) 56(84) bytes of data.
64 bytes from 1.1.1.1: icmp_seq=1 ttl=57 time=10.2 ms
64 bytes from 1.1.1.1: icmp_seq=2 ttl=57 time=11.8 ms

--- 1.1.1.1 ping statistics ---
2 packets transmitted, 2 received, 0% packet loss, time 1001ms
rtt min/avg/max/mdev = 10.2/11.0/11.8/0.8 ms
"""


def test_windows_spanish_partial_loss():
    result = parse_ping_output(WINDOWS_ES_OK, sent=4)
    assert (result.received, result.loss_pct) == (3, 25.0)
    assert result.rtts_ms == (10.0, 12.0, 14.0)
    assert (result.rtt_min, result.rtt_avg, result.rtt_max) == (10.0, 12.0, 14.0)


def test_windows_sub_millisecond_counts_as_one():
    result = parse_ping_output(WINDOWS_ES_LOCAL, sent=1)
    assert result.reachable and result.rtts_ms == (1.0,)


def test_unreachable_replies_from_router_are_not_responses():
    """'Destination host unreachable' llega como 'Reply from' del router: no es respuesta del equipo."""
    result = parse_ping_output(WINDOWS_EN_UNREACHABLE, sent=4)
    assert result.received == 0 and result.loss_pct == 100.0 and not result.reachable


def test_linux_output():
    result = parse_ping_output(LINUX_OK, sent=2)
    assert result.received == 2 and result.rtts_ms == (10.2, 11.8)


def test_command_uses_ipv6_flag():
    assert "-6" in build_ping_command("2001:db8::1", 4, 1000)
    assert "-6" not in build_ping_command("10.0.0.1", 4, 1000)
