"""
Cliente mínimo de WhatsApp Cloud API (Graph API de Meta).

Solo usa lo necesario: datos del número (probar conexión), plantillas de la cuenta
(WABA) y envío de mensajes de plantilla. Las alertas que inicia la empresa deben ir
con plantillas aprobadas por Meta; aquí no se envía texto libre.
"""
from dataclasses import dataclass

import httpx

GRAPH_URL = "https://graph.facebook.com"

# Códigos de Meta que merecen reintento (límites de envío o fallas temporales de su lado).
RETRYABLE_CODES = {1, 2, 4, 17, 341, 80007, 130429, 131000, 131016, 131048, 131056, 133004}
AUTH_CODES = {190, 10, 200, 3}
HINTS = {
    190: "El token de acceso no es válido o expiró. Genera uno permanente (usuario del sistema) y guárdalo de nuevo.",
    100: "Algún dato no es válido (revisa el Phone Number ID, el WABA ID o los parámetros de la plantilla).",
    131030: "El número no está en la lista de destinatarios permitidos de la app de prueba de Meta.",
    131026: "El mensaje no se pudo entregar: el número no tiene WhatsApp o no acepta mensajes de empresas.",
    132000: "La cantidad de variables no coincide con la plantilla aprobada.",
    132001: "La plantilla no existe en ese idioma o aún no está aprobada.",
    132015: "La plantilla está pausada por baja calidad.",
    132016: "La plantilla está desactivada.",
    133010: "El número de WhatsApp Business no está registrado en Cloud API.",
    368: "Meta bloqueó temporalmente los envíos de esta cuenta por política.",
    131031: "La cuenta de WhatsApp Business está bloqueada.",
}


class WhatsAppError(Exception):
    def __init__(self, message: str, *, code: int | None = None, retryable: bool = False, auth: bool = False):
        super().__init__(message)
        self.message = message
        self.code = code
        self.retryable = retryable
        self.auth = auth


@dataclass(frozen=True)
class Credentials:
    phone_number_id: str
    access_token: str
    api_version: str
    waba_id: str | None = None


class WhatsAppClient:
    def __init__(self, credentials: Credentials, http: httpx.Client | None = None, timeout: float = 15.0):
        self.credentials = credentials
        self._http = http or httpx.Client(timeout=timeout)

    def close(self) -> None:
        self._http.close()

    def _request(self, method: str, path: str, **kwargs) -> dict:
        url = f"{GRAPH_URL}/{self.credentials.api_version}/{path}"
        headers = {"Authorization": f"Bearer {self.credentials.access_token}"}
        try:
            response = self._http.request(method, url, headers=headers, **kwargs)
        except httpx.TimeoutException as exc:
            raise WhatsAppError("Meta no respondió a tiempo.", retryable=True) from exc
        except httpx.TransportError as exc:
            raise WhatsAppError(f"No se pudo conectar con Meta ({type(exc).__name__}). Revisa la conexión a internet del servidor.", retryable=True) from exc
        try:
            data = response.json()
        except ValueError:
            data = {}
        if response.status_code >= 400 or "error" in data:
            raise _error_from(response.status_code, data.get("error") or {})
        return data

    def phone_info(self) -> dict:
        """Número y nombre verificado: confirma que token y Phone Number ID funcionan juntos."""
        return self._request("GET", self.credentials.phone_number_id,
                             params={"fields": "display_phone_number,verified_name,quality_rating"})

    def templates(self) -> list[dict]:
        """Plantillas de la cuenta de WhatsApp Business (requiere WABA ID)."""
        if not self.credentials.waba_id:
            raise WhatsAppError("Falta el WABA ID para consultar las plantillas.")
        data = self._request("GET", f"{self.credentials.waba_id}/message_templates",
                             params={"fields": "name,language,status,category,components", "limit": 200})
        return data.get("data", [])

    def send_template(self, to: str, template: str, language: str, parameters: list[str]) -> str:
        """Envía una plantilla aprobada y devuelve el id del mensaje de WhatsApp (wamid)."""
        body: dict = {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": to,
            "type": "template",
            "template": {"name": template, "language": {"code": language}},
        }
        if parameters:
            body["template"]["components"] = [
                {"type": "body", "parameters": [{"type": "text", "text": value} for value in parameters]},
            ]
        data = self._request("POST", f"{self.credentials.phone_number_id}/messages", json=body)
        try:
            return data["messages"][0]["id"]
        except (KeyError, IndexError, TypeError) as exc:
            raise WhatsAppError("Respuesta inesperada de Meta al enviar el mensaje.") from exc


def _error_from(status: int, error: dict) -> WhatsAppError:
    code = error.get("code")
    detail = (error.get("error_data") or {}).get("details") or error.get("message") or f"HTTP {status}"
    hint = HINTS.get(code) or HINTS.get(error.get("error_subcode"))
    message = f"{hint} (Meta {code}: {detail})" if hint else f"Meta respondió con error{f' {code}' if code else ''}: {detail}"
    retryable = status >= 500 or status == 429 or code in RETRYABLE_CODES
    auth = status == 401 or code in AUTH_CODES
    return WhatsAppError(message[:900], code=code, retryable=retryable and not auth, auth=auth)
