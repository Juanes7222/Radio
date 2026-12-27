# Actualizaciones de la app

En **Ajustes → Actualizaciones de la app** se configuran los envíos de peticiones de oración y de opiniones por separado. Cada función tiene su mínimo para Android y para iOS. Por defecto todas las versiones son compatibles. La escucha, el historial y los controles de privacidad quedan disponibles aunque el usuario cierre el aviso.

## Publicar una versión

1. Publica el backend con los mínimos desactivados. El panel lee el catálogo de ajustes existente y la app recibe los valores en la respuesta habitual de `GET /api/maintenance`. No hay migración.
2. Distribuye una nueva compilación nativa. Android consulta Google Play mediante Play Updates. En iOS se consulta la ficha pública por identificador de la app y región del dispositivo, con Colombia como alternativa. El país de la cuenta de la tienda puede diferir. Expo mantiene sus actualizaciones internas en segundo plano.
3. Verifica una actualización opcional en un teléfono con una versión anterior. En Android usa [la prueba de actualización de Google Play](https://developer.android.com/guide/playcore/in-app-updates/test). Los builds de desarrollo no consultan la tienda.
4. Si aún hay usuarios de Android sin el módulo de Play, distribuye el aviso mediante una actualización de Expo compatible con su runtime y canal, con `ExpoApplication` disponible en el binario. Solo al terminar el despliegue al 100 %, copia el **versionCode** en **Android publicado para todos**. El valor sustituye a la consulta únicamente en esas instalaciones. Vuelve a 0 si retiras la publicación. Las versiones sin este código de aviso no pueden mostrarlo por sí solas.
5. Si se rompe la compatibilidad, indica el primer **versionCode** compatible de Android o la primera **versión pública** compatible de iOS en la función afectada. Si la compilación 20 deja de admitir peticiones y la 21 las admite, usa 21 para peticiones y deja opiniones en 0. Para revertir, usa 0 en Android o deja vacío el campo de iOS. Los cambios llegan con la siguiente consulta de estado.

## Comprobar el resultado

La app consulta la tienda al abrirse y al volver al primer plano si han pasado seis horas. Si no encuentra una versión más reciente o la consulta falla, omite el aviso. El mínimo solo limita una función si la versión ofrecida lo alcanza y la instalada queda por debajo. Esta decisión de interfaz no sustituye la validación de los datos y consentimientos en la API.

Cierra el aviso con la **X** y comprueba que desaparece durante la sesión. En una sesión nueva, pulsa **Ocultar por hoy** y comprueba que el aviso del reproductor queda oculto para esa versión hasta el día siguiente, según la fecha local. La función restringida debe seguir mostrando la opción de actualizar. Comprueba que puedes reproducir la radio, consultar el historial y gestionar tus datos. Tras actualizar, el aviso debe desaparecer y el envío volver a estar disponible.
