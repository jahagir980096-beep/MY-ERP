import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { ModuleId } from '../types/erp';
import { useLanguage } from '../i18n/LanguageContext';

export interface DesktopMenuEntry {
  id: ModuleId;
  label: string;
  icon: React.FC<{ className?: string }>;
  highlight?: boolean;
  alwaysOn?: boolean;
  adminOnly?: boolean;
}

interface DesktopTopMenuBarProps {
  items: DesktopMenuEntry[];
  activeModule: ModuleId;
  onSelect: (moduleId: ModuleId) => void;
}

interface MenuGroupDef {
  id: string;
  label: string;
  moduleIds: ModuleId[];
}

const MENU_GROUPS: MenuGroupDef[] = [
  {
    id: 'file',
    label: 'File',
    moduleIds: ['dashboard', 'branch_management', 'employees', 'salary_advance'],
  },
  {
    id: 'inventory',
    label: 'Inventory',
    moduleIds: ['inventory', 'stock_checking', 'barcode_mgmt', 'stock_history'],
  },
  {
    id: 'purchases',
    label: 'Purchases',
    moduleIds: ['purchase_management', 'purchase_returns', 'suppliers', 'supplier_payments'],
  },
  {
    id: 'sales',
    label: 'Sales',
    moduleIds: [
      'sales_billing',
      'mobile_accessories',
      'watch_module',
      'mobile_repairing',
      'mobile_service',
      'sales_returns',
      'customers',
      'customer_dues',
      'recharge_management',
      'warranty_diary',
    ],
  },
  {
    id: 'accounts',
    label: 'Accounts',
    moduleIds: [
      'daily_cash',
      'cashbook',
      'party_statement',
      'shop_money_access',
      'expenses',
      'driver_collection',
      'warranty_collection',
    ],
  },
  {
    id: 'reports',
    label: 'Reports',
    moduleIds: ['reports', 'audit_logs'],
  },
  {
    id: 'system',
    label: 'System',
    moduleIds: ['role_management', 'backup_restore'],
  },
  {
    id: 'options',
    label: 'Options',
    moduleIds: ['settings'],
  },
];

const DIRECT_TOP_BAR_IDS: ModuleId[] = ['software_updates', 'about_me'];

export const DesktopTopMenuBar: React.FC<DesktopTopMenuBarProps> = ({
  items,
  activeModule,
  onSelect,
}) => {
  const { t, isRtl } = useLanguage();
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);

  const { groupedMenus, directItems } = useMemo(() => {
    const byId = new Map<ModuleId, DesktopMenuEntry>();
    for (const entry of items) {
      byId.set(entry.id, entry);
    }

    const assigned = new Set<ModuleId>();
    const direct: DesktopMenuEntry[] = [];
    for (const dId of DIRECT_TOP_BAR_IDS) {
      const found = byId.get(dId);
      if (found) {
        direct.push(found);
        assigned.add(dId);
      }
    }

    const out = MENU_GROUPS.map((group) => {
      const groupItems: DesktopMenuEntry[] = [];
      for (const mId of group.moduleIds) {
        const found = byId.get(mId);
        if (found) {
          groupItems.push(found);
          assigned.add(mId);
        }
      }
      return { ...group, items: groupItems };
    });

    // Safety net: ensure any future/unlisted permitted module still shows inside Options
    const leftovers = items.filter((it) => !assigned.has(it.id));
    if (leftovers.length > 0) {
      const optionsGroup = out.find((g) => g.id === 'options');
      if (optionsGroup) optionsGroup.items.push(...leftovers);
    }

    return {
      groupedMenus: out.filter((g) => g.items.length > 0),
      directItems: direct,
    };
  }, [items]);

  useEffect(() => {
    if (!openGroupId) return;
    const handleOutside = (ev: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(ev.target as Node)) {
        setOpenGroupId(null);
      }
    };
    const handleKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setOpenGroupId(null);
        return;
      }
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
        const idx = groupedMenus.findIndex((g) => g.id === openGroupId);
        if (idx < 0 || groupedMenus.length === 0) return;
        const delta = ev.key === 'ArrowRight' ? (isRtl ? -1 : 1) : isRtl ? 1 : -1;
        const nextIdx = (idx + delta + groupedMenus.length) % groupedMenus.length;
        setOpenGroupId(groupedMenus[nextIdx].id);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [openGroupId, groupedMenus, isRtl]);

  if (groupedMenus.length === 0 && directItems.length === 0) return null;

  return (
    <nav
      ref={barRef}
      data-erp-top-menubar="true"
      aria-label={t('ERP Top Menu Bar')}
      className="no-print hidden lg:flex items-center shrink-0 z-50 h-7 w-full max-w-full px-2.5 bg-[#F4E6EA]/95 dark:bg-slate-900/95 border-b border-[#DFC7CF] dark:border-slate-700/80 select-none text-[11px]"
    >
      <div className="flex items-center gap-0.5 min-w-0">
        <span className="inline-flex items-center gap-0.5 pr-1.5 mr-1 text-[10px] font-black tracking-wider uppercase text-[#7D1747] dark:text-[#E9B7C8] border-r border-[#D9BEC7] dark:border-slate-700/80 shrink-0">
          <span>{t('MENU')}</span>
          <ChevronRight className={`w-3 h-3 opacity-80 ${isRtl ? 'rotate-180' : ''}`} />
        </span>

        {groupedMenus.map((group, gIdx) => {
          const isOpen = openGroupId === group.id;
          const hasActiveChild = group.items.some((it) => it.id === activeModule);

          return (
            <div key={group.id} className="relative flex items-center shrink-0">
              {gIdx > 0 && (
                <span
                  aria-hidden="true"
                  className="h-3 w-px bg-[#DFC7CF] dark:bg-slate-700/70 mx-0.5 shrink-0"
                />
              )}
              <button
                type="button"
                data-top-menu-group={group.id}
                aria-haspopup="menu"
                aria-expanded={isOpen}
                onClick={() => setOpenGroupId((prev) => (prev === group.id ? null : group.id))}
                onMouseEnter={() => {
                  if (openGroupId && openGroupId !== group.id) {
                    setOpenGroupId(group.id);
                  }
                }}
                className={`h-[22px] px-2 rounded-[5px] font-semibold tracking-tight transition-colors whitespace-nowrap leading-none focus:outline-none focus-visible:ring-1 focus-visible:ring-[#7D1747] ${
                  isOpen
                    ? 'bg-[#7D1747] text-white shadow-sm'
                    : hasActiveChild
                    ? 'bg-[#EED5DE] dark:bg-[#7D1747]/40 text-[#6B123C] dark:text-[#F8E9EF] font-bold'
                    : 'text-[#3A2734] dark:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-800 hover:text-[#7D1747] dark:hover:text-white'
                }`}
              >
                {t(group.label)}
              </button>

              {isOpen && (
                <div
                  role="menu"
                  data-top-menu-dropdown={group.id}
                  className={`absolute ${
                    isRtl ? 'right-0' : 'left-0'
                  } top-full mt-[2px] min-w-[215px] max-w-[270px] z-50 rounded-lg bg-[#FFFFFF] dark:bg-slate-900 border border-[#D8BDC7] dark:border-slate-700 shadow-xl py-1 divide-y divide-slate-100/80 dark:divide-slate-800/70`}
                >
                  <div className="px-2.5 py-1 text-[9.5px] font-black uppercase tracking-wider text-[#7D1747]/80 dark:text-[#E9B7C8]/80 bg-[#FAF2F4] dark:bg-slate-950/60">
                    {t(group.label)}
                  </div>
                  <div className="py-0.5 max-h-[70vh] overflow-y-auto">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const isActive = activeModule === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="menuitem"
                          data-top-menu-item={item.id}
                          onClick={() => {
                            setOpenGroupId(null);
                            onSelect(item.id);
                          }}
                          className={`w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] font-medium transition-colors text-start ${
                            isActive
                              ? 'bg-[#7D1747] text-white font-semibold'
                              : item.highlight
                              ? 'bg-[#FDF4F7] dark:bg-[#7D1747]/20 text-[#7D1747] dark:text-[#F8E9EF] hover:bg-[#F3DAE3] dark:hover:bg-[#7D1747]/35 font-bold'
                              : 'text-[#251923] dark:text-slate-200 hover:bg-[#F6E9EE] dark:hover:bg-slate-800 hover:text-[#7D1747] dark:hover:text-white'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0 flex-1">
                            <Icon
                              className={`w-3.5 h-3.5 shrink-0 ${
                                isActive
                                  ? 'text-white'
                                  : item.highlight
                                  ? 'text-[#7D1747] dark:text-[#E9B7C8]'
                                  : 'text-[#7D6B76] dark:text-slate-400'
                              }`}
                            />
                            <span className="truncate">{item.label}</span>
                          </span>
                          {item.alwaysOn && (
                            <span
                              className={`shrink-0 text-[8.5px] px-1 py-0.5 rounded font-mono font-bold leading-none ltr-keep ${
                                isActive
                                  ? 'bg-white/20 text-white'
                                  : 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              ON
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {directItems.map((item, dIdx) => {
          const Icon = item.icon;
          const isActive = activeModule === item.id;
          return (
            <div key={item.id} className="flex items-center shrink-0">
              {(groupedMenus.length > 0 || dIdx > 0) && (
                <span
                  aria-hidden="true"
                  className="h-3 w-px bg-[#DFC7CF] dark:bg-slate-700/70 mx-0.5 shrink-0"
                />
              )}
              <button
                type="button"
                data-top-menu-direct={item.id}
                onClick={() => {
                  setOpenGroupId(null);
                  onSelect(item.id);
                }}
                onMouseEnter={() => {
                  if (openGroupId) setOpenGroupId(null);
                }}
                className={`h-[22px] px-2 rounded-[5px] inline-flex items-center gap-1 font-semibold tracking-tight transition-colors whitespace-nowrap leading-none focus:outline-none focus-visible:ring-1 focus-visible:ring-[#7D1747] ${
                  isActive
                    ? 'bg-[#7D1747] text-white shadow-sm'
                    : 'text-[#3A2734] dark:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-800 hover:text-[#7D1747] dark:hover:text-white'
                }`}
              >
                <Icon className={`w-3 h-3 shrink-0 ${isActive ? 'text-white' : 'text-[#7D1747] dark:text-[#E9B7C8]'}`} />
                <span>{item.label}</span>
              </button>
            </div>
          );
        })}
      </div>
    </nav>
  );
};
