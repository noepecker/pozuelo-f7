# Cambios

## 1.18.4 — 25 de diciembre de 2026

- Salir de la tabla avanzada a simple o evolución va igual que en Equipo: el encadenado nativo pasa el gesto de la tabla al pager 1:1 con su inercia. Antes el pager se movía a mano con margen y resistencia (200px de dedo, 77 de pager) y al soltar el resto del viaje iba de golpe.

## 1.18.3 — 23 de diciembre de 2026

- Acta nº 8 del Juez Único: advertencia y expulsión en ADA Cocodrilos (J7) y dos suspensiones en Sorolla Betas del partido reprogramado de la J2. Las sanciones con fecha de acta cuentan los partidos que quedan desde esa fecha, no desde su jornada, para que un reprogramado no nazca «cumplida».

## 1.18.2 — 21 de diciembre de 2026

- Iconos y pantalla de carga con el escudo F7 suave en todos los tamaños, con URL versionada para que Android refresque el splash.

## 1.18.1 — 21 de diciembre de 2026

- Pull-to-refresh en Clasificación y Equipo: ningún ancestro del panel contiene el overscroll vertical.

## 1.18.0 — 21 de diciembre de 2026

- Todo el chrome fijo en todas las páginas: cabecera y selectores quietos, el scroll solo mueve el contenido (tarjetas en Partidos, lista en Sanciones), con tirar para actualizar en todas. En Clasificación y Equipo ya no se cuela el contenido entre la cabecera y los selectores al hacer scroll. La pastilla de jornada ya no se aplana en chips de dos dígitos. Respiro de 18px bajo el chrome fijo en todas las páginas, para que el contenido no quede pegado a la cabecera.

## 1.17.0 — 21 de diciembre de 2026

- Color de texto e icono progresivo en los selectores de pestañas y en los chips de jornada: interpola con la posición de la pastilla, sin salto al cambiar de estado.

## 1.16.0 — 21 de diciembre de 2026

- Jornadas con el mismo sistema que el resto de pestañas: mismo viaje nativo suave, pastilla solo con transform, tira que acompaña sin saltos y flechas que encadenan rápido.
- La animación de entrada sale en cada cambio de página del navbar, nunca entre pestañas internas ni jornadas.

## 1.15.0 — 21 de diciembre de 2026

- Jornadas con el mismo selector de pastilla que Equipo y Clasificación: el fondo se mueve fluido detrás de los chips siguiendo el swipe y el toque, con viaje más rápido al tocar. Rebote interior de la pastilla más suave en todo. Tirar para actualizar funciona también en Clasificación y Equipo. La animación de entrada vuelve solo la primera vez que se llega a cada pantalla, nunca entre pestañas, vistas o jornadas.

## 1.14.0 — 21 de diciembre de 2026

- Pager limpio sobre el scroll-snap nativo: sin asentado programático al soltar (mataba la inercia, se comía el siguiente toque y pisaba el paso desde la tabla avanzada a la vista vecina) y sin inert ni aria-hidden en los paneles. La app se actualiza al momento: con red siempre la última versión, sin servir la anterior desde la caché.

## 1.13.2 — 21 de diciembre de 2026

- Fuera el atributo inert de los paneles: bloqueaba el primer toque tras el swipe.

## 1.13.1 — 21 de diciembre de 2026

- El snap se asienta al soltar el dedo: sin inercia residual que se coma el siguiente toque.

## 1.13.0 — 21 de diciembre de 2026

- Pager nativo del navegador (scroll-snap) en Equipo, Clasificación y jornadas: paneles reales con su scroll, sin ghost ni gestos simulados. El navbar no se mueve, el toque tras el swipe funciona, la pastilla sigue el scroll real sin pasar su pared y la tabla avanzada manda con su scroll hasta el límite.

## 1.12.2 — 21 de diciembre de 2026

- Scroll nativo dentro de la tabla avanzada, en los dos ejes.

## 1.12.1 — 21 de diciembre de 2026

- Clasificación con la misma altura exacta al entrar que Equipo, sin salto al aterrizar.

## 1.12.0 — 21 de diciembre de 2026

- Pager de páginas reales en un solo carril, fuera del flujo que arrastraba el navbar.

## 1.11.2 — 21 de diciembre de 2026

- Fuera toda supresión de clics tras el swipe.

## 1.11.1 — 21 de diciembre de 2026

- Toque tras swipe siempre funciona, tocar una pestaña mueve contenido y pastilla con fluidez, y la tabla avanzada responde al arrastre lateral.

## 1.11.0 — 21 de diciembre de 2026

- Pager rehecho como un solo sistema: un reloj para contenido y pastilla, sin fundidos, extremos con resistencia elástica y multitáctil limpio.

## 1.10.13 — 21 de diciembre de 2026

- Tras un swipe el siguiente toque funciona siempre, sea navbar, ajustes o un equipo. Borde interior de la pastilla continuo, sin salto.

## 1.10.12 — 21 de diciembre de 2026

- El navbar responde al primer toque tras un swipe. La pastilla se aplasta contra su borde exterior sin pasarse: rebota solo el borde interior.

## 1.10.11 — 21 de diciembre de 2026

- Tests de las alturas finales del pager en Equipo.

## 1.10.10 — 21 de diciembre de 2026

- La vista entrante llega exactamente a su altura final: stats con su hueco bajo la cabecera y calendario con la tarjeta anterior cortada, sin mini salto al aterrizar.

## 1.10.9 — 21 de diciembre de 2026

- El muelle de la pastilla responde a la velocidad: flick rápido, asentado rápido.

## 1.10.8 — 21 de diciembre de 2026

- Pastilla con muelle real: se pasa, vuelve poco a poco y rebota dos veces cada vez más corto hasta asentarse.

## 1.10.7 — 21 de diciembre de 2026

- Pastilla más fluida: rebote corto y suave, sin pasarse ni volver de golpe.

## 1.10.6 — 21 de diciembre de 2026

- La pastilla blanca se mueve con el dedo: fuera una función CSS que invalidaba su transform en Android.

## 1.10.5 — 21 de diciembre de 2026

- Calendario y estadísticas entran a la misma altura exacta, pegadas a la cabecera fija, sin margen extra.

## 1.10.4 — 21 de diciembre de 2026

- Pastilla del selector como fondo blanco independiente: se mueve y estira con el dedo sin arrastrar el icono, con tests del pager.

## 1.10.3 — 21 de diciembre de 2026

- La pastilla del selector completa el recorrido hasta el siguiente estado con rebote, sin salto al soltar.

## 1.10.2 — 21 de diciembre de 2026

- Al empezar el swipe ya no salta el scroll: la vista vecina se prepara sin mover la actual. La pastilla del selector se mueve con el dedo.

## 1.10.1 — 21 de diciembre de 2026

- Sin salto al aterrizar: la vista entrante tiene exactamente el mismo ancho que la final. La pastilla del selector se mueve con el dedo en proporción al arrastre.

## 1.10.0 — 21 de diciembre de 2026

- Selector de vistas fluido: la pastilla activa sigue el arrastre, se estira y asienta con rebote. La tabla avanzada se explora sin saltar de vista y el swipe funciona también desde debajo de la tabla.

## 1.9.9 — 21 de diciembre de 2026

- La vista que entra ya no se pone encima de la actual: va a su lado con su hueco, como en un pager nativo.

## 1.9.8 — 21 de diciembre de 2026

- En Equipo el swipe aterriza sin salto: estadísticas arriba del todo y calendario en el último y próximo partido.

## 1.9.7 — 21 de diciembre de 2026

- Scroll de la tabla avanzada con inercia, como el nativo.

## 1.9.6 — 21 de diciembre de 2026

- Pestañas como un pager nativo: seguimiento 1:1 con el dedo, decisión por velocidad al soltar y asentado continuo sin salto entre la vista que sale y la que entra.

## 1.9.5 — 21 de diciembre de 2026

- En la tabla avanzada hace falta arrastrar más allá del límite para cambiar de vista, con resistencia, para no saltar de pestaña explorándola.

## 1.9.4 — 21 de diciembre de 2026

- Al arrastrar entre vistas, la siguiente pantalla entra a la vez siguiendo al dedo, sin saltos.

## 1.9.3 — 21 de diciembre de 2026

- Sin animación de carga entre pestañas, solo en la primera carga. Al cambiar de vista se entra arriba del todo. En la tabla avanzada el swipe funciona desde cualquier sitio: primero desplaza la tabla y al llegar al límite cambia de vista. Tabla avanzada sin doble scroll de página.

## 1.9.2 — 21 de diciembre de 2026

- Swipe entre vistas suave, siguiendo al dedo y sin recargar la cabecera. En la tabla avanzada, al llegar al límite del scroll seguir arrastrando cambia de vista. Fuera el aviso de sancionado del calendario de Equipo.

## 1.9.1 — 21 de diciembre de 2026

- Arreglo del swipe entre vistas en móvil: el navegador se quedaba el gesto horizontal.

## 1.9.0 — 21 de diciembre de 2026

- Swipe lateral para cambiar de vista en Equipo y en Clasificación. En la tabla avanzada el gesto vale desde los bordes, dentro manda el scroll de la tabla.

## 1.8.8 — 21 de diciembre de 2026

- Contenido y selector de jornada cambian a la vez y se puede encadenar swipe rápido sin que se atasque ni vuelva atrás.

## 1.8.7 — 21 de diciembre de 2026

- Swipe de jornadas estable al encadenar gestos: ya no avanza y vuelve atrás ni se acelera.

## 1.8.6 — 21 de diciembre de 2026

- La tira de jornadas ya no tiembla al cambiar: solo se desplaza si la jornada elegida queda fuera de la vista.

## 1.8.5 — 21 de diciembre de 2026

- La animación de entrada escalonada ya no se repite al cambiar de jornada, solo al llegar a Partidos.

## 1.8.4 — 21 de diciembre de 2026

- Al pasar de jornada con swipe o flechas ya no se refresca toda la página, solo cambia el panel.

## 1.8.3 — 21 de diciembre de 2026

- La cabecera enseña «Sync» con punto de estado en vez de la fecha en frase. Ámbar si los datos llevan más de una semana sin actualizarse.

## 1.8.2 — 20 de diciembre de 2026

- Icono de la app con el F7 suave, igual que en la cabecera.

## 1.8.1 — 20 de diciembre de 2026

- Ajustes enseña cómo instalar la app en Android y en iPhone.

## 1.8.0 — 20 de diciembre de 2026

- Entrada suave en cada pantalla: cabecera, controles y filas aparecen escalonados, sin cargar todo de golpe.

## 1.7.1 — 20 de diciembre de 2026

- Logo definitivo: escudo verde con F7, en la cabecera y en el icono de la app.

## 1.7.0 — 20 de diciembre de 2026

- Logo nuevo: el campo visto desde arriba, en la cabecera y en el icono de la app.

## 1.6.0 — 20 de diciembre de 2026

- Tests automáticos en GitHub Actions para quien colabore: datos, clasificación, sanciones, versión y build.

## 1.5.3 — 20 de diciembre de 2026

- En Ajustes, Datos enseña la hora exacta de la última actualización.

## 1.5.2 — 20 de diciembre de 2026

- En Equipo, la cabecera queda igual que en el resto de páginas.

## 1.5.1 — 20 de diciembre de 2026

- Ajustes sin scroll raro: más compacto y datos en una línea.
- El texto de jornada y día junto al selector de división se actualiza al cambiar de jornada.

## 1.5.0 — 20 de diciembre de 2026

- Cabecera nueva: logo, título de cada página, fecha de actualización completa y Ajustes arriba a la derecha.
- Sanciones en el navbar; controles de cada pantalla en una fila, misma altura y centrados.

## 1.4.0 — 20 de diciembre de 2026

- «Más» abre un minipopup con Sanciones y Ajustes.
- Artículos de cada sanción en fila propia, texto rehilvanado en párrafos.
- Sancionados sin duplicar en Equipo; tabla avanzada hasta el navbar.

## 1.3.0 — 20 de diciembre de 2026

- División con desplegable en vez de pestañas: escala si hay más divisiones.
- «Más» en vez de Ajustes, con Sanciones en su propia pantalla.
- Cabecera de clasificación en dos filas y sin desbordar en pantallas estrechas.
- El popup de un artículo abre el apartado concreto.

## 1.2.0 — 20 de diciembre de 2026

- Apartado de sanciones en Clasificación, por división: vigentes con
  los partidos que quedan y el resto de la temporada. Nombre y
  apellidos con iniciales, según las actas del Juez Único.
- En cada equipo, sus sancionados vigentes en la cabecera y en
  estadísticas.
- Tocar un artículo abre su texto del Reglamento de Disciplina
  Deportiva 2026-2027.
- Enlace de desempate actualizado a la normativa 2026-2027
  (apartado 5.13).

## 1.1.0 — 20 de diciembre de 2026

- Repositorio público: cualquiera puede ver el código y colaborar.
  En Ajustes, fila «Código abierto» con enlace a GitHub.
- Partidos aplazados en una tarjeta minimizada, con fecha nueva o
  «resultado pendiente» si ya se jugaron.
- Clasificación en tres vistas: simple, avanzada (tabla completa del
  Ayuntamiento, desplazable con cabecera y equipo fijos) y evolución
  de posiciones con un color por equipo y selector de equipos.
- Clasificación de cualquier jornada tocando el chip de jornada.
- Desempate oficial (art. 47 de la normativa municipal) en el icono
  de información, con enlace a la normativa. La evolución y la
  clasificación por jornada aplican los duelos directos.
- Equipo con datos de un vistazo: resultados, goles, cociente GF/GC,
  porterías a cero y desglose por sede, hora y local/visitante.
- La vista elegida se mantiene al actualizar la página.
- Aviso oficial de datos al final de Partidos.

## 1.0.0 — 17 de diciembre de 2026

- Primera versión: partidos, clasificación, equipo favorito y ajustes
  para 1ª, 2ª, 3ªA y 3ªB, con datos de la web municipal actualizados
  los lunes y los jueves.
