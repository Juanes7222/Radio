import {
  LayoutDashboard,
  ListMusic,
  MessageSquare,
  MessageSquareText,
  Heart,
  Mic2,
  Mic,
  Megaphone,
  BellRing,
  CalendarDays,
  Tags,
  Radio,
  AudioWaveform,
  UploadCloud,
  AudioLines,
  Smartphone,
  Youtube,
  Repeat,
  BookOpen,
  Terminal,
  Cog,
  DatabaseBackup,
  Settings,
  Wrench,
  Users,
  Activity,
  HeartPulse,
  History,
  type LucideIcon,
} from 'lucide-react';
import { hasAdminPermission, type AdminPermission, type AdminUser } from '@radio/types';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  permission: AdminPermission;
  /** Visible only for SUPERADMIN, regardless of the permission model. */
  superAdminOnly?: boolean;
}

interface NavSection {
  title: string;
  items: NavItem[];
}

export function canAccessItem(user: AdminUser, item: NavItem): boolean {
  if (item.superAdminOnly && user.role !== 'SUPERADMIN') return false;
  return hasAdminPermission(user.role, user.permissions, item.permission);
}

/**
 * Sidebar sections mirror the operator's mental model:
 * what is on air, what feeds it, and who is listening.
 */
export const NAV_SECTIONS: NavSection[] = [
  {
    title: 'Emisión',
    items: [
      { to: '/admin/dashboard', label: 'Resumen', icon: LayoutDashboard, permission: 'dashboard' },
      { to: '/admin/health', label: 'Salud', icon: HeartPulse, permission: 'dashboard' },
      { to: '/admin/playback-history', label: 'Historial de reproducción', icon: History, permission: 'dashboard' },
      { to: '/admin/schedule', label: 'Programación', icon: CalendarDays, permission: 'schedule' },
      { to: '/admin/schedule/categories', label: 'Tipos de programa', icon: Tags, permission: 'schedule.categories' },
      { to: '/admin/streaming', label: 'Streaming / DJs', icon: Mic2, permission: 'streaming' },
      { to: '/admin/live', label: 'Transmitir', icon: Mic, permission: 'live' },
    ],
  },
  {
    title: 'Contenido',
    items: [
      { to: '/admin/upload', label: 'Subir archivo', icon: UploadCloud, permission: 'upload' },
      { to: '/admin/playlists', label: 'Playlists', icon: ListMusic, permission: 'playlists' },
      { to: '/admin/programs', label: 'Programas', icon: Radio, permission: 'programs' },
      { to: '/admin/bumpers', label: 'Intro y outro', icon: AudioWaveform, permission: 'programs' },
      { to: '/admin/rotations', label: 'Rotaciones', icon: Repeat, permission: 'rotations' },
      { to: '/admin/reading-history', label: 'Historial de lectura', icon: BookOpen, permission: 'reading.history' },
      { to: '/admin/locutor', label: 'Locutor', icon: AudioLines, permission: 'locutor' },
      { to: '/admin/youtube', label: 'YouTube', icon: Youtube, permission: 'youtube' },
    ],
  },
  {
    title: 'Audiencia',
    items: [
      { to: '/admin/requests', label: 'Solicitudes', icon: MessageSquare, permission: 'requests' },
      { to: '/admin/prayer', label: 'Oración', icon: Heart, permission: 'prayer' },
      { to: '/admin/feedback', label: 'Opiniones', icon: MessageSquareText, permission: 'feedback' },
      { to: '/admin/audience', label: 'Uso de la app', icon: Activity, permission: 'devices' },
      { to: '/admin/devices', label: 'Dispositivos', icon: Smartphone, permission: 'devices' },
      { to: '/admin/notification-programs', label: 'Programas notificables', icon: BellRing, permission: 'devices' },
      { to: '/admin/notices', label: 'Avisos', icon: Megaphone, permission: 'notices' },
    ],
  },
  {
    title: 'Ajustes',
    items: [
      { to: '/admin/maintenance', label: 'Mantenimiento', icon: Wrench, permission: 'settings' },
      { to: '/admin/settings', label: 'Ajustes', icon: Settings, permission: 'settings' },
    ],
  },
  {
    title: 'Sistema',
    items: [
      { to: '/admin/logs', label: 'Bitácora', icon: Terminal, permission: 'logs' },
      { to: '/admin/jobs', label: 'Tareas en segundo plano', icon: Cog, permission: 'jobs' },
      { to: '/admin/backups', label: 'Respaldos', icon: DatabaseBackup, permission: 'jobs', superAdminOnly: true },
      { to: '/admin/users', label: 'Usuarios', icon: Users, permission: 'users', superAdminOnly: true },
    ],
  },
];

export const ALL_NAV_ITEMS = NAV_SECTIONS.flatMap((section) =>
  section.items.map((item) => ({ ...item, section: section.title }))
);

export function resolveCurrentPage(pathname: string) {
  return (
    [...ALL_NAV_ITEMS]
      .sort((a, b) => b.to.length - a.to.length)
      .find((item) => pathname === item.to || pathname.startsWith(item.to + '/')) ?? null
  );
}

