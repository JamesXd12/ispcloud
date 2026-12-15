"""Piezas comunes de los esquemas de la API."""
from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, PlainSerializer
from pydantic.alias_generators import to_camel

from app.core.timeutil import to_iso


class CamelModel(BaseModel):
    """JSON en camelCase hacia el frontend; acepta también snake_case al construir."""
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, from_attributes=True)


# Fecha que se envía siempre como UTC con "Z" (el navegador la convierte a hora local).
UtcDateTime = Annotated[datetime, PlainSerializer(to_iso, return_type=str)]
