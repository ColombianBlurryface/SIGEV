/**
 * Mapa de rutas (páginas) de la aplicación.
 * - /login solo se ve sin sesión.
 * - /eventos, /calendario, /eventos/nuevo, /inventario, /catalogo y /personal requieren sesión y se muestran dentro del layout
 *   con menú lateral.
 */
import { createBrowserRouter, Navigate } from 'react-router-dom'
import { AppLayout } from '@/layouts/AppLayout'
import { LoginPage } from '@/pages/auth/LoginPage'
import { CalendarioPage } from '@/pages/calendario/CalendarioPage'
import { CatalogoPage } from '@/pages/catalogo/CatalogoPage'
import { EventosPage } from '@/pages/eventos/EventosPage'
import { NuevoEventoPage } from '@/pages/eventos/NuevoEventoPage'
import { EditarEventoPage } from '@/pages/eventos/EditarEventoPage'
import { InventarioPage } from '@/pages/inventario/InventarioPage'
import { PersonalPage } from '@/pages/personal/PersonalPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { ProtectedRoute } from './ProtectedRoute'
import { PublicOnlyRoute } from './PublicOnlyRoute'

export const router = createBrowserRouter([
  { path: '/', element: <Navigate to="/eventos" replace /> },
  {
    element: <PublicOnlyRoute />,
    children: [{ path: '/login', element: <LoginPage /> }],
  },
  {
    element: <ProtectedRoute />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { path: '/eventos', element: <EventosPage /> },
          { path: '/calendario', element: <CalendarioPage /> },
          { path: '/eventos/nuevo', element: <NuevoEventoPage /> },
          { path: '/eventos/:id/editar', element: <EditarEventoPage /> },
          { path: '/inventario', element: <InventarioPage /> },
          { path: '/catalogo', element: <CatalogoPage /> },
          { path: '/personal', element: <PersonalPage /> },
        ],
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
])
