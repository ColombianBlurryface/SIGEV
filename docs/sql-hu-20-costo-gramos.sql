-- =====================================================================================================
-- CORRECCIÓN DE DATOS · COSTO DE LOS ALIMENTOS ENTREGADOS EN GRAMOS (HU-20 y HU-15) PARA QA Y PRODUCCIÓN
--
-- Qué pasaba: si un alimento quedaba en menos de 1 kg antes del margen, el costo guardado era «gramos × precio por
-- kilo», 1.000 veces más alto de lo real. El código ya lo calcula bien; este SQL arregla lo que quedó GUARDADO.
--
-- Cuándo: se pega COMPLETO en el SQL Editor de Supabase, DESPUÉS de desplegar el código corregido (si se corre antes,
-- lo que se guarde con el código viejo vuelve a quedar mal). Confirma antes el «Reference ID» del proyecto: QA empieza
-- por uvvluaho…, producción por geezvrmb….
--
-- Qué cambia: solo evento_productos.costo_estimado, de los alimentos entregados en gramos cuyo costo está inflado.
-- Devuelve una fila por cada costo corregido, con el valor de antes y el de después (ninguna fila = no había nada mal).
-- Es seguro repetirlo: un costo mal guardado vale 500 pesos o más POR GRAMO (el precio de un kilo); uno bien guardado
-- vale la milésima parte, así que lo ya corregido (o guardado con el código nuevo) no se vuelve a tocar. La regla sirve
-- para precios de $500 a $499.999 por kilo; si algún alimento se sale de ese rango, hay que revisarlo a mano.
-- =====================================================================================================
WITH inflados AS (
    SELECT ep.id, ep.costo_estimado AS costo_antes
    FROM evento_productos ep
    JOIN catalogo_productos cp ON cp.id = ep.producto_id
    WHERE cp.tipo_calculo = 'porcion_persona'
      AND ep.unidad_entrega = 'g'
      AND ep.cantidad_con_margen > 0
      AND ep.costo_estimado / ep.cantidad_con_margen >= 500
),
corregidos AS (
    UPDATE evento_productos ep
    SET costo_estimado = ROUND(i.costo_antes / 1000, 2)
    FROM inflados i
    WHERE ep.id = i.id
    RETURNING ep.evento_id, ep.producto_id, ep.cantidad_con_margen, i.costo_antes, ep.costo_estimado AS costo_despues
)
SELECT e.id AS evento_id, e.nombre_evento, cp.nombre AS alimento, c.cantidad_con_margen AS gramos,
       c.costo_antes, c.costo_despues
FROM corregidos c
JOIN eventos e ON e.id = c.evento_id
JOIN catalogo_productos cp ON cp.id = c.producto_id
ORDER BY e.id, cp.nombre;
