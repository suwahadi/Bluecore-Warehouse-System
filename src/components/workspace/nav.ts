import { Activity, BookOpen, Building2, Cable, FileText, Film, LayoutDashboard, ListChecks, MonitorPlay, Package, ScanLine, Truck, Users, type LucideIcon } from 'lucide-react'
import type { Permission } from '@/domain/permissions'
import type { Role } from '@/domain/roles'

type Caption = 'WORKSPACE' | 'PROCESSING' | 'PENGELOLAAN'

export type NavItem = { href: string; label: string; icon: LucideIcon; tone?: 'po' }

export type NavGroup = { caption: Caption; items: NavItem[] }

type NavEntry = { href: string; caption: Caption; permission: Permission; icon: LucideIcon; label: Record<Role, string>; tone?: 'po'; roles?: Role[] }

const CAPTIONS: Caption[] = ['WORKSPACE', 'PROCESSING', 'PENGELOLAAN']

const NAV_ENTRIES: NavEntry[] = [
  { href: '/', caption: 'WORKSPACE', permission: 'home.view', icon: LayoutDashboard, label: { superadmin: 'Beranda', admin: 'Dashboard', staff: 'Beranda' } },
  { href: '/po', caption: 'WORKSPACE', permission: 'purchase.read', icon: FileText, label: { superadmin: 'Master PO', admin: 'PO', staff: 'PO' }, tone: 'po' },
  { href: '/kardus', caption: 'WORKSPACE', permission: 'purchase.read', icon: ListChecks, label: { superadmin: 'List Kardus', admin: 'List Kardus', staff: 'List Kardus' } },
  { href: '/produsen', caption: 'WORKSPACE', permission: 'producer.read', icon: Package, label: { superadmin: 'Stok Produsen', admin: 'Stok Produsen', staff: 'Stok Produsen' } },
  { href: '/pengiriman', caption: 'WORKSPACE', permission: 'shipping.read', icon: Truck, label: { superadmin: 'Pengiriman', admin: 'Pengiriman', staff: 'Pengiriman' } },
  { href: '/monitor', caption: 'WORKSPACE', permission: 'monitor.view', icon: MonitorPlay, label: { superadmin: 'Monitor', admin: 'Monitor', staff: 'Monitor' } },
  { href: '/videos', caption: 'WORKSPACE', permission: 'video.read', icon: Film, label: { superadmin: 'Arsip Video', admin: 'Arsip Video', staff: 'Arsip Video' } },
  { href: '/reports', caption: 'WORKSPACE', permission: 'report.read', icon: Activity, label: { superadmin: 'Laporan Tim', admin: 'Laporan Tim', staff: 'Laporan Tim' } },
  { href: '/station', caption: 'PROCESSING', permission: 'floor.packing', icon: ScanLine, label: { superadmin: 'Packing', admin: 'Packing', staff: 'Packing' }, roles: ['admin'] },
  { href: '/list-produsen', caption: 'PENGELOLAAN', permission: 'producer.read', icon: Building2, label: { superadmin: 'List Produsen', admin: 'List Produsen', staff: 'List Produsen' } },
  { href: '/management', caption: 'PENGELOLAAN', permission: 'user.read', icon: Users, label: { superadmin: 'Produsen & Akun', admin: 'Akun & Stasiun', staff: 'Akun' } },
  { href: '/sop', caption: 'PENGELOLAAN', permission: 'sop.read', icon: BookOpen, label: { superadmin: 'SOP', admin: 'SOP', staff: 'SOP' } },
  { href: '/data', caption: 'PENGELOLAAN', permission: 'data.manage', icon: Cable, label: { superadmin: 'Impor Data', admin: 'Impor Data', staff: 'Impor Data' } },
]

export const navFor = (role: Role, permissions: readonly string[]): NavGroup[] =>
  CAPTIONS.map(caption => ({
    caption,
    items: NAV_ENTRIES.filter(entry => entry.caption === caption && permissions.includes(entry.permission) && (!entry.roles || entry.roles.includes(role))).map(entry => ({ href: entry.href, label: entry.label[role], icon: entry.icon, ...(entry.tone ? { tone: entry.tone } : {}) })),
  })).filter(group => group.items.length > 0)
