![][image1]

**MANUAL DE USUARIO**

**INTRODUCCIÓN A LA GESTIÓN DE PROYECTOS DE SOFTWARE**

Sistema SIGEV — Versión 1.0

***Oscar Eduardo Jimenez Morales \- 2264419***

***Javier Rubiales Ramos \- 24259462***

***Jhoon Suarez \- 202357574***

**DOCENTE**

**YUSTI TIJO GERMAN ALBERTO**

**Universidad del Valle**

**Tecnología en Desarrollo de Software**

**Tuluá, Valle del Cauca**

**7 de diciembre de 2026**

# **Control de versiones**

| Versión | Fecha | Cambios |
| :---- | :---- | :---- |
| 1.0 | 7 dic 2026 | Versión inicial del manual, sobre el sistema publicado en producción al cierre del proyecto (documentos v3.0). |

**Índice**

[**Control de versiones	2**](#heading=)

[**1\. Introducción	3**](#heading=)

[1.1. Cómo entrar	3](#heading=)

[1.2. El menú	3](#heading=)

[**2\. Antes de registrar eventos	3**](#heading=)

[**3\. Catálogo	4**](#heading=)

[3.1. Productos e insumos	4](#heading=)

[3.2. Recetas de cóctel	5](#heading=)

[3.3. Recetas de platos	5](#heading=)

[**4\. Inventario	6**](#heading=)

[4.1. Registrar un elemento	7](#heading=)

[4.2. Adquisición y retiro	7](#heading=)

[4.3. Consultar	7](#heading=)

[**5\. Personal	8**](#heading=)

[**6\. Registrar un evento	9**](#heading=)

[6.1. Paso 1: datos del evento	9](#heading=)

[6.2. Paso 2: requerimientos	10](#heading=)

[6.3. Paso 3: resumen y guardar	13](#heading=)

[**7\. Consultar y seguir los eventos	13**](#heading=)

[7.1. Lista de eventos	13](#heading=)

[7.2. Detalle del evento	14](#heading=)

[7.3. Editar el evento	17](#heading=)

[7.4. Cambiar el estado	17](#heading=)

[**8\. Asignar meseros y cocineros	17**](#heading=)

[**9\. Balance logístico	18**](#heading=)

[**10\. Calendario	19**](#heading=)

[**11\. Reglas que aplica el sistema	21**](#heading=)

[**12\. Preguntas frecuentes	22**](#heading=)

# **1\. Introducción**

SIGEV es una aplicación web para planear la logística de un evento antes de que ocurra. A partir de los asistentes y de lo que se va a servir, calcula cuánto comprar de comida, bebida e ingredientes, cuánto personal se necesita, qué mobiliario hay que alquilar y cuánto cuesta el evento; luego arma un balance con lo que ya se tiene y lo que falta conseguir.

Este manual es para la persona encargada de la logística de los eventos. Explica cada pantalla en el orden en que se usa: primero se prepara el catálogo, el inventario y el personal, y después se registra y se sigue cada evento.

## **1.1. Cómo entrar**

SIGEV se abre en el navegador, en la dirección que entrega el administrador. Se ingresa con el usuario y la contraseña que crea el administrador; no hay registro público de cuentas. Para salir se usa «Cerrar sesión», al final del menú.

## **1.2. El menú**

El botón de tres rayas, arriba a la izquierda, abre el menú con las seis secciones del sistema: Eventos, Calendario, Nuevo evento, Inventario, Catálogo y Personal. Al final del menú están el modo oscuro y el botón para cerrar sesión.

![](../docs/imagenes/manual/02_menu.jpg)

*Figura 1. Menú principal.*

# **2\. Antes de registrar eventos**

Los cálculos del evento usan los datos del catálogo, del inventario y del personal. Por eso conviene revisarlos antes de registrar el primer evento:

1. Catálogo: que estén los alimentos, las bebidas y los cócteles que se ofrecen, cada uno con su precio y sus datos de cálculo (sección 3).

2. Inventario: que estén el mobiliario, la vajilla y las bebidas que la organización tiene, con sus cantidades (sección 4).

3. Personal: que estén registrados los meseros y los cocineros disponibles (sección 5).

*Importante: el balance reconoce que algo ya está en el inventario cuando se llama igual en el catálogo y en el inventario. Por ejemplo, si en el catálogo se llama «Champaña» y en el inventario «Champaña Brut 750 ml», el balance la mostrará como «Sin existencias en inventario propio».*

# **3\. Catálogo**

El catálogo tiene tres pestañas: Productos e Insumos, Recetas de Cóctel y Recetas de Platos. Lo que está aquí es lo que aparece para elegir al registrar un evento.

![](../docs/imagenes/manual/16_catalogo.jpg)

*Figura 2. Catálogo: crear un producto y lista de productos.*

## **3.1. Productos e insumos**

1. Escriba el nombre del producto y elija su grupo: Alimentos, Bebidas generales o Bar de coctelería.

2. Complete los datos de cálculo que pide el grupo: para un alimento, los gramos por persona y el precio por kilo; para una bebida individual, las unidades por persona y el precio por unidad; para una bebida que se sirve por botella, el volumen de la botella, el tamaño de la porción y el precio por botella.

3. Pulse «Crear producto». El precio es obligatorio y debe ser mayor que 0\.

4. Para cambiar un producto use «Editar»; para que deje de aparecer en los eventos, «Desactivar».

Antes de crear, el formulario muestra cuánto se calcularía con 100 asistentes, para comprobar que los datos tienen sentido. Los precios de las bebidas con alcohol se ingresan con el 20 % de ganancia ya incluido (precio de mercado × 1,20).

## **3.2. Recetas de cóctel**

Un cóctel se define por los licores que lleva y los mililitros de cada uno por trago (hasta seis licores). Escriba el nombre, una descripción opcional, elija cada licor del catálogo con sus mililitros y pulse «Crear Cóctel». Con la receta, el sistema calcula cuántas botellas de cada licor hay que comprar para el evento y suma en un solo total los licores que se repiten entre cócteles.

![](../docs/imagenes/manual/17_recetas_coctel.jpg)

*Figura 3. Recetas de cóctel.*

## **3.3. Recetas de platos**

Elija un plato de la lista para ver o registrar sus ingredientes: el nombre, la cantidad por porción y la unidad de compra (gramos, kilos, libras o arrobas). Con la receta, el sistema calcula la lista de ingredientes a comprar para cada evento.

![](../docs/imagenes/manual/18_recetas_platos.jpg)

*Figura 4. Recetas de platos.*

# **4\. Inventario**

El inventario guarda lo que tiene la organización (propio) y lo que se alquila, en cuatro categorías: Mobiliario, Bebidas generales, Licores para cócteles y Vajilla. Arriba se ven el total de elementos y de unidades.

![](../docs/imagenes/manual/14_inventario.jpg)

*Figura 5. Inventario: registrar un elemento.*

## **4.1. Registrar un elemento**

1. En la pestaña «Nuevo elemento», escriba el nombre del elemento y elija su categoría.

2. Indique si es propio o alquilado, y la cantidad disponible.

3. Pulse «Registrar elemento».

## **4.2. Adquisición y retiro**

Para sumar unidades de un elemento que ya existe use «Adquisición»; para descontar las que se dañaron, se perdieron o se devolvieron, use «Retiro» y escriba solo la cantidad: el sistema hace la cuenta. Las dos acciones están en las pestañas de arriba y en cada fila de la lista. No se puede retirar más de lo disponible.

## **4.3. Consultar**

La lista se puede buscar por nombre y filtrar por categoría y por propiedad (propios o alquilados). El lápiz de cada fila permite editar el elemento. Al final de la página, «Movimientos del inventario» muestra cada registro, adquisición y retiro con la cantidad en que quedó.

![](../docs/imagenes/manual/15_inventario_lista.jpg)

*Figura 6. Lista del inventario con filtros.*

*Cantidades máximas por elemento: mobiliario 2.000, vajilla 6.000, bebidas generales y licores 4.000. El inventario propio alcanza para unas 200 personas; por encima, el evento indica qué hay que alquilar.*

# **5\. Personal**

Aquí se registran los meseros y los cocineros que se pueden asignar a los eventos.

1. Elija el rol: Mesero o Cocinero.

2. Escriba el nombre completo y un dato de contacto (teléfono de al menos 7 dígitos o correo, máximo 15 caracteres).

3. Pulse «Registrar personal».

Debajo del buscador, los botones Todos, Mesero y Cocinero filtran la lista. El icono de la papelera elimina a la persona. No se guarda historial de los eventos en que trabajó cada persona.

![](../docs/imagenes/manual/19_personal.jpg)

*Figura 7. Personal: registro y lista con filtros por rol.*

# **6\. Registrar un evento**

El registro tiene tres pasos: Datos del evento, Requerimientos y Resumen. Se empieza con «Nuevo evento», en el menú o en la lista de eventos. Si sale del registro antes de guardar, el sistema pregunta si quiere salir, porque lo escrito se pierde.

## **6.1. Paso 1: datos del evento**

1. Escriba el nombre y elija el tipo de evento (boda, corporativo, quinceañero, gala, cumpleaños u otro).

2. Elija la fecha: hoy o un día posterior. En una misma fecha caben como máximo 3 eventos.

3. Elija la hora de inicio con la rueda (hora, minutos y a. m. o p. m.) y pulse «Listo». Se acepta de 8:00 a. m. a 9:00 p. m.; el evento puede terminar más tarde.

4. Escriba la duración, de 3 a 8 horas, y el número de asistentes, de 40 a 600\.

5. Revise la vista previa: muestra el horario, si el evento es servido a la mesa o buffet (más de 300 asistentes) y cuántos meseros y cocineros necesita.

6. Pulse «Siguiente: Requerimientos».

![](../docs/imagenes/manual/10_nuevo_paso1.jpg)

*Figura 8. Paso 1: datos del evento y rueda de la hora.*

## **6.2. Paso 2: requerimientos**

Los requerimientos se agregan en cuatro pestañas. La pestaña activa y las que ya tienen datos se distinguen por su color, y cada una indica cuántos elementos tiene. Lo agregado aparece en una tabla con un lápiz para editarlo y una papelera para quitarlo. Al final, un resumen muestra el costo de cada grupo y el total estimado.

**Alimentos.** Elija el plato; la porción por persona se toma del catálogo y se puede cambiar. La tabla muestra la cantidad neta, la cantidad con el 10 % de margen y el costo.

![](../docs/imagenes/manual/11_paso2_alimentos.jpg)

*Figura 9. Paso 2: alimentos agregados con su cantidad y costo.*

**Bebidas.** En «Bebidas generales» se agregan las bebidas individuales (unidades por persona, número entero de 1 a 10) o compartidas por botella. En «Bar de coctelería» se agregan los cócteles, con cuántos por persona, o licores por botella.

![](../docs/imagenes/manual/12_paso2_bebidas.jpg)

*Figura 10. Paso 2: bebidas generales y bar de coctelería.*

**Mobiliario.** Elija el elemento del inventario y la cantidad; el botón «Igualar a asistentes» llena la cantidad con el número de asistentes. El sistema compara con lo que hay y dice cuánto es propio y cuánto hay que alquilar. Solo se alquila mobiliario y vajilla, y solo lo que falta.

**Servicios adicionales.** Para el DJ, la música en vivo, el sonido, la iluminación u otros: elija el tipo, escriba una descripción, la modalidad de cobro (por servicio o por hora), el valor (mayor que 0) y las unidades (de 1 a 5). Si es por hora, las horas no pueden superar la duración del evento. En un servicio por hora, el valor por hora es del servicio completo.

![](../docs/imagenes/manual/13_paso2_servicios.jpg)

*Figura 11. Paso 2: servicios adicionales.*

## **6.3. Paso 3: resumen y guardar**

El resumen muestra todos los datos, las cantidades calculadas, los ingredientes y las botellas de licor a comprar, y el costo estimado total. Si algo está mal, use «Editar» en cada bloque. Para terminar, pulse «Guardar evento»: el evento queda en estado Planificación.

# **7\. Consultar y seguir los eventos**

## **7.1. Lista de eventos**

La lista muestra los eventos ordenados por fecha, con su tipo, duración, asistentes y estado, y arriba el próximo evento y cuántos hay en planificación y confirmados. Se puede buscar por nombre o tipo y filtrar por estado.

![](../docs/imagenes/manual/01_eventos.jpg)

*Figura 12. Lista de eventos.*

## **7.2. Detalle del evento**

Al abrir un evento se ve su detalle en una ventana, con las pestañas Datos, Alimentos y bebidas, Mobiliario, Servicios, Personal y Costo. Arriba están los botones «Balance logístico» y «Editar evento». La ventana se cierra con la X o con la tecla Esc.

![](../docs/imagenes/manual/05_detalle_datos.jpg)

*Figura 13. Detalle del evento: pestaña Datos.*

![](../docs/imagenes/manual/06_det_alimentos.jpg)

*Figura 14. Detalle del evento: alimentos, bebidas e ingredientes a comprar.*

![](../docs/imagenes/manual/08_det_costo.jpg)

*Figura 15. Detalle del evento: costo total estimado.*

## **7.3. Editar el evento**

«Editar evento» abre los mismos tres pasos del registro con los datos guardados. Se aplican las mismas reglas que al crearlo y, si cambian los asistentes, se recalculan las cantidades.

## **7.4. Cambiar el estado**

En la pestaña Datos, el campo «Estado del evento» tiene cuatro opciones: Planificación, Confirmado, Realizado y Cancelado. Un evento cancelado solo puede volver a Planificación, y un evento realizado ya no cambia de estado.

# **8\. Asignar meseros y cocineros**

En la pestaña Personal del evento se ven los meseros y los cocineros que necesita, cuántos tiene asignados y una alerta si faltan.

1. Pulse «Asignar meseros» o «Asignar cocineros».

2. Marque a las personas en la lista (se puede buscar por nombre) y pulse «Guardar asignación». No se pueden asignar personas con cruce de horario en otro evento.

3. Cambie el estado de cada persona asignada: Confirmado, Por confirmar o No puede. Una persona marcada «No puede» queda no disponible para todos los eventos de ese día.

![](../docs/imagenes/manual/07_det_personal.jpg)

*Figura 16. Detalle del evento: personal requerido, asignado y alertas.*

# **9\. Balance logístico**

El balance reúne todo lo que necesita el evento (personal, alimentos, ingredientes, bebidas y mobiliario) y muestra qué ya está listo y qué falta. Se abre con «Balance logístico» en el detalle del evento o con «Ver balance» en el calendario.

Arriba están los contadores (total, listos, por comprar, por conseguir y pendientes) y el porcentaje de completitud. Cada recurso muestra lo requerido, lo disponible, lo que falta y su estado.

1. Filtre con «Solo faltantes» o por tipo de recurso.

2. Ponga una fecha límite a cada recurso pendiente.

3. Cuando consiga algo, cambie su estado a «Listo». No existe un estado «comprado»: lo adquirido queda como listo o disponible.

4. El botón «Sincronizar» actualiza el balance con los datos más recientes del evento y del inventario.

![](../docs/imagenes/manual/09_balance.jpg)

*Figura 17. Balance logístico del evento.*

En el detalle del evento, «Ver faltantes anticipados» muestra solo lo que no está listo, con su estado y su fecha límite.

# **10\. Calendario**

El calendario muestra los eventos según su fecha, con vistas de mes, semana, día y agenda, filtros por estado y la opción de mostrar los cancelados. Arriba resume los eventos y los asistentes del mes.

![](../docs/imagenes/manual/03_calendario.jpg)

*Figura 18. Calendario: vista de mes.*

Al pulsar un evento se abre un resumen con la fecha, el horario, el tipo, los asistentes y el estado del balance, y los botones «Ver detalle» y «Ver balance».

![](../docs/imagenes/manual/04_calendario_evento.jpg)

*Figura 19. Calendario: resumen de un evento.*

# **11\. Reglas que aplica el sistema**

| Tema | Regla | Ejemplo |
| :---- | :---- | :---- |
| **Asistentes** | De 40 a 600 por evento. Más de 300 se atiende tipo buffet (solo se indica). | 301 asistentes → buffet |
| **Fecha, hora y duración** | Fecha de hoy en adelante; inicio de 8:00 a. m. a 9:00 p. m.; duración de 3 a 8 horas; máximo 3 eventos por fecha. | Inicio 9:00 p. m. y 5 h → termina a la 1:00 a. m. |
| **Meseros** | 1 por cada 20 asistentes, redondeado hacia arriba. | 350 → 18 |
| **Cocineros** | (asistentes ÷ 25, redondeado hacia arriba) × 2\. | 60 → 6 |
| **Margen** | 10 % sobre alimentos y bebidas; lo que se compra entero se redondea hacia arriba. | 60 × 3 cervezas × 1,10 = 198 |
| **Bebidas** | Unidades o cócteles por persona: número entero de 1 a 10\. | 1,4 no se acepta |
| **Licores** | Asistentes × cócteles por persona × ml del cóctel × 1,10 ÷ volumen de la botella. | 198 × 50 ml = 9.900 ml → 14 botellas |
| **Ingredientes** | Asistentes × cantidad por porción × 1,10, en la unidad de compra (libra 500 g, kilo 1.000 g, arroba 12,5 kg). | 660 g de cilantro → 2 libras |
| **Inventario** | Máximo 2.000 (mobiliario), 6.000 (vajilla) y 4.000 (bebidas y licores) por elemento. Solo se alquila mobiliario y vajilla, y solo lo que falta. | Silla: 120 pedidas, 80 propias → 40 a alquilar |
| **Servicios** | De 1 a 5 unidades, horas hasta la duración del evento y valor mayor que 0\. | DJ 4 h × $100.000 = $400.000 |

# **12\. Preguntas frecuentes**

**El balance dice «Sin existencias» pero el producto está en el inventario.** El balance reconoce el producto cuando tiene el mismo nombre en el catálogo y en el inventario. Revise que se llame igual en los dos.

**No me deja continuar con el evento.** Revise el mensaje junto al campo: la fecha no puede ser anterior a hoy, la hora debe estar entre 8:00 a. m. y 9:00 p. m., la duración entre 3 y 8 horas, los asistentes entre 40 y 600, y no puede haber más de 3 eventos en esa fecha.

**Me equivoqué en un alimento o una bebida que ya agregué.** Use el lápiz de esa fila para editarlo; no hace falta borrarlo y volverlo a agregar.

**Cancelé un evento por error.** Cambie su estado a Planificación. Un evento marcado como Realizado ya no se puede cambiar.

**Por qué el costo de las botellas de licor no suma al total.** El costo del bar se calcula con el precio de cada cóctel registrado en el catálogo. Las botellas se muestran para saber cuánto licor hay que comprar.

**El costo del evento es lo que se le cobra al cliente.** No: es el costo estimado de los insumos y servicios para quien organiza. El cobro al cliente se maneja fuera del sistema.

[image1]: <data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAF4AAACGCAIAAADb3ap7AAAJUUlEQVR4Xu1dPWgcRxQ+t2rUqFAqE9QZ0jiQwo1xIJDCKUJiSBGEqwQVgeBAIMSQQuDC4JgUUWWwQWBwCqcwGBdBBIMLlwZhg0tjCLeWZVk/F1kSvrzZb/fd3Jt5e7t7O+c9Mo8Pe2/n7823b2Zn3s6MOsnxYxFedPBft9NpP1ztg8KUR6X2p0G6sxNlJ1KjIlKjIlKjIlKjIlKjIlKjIlKjIlKjIlKjIlKjIlKjIlKjIlKjIlKjIlKjIlKjIlKjIlKjIlKjIlKjIlKjIlKjIlKjIlKjIlKjIlKjIlKjIhQ1Lz54r3G42gdFQGrcwqYLoaghSeZN5geP1w+fPpkWdK2lKgGpeXn2dLjMQwg9xQlZDUkyZ/J/u7sjA1optskEp+bV0vmg+Tco+/fXbF5yamYDqo43LjVjGdAyESaTUUOQEZuT7cvL7TecvVurgpcBNQfrj2T05gQP5M3DBzKgNeKazICare+/ldGbk93V60mLDWfnt8suLwNqQuuNx9K7c1sGtEC0+Ud+dz4sNb17dyfwAGrI1oUll5Rhao4fo65IpmtUYDi711ZkwDsVjLy8GASEfqTU05tSQg4UqsrLzz9xGfFQQ3j7b0+mblRgOFs//yAD3pFglqdhKCy04Rw9f2ZKaYfhvPjwfZcOlZok/HwHhrO5eE4GTFyKTcZDTWjDIepNQXNhSxkpI3lJXGqS8C8RGM7GmZMyYFJCXapbaxceakKPcUgmU4om3mmBC3+k0M0qWZhBQTIgvBx1/3Hr64WfmmQC7KStXd4NLyVNJimgBpAZNyfU1yThH4CQw6dP3DpqGEFN0B5h8u7R8iaTjKYm5IOl0U3Q/IW8efjArV0BRlOTpNpT7yWLakLgEKBRsgwIIJVMJilJDUCTMVna2ELzqWQihtO7c9utUTEqUJOkdej9+YcsdgwBNUlgD2y/uskkVakBqJidlauy8Iryaum87V4LajikrVuLkahDTYY5s2N///6aVKRQ9m6tmgfom8L07t2VsRsSzcVZjDppJObTUw0WZrYvLxNT1KfSJAWga6owtZouTj7wMcIIZDjcZquiSNfJY3f1uqzZ2FLPZJK2UdO44WwufuGWUhLtoobwevmirN8YUuAVH4n6KQOhQfcopmm10TpqCPRel7WsJcW9/kiMlTgUmnCPyjyro5XU0KTk7GlZ14ri5lkVLaVmTGdIjWmBiwayCIWFGVnjcpJ9tBgbLaamro+xEZNJWk5NjREgPpA2glZTk1T/DN+UySTtp6aS4WAxRlNoOzWE8r7XBk0mmQpqShoOFn41iCmgJkk3OkgmHGnWZJJpoWak4WCRabOYDmoIxZ7Wxk0mmSJqCgzn9fJFN/74mBpqEn2Nam0XZzGCZBoIXsPB5pkQmCZqCNtXLglqxnFxFiNUvoEg3KPYqBcIU0YNYevCElMzpouzGAGzDoXcPRp6U/AUUpOv2XDvN4uppMa0o3yhZDhMJzUTQaRGRaRGRaRGhfzjHxEMz6wkCiRSo0qkRpVIjSoZNWb3VLqi0w7bvnLJvalJovhTQgiW1GvFmUVqc52tH7+TAaOEpvV2nhY1x+XCFpwooGkgBL26vBtG9u+vFRSH9Xs19gWLytakhp5b+S9nrhw8Xi84fePw6RM7c4pZEJnlYP0RjoLZ/OozlxotEyqI79enxjyoWbOGmr0kdkb8c/faigjqpu5+1NbkafnlOFq27WRhBpGxvJqjeSPzT/M9N8+TbsIlytQgQzeToaD5zv7ff4nQatSYn7OdvVurezdvgCC6QKgd0wRZa4c4iFe+UCqqHjKEa2qwIyddoN27cxvbuugaq7MRGQ5QQQ3c5vSTFGMnDqjBEnwKOnr+zKRKdcYOrI2PP0JxVE1+YGNRw+cX4dQBPt3FjUnPoZ8f7fPqm6/peuPUCVZapMqosRTIjnaZNdT0U1qpetgeZFODg5zsKmWMp6WQCVM+3DztKuCaW1N2rsM41HAokWI08FED44Th2KlwjRcBwIUKQ8ji519RkITPeLEjZx+hLM1xhx+AUSZ9z3JuoMaYyfCyOBgs/xymZjiqeXnXoqaf1go/7dc/ciALojerjb5CDQmF2rWCf8+ODCVtzXd+/5WpgWlTTMqH7AIKqNQMj1QGV2iHdjeOjDh9JWpQE2zQ4h1C+ABATYyjsbjUoC1w+7V7dzuy2xCgJ6gROtvU4Jr3YWXnXXipyYhInyo1Jf7JylWiZrBwzHoyWTc830GduYi+jxq8g7vp3kYy6pdffsoRZDeMfBZm6H7WuQ5Tg+1t/P0XNcoOxps17dQcI6Z1wxDWFaBkZJxDoVaTNlnPdwbUDDfUPuI7N+nh299hORSvD28OIyPTYxj0Sp2O6fhJsbwbzpKn8c3S/PTBDPLPQ6lh+kfDtlC/hXenDGhOyBDK7yikmpeJbAaKyvZWSq6tCaT7WuYeaqJAIjWqRGpUaYAa6jjKTDW1aN77uOnet8WOgOtmz2AYlxqMFcWbxStaNLwmxHlCeOMUr240cfKRAd70ze7A8+haScanhscvfOcoPWKmO2o7XUupobEDjQzxUhQVI6umMQWFinMENGowDrSJoLRmrJHvbKEIVOfNxXP0r91kiqkh3WhOT8Mue3xfSTy6jhR7zIaDIrnO4hBAmwuNmn7epsSwG4OUwdmluUeGF2YVUDMYyzlqlJfKaVAq/QsvAf/s8zxgzgT184PvWK0CFWEmvHPOHulmNKXdrThIVKPG6zDwTtyKxa9rgeDp8U97dpd5Hi1/tZnL5i2lgBq7VeJU5I1TJziIB7Jy6qRQk7GZj4yzBqsUXSCVE5hihjtIfsjQyfyczWB+5jwW64e0fGG/lbvw7KTZlqeGdRCpykvlBKSN8HhxwXA+7qxcPRz+4wQimlcwD6ae21TGimaKS/OE7ZSnRuhQY0qo6qoJCuZl8ZjpQ91smmt5IfZu3vA6j72CtInV6QjnZvZSL0cND5QoFTXSGqdVFOnqlde//GTqkFaAKzNQNzdmioZr6owRNJIaxE+sg8Uyp8+8+YxhTncp16DYOb9x5qRxKqWdY40Dsot01YSKhFrd9D3Vtb6WZa7/1LdIcezt2nY0r1A13DimkSI3qyxwZ0emguia/cFv8LkiT1jv6M4iXf/nEqlRJVKjSqRGlUiNKpEaVbKP4REuslFWhItIjYrO5uK5CC/+Azo/Y9oemG9MAAAAAElFTkSuQmCC>
