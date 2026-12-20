# 04 — Clientes

Un cliente es una persona identificada por su DNI. No hay formulario de registro.

## Modelo
- DNI de 8 dígitos, único.
- Nombres y apellidos, opcionales hasta que RENIEC responda.
- Estado de datos: VERIFICADO o PENDIENTE.
- Fecha de la última consulta a RENIEC.

## Reglas
- Toda venta lleva un DNI. No existe "consumidor final".
- Si el DNI no existe en la base, el sistema lo consulta en RENIEC y crea el cliente.
- Si RENIEC no responde, la venta continúa con el DNI, el cliente queda PENDIENTE y el comprobante muestra solo el DNI.
- Un proceso de reintento consulta RENIEC para los clientes PENDIENTE y completa sus datos. El comprobante mostrará el nombre al reimprimirse.
- Un cliente VERIFICADO no se vuelve a consultar.
- La consulta usa un servicio de terceros con credencial guardada en variable de entorno y con límite de consultas.
- Se guardan solo los datos necesarios: DNI, nombres y apellidos.
- Un DNI con formato inválido es rechazado antes de consultar.
- En desarrollo y pruebas la consulta usa un adaptador falso. Los tests nunca llaman al servicio real.

## Criterios de aceptación
- **CLI-01** Un DNI nuevo con RENIEC disponible crea el cliente VERIFICADO con su nombre.
- **CLI-02** Un DNI ya VERIFICADO se usa sin volver a consultar RENIEC.
- **CLI-03** Con RENIEC caído, la venta se completa con el cliente PENDIENTE.
- **CLI-04** El reintento actualiza a VERIFICADO a los clientes PENDIENTE cuando RENIEC responde.
- **CLI-05** Un DNI que no tiene exactamente 8 dígitos es rechazado.
- **CLI-06** Un DNI que RENIEC no reconoce deja el cliente PENDIENTE y avisa al cajero.
- **CLI-07** Se puede consultar el historial de compras de un cliente por su DNI.
- **CLI-08** Superado el límite de consultas, el sistema trata la consulta como si RENIEC no respondiera.
