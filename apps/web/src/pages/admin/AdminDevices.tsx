import { useEffect, useState } from 'react';
import { Outlet } from 'react-router';
import { Smartphone, BellPlus, Globe, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import AdminPageTabs, { type AdminPageTab } from '@/components/admin/AdminPageTabs';
import { useAdminApi } from '@/hooks/useAdminApi';

const DEVICE_TABS: AdminPageTab[] = [
  { to: 'dispositivos', label: 'Registro', icon: Smartphone },
  { to: 'notificaciones', label: 'Notificaciones', icon: BellPlus },
  { to: 'zonas', label: 'Zonas', icon: Globe },
];

export default function AdminDevices() {
  const { getNotificationStats } = useAdminApi();
  const [total, setTotal] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    getNotificationStats()
      .then(stats => { if (active) setTotal(stats.total7d); })
      .catch(() => { if (active) setFailed(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [getNotificationStats, revision]);

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-semibold">Dispositivos</h1>
          <p role="status" className="mt-1 text-sm text-muted-foreground">
            {loading ? 'Consultando notificaciones…' : failed ? 'No se pudo consultar el total de notificaciones.'
              : `${total} ${total === 1 ? 'notificación' : 'notificaciones'} en los últimos 7 días`}
          </p>
        </div>
        <Button variant="outline" size="sm" aria-label="Actualizar estadísticas de notificaciones"
          disabled={loading} onClick={() => {
            setLoading(true);
            setFailed(false);
            setRevision(value => value + 1);
          }}>
          <RefreshCw className={loading ? 'animate-spin' : ''} />
          <span className="hidden sm:inline">Actualizar estadísticas</span>
        </Button>
      </header>
      <AdminPageTabs sections={DEVICE_TABS} ariaLabel="Secciones de dispositivos" />
      <Outlet />
    </div>
  );
}
