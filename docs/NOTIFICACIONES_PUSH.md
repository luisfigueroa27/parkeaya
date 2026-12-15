# Notificaciones push: puesta en marcha

Las notificaciones llegan al panel del celular aunque la app esté cerrada (especificación 004, ADR-012). El código ya está listo; faltan las credenciales de Firebase y un APK nuevo, porque `expo-notifications` es una librería nativa.

## 1. Proyecto de Firebase y `google-services.json`

1. Entra a <https://console.firebase.google.com> y crea un proyecto (por ejemplo, `ParkeaYa`). Google Analytics no es necesario.
2. En el proyecto, **Agregar app › Android**. Nombre del paquete: `pe.parkeaya.app` (debe ser exactamente ese).
3. Descarga `google-services.json` y cópialo en `app/google-services.json`. `app.json` ya lo apunta (`android.googleServicesFile`).

Este archivo solo tiene identificadores públicos del proyecto y se puede subir a GitHub. Si GitHub bloquea el `git push` por la clave `AIza…` que contiene, usa el enlace que muestra GitHub para permitirlo.

## 2. Llave FCM V1 en EAS (secreta)

1. En Firebase: **⚙ Configuración del proyecto › Cuentas de servicio › Generar nueva clave privada**. Se descarga un JSON.
2. **No lo copies dentro del proyecto ni lo subas a GitHub.** Guárdalo, por ejemplo, en `Documentos`.
3. Súbelo a Expo, con la cuenta personal **migue03**, de una de estas dos formas:
   - **expo.dev:** proyecto `parkeaya` › **Credentials** › **Android** › `pe.parkeaya.app` › **FCM V1 service account key** › **Add a service account key** › sube el JSON › **Save**.
   - **Terminal:** en `app/`, `npx eas-cli credentials` › Android › `preview` › Google Service Account › *Manage your Google Service Account Key for Push Notifications (FCM V1)* › *Set up…* › *Upload a new service account key*.

## 3. Instalar las dependencias y subir el código

```powershell
cd D:\ParkeaYa-movil-cloudflare\parkeaya\app
npm install
cd ..
git add -A
git commit -m "Notificaciones push con Expo"
git push
```

GitHub Actions prueba todo, aplica la migración `0002_push_tokens.sql` en D1 y despliega el API.

## 4. APK 1.1.0

```powershell
cd app
npx eas-cli build -p android --profile preview
```

Cuando termine, descarga el APK desde el enlace de EAS y súbelo a R2 (reemplaza el anterior):

```powershell
cd ..\api
npx wrangler r2 object put parkeaya-files/public/app/parkeaya.apk --file "RUTA\AL\ARCHIVO.apk" --content-type application/vnd.android.package-archive --content-disposition "attachment; filename=ParkeaYa.apk" --remote
```

Instálalo encima de la app actual (no hace falta desinstalarla). Los APK 1.0.0 no reciben push ni las actualizaciones nuevas: hay que instalar el 1.1.0.

## 5. Probar

1. Abre la app e inicia sesión. Android pregunta si permites notificaciones: **Permitir**.
2. Reserva y paga: llega "¡Reserva confirmada!".
3. Cierra la app por completo (deslízala fuera de las apps recientes). Desde otro celular, con la cuenta del operador, registra el ingreso de esa reserva: llega "Ingreso registrado" al panel. Al tocarlo se abre la reserva.
4. Si no llega:
   - En la app, **Notificaciones** debe decir que están activadas. Si muestra el aviso amarillo, toca **Activar notificaciones** o **Abrir ajustes**.
   - En Cloudflare › Workers › `parkeaya-api` › Logs, busca `Expo`: ahí aparece el motivo (por ejemplo, la llave FCM no está subida).
   - Revisa en expo.dev que la llave FCM V1 esté en **Credentials**.

## Opcional: seguridad reforzada

En expo.dev › proyecto › **Settings › Push notifications** puedes activar *Enhanced Security for Push Notifications*. Si lo haces, crea un token de acceso y guárdalo como secreto del Worker (`npx wrangler secret put EXPO_ACCESS_TOKEN`); el API lo envía en cada solicitud a Expo.
