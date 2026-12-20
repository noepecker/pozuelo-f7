# Pozuelo F7

PWA sencilla para consultar encuentros y clasificaciones de la liga municipal
de fútbol 7 senior de Pozuelo de Alarcón: 1ª, 2ª, 3ªA y 3ªB.

- **Partidos**: resultados y próximos encuentros por jornada.
- **Clasificación**: tabla oficial con progreso respecto a la jornada anterior.
- **Equipo**: tu equipo favorito, su racha, próximo partido y calendario completo.

Sin cuentas ni base de datos. La app es estática y guarda la última copia de
los datos para abrir sin cobertura. Arriba siempre se ve cuándo se actualizó.

## Datos

`data.json` se genera con `extract.mjs`, que entra como invitado en la
web municipal de deportes igual que una persona, lee encuentros y
clasificaciones de los cuatro grupos y valida el resultado antes de publicar
(número de equipos y partidos, equipos coherentes, marcadores completos).
Si la extracción falla, se conserva el `data.json` anterior.

GitHub Actions lo ejecuta los lunes y los jueves y commitea el nuevo
`data.json`, lo que redespliega la web en Vercel.

Al cambiar de temporada hay que revisar en `extract.mjs` la constante
`SEASON` y los grupos/conteos de `GROUPS`.

## Desarrollo

```bash
npm install
npx playwright install chromium
node extract.mjs   # regenera data.json
node build.mjs && npx serve dist   # o cualquier servidor estático
```

Fuente de los datos: Ayuntamiento de Pozuelo de Alarcón. Proyecto no oficial.

## Contribuir

Se aceptan issues y pull requests. La app es HTML/CSS/JS sin framework
(`index.html`, `styles.css`, `app.js`) y los datos viven en `data.json`,
que genera el extractor: no lo edites a mano. Antes de abrir un PR,
comprueba la app en tamaño móvil y que `node build.mjs` termina bien.

## Licencia

Código bajo licencia MIT (ver `LICENSE`). Los datos deportivos proceden
de la web municipal del Ayuntamiento de Pozuelo de Alarcón; proyecto
no oficial, sin afiliación con el Ayuntamiento.

## Tests

`npm test` comprueba los datos, la clasificación, las sanciones, la versión y el build. En GitHub corren solos en cada pull request y en cada push a `main`.
