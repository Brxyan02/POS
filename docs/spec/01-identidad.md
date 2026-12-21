# 01 — Identidad

Quién puede entrar y con qué rol.

## Reglas
- Hay dos métodos de ingreso: Google, o usuario y contraseña. Cada cuenta usa uno solo.
- Solo un ADMIN crea cuentas. No existe registro libre.
- Con Google solo entra un correo presente en la lista de usuarios autorizados y activo.
- Una cuenta local tiene un usuario único de 3 a 30 caracteres (letras sin tilde, números, punto, guion y guion bajo), sin distinguir mayúsculas.
- Al crear o restablecer una cuenta local se genera una contraseña temporal que se muestra una sola vez.
- La contraseña propia tiene de 10 a 128 caracteres, distinta de la anterior y del usuario. Se guarda solo su hash.
- Cinco intentos seguidos sin acertar bloquean la cuenta local 15 minutos.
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
- **IDE-11** Un ADMIN crea una cuenta local y recibe su contraseña temporal una sola vez; ninguna lectura posterior la devuelve.
- **IDE-12** Con la contraseña temporal solo se puede cambiar la contraseña o salir; todo lo demás responde 403.
- **IDE-13** Cambiar la contraseña exige la actual y cierra las demás sesiones de la cuenta.
- **IDE-14** Restablecer la contraseña genera otra temporal, cierra las sesiones y quita el bloqueo. Nadie restablece la suya.
- **IDE-15** Usuario inexistente, contraseña errada, cuenta inactiva o bloqueada dan la misma respuesta.
- **IDE-16** Tras cinco intentos fallidos la cuenta no entra ni con la contraseña correcta durante 15 minutos.
- **IDE-17** Altas, restablecimientos, cambios de contraseña y bloqueos generan un evento de auditoría sin contraseñas ni hashes.
