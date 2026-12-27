import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, Outlet, useBlocker, useLocation, useNavigate } from 'react-router';
import { Menu, PanelLeftClose, PanelLeftOpen, Search, Bell, LogOut, CircleUserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CommandDialog, CommandEmpty, CommandItem, CommandInput, CommandList } from '@/components/ui/command';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuCheckboxItem } from '@/components/ui/dropdown-menu';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { ConfirmDialog } from '@/components/ui-custom/ConfirmDialog';
import { OnAirStrip } from '@/components/admin/OnAirStrip';
import { AdminSidebar } from '@/components/admin/AdminSidebar';
import { InboxProvider, PendingList, useInboxes } from '@/components/admin/InboxProvider';
import { ALL_NAV_ITEMS, canAccessItem, resolveCurrentPage } from '@/components/admin/navigation';
import { StationStatusProvider } from '@/hooks/useStationStatus';
import { isFlag, isStringList, usePanelPreference } from '@/hooks/usePanelPreference';
import { DraftContext } from '@/hooks/useUnsavedChanges';
import { useAdminAuth } from '@/hooks/useAdminAuth';
import type { AdminUser } from '@radio/types';

const AdminLive = lazy(() => import('./AdminLive'));

function toggle(items: string[], value: string) {
  return items.includes(value) ? items.filter(item => item !== value) : [...items, value];
}

export default function AdminLayout() {
  const { user } = useAdminAuth();
  if (!user) return <Navigate to="/admin/login" replace />;
  return (
    <StationStatusProvider key={`${user.stationId}.${user.email}`}>
      <InboxProvider>
        <Console user={user} />
      </InboxProvider>
    </StationStatusProvider>
  );
}

function Console({ user }: { user: AdminUser }) {
  const { logout, hasPermission } = useAdminAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const drawer = useRef<HTMLDialogElement>(null);
  const closeDrawer = () => drawer.current?.close();
  const currentPage = resolveCurrentPage(location.pathname);
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width: 1279px)').matches);
  const [desktopRail, setDesktopRail] = usePanelPreference('hiddenSidebar', false, isFlag);
  const [laptopRail, setLaptopRail] = usePanelPreference('laptopRail', true, isFlag);
  const [hidden, setHidden] = narrow ? [laptopRail, setLaptopRail] : [desktopRail, setDesktopRail];
  const [compact, setCompact] = usePanelPreference('compact', false, isFlag);
  const [favorites, setFavorites] = usePanelPreference('favorites', [], isStringList);
  const [recent, setRecent] = usePanelPreference('recent', [], isStringList);
  const [collapsed, setCollapsed] = usePanelPreference('collapsed', [], isStringList);
  const [searching, setSearching] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const [monitor, setMonitor] = useState<HTMLDivElement | null>(null);
  const [liveActive, setBroadcasting] = useState(false);
  const broadcasting = hasPermission('live') && liveActive;
  const [endingSession, setEndingSession] = useState(false);
  const [drafts, setDrafts] = useState<string[]>([]);
  const registerDraft = useCallback((key: string, active: boolean) => {
    setDrafts(current => current.includes(key) === active ? current : toggle(current, key));
  }, []);
  const dirty = drafts.length > 0;
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (currentLocation.pathname === nextLocation.pathname) return false;
    const leavesPanel = !nextLocation.pathname.startsWith('/admin/') || nextLocation.pathname === '/admin/login';
    return dirty || (broadcasting && leavesPanel);
  });
  const leavingPanel = blocker.state === 'blocked' &&
    (!blocker.location.pathname.startsWith('/admin/') || blocker.location.pathname === '/admin/login');
  const livePage = currentPage?.to === '/admin/live';
  const inboxes = useInboxes();
  const pending = inboxes.reduce((sum, item) => sum + (item.count ?? 0), 0);
  const allowed = ALL_NAV_ITEMS.filter(item => canAccessItem(user, item));
  const previous = recent.filter(path => path !== currentPage?.to);
  const quick = [...new Set([...favorites, ...previous])];
  const priority = (path: string) => quick.includes(path) ? quick.indexOf(path) : quick.length;
  allowed.sort((a, b) => priority(a.to) - priority(b.to));
  const sidebar = {
    user, close: closeDrawer, collapsed, favorites,
    toggleFavorite: (path: string) => setFavorites(items => toggle(items, path)),
    toggleGroup: (title: string) => setCollapsed(items => toggle(items, title)),
  };

  useEffect(() => {
    if (!broadcasting && !dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [broadcasting, dirty]);

  useEffect(() => {
    const shortcuts = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || !(event.metaKey || event.ctrlKey)) return;
      const key = event.key.toLowerCase();
      if (key !== 'k' && key !== 'b') return;
      if (document.querySelector('dialog[open], [role="dialog"], [role="alertdialog"]')) return;
      if (key === 'b' && event.target instanceof HTMLElement && event.target.closest('input,textarea,[contenteditable]')) return;
      event.preventDefault();
      if (key === 'k') setSearching(true);
      else setHidden(value => !value);
    };
    document.addEventListener('keydown', shortcuts);
    const desktop = window.matchMedia('(min-width: 1024px)');
    const laptop = window.matchMedia('(max-width: 1279px)');
    const resize = () => setNarrow(laptop.matches);
    laptop.addEventListener('change', resize);
    desktop.addEventListener('change', closeDrawer);
    document.body.classList.add('admin-theme');
    return () => {
      laptop.removeEventListener('change', resize);
      desktop.removeEventListener('change', closeDrawer);
      document.removeEventListener('keydown', shortcuts);
      document.body.classList.remove('admin-theme');
    };
  }, [setHidden]);

  useEffect(() => {
    const path = currentPage?.to;
    if (path && canAccessItem(user, currentPage)) {
      setRecent(paths => paths[0] === path ? paths : [path, ...paths.filter(item => item !== path)].slice(0, 4));
    }
  }, [currentPage, user, setRecent]);

  useEffect(() => {
    closeDrawer();
    document.title = `${currentPage?.label ?? 'Panel'} · La Voz de la Verdad`;
    window.scrollTo(0, 0);
  }, [currentPage?.label, location.pathname]);

  const handleLogout = () => {
    if (broadcasting || dirty) setEndingSession(true);
    else logout();
  };

  const canAccessCurrent =
    !currentPage || (user && canAccessItem(user, currentPage));
  const firstAllowed = ALL_NAV_ITEMS.find((item) => user && canAccessItem(user, item));

  if (!canAccessCurrent) {
    if (firstAllowed && location.pathname !== firstAllowed.to) {
      return <Navigate to={firstAllowed.to} replace />;
    }
    return (
      <div className="admin-theme flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
        <div className="max-w-sm text-center">
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-faint">Sin acceso</p>
          <h1 className="mt-2 text-lg font-semibold">Tu cuenta no tiene secciones asignadas</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Pide al superadmin que te asigne permisos o revisa tu correo de acceso.
          </p>
          <Button className="mt-4" variant="outline" onClick={handleLogout}>
            Cerrar sesión
          </Button>
        </div>
      </div>
    );
  }


  return (
    <DraftContext.Provider value={registerDraft}>
      <div data-density={compact ? 'compact' : 'comfortable'} className="admin-theme min-h-screen bg-background text-foreground">
        <a href="#panel" className="skip-link">Saltar al contenido</a>
        <aside aria-label="Menú de administración"
          className={`fixed inset-y-0 left-0 z-30 hidden lg:block ${hidden ? 'w-16' : 'w-64'}`}>
          <AdminSidebar {...sidebar} rail={hidden} />
        </aside>
        <dialog ref={drawer} id="admin-menu" aria-label="Menú de administración"
          className="admin-drawer fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-80 max-w-[94vw] bg-background p-0 text-foreground backdrop:bg-background/75"
          onClick={event => { if (event.target === event.currentTarget) closeDrawer(); }}>
          <Button variant="ghost" size="icon" aria-label="Cerrar menú" onClick={closeDrawer} className="absolute right-2 top-2 size-11">
            <PanelLeftClose />
          </Button>
          <AdminSidebar {...sidebar} />
        </dialog>
        <div className={hidden ? 'lg:ml-16' : 'lg:ml-64'}>
          <header className="sticky top-0 z-20 flex min-h-16 items-center gap-1 border-b border-border bg-background px-2 sm:gap-3 sm:px-5">
            <Button variant="ghost" size="icon" className="lg:hidden" aria-haspopup="dialog" aria-controls="admin-menu"
              onClick={() => drawer.current?.showModal()} aria-label="Abrir menú"><Menu /></Button>
            <Button variant="ghost" size="icon" className="hidden lg:flex" aria-keyshortcuts="Control+b"
              aria-label={hidden ? 'Expandir menú' : 'Contraer menú'} title="Alternar menú (Ctrl+B)" onClick={() => setHidden(!hidden)}>
              {hidden ? <PanelLeftOpen /> : <PanelLeftClose />}
            </Button>
            <Button variant="ghost" size="icon" aria-keyshortcuts="Control+k Meta+k" aria-label="Buscar sección"
              onClick={() => setSearching(true)} className="sm:w-auto sm:justify-start sm:border sm:border-border sm:bg-card sm:px-3 sm:text-muted-foreground xl:w-56">
              <Search /><span className="hidden sm:inline">Buscar</span><kbd className="ml-auto hidden rounded border border-border px-1.5 text-xs xl:block">Ctrl K</kbd>
            </Button>
            <div className="ml-auto min-w-0">
              <div ref={setMonitor} />
              {!broadcasting && <OnAirStrip compact={currentPage?.to === '/admin/dashboard'} />}
            </div>
            {!!inboxes.length && (
              <Popover open={notifications} onOpenChange={setNotifications}>
                <PopoverTrigger asChild>
                  <Button className="relative" variant="ghost" size="icon" aria-label={`Pendientes, ${pending}`}>
                    <Bell />{pending > 0 && <span className="absolute -right-1 top-0 rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground">{pending}</span>}
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" aria-label="Pendientes" onClick={event => {
                  if (event.target instanceof Element && event.target.closest('a')) setNotifications(false);
                }}>
                  <h2 className="mb-2 px-2 font-semibold">Pendientes</h2>
                  <PendingList />
                </PopoverContent>
              </Popover>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Cuenta y preferencias"><CircleUserRound /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel className="break-words">{user.name || user.email}
                  <span className="block text-xs font-normal text-muted-foreground">{user.role} · {user.email}</span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuCheckboxItem checked={compact} onCheckedChange={setCompact}>Vista compacta</DropdownMenuCheckboxItem>
                <DropdownMenuItem onSelect={handleLogout}><LogOut />Cerrar sesión</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </header>
          <main id="panel" tabIndex={-1} className="mx-auto w-full min-w-0 max-w-[1600px] p-4 outline-none md:p-6 xl:p-8">
            {hasPermission('live') && (livePage || broadcasting) && (
              <Suspense fallback={<p role="status">Abriendo cabina…</p>}>
                <AdminLive visible={livePage} monitor={monitor} onActiveChange={setBroadcasting} />
              </Suspense>
            )}
            <Suspense fallback={<p role="status">Cargando sección…</p>}><Outlet /></Suspense>
          </main>
        </div>
        <CommandDialog title="Ir a una sección" description="Busca por nombre o grupo" open={searching} onOpenChange={setSearching}>
          <CommandInput className="pr-10" placeholder="Buscar sección…" />
          <CommandList>
            <CommandEmpty>Sin coincidencias</CommandEmpty>
            {allowed.map(({ to, label, icon: Icon, section }) => (
              <CommandItem key={to} value={label + ' ' + section} onSelect={() => {
                setSearching(false);
                void navigate(to);
              }}>
                <Icon /> {label} <span className="ml-auto text-xs text-faint">{favorites.includes(to) ? 'Favorito' : previous.includes(to) ? 'Reciente' : section}</span>
              </CommandItem>
            ))}
          </CommandList>
        </CommandDialog>
        <ConfirmDialog open={endingSession || blocker.state === 'blocked'}
          title={endingSession ? '¿Cerrar sesión?' : '¿Salir de esta sección?'}
          description={[
            broadcasting && (endingSession || leavingPanel) ? 'Tu micrófono dejará de salir al aire.' : '',
            dirty ? 'Perderás los cambios pendientes en ' + drafts.join(', ') + '.' : '',
          ].join(' ')}
          confirmLabel={endingSession ? 'Cerrar sesión' : 'Salir'}
          onOpenChange={open => {
            if (!open) {
              setEndingSession(false);
              blocker.reset?.();
            }
          }}
          onConfirm={() => {
            if (endingSession) logout();
            else blocker.proceed?.();
          }} />
      </div>
    </DraftContext.Provider>
  );
}
