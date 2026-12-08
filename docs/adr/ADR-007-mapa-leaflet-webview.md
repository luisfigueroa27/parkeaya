# ADR-007: Mapa con Leaflet dentro de un WebView

**Estado:** aceptada · **Fecha:** 2026-12-07

## Contexto

El informe usaba React-Leaflet (web). En React Native las opciones son react-native-maps (requiere llave de Google Maps en Android) o un mapa web incrustado.

## Decisión

Usar Leaflet incrustado (sin CDN) en un WebView en el celular y en un iframe en la web, con mensajes entre la app y el mapa. Los pines replican la loseta de precio de la marca.

## Consecuencias

Funciona en Expo Go sin llaves ni compilación nativa y es igual en las tres plataformas. Las teselas vienen de OpenStreetMap vía CARTO, a través del proxy con caché del Worker (ver ADR-008), y se pueden cambiar con `EXPO_PUBLIC_TILE_URL`.
