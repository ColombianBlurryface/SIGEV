**PROJECT CHARTER**

**INTRODUCCIÓN A LA GESTIÓN DE PROYECTOS DE SOFTWARE**

***Oscar Eduardo Jimenez Morales \- 2264419***

***Javier Rubiales Ramos \- 24259462***

***Jhoon Suarez \- 202357574***

**DOCENTE**  
**YUSTI TIJO GERMAN ALBERTO**

**Universidad del Valle**

**Tecnología en Desarrollo de Software**

**Tuluá, Valle del Cauca  
 08 de septiembre de 2026**

**Versión 3.0 (cierre): 7 de diciembre de 2026**

# **SIGEV – Acta de Constitución del Proyecto (Project Charter)**

## **Qué es**

Documento que autoriza formalmente el proyecto SIGEV y le da norte antes de pasar a la planeación de detalle.

## **Problema formulado**

Actualmente, la planificación logística de los eventos se realiza en gran medida de forma manual y a memoria, sin ningún registro ni herramienta de apoyo. La encargada de logística calcula recursos, verifica disponibilidad, realiza compras y contrata personal con poca anticipación y basándose únicamente en su experiencia, sin parámetros estandarizados. Esto genera olvidos, sobrecostos, descuadres de dinero (por compras de última hora pagadas en efectivo el mismo día del evento) y dificultades para coordinar adecuadamente el evento. En la práctica, el 100% de los eventos gestionados presenta al menos un problema de faltantes (insumos, material o personal), y la asignación de meseros llega a desviarse gravemente del estándar informal de referencia (1 mesero cada 20 personas), llegando en casos reales a que un solo mesero atienda a más de 70 personas. Adicionalmente, en eventos de almuerzo, los meseros terminan apoyando labores de emplatado, síntoma de que el personal de cocina asignado no siempre es suficiente.

## **Propósito y justificación**

Desarrollar una aplicación web que permita a la encargada de logística organizar y planificar anticipadamente los recursos necesarios para cada evento, tomando como base sus características y requerimientos, con el fin de generar un balance de insumos, personal y elementos logísticos que facilite la preparación y seguimiento del evento, y que evite la necesidad de compras o contrataciones de última hora. El proyecto se justifica en una necesidad real, observada directamente por el equipo en su experiencia trabajando en eventos.

## **Objetivos medibles**

### **Objetivo general**

Desarrollar una aplicación web de gestión y planificación logística de eventos que permita a la encargada de logística registrar los requerimientos de cada evento y generar de forma anticipada un balance de recursos, personal e insumos, reemplazando un proceso hoy basado 100% en memoria y experiencia, que actualmente presenta faltantes en la totalidad de los eventos gestionados.

### **Objetivos específicos**

1. Implementar un módulo de registro de eventos y requerimientos (fecha, tipo de evento, número de asistentes, duración, alimentación, bebidas del evento, mobiliario, otros servicios), reemplazando el registro mental actual por un registro formal en el sistema.

2. Diseñar un módulo de inventario organizado por categorías independientes: mobiliario y bar/bebidas (no incluye decoración, ya que esta se adquiere evento por evento). Cada categoría debe permitir registrar y actualizar cantidades disponibles, dar de baja elementos dañados y sumar nuevas adquisiciones, distinguiendo elementos propios (cubren hasta 200 personas) de los que requieren alquiler adicional.

3. Diferenciar dentro del inventario y del registro de requerimientos el bar de coctelería (licores fuertes para preparación de cócteles, a cargo del coctelero) de las bebidas generales del evento (cerveza, vino, champán).

4. Implementar el cálculo automático de personal requerido:

5. Meseros: proporción de referencia de 1 mesero por cada 20 asistentes.

6. Cocina: proporción de referencia según tipo de servicio \- cena 2 cocineros por cada 25-30 asistentes (mínimo 2), almuerzo 3 cocineros por cada 35-40 asistentes (mínimo 3), modalidad bufet (+300 personas) 5 cocineros por cada 50 asistentes (mínimo 5). El sistema debe evidenciar cuando la asignación real se aleje del estándar, atacando el problema de sobrecarga de personal detectado.

7. Generar un balance logístico automático (personal, insumos, mobiliario) con estado por elemento (disponible, por comprar, por conseguir, pendiente) y fecha límite, visible con antelación al evento. La encargada debe poder actualizar manualmente el estado de cada ítem a "comprado/disponible" una vez lo adquiera (sin registro de facturas ni gastos, fuera de alcance).

8. Incluir una vista de calendario que muestre los eventos programados por fecha, con su información asociada (tipo de evento, asistentes, estado del balance logístico), como parte del módulo de seguimiento de pendientes.

9. Implementar una base de datos simple de meseros (nombre y contacto), con opción de añadir y eliminar registros, y permitir asignarlos a un evento específico con un estado (confirmado, por confirmar, no puede). Para cada evento se debe poder ver la lista de meseros programados (checklist), sin mantener historial entre eventos.

10. Registrar como servicios opcionales, sin cálculo automático, aquellos que se definen directamente con el cliente (DJ, música, entretenimiento).

11. Entregar un prototipo funcional (MVP) validado con al menos un caso real, dentro del plazo de 16 semanas y con un equipo de 3 personas.

## **Alcance de alto nivel, supuestos y restricciones**

### **Alcance de alto nivel**

El sistema cubre el proceso desde que el evento ya fue acordado con el cliente hasta la generación del balance logístico y el seguimiento de pendientes (compras y contrataciones). Incluye: registro de eventos y requerimientos, digitación manual de insumos y recursos (cantidades y precios), inventario por categorías (mobiliario, bar/bebidas), cálculo automático del balance de personal e insumos (meseros y cocina), base de datos de meseros con asignación por evento, tablero de control logístico con estado y fecha límite por elemento, y calendario de eventos.

Reglas de negocio del dominio:

* Eventos gestionados desde 40 hasta un máximo de 600 asistentes.

* Eventos de más de 300 asistentes se gestionan bajo modalidad bufet (afecta el cálculo de personal e insumos).

* El inventario propio (mesas, sillas, vajilla, manteles) cubre hasta aproximadamente 200 personas; por encima de esa cifra se requiere alquiler adicional.

* Cálculo de personal de servicio mediante proporciones de referencia: meseros 1 por cada 20 asistentes; cocina \- cena 2 por cada 25-30 asistentes (mínimo 2), almuerzo 3 por cada 35-40 asistentes (mínimo 3), bufet (+300 personas) 5 por cada 50 asistentes (mínimo 5). La herramienta alerta cuando la asignación efectiva difiere del estándar previsto, con el objetivo de mitigar la sobrecarga de trabajo.

* El bar de coctelería maneja licores fuertes para preparación de cócteles; las bebidas del evento (cerveza, vino, champán) se gestionan aparte, dentro de alimentación/bebidas.

No incluye (fuera de alcance): pagos en línea, facturación y registro de gastos/compras detallado, GPS, marketplace de proveedores, gestión/base de datos de proveedores, negociación con clientes, gestión completa de contratos, integraciones externas complejas, control de asistencia el día del evento, historial de meseros entre eventos, y el montaje/desmontaje de escenarios y estructuras \- se considera una labor externa asociada a decoración (al igual que esta, variable y contratada evento por evento), coordinada directamente por el equipo de la jefa sin pasar por el sistema.

### **Supuestos**

La ubicación, decoración y organización general del evento son variables y dependen del gusto del cliente; el sistema no busca estandarizarlas ni gestionarlas. Se asume que la información de requerimientos del evento ya fue acordada comercialmente antes de entrar al sistema. Los servicios de DJ, música y entretenimiento se definen directamente con el cliente y se registran como opcionales, sin cálculo automático.

### **Restricciones**

Equipo de desarrollo conformado por 3 personas. Plazo de desarrollo de 16 semanas, con hitos de entrega definidos por el profesor en octubre, noviembre y diciembre. Límite operativo de 600 asistentes por evento. Sin presupuesto para integraciones externas complejas.

## **Interesados y niveles de autoridad**

* Cliente/usuario final del sistema: la encargada de logística.

* Autoridad de decisión y aprobación del alcance del proyecto: el equipo de desarrollo (3 integrantes).

* Evaluador del proyecto: el profesor de la materia.

## **Cambios aprobados durante el proyecto y cierre**

Esta sección se agrega en la versión 3.0, al cierre del proyecto (7 de diciembre de 2026). El acta de arriba se conserva tal como se aprobó al comienzo; aquí se registra qué cambió durante el proyecto, quién lo decidió y en qué documento quedó. El equipo, como autoridad de decisión sobre el alcance, aprobó cada cambio, y el detalle está en los Requerimientos, las Historias de Usuario, el Product Backlog y el Plan de Entregas y Sprints, versión 3.0\.

| Punto del acta | Lo que decía | Lo que quedó al final | Decisión y documento |
| :---- | :---- | :---- | :---- |
| Objetivo 2 · Inventario | Dos categorías (mobiliario y bar/bebidas) y dar de baja los elementos dañados. | Cuatro categorías: mobiliario, bebidas generales, licores para cócteles y vajilla. Lo que sale del inventario se registra como retiro. | QA del Sprint 2 (9 oct) · Requerimientos, RF-10 y RF-12 |
| Objetivo 4 y reglas · Cocina | Cocineros según el tipo de servicio (cena, almuerzo y bufet); el bufet cambia el cálculo. | Una sola regla para todos los eventos: (asistentes ÷ 25, redondeado hacia arriba) × 2. Los eventos de más de 300 asistentes se indican como bufet, sin cambiar los cálculos. | Decisión del 20 oct · Requerimientos, RN-02 y RN-05 |
| Objetivo 5 · Balance | Estado «comprado/disponible». | No existe el estado «comprado»: lo adquirido pasa a «disponible». | Requerimientos, RF-41 |
| Objetivo 7 · Personal | Base de datos de meseros. | Meseros y cocineros, registrados en una sola pantalla de personal y asignados a cada evento de la misma forma. | Alcance omitido del 27 nov · Requerimientos, RF-62 a RF-64 y PER-1 |
| Objetivo 9 · Validación del MVP | Validado con al menos un caso real. | Validado con cinco usuarios externos, una de ellas con experiencia organizando eventos, y con un evento de referencia. No hubo datos de un evento real ya ejecutado: se declara como limitación. | Decisiones VAL y QA6-6 · Plan, 3.12 y 3.15 |
| Alcance de alto nivel | No los menciona. | Recetas de cóctel y de platos con sus ingredientes, costo estimado del evento, editar el evento y cambiar su estado, hora de inicio de 8:00 a. m. a 9:00 p. m., detalle del evento en una ventana y las mejoras pedidas en la validación con usuarios. | Entrega 1 (14 oct), QA de los sprints 4 y 5 y validación · Requerimientos, RF-52 a RF-61 y RF-65 a RF-67 |

Lo que no cambió: el problema, el propósito, el objetivo general, el rango de 40 a 600 asistentes, el inventario propio para unas 200 personas, la regla de 1 mesero por cada 20 asistentes, la separación entre el bar de coctelería y las bebidas generales, el calendario, los servicios opcionales sin cálculo automático, lo que queda fuera de alcance y las restricciones.

Cierre: el proyecto terminó el 7 de diciembre de 2026 con las 54 historias del Product Backlog aprobadas por el Product Owner, dentro del plazo de 16 semanas y con el equipo de 3 personas. La documentación final se envía al profesor el 10 de diciembre de 2026 y la presentación final es el 15 de diciembre de 2026\.
