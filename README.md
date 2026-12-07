# SIGEV · Sistema de Gestión y Planificación Logística de Eventos

SIGEV ayuda a una empresa de eventos a **planificar cada evento con precisión**: registra el evento y sus asistentes y calcula automáticamente cuánta comida y bebida se necesita, con un margen de seguridad del 10%. También lleva el mobiliario, los servicios adicionales y el **inventario propio** de la organización, calcula el personal (meseros y cocineros), registra a los meseros y los asigna a cada evento, y maneja las recetas de cócteles y de platos para calcular el licor y los ingredientes a comprar.

![Pantalla de eventos](docs/imagenes/eventos-claro.png)

---

## Contenido

- [Estado del proyecto](#estado-del-proyecto)
- [Documentación del proyecto](#documentación-del-proyecto)
- [Funcionalidades](#funcionalidades)
- [Capturas](#capturas)
- [Arquitectura](#arquitectura)
- [Estructura del repositorio](#estructura-del-repositorio)
- [Puesta en marcha](#puesta-en-marcha)
- [Despliegue en Vercel](#despliegue-en-vercel)
- [Pruebas y entorno de QA](#pruebas-y-entorno-de-qa)
- [Base de datos](#base-de-datos)
- [Reglas de negocio](#reglas-de-negocio)
- [Flujo de trabajo del equipo](#flujo-de-trabajo-del-equipo)
- [Pendientes y próximos pasos](#pendientes-y-próximos-pasos)

---

## Estado del proyecto

El proyecto se cerró el **7 de diciembre de 2026** con las **54 historias del Product Backlog aprobadas** por el Product Owner, en 7 sprints y 2 semanas de integración, sin mover ninguna fecha de entrega.

- **Entregas:** Entrega 1 el 13 de octubre, Entrega 2 el 17 de noviembre y entrega final el 15 de diciembre de 2026. La documentación final (versión 3.0) se envía el 10 de diciembre.
- **Calidad:** el QA del Product Owner encontró 15 defectos (5 críticos, 5 altos, 4 medios y 1 bajo) y todos se corrigieron.
- **Validación:** cinco usuarios externos usaron el sistema el 1 y el 3 de diciembre, y un evento de referencia (una confirmación de 60 personas) está cargado igual en producción y en QA. Limitación: no hubo datos de un evento real ya ejecutado.

---

## Documentación del proyecto

| Documento | Versión | Archivo |
| --- | --- | --- |
| Project Charter | 3.0 | [spec/00_Project_Charter_SIGEV_v3_0.md](spec/00_Project_Charter_SIGEV_v3_0.md) |
| Requerimientos | 3.0 | [spec/01_Requerimientos_SIGEV_v3_0.md](spec/01_Requerimientos_SIGEV_v3_0.md) |
| Historias de usuario | 3.0 | [spec/02_Historias_de_Usuario_SIGEV_v3_0.md](spec/02_Historias_de_Usuario_SIGEV_v3_0.md) |
| Product Backlog | 3.0 | [spec/03_Product_Backlog_SIGEV_v3_0.md](spec/03_Product_Backlog_SIGEV_v3_0.md) |
| Plan de Entregas y Sprints | 3.0 | [spec/04_Plan_de_Entregas_y_Sprints_SIGEV_v3_0.md](spec/04_Plan_de_Entregas_y_Sprints_SIGEV_v3_0.md) |
| Diseño del modelo de datos del balance logístico | — | [spec/05_Diseno_Modelo_Datos_Balance_Logistico.md](spec/05_Diseno_Modelo_Datos_Balance_Logistico.md) |
| Manual de usuario | 1.0 | [spec/06_Manual_de_Usuario_SIGEV_v1_0.md](spec/06_Manual_de_Usuario_SIGEV_v1_0.md) |

---

## Funcionalidades

| Historia | Qué permite | Dónde está |
| --- | --- | --- |
| Login | Iniciar sesión con usuario y contraseña. No hay registro público: el administrador crea las cuentas. | `/login` |
| HU-01 | Registrar un evento: nombre, tipo, fecha, duración, asistentes y observaciones. | Nuevo evento · paso 1 |
| HU-07 | Validar que el evento tenga entre 40 y 600 asistentes, con aviso inmediato si está fuera de rango. | Nuevo evento · paso 1 |
| RF-49 | **Indicar el servicio tipo buffet:** un evento de más de 300 asistentes se marca como «Buffet» (no hay servicio a la mesa). Es informativo: no se registra un tipo de comida y no cambia ningún cálculo. | Nuevo evento · paso 1, lista y detalle del evento |
| HU-02 | Agregar alimentos del catálogo con su porción por persona y los componentes del menú. | Nuevo evento · paso 2 |
| HU-03 | Agregar bebidas individuales (por persona) o compartidas (por botella). El catálogo trae las cervezas nacionales (Poker, Club Colombia, Águila, Águila Light, Costeña y Sol, 2 unidades por persona) y vinos y champaña (botella de 750 ml, porción de 125 ml). El valor unitario no viene precargado: se escribe al registrar el evento o en el Catálogo. | Nuevo evento · paso 2 |
| Catálogo | Crear, editar y activar o desactivar los alimentos y bebidas con los que se calculan los eventos, con sus datos de cálculo y su precio. Los productos nuevos aparecen enseguida al registrar un evento. | `/catalogo` |
| HU-13 | Registrar por separado las bebidas generales y las del bar de coctelería: cada grupo tiene sus productos, su tabla y su subtotal, también en el resumen y el detalle del evento. En el inventario, las dos categorías se registran y consultan sin mezclarse. | Nuevo evento · paso 2 y 3, detalle del evento, `/inventario` |
| HU-04 | Agregar el mobiliario del evento, elegido del inventario (o «Otro» si no está), con su cantidad. | Nuevo evento · paso 2 |
| HU-05 | Agregar servicios adicionales (DJ, música, sonido, entretenimiento...). Cada pestaña de requerimientos muestra si ya tiene ítems o sigue sin agregar. Lo escrito en cualquier apartado sin pulsar «Agregar» se conserva al cambiar de apartado o de paso (DEF-03), y no se guarda con el evento. | Nuevo evento · paso 2 |
| HU-48 | **Sumar el costo de los servicios al evento:** cada servicio adicional lleva un valor obligatorio mayor que 0, cobrado **por hora** o **por servicio**. Costo = valor × horas (por hora) o valor × cantidad (por servicio), y se suma al costo total estimado del evento, que se muestra desglosado. Ejemplo: DJ a $100.000 la hora por 5 horas → $500.000. | Nuevo evento · paso 2 y 3, detalle del evento |
| HU-38 / HU-39 | **Servicios opcionales:** el DJ, la música, el entretenimiento y demás servicios se registran y se consultan dentro del evento y suman a su costo estimado, pero no generan cálculos de personal, alimentos, bebidas ni mobiliario y no entran al balance logístico. | Nuevo evento, detalle del evento, balance logístico |
| HU-06 | Consultar los eventos con búsqueda, filtro por estado y el detalle de sus requerimientos y costos. | `/eventos` |
| HU-53 | **Detalle del evento en una ventana:** al abrir un evento su detalle aparece en una ventana sobre la lista, con las pestañas Datos, Alimentos y bebidas, Mobiliario, Servicios, Personal y Costo; se cierra con la X o con la tecla Esc. | `/eventos` |
| HU-50 | **Editar un evento:** «Editar evento» abre los tres pasos del registro con los datos guardados y las mismas validaciones; si cambian los asistentes, se recalculan las cantidades. | Eventos · detalle del evento |
| HU-51 | **Cambiar el estado del evento:** Planificación, Confirmado, Realizado o Cancelado, desde la pestaña Datos. Un evento cancelado solo puede volver a Planificación y uno realizado ya no cambia de estado. | Eventos · detalle del evento |
| HU-52 / HU-54 / HU-60 | **Hora de inicio:** se muestra en formato de 12 horas con a. m. o p. m., se elige con una rueda, como una alarma, y va de las 8:00 a. m. a las 9:00 p. m. (solo limita el inicio). | Nuevo evento · paso 1 |
| HU-58 | **Pestañas y botones que se distinguen:** al registrar un evento, las pestañas de requerimientos se notan y «Atrás» y «Siguiente» tienen color propio. | Nuevo evento |
| HU-59 | **Editar lo ya agregado:** un elemento ya agregado al evento se edita desde su fila, sin borrarlo y volverlo a agregar. | Nuevo evento · paso 2 |
| HU-08 | Registrar elementos del inventario propio, actualizar su cantidad y consultarlos. | `/inventario` |
| HU-11 | Registrar adquisiciones que suman al inventario, con historial de todos los movimientos. | `/inventario` |
| HU-09 | Clasificar el inventario en cuatro categorías cerradas: Mobiliario, Bebidas Generales, Licores para Cócteles y Vajilla. No existe «Decoración». Se filtra por categoría y se puede cambiar la categoría de un elemento (por ahora solo en la API). | `/inventario` |
| HU-10 | Retirar unidades del inventario desde una sección aparte, «Retiro de elementos» (cubre daño, pérdida o devolución): se elige el elemento y se escribe solo la «Cantidad a retirar»; el sistema hace la resta, muestra el nuevo total y no deja retirar más de lo disponible. | `/inventario` · pestaña «Retiro» |
| HU-12 | Diferenciar lo propio de lo alquilado: cada elemento del inventario se registra como **Propio** o **Alquilado** (con filtro por propiedad), cada línea de mobiliario del evento dice cuántas unidades son propias y cuántas se alquilan, y se avisa de alquiler cuando el evento supera el umbral de asistentes (200 por defecto). | `/inventario`, nuevo evento · paso 2 y 3, detalle del evento |
| HU-21 | **Calcular los meseros** de cada evento: 1 por cada 20 asistentes, siempre redondeado hacia arriba (45 asistentes → 2,25 → 3 meseros; 60 → 3). Se muestra dentro del detalle del evento con la cuenta explicada, y también en la vista previa y en el resumen del registro. Es la base del módulo de **personal de servicio**, que también calcula los cocineros (HU-22), registra y asigna meseros (HU-26 a HU-30) y alerta las desviaciones (HU-25). | Detalle del evento, nuevo evento · paso 1 y 3 |
| HU-22 | **Calcular los cocineros** de cada evento con una sola regla general: 2 cocineros por cada 25 asistentes, con los grupos de 25 redondeados hacia arriba (100 asistentes → 8; 320 → 12,8 → 13 grupos → 26; 51 → 6). **No depende del tipo de evento ni de la comida** (cena, buffet, cóctel…): aplica igual a todos, también a los buffet de más de 300 asistentes. Se muestra en el detalle con la cuenta explicada, en la vista previa (cambia al escribir los asistentes) y en el resumen del registro. | Nuevo evento · paso 1 y 3, detalle del evento |
| HU-46 | **Registrar la receta de cada plato:** los ingredientes de un plato del catálogo (alimento), cada uno con la **cantidad que consume una persona** (mayor a 0), su **unidad** (gramos, kilos, libras o arrobas, únicas permitidas) y **cómo se compra** en el mercado (kilo, libra o arroba). La receta se edita y se guarda completa; el sistema trae tres platos de ejemplo marcados como **datos de prueba**: Arroz verde con almendras (arroz 80 g / kilo, almendras 15 g / libra, cilantro 10 g / libra), Pechuga a la plancha (pechuga de pollo 200 g / kilo) y Papa salada (papa 150 g / arroba). Es la base del cálculo de los ingredientes a comprar (HU-47). | Catálogo · pestaña «Recetas de Platos» |
| HU-47 | **Calcular los ingredientes a comprar** de un evento: con los asistentes y las recetas de los platos, la cantidad de cada ingrediente **en la unidad en que se compra** (kilo, libra o arroba), con el **10 % de margen** y **redondeada hacia arriba**. Si varios platos usan el mismo ingrediente se muestra **un solo total**. Ejemplos: 100 asistentes × 200 g de pechuga → 22 kilos; 50 asistentes con cilantro de dos platos (10 g y 5 g) → 825 g → 2 libras; 200 asistentes × 150 g de papa → 33.000 g → 3 arrobas. Se ve en el detalle del evento y en el resumen del registro (antes de guardar), y avisa de los platos que aún no tienen receta. | Detalle del evento · Nuevo evento (paso 3) |
| HU-44 | **Registrar recetas de cóctel:** cada cóctel tiene su nombre y de 1 a 6 licores del bar de coctelería del catálogo, cada uno con sus **mililitros por cóctel** (mayor a 0, máximo 250 ml y 2 decimales); no se repite un licor en la misma receta y la receta se puede editar. El sistema trae tres cócteles de ejemplo marcados como **datos de prueba**: Gin Tonic, Whisky Sour y Mojito. | Catálogo · pestaña «Recetas de Cóctel» |
| HU-45 | **Calcular el licor por cóctel:** al registrar las bebidas del evento se eligen los cócteles y cuántos por persona (entero de 1 a 10), y el sistema calcula las botellas de cada licor: (asistentes × cócteles por persona × ml por cóctel × 1,10) ÷ volumen de la botella, **redondeado hacia arriba**. Si varios cócteles usan el mismo licor se muestra **un solo total**, y avisa de los cócteles que no tienen receta. Ejemplo: 100 asistentes, 2 Gin Tonic por persona, 50 ml de ginebra, botella de 750 ml → 14,67 → 15 botellas. | Nuevo evento · paso 2 (bebidas) y 3, detalle del evento |
| HU-26 | **Registrar meseros:** nombre completo y datos de contacto (un teléfono, un correo o ambos). El nombre solo lleva letras y el contacto debe traer de verdad un teléfono (mínimo 7 dígitos) o un correo; no se repite un mesero activo con el mismo nombre y contacto. Los meseros registrados aparecen en un listado con buscador. Es la base de los eventos con personal asignado (HU-28). | Personal |
| HU-27 | **Eliminar meseros:** cada mesero del listado tiene un botón «Eliminar» que pide confirmación en la misma fila. El mesero deja de aparecer en el listado (borrado lógico: el registro queda inactivo y sus asignaciones a eventos se borran: no se guarda historial de asignaciones) y se puede volver a registrar con los mismos datos. **No existe opción para modificar** a un mesero: si hubo un error al registrarlo, se elimina y se registra de nuevo. | Personal |
| HU-28 | **Asignar meseros a un evento:** en el detalle del evento, «Meseros asignados» muestra cuántos hay frente a los requeridos (1 por cada 20 asistentes) con un aviso de cuántos **faltan** («4 de 5 · Faltan 1»), quiénes son, y un selector con casillas para elegir entre los meseros registrados. Guardar **sincroniza la lista completa**. **No se puede asignar más de los requeridos**, ni un mesero eliminado, ni uno que ya esté en **otro evento que se cruza en el tiempo** (si un evento termina justo cuando empieza el otro, sí se puede); los ocupados salen bloqueados con «Ocupado en …». Para esto el evento ahora lleva **hora de inicio**. Alimenta el comparativo de la HU-25. | Eventos · detalle del evento |
| HU-25 | **Alertar desviaciones de personal:** junto a «Meseros asignados», el detalle del evento muestra una alerta cuando faltan meseros frente al estándar (1 por cada 20 asistentes) y dice cuántos; también indica si la dotación está completa o si hay más de los requeridos. Solo cuentan los meseros que no están en «no puede». | Eventos · detalle del evento |
| HU-29 | **Estado de la asignación:** cada mesero asignado a un evento tiene un estado: *por confirmar* (al asignarlo), *confirmado* o *no puede*, que se cambia desde un selector junto a su nombre. Quien «no puede» sigue en la lista pero **no cuenta** para el estándar: el «X de Y» y la alerta de personal (HU-25) solo suman a los demás, no ocupa un lugar del tope y queda deshabilitado para los demás eventos de ese día, no para los de otros días (RN-21). Cambiar la asignación (HU-28) conserva el estado de los que se quedan. |
| HU-30 | **Lista de meseros programados:** el detalle del evento muestra, por cada mesero asignado, su nombre, su contacto y su estado (el checklist de la HU-29). Un evento sin meseros lo dice y no es un error. **No se guarda historial de asignaciones:** quitar a un mesero de un evento, o eliminarlo del personal, borra sus asignaciones y no deja rastro. |
| HU-55 | **Registrar y eliminar cocineros:** en la misma pantalla de Personal se elige el rol (**Mesero** o **Cocinero**) y se registra con las mismas reglas que un mesero; no se repite un cocinero activo con el mismo nombre y contacto. Hay una sola lista con la etiqueta del rol, filtros «Todos», «Mesero» y «Cocinero» con su cantidad, y cada registro se puede eliminar pero no modificar. | Personal |
| HU-56 | **Asignar cocineros a un evento:** en la pestaña Personal del evento, meseros y cocineros se asignan en bloques separados, cada uno con su requerido (1 mesero por cada 20 asistentes; 2 cocineros por cada 25). Mismas reglas que los meseros: tope, cruces de horario, estados *por confirmar*, *confirmado* o *no puede* (que deshabilita ese día), alerta de faltantes. El balance logístico muestra los cocineros confirmados. | Eventos · detalle del evento |
| HU-57 | **Lista de cocineros programados:** el detalle del evento muestra, en su propio bloque, cada cocinero asignado con su nombre, su contacto y su estado. Un evento sin cocineros lo dice. **No se guarda historial de asignaciones.** | Eventos · detalle del evento |
| HU-36 | **Calendario de eventos:** la opción **Calendario** muestra los eventos según su fecha en vistas de Mes, Semana, Día y Agenda, con filtro por estado, buscador, resumen del mes y aviso de día lleno (3 eventos). Los cancelados se ven solo si se piden. Al tocar un espacio libre se ofrece registrar un evento con esa fecha, y al terminar se vuelve al calendario. Del servidor se piden solo los eventos de las fechas que se ven. |
| HU-37 | **Información del evento desde el calendario:** al tocar un evento se ven su tipo, sus asistentes y el estado de su balance logístico (todo cubierto, cuántos recursos faltan, sin configurar o no aplica si está cancelado), con acceso al balance y al detalle. |
| HU-31 | **Balance logístico del evento:** reúne personal, alimentos, ingredientes, bebidas y mobiliario, compara lo requerido con lo disponible y muestra qué falta, con contadores y porcentaje de completitud. «Sincronizar» lo actualiza con los datos más recientes del evento y del inventario. | Eventos · detalle · «Balance logístico» |
| HU-32 | **Estado de cada recurso:** cada recurso del balance muestra lo requerido, lo disponible, lo que falta y su estado (listo, por comprar, por conseguir o pendiente), con filtros por tipo y «Solo faltantes». | Balance logístico |
| HU-33 | **Fechas límite:** a cada recurso pendiente se le pone una fecha límite. | Balance logístico |
| HU-34 | **Actualizar el estado de un recurso:** cuando se consigue, pasa a «Listo»; no existe un estado «comprado». | Balance logístico |
| HU-35 | **Faltantes anticipados:** «Ver faltantes anticipados» muestra solo lo que no está listo, con su estado y su fecha límite. | Eventos · detalle del evento |

Además, toda la aplicación tiene **modo claro y modo oscuro**, que se cambia desde el menú lateral o desde el login.

---

## Capturas

### Inicio de sesión

| Modo claro | Modo oscuro |
| --- | --- |
| ![Login en modo claro](docs/imagenes/login-claro.png) | ![Login en modo oscuro](docs/imagenes/login-oscuro.png) |

### Eventos (HU-06)

Resumen, búsqueda, filtros por estado y la lista de eventos. **Al hacer clic en un evento se abre su detalle en una ventana grande sobre la lista** (HU-53): arriba van el nombre, la fecha, el estado y la X para cerrar, y debajo las pestañas *Datos · Alimentos y bebidas · Mobiliario · Servicios · Personal · Costo* con los requerimientos, el costo estimado, la asignación de meseros y las acciones de siempre (editar el evento y cambiar su estado). Se cierra con la X, con la tecla Esc o con un clic en el fondo, y el enlace `/eventos?evento=ID` abre la ventana de ese evento.

| Modo claro | Modo oscuro |
| --- | --- |
| ![Eventos en modo claro](docs/imagenes/eventos-claro.png) | ![Eventos en modo oscuro](docs/imagenes/eventos-oscuro.png) |

En el detalle, el mobiliario se compara con el **inventario actual**: si después se compran más unidades, lo que hay que alquilar baja solo.

![Detalle de un evento con mobiliario propio y alquilado](docs/imagenes/eventos-alquiler.png)

**Meseros (HU-21).** El detalle muestra cuántos meseros hacen falta: 1 por cada 20 asistentes, siempre redondeado hacia arriba, con la cuenta a la vista. También se ve en la vista previa del paso 1 (cambia mientras se escriben los asistentes) y en el resumen del paso 3.

![Meseros requeridos en el detalle de un evento](docs/imagenes/meseros-detalle.png)

### Registrar un evento (HU-01 a HU-05 y HU-07)

El registro es un asistente de tres pasos. Todo se guarda al final, en un solo envío.

**Paso 1 · Datos del evento.** A la derecha se ve una vista previa en vivo.

![Paso 1 del registro](docs/imagenes/registro-paso1-datos.png)

Si el número de asistentes está fuera del rango permitido, el campo lo avisa de inmediato y no deja avanzar:

![Validación de asistentes](docs/imagenes/validacion-asistentes.png)

**Paso 2 · Requerimientos.** Una pestaña por categoría. Las cantidades y costos se calculan mientras se escribe.

| Alimentos | Bebidas (generales y bar de coctelería, HU-13) |
| --- | --- |
| ![Pestaña de alimentos](docs/imagenes/registro-paso2-alimentos.png) | ![Pestaña de bebidas](docs/imagenes/registro-paso2-bebidas.png) |

![Pestaña de servicios adicionales](docs/imagenes/registro-paso2-servicios.png)

**Valor unitario de las bebidas.** Las bebidas del catálogo pueden venir sin precio; el campo «Valor unitario» (o «Valor por botella») se escribe en el evento y es lo que se usa para calcular el costo. Una bebida sin valor se muestra como «Sin valor» y suma $0.

![Bebidas con valor unitario escrito en el evento](docs/imagenes/registro-bebidas-valor.png)

**Mobiliario propio y alquilado (HU-12).** El mobiliario se elige del inventario. Cada línea indica cuántas unidades son propias y cuántas hay que alquilar; lo que no está en el inventario va todo a alquiler. Con más de 200 asistentes aparece el aviso de alquiler (RN-03).

![Pestaña de mobiliario con unidades propias y a alquilar](docs/imagenes/registro-paso2-mobiliario.png)

**Paso 3 · Resumen.** Revisión final con el costo estimado antes de guardar.

![Paso 3 del registro](docs/imagenes/registro-paso3-resumen.png)

### Catálogo

Aquí se mantienen los productos que se ofrecen al registrar un evento. Cada uno lleva cómo se calcula (gramos por persona, unidades por persona o botella compartida) y su precio, **obligatorio y mayor que 0** tanto al crearlo como al editarlo (HU-43); mientras se escribe, una vista previa muestra cuánto saldría con 100 asistentes. Los productos no se borran: se desactivan, y los eventos ya guardados conservan sus cantidades y costos.

![Pantalla de catálogo](docs/imagenes/catalogo.png)

**Recetas de platos (HU-46).** En la pestaña «Recetas de Platos» se elige un plato y se registran sus ingredientes: nombre, cantidad que consume **una persona**, unidad (gramos, kilos, libras o arrobas) y cómo se compra (kilo, libra o arroba). La cantidad debe ser mayor a 0 (máximo 3 decimales y 1 kg por persona) y no se repite un ingrediente en la misma receta. Un ingrediente nuevo se crea al escribirlo; si ya existe, se reutiliza y se compra igual que en las otras recetas (la unidad de compra es del ingrediente). Guardar reemplaza la receta completa, y las recetas de ejemplo se marcan como «Datos de prueba» hasta que se guarda la real.

**Ingredientes a comprar (HU-47).** El detalle del evento y el resumen del registro listan cuánto hay que comprar de cada ingrediente: `asistentes × cantidad por porción × 1,10`, convertido a la unidad de compra (1 kg = 1.000 g, 1 libra = 500 g, 1 arroba = 12,5 kg) y redondeado hacia arriba. Un ingrediente que usan varios platos se suma **antes** de aplicar el margen y redondear, así no se compra de más. El cálculo se hace al consultar (con enteros, para que 22.000 g sean exactamente 22 kilos y no 23), por eso siempre sigue a los asistentes y a la receta vigente. Los platos del evento sin receta se avisan aparte.

![Receta de un plato en el catálogo](docs/imagenes/recetas-platos.png)

### Personal (HU-26, HU-27 y HU-55)

En **Personal** se registran meseros y **cocineros** (HU-55) con su nombre completo y sus datos de contacto: al agregar se elige el rol, y todos se ven en **un solo listado** con la etiqueta de su rol, un buscador y los filtros «Todos», «Mesero» y «Cocinero» con su cantidad. Las reglas son las mismas para los dos roles. El nombre solo admite letras (con tildes, ñ, apóstrofos, puntos y guiones); el contacto es **un teléfono o un correo de máximo 15 caracteres** («3001234567», «+573001234567», «ana@correo.com»; un correo de más de 15 caracteres o un teléfono junto con un correo no caben) y debe traer de verdad un teléfono (mínimo 7 dígitos) o un correo. Los errores se avisan junto al campo mientras se escribe, y no se puede registrar dos veces la misma persona activa en un mismo rol.

**Eliminar personal (HU-27 y HU-55).** Cada persona tiene un botón de papelera que pide confirmación («¿Eliminar a Ana María López?») antes de quitarlo del listado. Es un borrado **lógico**: el registro pasa a inactivo y sus asignaciones a eventos se borran (no se guarda historial de asignaciones), y se puede volver a registrar con los mismos datos. Los datos del personal **no se modifican** (no hay «editar»): si hubo un error, se elimina y se registra de nuevo.

![Pantalla de Personal con la confirmación para eliminar un mesero](docs/imagenes/personal-meseros.png)

**Asignar cocineros (HU-56).** En la pestaña **Personal** del evento, los cocineros tienen su propio bloque junto al de los meseros, con su requerido (2 por cada 25 asistentes) y las mismas reglas: tope, cruces de horario, estados *por confirmar*, *confirmado* o *no puede*, y alerta cuando faltan. El balance logístico muestra los cocineros confirmados.

**Asignar meseros a un evento (HU-28).** En el detalle de un evento, «Meseros asignados» compara los asignados con los que el evento requiere (HU-21) y dice si el personal está **completo** o si **faltan**; «Asignar meseros» (o «Cambiar asignación») abre una lista con casillas de los meseros registrados y activos, con buscador. Guardar reemplaza la lista del evento por la que quedó marcada. Reglas: **no se pueden marcar más meseros que los requeridos** (al llegar al número, los demás se bloquean); un mesero eliminado no aparece; y un mesero **ocupado en otro evento que se cruza** (misma fecha y horas que se pisan) sale bloqueado con «Ocupado en «Boda» (18:00 – 22:00)». Si un evento termina justo cuando empieza el otro, **sí se puede**. Para saberlo, el registro del evento pide ahora la **hora de inicio** (el horario se ve como «18:00 – 22:00»); los eventos anteriores, sin hora, cuentan como ocupados todo el día.

![Meseros asignados a un evento: 4 de 5, faltan 1, con el selector abierto](docs/imagenes/asignar-meseros.png)

### Inventario (HU-08, HU-09 y HU-11)

Registro de elementos y adquisiciones, tabla con búsqueda y filtros por categoría, y el historial de movimientos (registros, adquisiciones y ajustes).

| Modo claro | Modo oscuro |
| --- | --- |
| ![Inventario en modo claro](docs/imagenes/inventario-claro.png) | ![Inventario en modo oscuro](docs/imagenes/inventario-oscuro.png) |

**Retiro de elementos (HU-10).** La pestaña «Retiro» (o el botón «Retiro» de cada fila) separa esta acción de actualizar la cantidad: solo se escribe la cantidad a retirar, por daño, pérdida o devolución, y el sistema resta. Lo retirado deja de contarse como disponible, también para los eventos.

![Sección de retiro de elementos](docs/imagenes/inventario-retiro.png)

Cada elemento es **propio** o **alquilado** a un proveedor (HU-12). Los alquilados se marcan con su etiqueta, se pueden filtrar y no suman a las unidades propias; en un evento, todo lo que se pida de ellos cuenta como «a alquilar».

![Inventario filtrado por elementos alquilados](docs/imagenes/inventario-propiedad.png)

Las categorías son un conjunto cerrado (Mobiliario, Bebidas Generales, Licores para Cócteles y Vajilla); el filtro de cada una muestra solo sus elementos:

![Inventario con los nombres de categoría](docs/imagenes/inventario-categorias.png)

> Las capturas se tomaron con datos de ejemplo en una base de datos local.

---

## Arquitectura

```mermaid
flowchart LR
    U[Usuario en el navegador] --> F[Frontend<br/>React + Vite]
    F -- "HTTP / JSON<br/>(token JWT)" --> B[Backend<br/>Node.js + Express]
    B -- "SQL (pg)" --> D[(PostgreSQL<br/>Supabase)]
```

| Capa | Tecnologías | Carpeta |
| --- | --- | --- |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, componentes estilo shadcn/ui, React Router | [`frontend/`](frontend) |
| Backend | Node.js, Express 5, `pg` (consultas SQL directas), JWT, bcrypt | [`backend/`](backend) |
| Base de datos | PostgreSQL alojado en Supabase (se conecta por el *pooler*) | [`backend/src/db/`](backend/src/db) |

- El **frontend** solo muestra información y valida antes de enviar; nunca habla directamente con la base de datos.
- El **backend** aplica las reglas de negocio (cálculos, validaciones, transacciones) y es el único que consulta la base.
- **Supabase** se usa solo como PostgreSQL administrado: no se usan su autenticación ni su API automática.

**Mapa del sistema:** cada módulo con su pantalla, su API y sus tablas, y lo que falta construir.

![Mapa del sistema SIGEV](docs/imagenes/mapa-del-sistema.svg)

---

## Estructura del repositorio

```text
SIGEV/
├── backend/                 API REST (Node.js + Express)
│   ├── api/index.js         Entrada de la función serverless en Vercel
│   ├── src/
│   │   ├── server.js        Punto de entrada: configura Express y registra las rutas
│   │   ├── config/          Conexión a PostgreSQL (con el seguro contra bases remotas) y parámetros
│   │   ├── routes/          Rutas de cada módulo (auth, eventos, catálogo, inventario)
│   │   ├── controllers/     Lógica de cada ruta: validaciones, cálculos y consultas SQL
│   │   ├── middlewares/     Validaciones previas y verificación del token
│   │   ├── scripts/         Crear usuarios y generar el SQL del entorno de QA
│   │   └── db/              schema.sql, seeds.sql (incluye las recetas de ejemplo), catálogo del mercado colombiano y usuario local
│   ├── .env.example         Plantilla de variables de entorno (apunta a la base local)
│   ├── vercel.json          Configuración del despliegue de la API
│   └── README.md            Documentación de la API
├── frontend/                Aplicación web (React + Vite)
│   ├── src/                 Páginas, componentes, servicios, hooks y tipos
│   ├── vercel.json          Configuración del despliegue del frontend
│   └── README.md            Cómo levantarlo y cómo está organizado
├── qa/                      Pruebas automáticas (225 de regresión y 236 casos límite)
├── docs/
│   ├── imagenes/            Capturas usadas en la documentación
│   ├── proceso-de-despliegue.md   Guía del proceso: del código a producción
│   └── entorno-de-qa.md           Cómo montar y usar el entorno de QA compartido
└── docker-compose.yml       Base de datos PostgreSQL local para desarrollar
```

---

## Puesta en marcha

Requisitos: **Node.js 20.19 o superior** (o 22.12+) y **npm 10+**.

```bash
git clone https://github.com/ColombianBlurryface/SIGEV.git
cd SIGEV
git switch develop
```

1. **Base de datos local:** `docker compose up -d` (carga sola la estructura, el catálogo y un usuario `dev` / `local1234`). Lo que crees en tu computadora **no toca QA ni producción**.
2. **Backend:** sigue [`backend/README.md`](backend/README.md). En resumen: `cd backend`, `npm install`, `cp .env.example .env` (ya apunta a la base local) y `node src/server.js`.
3. **Frontend:** sigue [`frontend/README.md`](frontend/README.md). En resumen: `cd frontend`, `npm install`, copiar `.env.example` a `.env` y ejecutar `npm run dev`.
4. Abre <http://localhost:5173> e inicia sesión con `dev` / `local1234`.

> **Seguridad:** el backend se niega a arrancar en tu computadora si el `.env` apunta a una base remota (QA o producción). Para usar la de QA a propósito hay que definir `PERMITIR_BASE_REMOTA=si`.

---

## Despliegue en Vercel

Hay **tres entornos**, cada uno con su propia base de datos, para que lo que se pruebe nunca toque lo real:

| Entorno | Para qué | Base de datos | Cómo se actualiza |
| --- | --- | --- | --- |
| **Local** | Desarrollar en tu computadora | PostgreSQL en Docker (`docker compose up -d`) | Tú, con `git pull` |
| **QA** | Que todo el equipo pruebe antes de publicar | Supabase de QA | Solo con la rama `develop` |
| **Producción** | Lo que usa el cliente | Supabase de producción | Solo con la rama `main`, mediante un PR de `develop` a `main` |

El paso a paso del proceso está en [`docs/proceso-de-despliegue.md`](docs/proceso-de-despliegue.md) y el entorno de QA en [`docs/entorno-de-qa.md`](docs/entorno-de-qa.md).

Cada entorno publicado se compone de **dos proyectos de Vercel** que salen del mismo repositorio, con la base de datos en Supabase:

| Proyecto | Root Directory | Qué es | Archivo de configuración |
| --- | --- | --- | --- |
| `sigev` | `frontend` | La interfaz (Vite) | [`frontend/vercel.json`](frontend/vercel.json): redirige todas las rutas a `index.html` para que recargar una página interna no dé 404 |
| `sigev-api` | `backend` | La API (Express como función serverless) | [`backend/vercel.json`](backend/vercel.json) y [`backend/api/index.js`](backend/api/index.js) |

**Variables de entorno del proyecto `sigev-api`** (Settings → Environment Variables; los valores salen de `backend/.env`, nunca se suben al repositorio):

| Variable | Valor |
| --- | --- |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | Datos del *pooler* de Supabase |
| `DB_SSL` | `true` |
| `JWT_SECRET` | La misma clave larga y aleatoria del `.env` |
| `CORS_ORIGIN` | La dirección del frontend, por ejemplo `https://sigev-nine.vercel.app` |
| `MAX_OWNED_CAPACITY_THRESHOLD` | Opcional (por defecto `200`) |

**Variable del proyecto `sigev`:** `VITE_API_URL` = la dirección del proyecto de la API terminada en `/api`, por ejemplo `https://sigev-api.vercel.app/api`. Vite la incorpora al construir, así que después de cambiarla hay que **volver a desplegar** (Redeploy).

**Comprobación rápida:** abrir `https://<proyecto-api>/api/health` debe responder `{"status":"ok",...}`; después, iniciar sesión desde el frontend.

> Todas las rutas de la API, excepto el inicio de sesión y `/api/health`, exigen el token de sesión. Si el token vence o es rechazado, la aplicación cierra la sesión y lleva al login.

---

## Pruebas y entorno de QA

El proyecto trae pruebas automáticas en [`qa/`](qa) (225 pruebas de los checklists y 236 casos límite de la API) y una guía para montar un **entorno de QA compartido**, con su propia base de datos, que se actualiza solo desde la rama `develop`:

- [`qa/README.md`](qa/README.md): cómo ejecutar las pruebas.
- [`docs/entorno-de-qa.md`](docs/entorno-de-qa.md): cómo montar y usar el entorno de QA.

Las pruebas se niegan a ejecutarse contra producción.

---

## Base de datos

La estructura completa está en [`backend/src/db/schema.sql`](backend/src/db/schema.sql) y los productos iniciales del catálogo en [`backend/src/db/seeds.sql`](backend/src/db/seeds.sql).

| Tabla | Para qué sirve |
| --- | --- |
| `eventos` | Datos generales de cada evento y su estado (planificación, confirmado, realizado, cancelado). |
| `catalogo_productos` | Productos del catálogo (alimentos y bebidas con porción y precio) y también los elementos del inventario (los que tienen `categoria_inventario`). El nombre es único dentro del catálogo y, por separado, dentro del inventario. |
| `evento_productos` | Alimentos y bebidas de cada evento con la cantidad neta, la cantidad con margen y el costo estimado. |
| `requerimientos_adicionales` | Mobiliario y servicios adicionales de cada evento (sin cálculo automático). El mobiliario guarda en `producto_id` el elemento del inventario con el que se relaciona (HU-12). |
| `usuarios` | Cuentas que pueden iniciar sesión (contraseña guardada como hash bcrypt). |
| `movimientos_inventario` | Historial de cada cambio de cantidad del inventario: registro inicial, adquisición, ajuste o retiro (por daño, pérdida o devolución; internamente el tipo se llama `baja`). |

> **Importante:** modificar `schema.sql` **no actualiza Supabase por sí solo**. Quien cambie una tabla debe ejecutar ese cambio en Supabase (SQL Editor) dentro del mismo PR y avisarlo en la descripción.

---

## Reglas de negocio

- Un evento debe tener **entre 40 y 600 asistentes** (RN-01 / HU-07).
- La **duración** de un evento va de **3 a 8 horas** y la **fecha** debe ser **hoy o posterior** (nunca el pasado) y no pasar de 5 años adelante; no puede haber más de **3 eventos activos el mismo día** (RN-13, RN-14).
- Cada **servicio adicional** (DJ, música en vivo, sonido, iluminación, entretenimiento) admite de **1 a 5 unidades** y sus **horas no pueden superar la duración del evento**: no hay «DJ ilimitados» ni 300 horas de DJ en un evento de 3. Si se acorta la duración del evento después de agregar servicios, el sistema avisa y no deja continuar hasta corregirlo (RN-18). Las unidades se cuentan **por tipo de servicio en todo el evento, sumando todas sus líneas**: caben hasta 5 DJs, no seis líneas de DJ (COR-06, DEF-04). La pantalla muestra cuántas quedan.
- Con **más de 300 asistentes** el evento es de modalidad **buffet** (RN-02).
- Los **meseros** requeridos son **1 por cada 20 asistentes**, siempre **redondeados hacia arriba** para que nunca falte personal (RN-04, RN-12). Se calculan al consultar el evento, no se guardan, así que siempre coinciden con los asistentes. Es la base del módulo de personal de servicio (HU-21).
- Los **cocineros** requeridos son **(asistentes ÷ 25, redondeado hacia arriba) × 2**, igual para todos los eventos, sin depender del tipo de evento ni de la comida (RN-05, RN-12): 40 → 4, 100 → 8, 200 → 16, 320 → 26, 600 → 48; el techo va antes de multiplicar por 2 (50 → 4, 51 → 6). También se calculan al consultar el evento y no se guardan; el cliente no puede fijarlos.
- Con **más de 200 asistentes** (valor por defecto del umbral) se avisa que probablemente haya que **alquilar mobiliario** (RN-03 / P-05).
- **Solo se alquila mobiliario y vajilla** (RN-17): las bebidas (generales y licores) siempre son propias y no ofrecen la opción «Alquilado». Lo que se alquila en un evento es, como máximo, lo requerido menos lo propio disponible, y si no falta nada no se alquila nada. La cantidad que se pide de mobiliario es un entero de 1 a 2.000 (RF-14).
- El mobiliario de un evento se compara con el stock actual del inventario: lo que alcanza es **propio** y el resto se **alquila**. Lo que no está en el inventario, o está marcado como **alquilado**, se alquila completo (HU-12).
- El umbral de 200 asistentes no está escrito en el código: se define con la variable `MAX_OWNED_CAPACITY_THRESHOLD` del backend (P-05). Si el cliente compra más inventario y el límite sube, solo se cambia el `.env` y se reinicia el servidor.
- Las **bebidas generales** (cerveza, vino, champaña, gaseosa) y las del **bar de coctelería** (licores fuertes) se manejan por separado y un producto pertenece a un solo grupo (RN-08 / HU-13).
- **Límites de las medidas**, avisados en pantalla apenas se escriben y exigidos también por el servidor: un alimento va de 1 a **1.000 g** por persona; una botella, hasta **5.000 ml** (y la porción no puede ser mayor que la botella); un licor de una receta de cóctel, hasta **250 ml** con 2 decimales; los asistentes de la calculadora de licor, de 40 a 600; los cócteles por persona, un entero de 1 a 10 (RN-15); y un precio no pasa de $100.000.000. Los campos numéricos se pueden borrar y reescribir sin que se quede un «0» pegado.
- Todas las cantidades de alimentos y bebidas llevan un **margen de seguridad del 10%** (RN-09).
- Cómo se calcula cada producto:
  - **Por porción** (alimentos): asistentes × gramos por persona; si supera 1000 g se expresa en kg. El precio es **por kg**: lo que queda en gramos se pasa a kilos antes de calcular el costo (HU-20).
  - **Por unidad** (bebidas individuales): asistentes × unidades por persona, redondeado hacia arriba.
    Las unidades por persona son un **número entero de 1 a 10** (no se sirven 1,4 gaseosas por persona); se valida al registrar las bebidas del evento y al guardar el producto en el catálogo (RF-22 / RN-15).
  - **Por botella** (bebidas compartidas): porciones por botella = volumen ÷ tamaño de la porción; botellas = asistentes ÷ porciones por botella, redondeado hacia arriba.
- El costo estimado incluye alimentos, bebidas y servicios adicionales (HU-48); el mobiliario se cotiza aparte.
- Todo elemento del inventario tiene **una de cuatro categorías**: Mobiliario, Bebidas Generales, Licores para Cócteles o Vajilla. Cualquier otro valor (por ejemplo «Decoración») se rechaza, tanto en la API como en la base de datos (RF-10 / HU-09).
- Cada elemento del inventario tiene un **máximo de unidades según su categoría**: mobiliario 2.000, vajilla 6.000, bebidas generales y licores 4.000. Se aplica al registrar, al actualizar la cantidad y al adquirir; una adquisición que se pasa se rechaza y dice cuántas unidades se pueden adquirir como mucho (RF-11, RF-13 / RN-16).
- Un elemento nuevo se registra con **al menos 1 unidad** (no se puede registrar con 0) en todas las categorías; después, «Actualizar» sí puede dejarlo en 0 (COR-04).
- En el inventario, la suma de los movimientos de cada elemento siempre es igual a su cantidad disponible.

---

## Flujo de trabajo del equipo

- **Una historia de usuario por rama**, creada desde `develop`: `feature/hu-XX-descripcion-corta`.
- **Commits** en español, en infinitivo y en minúscula, por ejemplo `agregar registro de bebidas`.
- Todo llega a `develop` mediante **Pull Request** con una descripción de qué cambió y cómo probarlo.
- Si el PR cambia la base de datos, se aplica en Supabase en el mismo PR y se indica en la descripción.
- Antes de abrir el PR: `npm run build` y `npm run lint` en el frontend deben pasar sin errores.

---

## Pendientes y próximos pasos

- **Registrar qué usuario hace cada movimiento del inventario:** la API ya exige sesión y el token trae el usuario; falta guardarlo en el historial.
- **Diseño responsive:** la interfaz está pensada para escritorio; la adaptación a celular y tablet (menú de cajón y tablas en tarjetas) está lista en el PR #32, pendiente de mezclar.
- **Validar con los datos de un evento real ya ejecutado:** la validación del MVP se hizo con usuarios externos y con un evento de referencia, porque no se consiguieron esos datos.
- **Conectar Vercel directamente a este repositorio:** hoy se publica desde una copia y la sincronización es manual (ver la guía del proceso de despliegue).
