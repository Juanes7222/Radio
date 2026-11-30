-- Estado de resolución de los fallos agrupados: NULL mientras siguen abiertos
-- y la marca de tiempo del panel cuando un operador los da por atendidos.

ALTER TABLE "app_errors" ADD COLUMN "resolved_at" DATETIME;
