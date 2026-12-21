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

## Integración técnica

- No hay un endpoint independiente de consulta ni de alta. El cobro en `ventas` usará `asegurarCliente(dni)` del servicio de clientes. Devuelve el cliente con estado `VERIFICADO` o `PENDIENTE` y, si el último resultado del proveedor fue un 404, el aviso `DNI_NO_RECONOCIDO`.
- El adaptador HTTP sigue el [contrato DNI de Decolecta](https://decolecta.gitbook.io/docs/servicios/integrations-2): configurar `RENIEC_API_URL` con el endpoint HTTPS completo `https://api.decolecta.com/v1/reniec/dni` y `RENIEC_API_TOKEN` con la credencial. La documentación confirma el formato de éxito y no documenta el código para DNI desconocido; el adaptador interpreta un 404 como no reconocido y cualquier otro error, incluido un 400 o 429, como indisponibilidad. No se comprobó con el servicio en vivo.
- En `pnpm dev` y en las pruebas se usa un adaptador falso. Fuera de esos entornos, si no se configuró el proveedor, los clientes quedan pendientes en lugar de recibir datos ficticios.
- Se espera hasta 2 segundos por consulta y se permiten 10 consultas por minuto por instancia, con cinco de ellas reservadas para reintentos. El proceso revisa hasta cinco pendientes cada minuto y espera 15 minutos entre consultas de un mismo DNI. Un DNI que aún no se envió por falta de cupo puede reintentarse en cuanto haya cupo. Antes de desplegar réplicas habrá que compartir el cupo y coordinar los reintentos entre instancias.
- `GET /api/ventas?dni=…` consulta el historial de compras paginado. Un cajero ve sus propias ventas y un ADMIN ve todas. El comprobante consulta los datos actuales del cliente para incorporar el nombre cuando pase a VERIFICADO.
