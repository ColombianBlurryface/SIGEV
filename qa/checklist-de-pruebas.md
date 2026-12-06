# Checklist de pruebas de SIGEV

Sirve para probar todo lo construido hasta ahora, en local o en QA. Cada punto dice qué hacer y qué debe pasar.

- 🤖 **Automático:** ya lo cubre la suite (`qa/`); se confirma corriéndola. Comando abajo.
- 👀 **A mano:** lo tiene que mirar una persona (cómo se ve, qué tan claro es un mensaje, cómo se siente en el celular).

**Local:** `http://localhost:5174`, usuario `dev`, contraseña `local1234`. La base trae precios en el catálogo y 6 eventos «[Demo]» (`backend/src/db/datos-de-prueba.sql`).
**QA:** `https://sigev-qa.vercel.app` con tu usuario de QA.

```bash
cd qa
QA_FRONT_URL=http://localhost:5174 QA_API_URL=http://localhost:3000/api QA_USUARIO=dev QA_PASSWORD=local1234 npm run todo
QA_VIEWPORT=390x844 npm run regresion      # lo mismo en pantalla de celular (768x1024 para tablet)
```

> Nota: la suite crea sus propios datos de prueba (los marca con «(QA-…)»). Para no mezclarlos con los datos de ejemplo, córrela contra otra base (ver `docs/entorno-de-qa.md`).

---

## 1. Registrar un evento

### Fecha (RN-14)
- [ ] 🤖👀 **Ayer no se puede.** Nuevo evento → en «Fecha» escribe a mano la fecha de ayer → *Siguiente*. → Sale «no se puede registrar un evento en el pasado» y no pasa al paso 2.
- [ ] 🤖 **Hoy sí; una fecha de hace un año y una de dentro de 10 años, no.**
- [ ] 🤖 Por la API: fecha de ayer, `2026-13-45`, «mañana» y el año 3000 responden 400.
- [ ] 🤖👀 **Máximo 3 eventos activos por día.** Con 3 eventos el mismo día, el 4.º se bloquea en el paso 1 con un mensaje. Los cancelados no cuentan.
- [ ] 🤖 30 registros simultáneos para la misma fecha: entran exactamente 3.

### Duración y asistentes
- [ ] 🤖👀 **Duración de 3 a 8 horas.** 0,5 h, 2,9 h, 8,1 h, 60 h y 0 se rechazan con «debe estar entre 3 y 8 horas»; 3 y 8 se aceptan. «4 horas» (texto) también se rechaza.
- [ ] 🤖 **Asistentes de 40 a 600.** 39 y 601 se rechazan; 40 y 600 pasan; 100,5 se rechaza.
- [ ] 🤖👀 **Más de 300 asistentes = buffet** (aparece la etiqueta «Buffet»); 300 no.
- [ ] 🤖 Tipo de evento inventado, nombre en blanco o de 151 caracteres, observaciones gigantes: 400.

---

## 2. Alimentos y bebidas

- [ ] 🤖 **Cálculo con 10 % de margen:** 250 asistentes × 120 g de arroz = 33 kg; 250 × 2 cervezas = 550 unidades.
- [ ] 🤖👀 **Unidades por persona de una bebida individual = entero de 1 a 10.** Escribe `1,4` en el evento → mensaje claro y no deja agregar. `0` y `11` se rechazan; `1` y `10` pasan.
- [ ] 🤖👀 Lo mismo en **Catálogo** al crear o editar una bebida por unidad.
- [ ] 🤖 Una porción de alimento de 0, negativa o de 50 kg por persona se rechaza (máximo 1.000 g).
- [ ] 🤖 El mismo producto dos veces en un evento y un producto que no existe: 400 (antes eran errores 500).
- [ ] 🤖👀 **Valor unitario de las bebidas:** viene con el precio del catálogo y se puede cambiar en el evento; una bebida sin precio muestra «Sin valor» y suma $0.
- [ ] 👀 En el **Catálogo** ya no queda ningún producto con «Sin precio» (se cargaron precios de referencia).

---

## 3. Mobiliario y alquiler

- [ ] 🤖 El mobiliario se elige del inventario; muestra cuántas unidades son **propias** y cuántas se **alquilan**.
- [ ] 🤖👀 **Cantidad de mobiliario: entero de 1 a 2.000.** 0, −5, 1,5, 2.001 y 1 millón se rechazan; 2.000 pasa.
- [ ] 🤖 **250 asistentes:** 250 sillas pedidas con 150 propias → «150 propias · 100 a alquilar».
- [ ] 🤖 **150 asistentes** con todo cubierto → no se alquila nada y no sale aviso.
- [ ] 🤖 Lo que se alquila nunca pasa de «lo requerido menos lo propio»; un elemento alquilado y un «Otro» alquilan exactamente lo pedido.
- [ ] 🤖👀 **Las bebidas no se alquilan:** en Inventario, al elegir «Bebidas Generales» o «Licores para Cócteles», el botón «Alquilado» queda deshabilitado con la explicación. Por la API, registrar o marcar un licor como alquilado responde 400.
- [ ] 👀 **El aviso de alquiler se entiende** (tres casos):
  - 600 asistentes sin mobiliario → «Evento de más de 200 asistentes. Todavía no tiene mobiliario: con tantas personas conviene revisar si hay que alquilar.» (azul)
  - Falta inventario → «Hay que alquilar N unidades de mobiliario. El inventario propio no alcanza…» (amarillo)
  - Inventario alcanza → «El inventario propio cubre el mobiliario pedido, así que por ahora no hay nada que alquilar.» (azul)
  - No aparece «RN-03» ni «hasta ahora» en ningún lado.

---

## 4. Servicios adicionales (RN-18)

- [ ] 🤖👀 **Unidades de 1 a 5.** Prueba 0, 1, 5 y 6 (también 2,5 y −1): 0, 6, 2,5 y −1 dan «Las unidades deben ser un número entero de 1 a 5».
- [ ] 🤖👀 **El campo de horas no se rellena solo:** al elegir un servicio queda vacío (solo muestra «Máx. N» como guía) y hay que escribir las horas; si se deja vacío, «Indica las horas del servicio».
- [ ] 🤖👀 **Las horas no pueden superar la duración del evento.** En un evento de 5 h: 6 y 300 se rechazan con «no pueden superar la duración del evento (5 h)»; 5 pasa; 3,5 pasa; 3,25 no.
- [ ] 🤖👀 **Si reduces la duración después de agregar un servicio:** Atrás → cambia la duración a 3 → sale una alerta amarilla «La duración no alcanza para los servicios agregados»; en el paso 2 hay otra alerta y *Siguiente: Resumen* no avanza («No se puede continuar»). Quitando el servicio, ya avanza.
- [ ] 🤖👀 **RN-18 / HU-48 · Horas de 1 h hasta la duración del evento (ya no hay tope de 5 h):** en un evento de 8 h, 9 h se rechaza («Las horas no pueden superar la duración del evento (8 h)») y 0,5 h también («deben ser de al menos 1 hora»); 1, 1,5, 5, 6 y 8 pasan. En un evento de **3 h**, 5 h se rechaza y 3 h pasa, tanto al **registrar** como al **editar** el evento. El campo de horas solo aparece con la modalidad «Por hora» y no se rellena solo.
- [ ] 🤖👀 **DEF-04 · De 1 a 5 unidades por tipo en todo el evento:** todos los tipos (DJ, música en vivo, sonido, iluminación, entretenimiento y otro) admiten 5, sumando sus líneas. Probar: 6 en una línea → «Las unidades deben ser un número entero de 1 a 5»; 3 DJs y luego 3 → «solo puedes agregar 2 más»; con 5 ya agregados → «Ya agregaste el máximo». La API rechaza seis líneas de un DJ (COR-06).
- [ ] 🤖 El tipo de servicio inventado y la descripción en blanco se rechazan.
- [ ] 👀 El resumen y el detalle del evento muestran «2 und · 4 horas».

---

## 5. Eventos: lista y detalle

- [ ] 🤖👀 La lista muestra los 6 eventos de ejemplo; **buscar** por nombre y **filtrar por estado** (Planificación, Confirmado, Realizado, Cancelado) funcionan.
- [ ] 👀 El detalle de «[Demo] Boda Martínez & Gómez» muestra costos con los precios del catálogo y el aviso «Hay que alquilar 82 unidades…».
- [ ] 🤖 Un evento que no existe o un id con texto: 404 / 400, nunca 500.

---

## 6. Inventario

- [ ] 🤖👀 **Máximo por elemento según la categoría:** Mobiliario 2.000, Vajilla 6.000, Bebidas Generales y Licores 4.000. Se aplica al registrar, al actualizar la cantidad y al adquirir. El valor exacto pasa; uno más se rechaza.
- [ ] 🤖👀 **Adquisición que se pasa:** el mensaje dice cuánto se puede adquirir como mucho («Como mucho se pueden adquirir 200…»).
- [ ] 🤖 Cantidades negativas, decimales o texto: 400. 1 millón de sillas: 400.
- [ ] 🤖👀 **COR-04 · No se registra un elemento con cantidad 0** en ninguna de las 4 categorías: el formulario dice «Debe ser un número entero mayor o igual a 1» y la API responde 400. Con 1 sí se registra. Un elemento ya registrado sí puede quedar en 0 con «Actualizar».
- [ ] 🤖 Dos adquisiciones simultáneas no pasan juntas del máximo.
- [ ] 🤖👀 **«Retiro de elementos»** (antes «Baja»): pestaña «Retiro», campos «Elemento a retirar» y «Cantidad a retirar», botón «Retirar». **No queda ningún texto de «baja» ni «dañada»** en esa pantalla.
- [ ] 🤖 El retiro resta igual que antes, no deja retirar más de lo disponible y la suma de movimientos siempre es igual a la cantidad.
- [ ] 🤖 Las cuatro categorías existen con sus nombres de pantalla (Mobiliario, Bebidas Generales, Licores para Cócteles, Vajilla); «Decoración» se rechaza.
- [ ] 👀 Los cuatro módulos (Eventos, Inventario, Catálogo, Nuevo evento) muestran datos al abrirlos; ninguno se ve vacío.

---

## 7. Catálogo

- [ ] 🤖 Crear un producto sin precio, editarlo, ponerle precio, desactivarlo y volverlo a activar.
- [ ] 🤖 Un producto ya usado en un evento no cambia de grupo ni de tipo (409).
- [ ] 🤖 Nombre repetido: 409. Porción mayor que la botella: se rechaza.
- [ ] 🤖 Un alimento de 90 kg por persona o una botella de 100 litros se rechazan.
- [ ] 👀 «Hielo (bolsa)» (0,1 por persona) se ve en el catálogo; para usarlo en un evento hay que escribir un entero de 1 a 10 *(pendiente de decisión del equipo)*.

---

## 8. Pantallas, colores y celular

- [ ] 👀 **Celular** (en el navegador: herramientas de desarrollo → vista de dispositivo, 390 px): menú de hamburguesa que abre un cajón, se cierra al tocar fuera o al elegir una opción; nada se corta ni hay scroll lateral.
- [ ] 👀 En celular, las tablas del registro (Alimentos, Bebidas, Mobiliario) se ven como tarjetas con sus datos etiquetados.
- [ ] 👀 **Modo oscuro:** actívalo y recorre Eventos, Nuevo evento, Inventario y Catálogo; todo se lee bien.
- [ ] 🤖 Suite completa en 1440, 390 y 768 px: sin diferencias.
- [ ] 🤖 Sin errores de JavaScript en la consola durante todo el recorrido; cerrar sesión devuelve al login; una ruta inexistente muestra la página 404.

---

## 9. Seguridad de la API

- [ ] 🤖 Todas las rutas, salvo el login y `/api/health`, responden 401 sin sesión; un token inválido, 401.
- [ ] 🤖 Login con datos falsos: 401; con un usuario de 10.000 caracteres o JSON roto: 400/401, nunca 500.
- [ ] 🤖 Inyección SQL en filtros (por ejemplo, `?tipo=baja' OR 1=1`): 400.

---

## 10. Scripts de base de datos y despliegue

- [ ] 🤖 `qa/reiniciar-datos-qa.sql` **se bloquea** si no existe el usuario `qa` (así no corre en producción) y, con él, deja 0 eventos, elementos y movimientos y conserva catálogo y usuarios.
- [ ] 🤖 `backend/src/db/precios-catalogo.sql`: deja 0 productos sin precio y **no pisa** los precios que ya estaban.
- [ ] 🤖 `backend/src/db/datos-de-prueba.sql`: se puede ejecutar dos veces con el mismo resultado; la suma de movimientos coincide con la cantidad; ningún servicio pasa de 1–5 unidades ni de la duración. `datos-de-prueba-quitar.sql` lo deja limpio.
- [ ] 🤖 `scripts/desplegar-qa.sh` y `scripts/desplegar-produccion.sh` sin `--confirmar` solo muestran el plan.
- [ ] 👀 Antes de desplegar de verdad: revisar `docs/despliegue-y-sql-pendiente.md` (el SQL de la columna `horas` va **antes** del código).

---

## 11. Personal de servicio · meseros (HU-21) y cocineros (HU-22)

> Módulo nuevo que se construye **una historia a la vez**; esta sección crece con cada una.

- [ ] 🤖 **1 mesero por cada 20 asistentes, redondeado hacia arriba (RN-04, RN-12).** 45 → 3; 60 → 3; 40 → 2; 41 → 3; 100 → 5; 300 → 15; 301 → 16; 600 → 30.
- [ ] 🤖 Escenarios 3 y 4 de la historia (12 asistentes → 1; 0 → 0): solo a nivel de cálculo, porque un evento real exige 40 a 600 asistentes. Se prueban con `cd backend && npm test`.
- [ ] 🤖👀 **Se muestra dentro del evento:** en el detalle, el recuadro «Meseros requeridos · 1 por cada 20 asistentes» con el número grande y la cuenta («45 ÷ 20 = 2,25 → se redondea hacia arriba a 3»; en un múltiplo exacto, «60 ÷ 20 = 3»).
- [ ] 🤖👀 **También antes de guardar:** en el paso 1 la vista previa cambia en vivo al escribir los asistentes (45 → 3, 61 → 4) y muestra «—» con asistentes fuera de rango; el resumen del paso 3 dice «Meseros requeridos: 3 (1 por cada 20 asistentes)».
- [ ] 🤖 La API trae `logistica.meseros_requeridos`, `asistentes_por_mesero` y `relacion_meseros`; el número de la pantalla coincide con el de la API.

### HU-22 · Cocineros (RF-29, RN-05, RN-12) — una sola regla para todos los eventos

- [ ] 🤖 **Cocineros = (asistentes ÷ 25, hacia arriba) × 2.** 40 → 4; 100 → 8; 200 → 16; 300 → 24; 320 → 26; 600 → 48.
- [ ] 🤖 **Casos límite:** 50 → 4 y 51 → 6 (el techo va antes de multiplicar por 2: no sale 5).
- [ ] 🤖 **No depende del tipo de evento ni de la comida:** dos eventos de 40 asistentes, uno con alimentos «Buffet» y otro con «Snacks ligeros» (y de tipo Boda, Corporativo, Gala…), dan 4 cocineros cada uno. Un buffet de más de 300 (320) también: 26. Ya no existe el campo «Servicio de comida».
- [ ] 🤖👀 **Se muestra dentro del evento:** en el detalle, el recuadro «Cocineros requeridos · 2 por cada 25 asistentes» con el número grande y la cuenta («45 ÷ 25 = 1,8 → se redondea hacia arriba a 2 grupos × 2 = 4 cocineros»; en un múltiplo exacto, «100 ÷ 25 = 4 grupos × 2 = 8 cocineros»).
- [ ] 🤖👀 **Si cambia el número de asistentes, el cálculo se actualiza:** en el paso 1 la vista previa cambia en vivo (45 → 4, 51 → 6, 100 → 8) y muestra «—» fuera de rango; el resumen del paso 3 dice «Cocineros requeridos: 4 (2 por cada 25 asistentes)».
- [ ] 🤖 La API trae `logistica.cocineros_requeridos` y la relación; el número de la pantalla coincide con el de la API. El cliente no puede fijarlo (se ignora `cocineros_requeridos` en el cuerpo) y los asistentes fuera de 40–600 o decimales se rechazan (400).
- [ ] 🤖 Los escenarios con menos de 40 asistentes y 0 solo se prueban a nivel de cálculo: `cd backend && npm test`.


---

## 12. Recetas de platos (HU-46)

> Requiere haber cargado las recetas de ejemplo (`backend/src/db/recetas-de-prueba.sql`) y, en QA, el SQL de las dos tablas nuevas.

- [ ] 🤖👀 **Catálogo → pestaña «Recetas de Platos»** lista los platos (alimentos) con su estado: «3 ingredientes», «1 ingrediente», «Sin receta» y la marca «Datos de prueba» en los de ejemplo.
- [ ] 🤖 **Datos de prueba (escenario 3):** «Arroz verde con almendras» trae exactamente tres ingredientes: arroz 80 g (se compra por kilo), almendras 15 g (libra) y cilantro 10 g (libra). «Pechuga a la plancha»: pechuga de pollo 200 g (kilo). «Papa salada»: papa 150 g (arroba).
- [ ] 🤖👀 **Registrar la receta (escenario 1):** en un plato sin receta, agregar ingrediente, cantidad por porción, unidad y cómo se compra; «Guardar receta» confirma («Receta de … guardada: 2 ingredientes») y al volver a abrir el plato está igual. La API responde 200 con cantidad, unidad de porción y unidad de compra.
- [ ] 🤖👀 **Editar la receta:** cambiar una cantidad o quitar un ingrediente muestra «Cambios sin guardar»; guardar reemplaza la receta anterior; «Descartar cambios» vuelve a lo guardado. Una receta de ejemplo deja de decir «Datos de prueba» cuando se guarda la real.
- [ ] 🤖👀 **Unidades (escenario 2):** solo gramos, kilos, libras y arrobas (en la pantalla son listas cerradas). Por la API, `LITROS`, `PAQUETES` u otra unidad dan 400 con «Las unidades permitidas son solo gramos, kilos, libras o arrobas.».
- [ ] 🤖👀 **Cantidad mayor a 0:** 0, negativos, texto o vacío se rechazan («Debe ser un número mayor a 0»); más de 3 decimales y más de 1 kg por persona (también en kilos, libras o arrobas) también; escribir «120,5» con coma funciona.
- [ ] 🤖👀 **Ingrediente repetido** en la misma receta (aunque cambien mayúsculas o tildes) y **sin nombre** se rechazan; no se puede dejar la receta sin ingredientes ni pasar de 30.
- [ ] 🤖👀 **Unidad de compra compartida:** al escribir un ingrediente que otra receta ya compra (p. ej. «arroz»), se rellena con su unidad de compra («Kilos») y no se puede cambiar; por la API, una unidad distinta da 409.
- [ ] 🤖 **Todo o nada:** un guardado con una línea inválida no cambia nada (la receta anterior queda intacta y no se crean ingredientes sueltos). 12 guardados simultáneos terminan con una receta completa, y el mismo ingrediente nuevo desde varios platos queda una sola vez.
- [ ] 🤖 Sin sesión: 401. Plato inexistente: 404; id con texto: 400; una bebida: 400; un elemento del inventario: 404.


---

## 13. Ingredientes a comprar (HU-47)

> Requiere las recetas de la HU-46 (las de ejemplo sirven: `backend/src/db/recetas-de-prueba.sql`). No necesita SQL propio.

- [ ] 🤖👀 **Escenario 1 · kilos con margen:** un evento de 100 asistentes con «Pechuga a la plancha» (pechuga de pollo 200 g, se compra por kilo) muestra **22 kilos** de pechuga de pollo (20.000 g → 22.000 g con margen).
- [ ] 🤖👀 **Escenario 2 · un solo total y libras:** 50 asistentes con dos platos que usan cilantro (10 g y 5 g, por libra) muestran **un solo renglón**: 750 g → 825 g (1,65 libras exactas) → **2 libras**, con los dos platos nombrados.
- [ ] 🤖👀 **Escenario 3 · arrobas:** 200 asistentes con «Papa salada» (150 g, por arroba) → 33.000 g con margen → **3 arrobas**. Con 40 asistentes: 6.600 g → **1 arroba**.
- [ ] 🤖 **Equivalencias:** 1 kg = 1.000 g, 1 libra = 500 g, 1 arroba = 12,5 kg; las porciones escritas en kilos, libras o arrobas se convierten a gramos antes de calcular. El redondeo es siempre hacia arriba y nunca cae en un número de más por decimales (20.000 g × 1,10 = 22 kilos exactos, no 23).
- [ ] 🤖 **El margen del 10 % se aplica una sola vez** sobre el total sumado (3 platos de 3 g con 50 asistentes: 495 g → 1 libra, no 3).
- [ ] 🤖👀 **Si cambia el número de asistentes, el cálculo se actualiza** (40 a 600: siempre alcanza y no sobra una unidad entera); y si se edita la receta de un plato, el evento ya guardado muestra la compra con la receta nueva.
- [ ] 🤖👀 **Donde se ve:** en el detalle del evento («Ingredientes a comprar», con «N g con margen» y los platos que lo usan) y en el paso 3 del registro, **antes de guardar**.
- [ ] 🤖👀 **Platos sin receta:** el evento avisa «Este plato no tiene receta: … No se calcularon sus ingredientes» y no inventa números. Un evento sin alimentos dice que no hay ingredientes que calcular. Las bebidas y el mobiliario no cuentan.
- [ ] 🤖 **API:** `GET /api/eventos/:id` trae `compras_ingredientes`; `POST /api/eventos/calcular-compras` da lo mismo antes de guardar y rechaza (400) asistentes fuera de 40–600, decimales o texto, ids inválidos, bebidas o platos que no existen; sin sesión, 401. Un cliente no puede fijar el resultado.


---

## 14. Límites de medidas y campos numéricos

- [ ] 🤖👀 **Botella de máximo 5.000 ml:** en Catálogo, bebida compartida, escribir 15000 en «Botella (ml)» muestra al instante «Máximo 5.000 ml por botella» y no deja guardar; la porción no puede ser mayor que la botella.
- [ ] 🤖👀 **Alimentos de 1 a 1.000 g por persona:** en Catálogo (crear/editar) y en el paso 2 del registro, 15000 g muestra «Máximo 1.000 g por persona: un alimento no pasa de 1 kg» al escribirlo y no se agrega; 0 dice «al menos 1 g». Al corregir el valor, el aviso rojo desaparece.
- [ ] 🤖👀 **Precio máximo de $100.000.000** en el catálogo y en el valor de las bebidas del evento.
- [ ] 🤖👀 **Recetas de cóctel:** los mililitros de cada licor van de 0 a 250 con 2 decimales; 15000, 251, 0, texto y 12,345 se avisan junto al campo. Sin licor, con el mismo licor repetido o con más de 6 se avisa dentro del formulario (ya no con ventanas emergentes). Se puede escribir «45,5».
- [ ] 🤖👀 **Calculadora de licor:** asistentes de 40 a 600 (entero) y cócteles por persona de 1 a 10 (entero) se avisan junto al campo y no calculan con datos malos.
- [ ] 🤖👀 **El «0» ya no se queda pegado:** en la pestaña Recetas de Cóctel (mililitros, asistentes y cócteles por persona de la calculadora) se puede borrar el campo y escribir de cero; antes, escribir 7 daba «07». Lo mismo en Inventario y en Nuevo evento.
- [ ] 🤖 **API de cócteles sin errores 500:** `ml` como texto, 0,001 o 12,345; `licor_id`/`coctel_id` de texto o gigantes; nombre de 151 caracteres; ids de la ruta con letras; asistentes `"100abc"` o `40.9`; cócteles por persona `2.7`: todo da 400 (editar con nombre repetido, 409).


---

## 15. Personal: registrar meseros (HU-26)

> Requiere la tabla `personal` (SQL en `docs/sql-hu-26-personal.sql` para QA y producción).

- [ ] 🤖👀 **Menú → «Personal»** abre la pantalla con el formulario «Registrar personal» (rol, nombre completo y datos de contacto) y el listado del personal.
- [ ] 🤖👀 **Escenario 1:** «Carlos Rodríguez» con contacto «3001234567» queda registrado («quedó registrado como mesero»), aparece en el listado con su contacto y el formulario se limpia. La API responde 201 con el id, rol `mesero` y activo.
- [ ] 🤖 **Escenario 2:** el listado (`GET /api/personal`) devuelve un arreglo con nombre y contacto de los meseros registrados, solo los activos y ordenados por nombre.
- [ ] 🤖👀 **Escenario 3:** sin contacto no se registra: en pantalla «El contacto es obligatorio» junto al campo; por la API, 400 diciendo que el contacto es obligatorio.
- [ ] 🤖👀 **Nombre:** obligatorio y solo letras («Carlos 123», «Carlos_R» o emoji se rechazan con aviso); se aceptan tildes, ñ, guiones, apóstrofos y puntos. **Contacto:** un teléfono (7 dígitos o más) o un correo válido, de **máximo 15 caracteres** (el campo no deja escribir más; «carlos.r@email.com» (18) o un teléfono con correo no caben); «hola» o «12345» se rechazan.
- [ ] 🤖👀 **Repetidos:** el mismo mesero activo (mismo nombre y contacto, sin importar mayúsculas) se rechaza con «Ya hay un mesero activo con ese nombre y ese contacto»; el mismo nombre con otro contacto sí se puede.
- [ ] 🤖👀 El **buscador** filtra por nombre o contacto y avisa cuando ninguno coincide. Sin sesión, la API responde 401.


### HU-27 · Eliminar meseros (RF-34)

- [ ] 🤖👀 **Escenario 1:** en «Personal», cada mesero tiene un botón de papelera («Eliminar a …»). Al pulsarlo pide confirmación en la misma fila; «Cancelar» no elimina nada y «Sí, eliminar» lo quita del listado, avisa («… fue eliminado y ya no aparece en el listado») y actualiza el conteo. La API responde **204** sin cuerpo.
- [ ] 🤖 **Escenario 2:** eliminar un mesero que no existe (o que ya se eliminó) da **404** con «El registro de personal con ID … no existe o ya fue eliminado». En pantalla, si otra persona ya lo eliminó, avisa «ya no existe o ya había sido eliminado» y actualiza el listado, sin error.
- [ ] 🤖👀 **Escenario 3 · no se modifica:** no hay ningún botón o enlace para editar a un mesero. Por la API, `PUT` y `PATCH` sobre `/api/personal/:id` dan **405** (cabecera `Allow: DELETE`) y no cambian nada.
- [ ] 🤖 **Borrado lógico:** el eliminado deja de listarse pero se puede volver a registrar con los mismos datos (así se corrige un error). Un id inválido (`abc`, `0`, `-1`, `1.5`, gigante) da 400; sin sesión, 401. 10 eliminaciones simultáneas del mismo mesero: un 204 y nueve 404, ninguna 500.


### HU-55 · Registrar y eliminar cocineros (RF-62)

> **Sin SQL nuevo:** la tabla `personal` de HU-26 ya admite el rol `cocinero`.

- [ ] 🤖👀 **Pantalla de todo el personal:** el formulario y su botón dicen «Registrar personal», y el subtítulo indica el total y cuántos hay de cada rol (por ejemplo «10 personas registradas: 7 meseros y 3 cocineros», en singular cuando hay uno).
- [ ] 🤖👀 **Elegir el rol:** al agregar se elige entre **Mesero** y **Cocinero** (empieza en Mesero y se conserva para registrar a varios seguidos). Hay **una sola lista** y cada registro muestra la etiqueta de su rol, también en celular.
- [ ] 🤖👀 **Mismas validaciones que un mesero:** nombre obligatorio y solo letras; un contacto (teléfono de 7 dígitos o más, o correo) de máximo 15 caracteres.
- [ ] 🤖👀 **Filtros:** debajo del buscador, «Todos», «Mesero» y «Cocinero» con su cantidad; filtran la lista y se combinan con el buscador (las cantidades no cambian al buscar).
- [ ] 🤖👀 **Repetidos:** el mismo cocinero activo (mismo nombre y contacto) se rechaza con «Ya hay un cocinero activo con ese nombre y ese contacto».
- [ ] 🤖👀 **Eliminar:** un cocinero se elimina con confirmación, igual que un mesero; **no hay opción de modificar** sus datos (`PUT`/`PATCH` dan 405). Se puede volver a registrar.
- [ ] 🤖 Un cocinero **no** aparece al asignar meseros a un evento y la API rechaza asignarlo como mesero.
- [ ] 👀 La misma persona (mismo nombre y contacto) **sí** puede estar como mesero y como cocinero a la vez: la regla de repetidos es por rol. Confirmar con el PO si está bien.
- [ ] 👀 Probado primero en QA y después en producción.


### HU-56 · Asignar cocineros a un evento y gestionar su estado (RF-63, RN-05, RN-21)

> **Sin SQL nuevo:** usa las tablas `personal` y `evento_personal` que ya existen.

- [ ] 🤖👀 **Dos bloques:** en el evento, pestaña **Personal**, los meseros y los cocineros se asignan por separado, cada uno con su cantidad requerida (1 mesero por cada 20 asistentes; 2 cocineros por cada 25).
- [ ] 🤖👀 **Asignar:** «Asignar cocineros» abre la lista de cocineros registrados; con 100 asistentes se pueden marcar hasta 8 y al llegar al número las demás casillas se bloquean. «Guardar asignación» muestra «Asignación guardada: 3 de 8 cocineros». Por la API, 9 dan 400.
- [ ] 🤖👀 **Faltantes:** si faltan, el bloque lo dice («Faltan 5», «Alerta de personal: Faltan 5 cocineros…»), igual que con los meseros.
- [ ] 🤖👀 **Cruces:** un cocinero ocupado en otro evento que se cruza sale bloqueado («Ocupado en «Evento» (12:00 – 16:00)»); por la API, 409. Si un evento termina justo cuando empieza el otro, sí se puede.
- [ ] 🤖👀 **Estados:** cada cocinero asignado está *por confirmar* (al asignarlo), *confirmado* o *no puede*, y se cambia desde el selector junto a su nombre.
- [ ] 🤖👀 **«No puede»:** quien está en «no puede» queda no disponible para todos los eventos de ese día (a cualquier hora); en otros días sigue disponible.
- [ ] 🤖 **Balance y desviaciones:** el balance logístico muestra como disponibles los cocineros **confirmados** (con 8 confirmados de 8 queda «Listo»); la alerta de desviaciones (HU-25) cuenta los asignados que no estén en «no puede», igual que con los meseros.
- [ ] 🤖 **Guardar un rol no toca el otro:** guardar los meseros no quita a los cocineros, ni al revés (antes de esta historia, guardar meseros borraba cualquier otra asignación del evento).
- [ ] 🤖👀 **Celular:** en el encabezado de la ventana del evento el nombre se lee en horizontal, la X queda visible y las acciones van debajo.
- [ ] 👀 La misma persona registrada como mesero y como cocinero son dos registros distintos: el sistema no detecta que se cruzan entre sí. Confirmar con el PO.
- [ ] 👀 La alerta de desviaciones cuenta también a los «por confirmar» (así funciona con los meseros desde HU-25). Confirmar con el PO si para esta historia deben contar solo los confirmados.
- [ ] 👀 Probado primero en QA y después en producción.


### HU-57 · Consultar lista de cocineros programados (RF-64, RF-38)

> **Sin SQL nuevo.**

- [ ] 🤖👀 **Lista con estado:** en el evento, pestaña **Personal**, «Cocineros asignados» muestra por cada cocinero su nombre, su contacto y su estado. Sin cocineros dice «Todavía no hay cocineros asignados a este evento». En un evento realizado o cancelado la lista se ve, sin poder cambiar estados.
- [ ] 🤖👀 **Bloques separados:** los meseros y los cocineros salen cada uno en su bloque, sin mezclarse.
- [ ] 🤖 **API:** `GET /api/eventos/:id/staff/cooks` da 200 con `event_id`, `total_assigned` y `staff_checklist` (`staff_id`, `full_name`, `contact_info`, `assignment_status`); evento sin cocineros, lista vacía; inexistente 404; id inválido 400; sin sesión 401.
- [ ] 🤖 **Sin historial:** un cocinero quitado del evento ya no aparece (y si se vuelve a asignar entra «por confirmar»); eliminarlo del personal borra sus asignaciones de todos los eventos.
- [ ] 👀 Probado primero en QA y después en producción.

### HU-36 · Consultar eventos en calendario (RF-45)

> **Sin SQL.**

- [ ] 🤖👀 **Menú y fecha:** «Calendario» en el menú; cada evento registrado aparece en su fecha, en las vistas de Mes, Semana, Día y Agenda.
- [ ] 🤖👀 **Ficha:** al tocar un evento salen su horario, tipo y asistentes; «Ver detalle» abre la ventana del evento y al cerrarla se sigue en el calendario.
- [ ] 🤖👀 **Estados:** el color es el mismo de Eventos; los cancelados se ven solo con «Mostrar cancelados»; el filtro de estado deja solo los de ese estado.
- [ ] 🤖👀 **Cupo:** un día con 3 eventos activos dice «Lleno» y no ofrece crear otro; un día pasado tampoco.
- [ ] 🤖👀 **Crear desde el calendario:** tocar un espacio libre ofrece «Nuevo evento» con la fecha (y la hora en Semana y Día) puestas; al guardar o cancelar se vuelve al calendario.
- [ ] 👀 **Buscador y resumen:** el buscador salta a la fecha del evento y lo resalta; las tarjetas muestran eventos, asistentes y días llenos del mes.
- [ ] 👀 **Aspecto:** revisar en modo claro y oscuro, y en el celular (mes con puntos y la lista del día debajo).
- [ ] 🤖 **API:** `GET /api/v1/events/calendar?start_date=AAAA-MM-DD&end_date=AAAA-MM-DD` devuelve solo los eventos del rango (`id`, `title`, `start`, `end`, `status`, `event_type`, `guest_count`, `duration_hours`, `all_day`), con la hora de Colombia (`-05:00`); un rango sin eventos da `[]`.
- [ ] 🤖 **API, errores:** sin fechas, con fechas que no existen o con la inicial después de la final responde 400; sin sesión, 401.
- [ ] 🤖 **Carga:** el calendario pide solo las fechas del mes que se ve; la lista completa, solo al buscar o ver un detalle.
- [ ] 👀 Probado primero en QA y después en producción.

### HU-37 · Información del evento desde el calendario (RF-46)

> **Sin SQL.** Necesita la HU-36 (calendario).

- [ ] 🤖👀 **Ficha:** en **Calendario**, al tocar un evento salen su tipo, sus asistentes y el estado de su balance logístico.
- [ ] 🤖👀 **Con faltantes:** dice «Faltan N de M recursos» con la barra de avance, y el número coincide con la ventana del balance.
- [ ] 🤖👀 **Completo:** con todos los recursos disponibles dice «Todo cubierto» (100 %).
- [ ] 🤖👀 **Sin configurar:** un evento sin alimentos, bebidas, mobiliario, servicios ni personal asignado lo dice. Un evento que solo tiene servicios contratados ya cuenta como configurado.
- [ ] 🤖👀 **Cancelado:** dice «No aplica» y no ofrece «Ver balance».
- [ ] 🤖👀 **Accesos:** «Ver balance» abre el balance (si faltan recursos, filtrado en «Solo faltantes») y «Ver detalle» abre la ventana del evento.
- [ ] 🤖 **API:** `GET /api/eventos/:id/summary` responde tipo, asistentes y `logistics_status`; un evento inexistente o un id incorrecto da 404 y sin sesión 401.
- [ ] 👀 En el celular la ficha sube desde abajo y se lee completa, en modo claro y oscuro.
- [ ] 👀 Probado primero en QA y después en producción.

### Corrección HU-20 / HU-15 · Costo de los alimentos en gramos

> **SQL de datos** ([`docs/sql-hu-20-costo-gramos.sql`](../docs/sql-hu-20-costo-gramos.sql)): va **después** de desplegar el código y arregla los costos ya guardados.

- [ ] 🤖 **Menos de 1 kg:** con un alimento a $12.000/kg, 1 g × 100 asistentes → 110 g y **$1.320**; 5 g × 120 → 660 g y $7.920; 8 g × 120 → 1.056 g y $12.672.
- [ ] 🤖 **Límite de 1 kg:** 10 g × 100 asistentes → 1,1 kg y $13.200.
- [ ] 🤖 **Cantidades grandes, igual que antes:** 200 g × 120 asistentes a $54.000/kg → 26,4 kg y $1.425.600.
- [ ] 🤖👀 **Total y pantalla:** la vista previa, el detalle (pestañas «Alimentos y bebidas» y «Costo») y el total del evento muestran el valor corregido, y editar y guardar el evento no lo cambia.
- [ ] 👀 Después de correr el SQL, el evento «QA-HU50 Evento editado» muestra $451.320 de costo total.
- [ ] 👀 Probado primero en QA y después en producción.

### Corrección · No registrar eventos para hoy a una hora que ya pasó (RN-14)

> **Sin SQL.** Editar un evento de hoy que ya empezó sigue permitido.

- [ ] 🤖👀 **Formulario:** con la fecha de hoy y una hora pasada sale «Esa hora ya pasó» junto a la hora y no avanza.
- [ ] 🤖 **API:** `POST /api/eventos` para hoy con una hora pasada responde 400.
- [ ] 👀 **Calendario:** hoy, tocar una hora pasada explica por qué no se puede crear; después de las 9:00 p. m. el día de hoy ya no ofrece crear.
- [ ] 👀 Probado primero en QA y después en producción.

### Corrección HU-43 · Precio obligatorio en el catálogo (RF-50)

> **Sin SQL.** Los productos que ya estaban sin precio siguen así hasta que alguien lo escriba: `SELECT nombre, clasificacion FROM catalogo_productos WHERE categoria_inventario IS NULL AND activo AND precio_unitario = 0 ORDER BY 2, 1;`

- [ ] 🤖👀 **Obligatorio al crear:** en alimentos, bebidas generales y bar de coctelería, sin precio aparece «Indica el precio.» junto al campo y no se guarda. El campo ya no dice «(opcional)».
- [ ] 🤖👀 **Obligatorio al editar:** borrar el precio de un producto muestra el mensaje y no guarda el cambio.
- [ ] 🤖👀 **0 se rechaza:** muestra «El precio debe ser mayor que 0.» y no se guarda.
- [ ] 🤖 **API:** `POST` y `PUT /api/catalogo` sin precio, con `0`, negativo o con texto responden 400 y no guardan.
- [ ] 👀 Los productos activos que quedaron sin precio (la consulta de arriba; en QA, «QA-Producto sin precio») reciben su precio o se desactivan. Desactivar y activar no pide precio.
- [ ] 👀 Probado primero en QA y después en producción.

### HU-38 y HU-39 · Servicios opcionales (RF-06, RF-47, RF-48)

> **Sin SQL.** Cambia el balance de la HU-31: los servicios dejan de aparecer en él.

- [ ] 🤖👀 **Registrar y consultar (HU-38):** agregar DJ, música en vivo y entretenimiento a un evento; se ven en la pestaña **Servicios** de su detalle, y al editar se pueden agregar más.
- [ ] 🤖👀 **Suman al costo (HU-48):** su valor aparece en el desglose y en el costo total estimado.
- [ ] 🤖 **Solo servicios (HU-39):** un evento que solo tiene un DJ no genera en el balance alimentos, bebidas, mobiliario ni recursos de servicio; el personal sale únicamente de los asistentes.
- [ ] 🤖👀 **Balance intacto (HU-39):** a un evento con comida y mobiliario se le agrega «Música en vivo»: el balance (recursos, cantidades, estados y porcentaje) queda exactamente igual.
- [ ] 🤖👀 **Sin categoría «Servicios»:** la ventana del balance ya no tiene esa categoría ni muestra los servicios.
- [ ] 👀 Los servicios ya no se pueden marcar como «Listo» ni tener fecha límite en el balance (lo que se hubiera puesto antes se borra al abrirlo). Avisar a Jhon (HU-31).
- [ ] 👀 Probado primero en QA y después en producción.

### Mejora · Distinguir las pestañas de requerimientos y los botones de navegación

> **Sin SQL.** Solo cambia la apariencia de las pestañas y selectores y de los botones «Atrás» y «Siguiente».

- [ ] 🤖👀 **Pestaña abierta:** tiene fondo y línea del color de su apartado (alimentos, bebidas, mobiliario, servicios) y se distingue de las otras tres.
- [ ] 🤖👀 **Llenas y vacías:** cada pestaña dice «Sin agregar» o cuántos ítems tiene, con un chulo verde; las vacías se ven en gris. Al agregar o quitar, cambia al momento.
- [ ] 🤖👀 **Botones:** «Siguiente» (relleno) y «Atrás» (con borde) son verde azulado, distinto del azul de «Agregar» y «Guardar».
- [ ] 🤖👀 **Detalle del evento:** la pestaña abierta se pinta; Mobiliario, Servicios y Alimentos y bebidas muestran cuántos ítems tienen y, si no tienen, se ven apagadas.
- [ ] 🤖👀 **Selectores:** en Inventario (acción y propiedad), Bebidas (tipo y forma de consumo) y el balance (Todos / Solo faltantes) la opción elegida queda rellena.
- [ ] 🤖👀 **Tablas angostas:** a 1280 y 1024 px, en Inventario se leen los nombres (también al editar la cantidad) y en la tabla de bebidas del evento no se montan los encabezados.
- [ ] 👀 Revisar en modo claro, en modo oscuro y en el celular (las pestañas quedan de a dos por fila).
- [ ] 👀 Probado primero en QA y después en producción.

### Mejora · Editar lo ya agregado al evento

- [ ] 🤖👀 **Lápiz en cada línea:** en crear y en editar evento, cada alimento, bebida, mobiliario y servicio agregado se edita en la misma fila, con «Guardar» y «Cancelar» (Esc también cancela).
- [ ] 🤖 **Qué se edita:** porción y componentes; unidades por persona y valor (en la compartida, solo el valor); cantidad y notas o descripción del mobiliario; descripción, modalidad, tarifa, unidades, horas y notas del servicio. Para cambiar de producto o de tipo de servicio se quita y se agrega.
- [ ] 🤖 **Mismas validaciones que al agregar:** 1 a 1.000 g, 1 a 10 unidades por persona, máximo 2.000 por línea de mobiliario, tarifa mayor que 0, 1 a 5 unidades por tipo de servicio (sin contar dos veces la línea que se edita) y horas dentro de la duración.
- [ ] 🤖 **Recálculo:** al guardar el evento, cantidades y costos salen con los valores nuevos, sin líneas duplicadas.

### DEF-03 · Conservar lo escrito en el formulario de servicios (HU-05, RF-06)

> **Sin SQL.**

- [ ] 🤖👀 **Otro apartado:** llenar el formulario de servicios sin agregarlo, ir a otro apartado y volver: los datos siguen. Igual en Alimentos, Bebidas y Mobiliario.
- [ ] 🤖👀 **Otro paso:** ir al paso 1 o al paso 3 y volver: lo escrito sigue y se abre el mismo apartado.
- [ ] 🤖👀 **Agregar:** al pulsar «Agregar», el servicio entra a la lista y el formulario se limpia.
- [ ] 🤖 **No se guarda:** un servicio escrito pero no agregado no queda en el evento guardado.
- [ ] 🤖👀 **Al editar (HU-50):** funciona igual.
- [ ] 👀 Probado primero en QA y después en producción.

### HU-28 · Asignar meseros a un evento (RF-35)

> Requiere la tabla `evento_personal` (SQL en `docs/sql-hu-28-asignacion-meseros.sql` para QA y producción).

- [ ] 🤖👀 **Escenario 1:** en el detalle de un evento, «Meseros asignados» con «Asignar meseros» abre la lista de meseros registrados con casillas; marcar 3 y «Guardar asignación» muestra «Asignación guardada: 3 de 5 meseros», los nombres en el listado del evento y el contador en 3.
- [ ] 🤖👀 **Escenario 2:** un mesero eliminado no aparece en el selector; por la API, asignarlo (o un id que no existe) da **400** «Uno o más meseros no son válidos o están inactivos» y no cambia nada.
- [ ] 🤖👀 **Escenario 3 (HU-25):** un evento de 100 asistentes requiere 5 meseros; con 4 asignados dice «4 de 5 · Faltan 1» (la API: `deficit: 1`); con 5, «Completo»; con 6, «Sobran 1».
- [ ] 🤖👀 **Sincronización completa:** «Cambiar asignación» precarga los asignados; desmarcar uno y guardar lo quita; «Cancelar» no cambia nada; dejar todo desmarcado los quita a todos.
- [ ] 🤖👀 **Tope:** no se pueden marcar más meseros que los requeridos (1 por cada 20 asistentes; 40 asistentes → 2). Al llegar al número, las demás casillas se bloquean («ya no puedes marcar más») y se liberan al desmarcar. Por la API, enviar más da 400.
- [ ] 🤖👀 **Cruces de horario:** un mesero ocupado en otro evento que se cruza (mismo día y horas que se pisan) sale bloqueado con «Ocupado en «Evento» (18:00 – 22:00)»; por la API, 409. **Si un evento termina justo cuando empieza el otro (18:00–22:00 y 22:00–02:00), sí se puede.** También se bloquean el mismo horario, un evento dentro de otro, empezar un minuto antes de que termine, y un evento de madrugada del día siguiente a uno que cruza la medianoche. Otro día o en la mañana, no. Un evento sin hora de inicio ocupa todo el día.
- [ ] 🤖👀 **Hora de inicio del evento:** el registro (paso 1) exige «Hora de inicio» («Elige la hora de inicio»), la vista previa y el resumen muestran el horario («18:00 – 23:00») y el detalle del evento también. Por la API es opcional y solo acepta `HH:MM` en 24 horas (25:61, 18, 6:00 o texto dan 400).
- [ ] 🤖👀 **Elegir la hora con una rueda (HU-52 · RF-59, HU-54 · RF-61):** en «Hora de inicio» (al registrar y al editar un evento) el campo no se escribe: al tocarlo se abre una rueda de hora, minutos (de 15 en 15) y a. m./p. m. Vacío dice «Elige la hora» y no deja pasar al paso 2.
- [ ] 🤖👀 **Solo el horario permitido:** de 8:00 a. m. a 9:00 p. m.; a. m. ofrece de 8 a 11 y p. m. de 12 a 9; a las 9 p. m. solo «00». Un evento guardado antes con otros minutos (7:20) los conserva.
- [ ] 🤖👀 **Listo y Cancelar:** la hora cambia solo con «Listo» (o Enter); «Cancelar», Esc o tocar fuera la dejan como estaba. Se puede deslizar, tocar un número o usar las flechas del teclado.
- [ ] 🤖 **Mediodía:** `12:00 p. m.` es mediodía (la vista previa muestra «12:00 – 16:00» con 4 h) y `7:30 p. m.` es «19:30 – 23:30».
- [ ] 🤖 **Se sigue guardando en 24 horas:** crear un evento con `7:30 p. m.` guarda `19:30` (la API y la base de datos no cambian); al editarlo (HU-50) el campo vuelve a mostrar `7:30 p. m.`; los cruces de meseros (HU-28) usan 19:30 (un evento a las 21:00 ese día se pisa; uno a las 23:30 empieza justo cuando termina y sí se puede).
- [ ] 🤖 **Dos asignaciones a la vez** del mismo mesero a eventos que se cruzan: entra una y la otra recibe 409.
- [ ] 🤖 **Validaciones:** ids repetidos, de texto, 0, negativos o decimales dan 400; evento inexistente 404; id de evento inválido 400; sin sesión 401. Si se elimina un mesero ya asignado, deja de contar (el déficit sube). 10 asignaciones simultáneas sobre el mismo evento terminan con una lista completa, sin errores 500.

### HU-29 · Estado de la asignación de meseros (RF-36)

> Requiere la columna `evento_personal.estado` (SQL en `docs/sql-hu-29-estado-asignacion.sql` para QA y producción, después del de la HU-28).

- [ ] 🤖👀 **Estado inicial:** al asignar un mesero a un evento queda «Por confirmar»; el resumen bajo «Meseros asignados» dice «0 confirmados · N por confirmar · 0 no pueden».
- [ ] 🤖👀 **Cambiar el estado:** junto a cada mesero hay un selector (Por confirmar, Confirmado, No puede); al elegir uno aparece «… quedó como «No puede»» y el estado queda guardado (recargar la página lo conserva). Por la API: `PATCH /api/eventos/:id/meseros/:personalId/estado` con `{ "estado": "confirmado" }` (o `PENDING`, `CONFIRMED`, `UNAVAILABLE`) da 200 y `{ event_id, staff_id, full_name, assignment_status }`.
- [ ] 🤖👀 **Escenario (HU-25):** evento de 100 asistentes (5 meseros requeridos) con 5 asignados «por confirmar»; marcar a uno como «No puede» → el detalle dice «4 de 5 · Faltan 1» y la alerta de personal (HU-25) muestra 4 asignados y diferencia −1. El mesero «No puede» sigue en la lista (tachado).
- [ ] 🤖👀 **Cambiar la asignación conserva los estados:** en «Cambiar asignación», quien «No puede» aparece marcado con el aviso «no cuenta para el estándar» y no ocupa un lugar del tope (se puede marcar un sexto); al guardar, los que se quedan conservan su estado, los nuevos entran «por confirmar» y los desmarcados se quitan.
- [ ] 🤖 **Volver a contar:** pasar de «No puede» a «Por confirmar»/«Confirmado» da **400** si el cupo ya está lleno y **409** si el mesero se cruza con otro evento o está «No puede» en otro evento de esa misma fecha.
- [ ] 🤖👀 **«No puede» solo vale ese día (RN-21 · DEF-02):** marcar a un mesero «No puede» en un evento lo deja **no disponible para todos los eventos de esa fecha**, aunque no se crucen en horario (por ejemplo 08:00 y 18:00): en «Asignar meseros» sale bloqueado con «No disponible ese día: marcado «No puede» en «Evento»» y por la API asignarlo da **409**.
- [ ] 🤖👀 **En otros días sigue disponible:** el mismo mesero se puede asignar a un evento del día siguiente, de dos días después o de cualquier otra fecha (200); en el evento donde se marcó sigue «No puede». Probar con dos eventos en días seguidos y con dos eventos en la misma fecha.
- [ ] 🤖 **Lo que ya existía no cambia:** si el mesero ya estaba asignado a otro evento de esa fecha (por ejemplo «Confirmado» en el de la mañana) y luego se marca «No puede» en el de la tarde, su asignación de la mañana conserva su estado y se puede seguir cambiando la lista de ese evento (200).
- [ ] 🤖 **Validaciones:** estado inválido, vacío o que no es texto → 400; mesero que no está asignado a ese evento o evento inexistente → 404; ids inválidos → 400; evento realizado o cancelado → 409; sin sesión → 401.

### HU-30 · Consultar lista de meseros programados (RF-37 / RF-38)

> No requiere SQL nuevo (usa la columna de la HU-29).

- [ ] 🤖👀 **Escenario 1:** un evento con 2 meseros (uno confirmado y otro por confirmar) muestra en «Meseros asignados» el nombre, el contacto y el estado de cada uno. Por la API, `GET /api/eventos/:id/staff/waiters` da 200 con `event_id`, `total_assigned: 2` y `staff_checklist` con `staff_id`, `full_name`, `contact_info` y `assignment_status` (`CONFIRMED` / `PENDING`).
- [ ] 🤖👀 **Escenario 2:** un evento recién creado, sin meseros, da **200** con `staff_checklist: []` y `total_assigned: 0` (en pantalla: «Todavía no hay meseros asignados a este evento»). Un evento que no existe da **404** y un id inválido **400**.
- [ ] 🤖 **Escenario 3 (RF-38, sin historial):** un mesero que se quita de la lista del evento ya no aparece en la respuesta y **no queda ninguna fila** en `evento_personal` (se verifica en la base). Lo mismo pasa al eliminar al mesero del personal: sus asignaciones se borran de todos los eventos.
- [ ] 🤖 **Una sola consulta:** la lista se arma con un JOIN; con 5 meseros o con 100 la API hace la misma cantidad de consultas.

---

### HU-53 · Ver el detalle del evento en una ventana (RF-60)

> Solo cambia dónde y cómo se muestra el detalle: no hay cambios de API ni de base de datos (sin SQL nuevo).

- [ ] 🤖👀 **Se abre al hacer clic:** en `/eventos` ya no hay columna angosta al lado de la lista; al hacer clic en un evento se abre una ventana grande (casi toda la pantalla) **encima de la lista**, y la URL pasa a `/eventos?evento=ID`. Sin ese parámetro solo se ve la lista (no se abre ningún evento por defecto).
- [ ] 🤖👀 **Encabezado y pestañas:** arriba están el nombre, la fecha, el estado (y «Buffet» si aplica), «Editar evento» y la **X**. Las pestañas son **Datos · Alimentos y bebidas · Mobiliario · Servicios · Personal · Costo**; las tres de requerimientos muestran cuántos ítems tienen. Se mueven con el ratón y con el teclado (flechas, Inicio y Fin).
- [ ] 🤖👀 **Se ve todo lo de antes:** Datos (fecha, duración, horario, asistentes, modalidad, estado, observaciones); Alimentos y bebidas (alimentos, bebidas generales, bar de coctelería, ingredientes y botellas a comprar); Mobiliario (aviso de alquiler y lo propio/a alquilar); Servicios; Personal (meseros y cocineros requeridos y la asignación de meseros con sus estados); Costo (desglose y «Costo total estimado»).
- [ ] 🤖👀 **Se conservan las acciones:** «Editar evento» lleva a la edición del evento; el estado se cambia en la pestaña Datos (y el encabezado lo refleja); «Asignar meseros» y el cambio de estado de cada mesero funcionan desde la pestaña Personal.
- [ ] 🤖👀 **El aviso del cambio de estado se queda:** tras cambiar el estado, «Estado actualizado a «…».» sigue a la vista (no desaparece cuando la lista se refresca) y lo reemplaza el siguiente cambio (HU-51).
- [ ] 🤖👀 **Se cierra:** con la **X**, con la tecla **Esc** y con un clic en el fondo oscuro; se vuelve a la lista y la URL pierde `?evento`. Con la ventana abierta, la página de atrás no se desplaza.
- [ ] 🤖 **Enlace directo:** `/eventos?evento=ID` abre la ventana de ese evento; un id que no existe no abre nada y se ve la lista.
- [ ] 🤖👀 **Evento grande:** con un evento de muchos alimentos, bebidas y servicios, todo se recorre con el scroll **dentro** de la ventana (no hay que bajar por la página). Revisar también en un celular (390 px) y una tableta (768 px): la ventana ocupa casi toda la pantalla y las pestañas se pueden desplazar a los lados.
- [ ] 👀 Tras **crear o editar** un evento, la ventana de ese evento se abre sola sobre la lista (el aviso de éxito queda detrás y se ve al cerrarla).
- [ ] 🤖👀 **Balance logístico dentro de la ventana:** en el encabezado de la ventana hay un botón «Balance logístico» (junto a «Editar evento»). El balance se abre **encima** de la ventana del detalle; **Esc** (o su X, o un clic en su fondo) cierra solo el balance y la ventana del detalle sigue abierta; un segundo Esc cierra la ventana.

---

### HU-33 · Establecer fechas límite en el balance (RF-42)

> **No hay SQL nuevo propio de esta historia:** la fecha se guarda en la columna `fecha_limite` de `evento_balance_recursos`. Esa tabla (con sus dos tipos) **no estaba en ningún SQL de entrega**; ahora la crea [`docs/sql-hu-31-balance-logistico.sql`](../docs/sql-hu-31-balance-logistico.sql), que hay que correr antes de desplegar el balance, con o sin esta historia.

- [ ] 🤖👀 **Se fija la fecha (Escenario 1):** en el balance logístico de un evento, cada recurso que todavía falta (pendiente, por comprar o por conseguir) tiene un campo «Fecha límite». Al elegir un día aparece **Guardar**; al pulsarlo (o con Enter) se ve «Fecha límite guardada.» y aparece **Quitar**. Al cerrar y volver a abrir el balance, o al recargar la página, la fecha sigue ahí, junto al recurso.
- [ ] 🤖👀 **No pasa del día del evento (Escenario 2):** el calendario no deja elegir días posteriores al evento. Si se escribe a mano un día posterior, al guardar sale en rojo «La fecha límite no puede ser posterior a la fecha del evento (dd/mm/aaaa)», el campo se marca y **no** se guarda nada. El mismo día del evento sí se permite.
- [ ] 🤖👀 **Cambiar y quitar (Escenario 3):** cambiar la fecha reemplaza la anterior (el recurso no se duplica en el balance). **Quitar** deja el campo vacío y la fecha desaparece también al recargar.
- [ ] 🤖 **Sobrevive a sincronizar:** pulsar «Sincronizar» (o cambiar los asistentes del evento) recalcula cantidades, pero no borra las fechas límite ya puestas.
- [ ] 🤖👀 **Recurso listo:** al marcar un recurso como «Listo» ya no se ofrece el campo, pero su fecha (si la tenía) sigue visible como texto «Fecha límite: …». Si vuelve a quedar pendiente, reaparece el campo con su fecha.
- [ ] 🤖 **API:** `PUT /api/eventos/{id}/balance/recursos/{recursoId}/fecha-limite` (y su ruta del contrato `PUT …/logistics-balance/items/{itemId}/deadline`) con `{"deadline_date": "AAAA-MM-DD"}` → 200; `null` quita la fecha; formato incorrecto o un día que no existe (2026-02-30) → 400; recurso inexistente o de otro evento → 404; sin sesión → 401. El balance trae `deadline_date` e `item_id` en cada ítem y `event_date` arriba.
- [ ] 👀 Una fecha límite **ya pasada** se acepta (la historia solo prohíbe pasarse del día del evento). Confirmar con el PO si debe avisar al responsable.
- [ ] 👀 Si después de poner una fecha límite se **cambia la fecha del evento a un día anterior**, la fecha límite queda posterior al evento (no se corrige sola). Confirmar con el PO qué debe pasar.

---

### HU-34 · Actualizar el estado de un recurso (RF-43)

> **Base de datos:** la columna `estado_manual` viene en el SQL de entrega del balance ([`docs/sql-hu-31-balance-logistico.sql`](../docs/sql-hu-31-balance-logistico.sql)), que hay que correr antes de desplegar; si la tabla ya existía sin ella, ese SQL se la agrega. No se guardan costos, facturas ni comprobantes.

- [ ] 🤖👀 **Marcar como listo (Escenario 1):** en el balance, cambiar un recurso con déficit a «Listo». Debajo aparece «Marcado como listo a mano · Deshacer»; el recurso queda «Listo», su déficit desaparece (lo disponible pasa a ser igual a lo requerido) y el contador «Listos» y el porcentaje de completitud suben. Al cerrar el balance y volver a abrirlo, o al recargar la página, sigue marcado.
- [ ] 🤖👀 **«Sincronizar» no lo borra:** pulsar «Sincronizar» no quita lo marcado a mano.
- [ ] 🤖 **Se suelta solo si cambia lo requerido:** si después se cambian los asistentes y el recurso requiere otra cantidad, la marca manual ya no aplica y se muestra el déficit real.
- [ ] 🤖👀 **Deshacer (Escenario 3):** «Deshacer» quita la marca y el balance vuelve a mostrar el déficit y el estado reales (por ejemplo «Por conseguir» para el personal que falta, no necesariamente «Pendiente»). El desplegable de estado solo ofrece Listo, Por comprar y Por conseguir; «Pendiente» aparece (sin poder elegirse) solo cuando el sistema lo calcula.
- [ ] 🤖 **Sin datos contables (Escenario 2):** el balance no tiene ningún campo de costo, precio, factura ni comprobante. Si a la API se le mandan `cost`, `price` o `invoice_number` junto con el estado, se ignoran: el estado cambia y no se guarda ni se devuelve nada de eso.
- [ ] 🤖 **API:** `PATCH /api/eventos/{id}/logistics-balance/items/{itemId}/status` con `{"status": "AVAILABLE"}` → 200 con `event_id`, `item_id`, `status` y `message` (también sirve `…/balance/recursos/{id}` y el nombre `estado`: `disponible`, `listo`, `por_comprar`, `por_conseguir`, `pendiente`). `BOUGHT`/`COMPRADO` o cualquier otro texto → 400; recurso inexistente o de otro evento → 404; sin sesión → 401.
- [ ] 👀 La nota gris de un recurso (por ejemplo «460 unidades por alquilar») describe lo **calculado** y no cambia cuando se marca como listo. Confirmar con el PO si debe ocultarse o aclararse.
- [ ] 👀 «Sincronizar» antes **borraba** los cambios manuales de estado (HU-31); ahora los respeta. Confirmar con el PO que es lo esperado.

## Resultado de la ejecución del 18 de octubre de 2026 (local, sobre `develop` en el PR #43)

| Parte | Resultado |
| --- | --- |
| 🤖 Suite de regresión en 1440, 390 y 768 px | **111/111** en las tres |
| 🤖 Casos límite de la API | **76/76**, 0 defectos conocidos |
| 🤖 Scripts SQL (candado, reinicio, precios, datos de prueba dos veces, quitar) | todos correctos |
| 🤖 Scripts de despliegue en simulación | muestran el plan y no cambian nada |
| 👀 Revisión visual asistida (20 comprobaciones sobre la base de ejemplo) | 20/20; el único «fallo» fue de la propia comprobación |
| Hallazgo | La carpa de los datos de ejemplo debía figurar como **alquilada** y no lo hacía (el elemento ya existía como propio): corregido en `datos-de-prueba.sql` y en `datos-de-prueba-quitar.sql`; ahora el evento de 250 asistentes alquila **82** unidades |

Queda para una persona: los puntos 👀 de juicio (claridad de los mensajes, sensación en un celular real, recorrido completo en modo oscuro) y la decisión pendiente sobre «Hielo (bolsa)».
