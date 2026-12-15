"""Error de negocio común: la API lo convierte en {detail, fields} con su código HTTP."""


class AppError(Exception):
    def __init__(self, message: str, status_code: int = 422, fields: dict[str, str] | None = None):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.fields = fields
