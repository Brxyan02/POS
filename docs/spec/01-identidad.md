# 01 — Identidad

Quién puede entrar y con qué rol.

## Reglas
- El único método de ingreso es Google.
- Solo entra un correo presente en la lista de usuarios autorizados y activo.
- El primer ADMIN se crea desde la variable de entorno `ADMIN_EMAIL`.
- Roles: ADMIN y CAJERO. Un usuario tiene exactamente un rol.
- Desactivar un usuario conserva todo su historial. No se borran usuarios.
- Un ADMIN no puede desactivarse ni quitarse el rol a sí mismo si es el único ADMIN activo.
- Una sesión dura como máximo 12 horas desde que se inició, aunque haya actividad.
- El modo caja / modo admin vive en la sesión y no cambia el rol.

## Criterios de aceptación
- **IDE-01** Un correo autorizado y activo inicia sesión y llega a su pantalla inicial según su rol.
- **IDE-02** Un correo de Google no autorizado es rechazado y no se guarda ningún dato suyo.
- **IDE-03** Un usuario desactivado pierde su sesión activa y no puede volver a entrar.
- **IDE-04** Solo un ADMIN crea, edita, activa y desactiva usuarios autorizados.
- **IDE-05** Un CAJERO no accede a ninguna ruta ni endpoint de administración. La API responde 403.
- **IDE-06** Una sesión expira por inactividad tras el tiempo configurado.
- **IDE-10** Una sesión deja de valer a las 12 horas de iniciada, aunque se use sin pausa.
- **IDE-07** Con `ADMIN_EMAIL` definido y sin usuarios, ese correo entra como ADMIN la primera vez.
- **IDE-08** Cambiar de modo caja a modo admin conserva la sesión de caja abierta.
- **IDE-09** Toda alta, cambio de rol y desactivación genera un evento de auditoría.
