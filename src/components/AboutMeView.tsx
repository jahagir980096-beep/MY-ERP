import React, { useState } from 'react';
import {
  User,
  Phone,
  Code2,
  Building2,
  Save,
  CheckCircle2,
  ExternalLink,
  MessageSquare,
  Sparkles,
  Layers,
  Smartphone,
  Watch,
  Wrench,
  DollarSign,
  Mail,
  ArrowLeft,
  Upload,
  HelpCircle,
  BookOpen,
} from 'lucide-react';
import { erpStore } from '../services/erpStore';
import { EmployeeUser } from '../types/erp';
import { isSuperAdmin } from '../services/security';
import { useLanguage } from '../i18n/LanguageContext';
import { compressShopLogoFile } from '../utils/shopLogoUpload';
import { CountryCodeSelect, PhoneNumberInput } from './PhoneNumberInput';
import { DEFAULT_PHONE_COUNTRY_CODE, OWNER_DEFAULT_PHONE, formatKnownOwnerPhone } from '../utils/phoneCountryCode';
import { useDesktopUpdater } from '../services/appUpdateService';
import { SoftwareBrandLogo, OFFICIAL_SOFTWARE_NAME, OFFICIAL_SOFTWARE_AUTHOR } from './SoftwareBrandLogo';

interface AboutMeViewProps {
  currentUser: EmployeeUser;
  onBack?: () => void;
}

export const AboutMeView: React.FC<AboutMeViewProps> = ({ currentUser, onBack }) => {
  const { t, dir, isRtl } = useLanguage();
  const updater = useDesktopUpdater();
  const isOwner = isSuperAdmin(currentUser.role);

  const [shopNameEn, setShopNameEn] = useState(erpStore.settings.shopNameEn);
  const [phone, setPhone] = useState(formatKnownOwnerPhone(erpStore.settings.phone));
  const [email, setEmail] = useState(erpStore.settings.email || 'jahagir8525@gmail.com');
  const [addressEn, setAddressEn] = useState(erpStore.settings.addressEn);
  const [defaultWhatsappCountryCode, setDefaultWhatsappCountryCode] = useState(
    erpStore.settings.defaultWhatsappCountryCode || DEFAULT_PHONE_COUNTRY_CODE
  );
  const [activeHelpTopic, setActiveHelpTopic] = useState<string>('post_sale');
  const [helpSearch, setHelpSearch] = useState('');
  const [logoUrl, setLogoUrl] = useState(erpStore.settings.logoUrl || '');
  const [saveSuccess, setSaveSuccess] = useState(false);

  const handleSaveShopInfo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner) return;

    erpStore.updateSettings(
      { shopNameEn, phone, email, addressEn, defaultWhatsappCountryCode, logoUrl },
      currentUser.name,
      currentUser.role
    );

    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 3000);
  };

  return (
    <div dir={dir} className="space-y-6">
      {onBack && (
        <div className="flex items-center">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold border border-slate-300 dark:border-slate-700 shadow-sm transition"
          >
            <ArrowLeft className={`w-3.5 h-3.5 ${isRtl ? 'rotate-180' : ''}`} /> {t('Back to Dashboard')}
          </button>
        </div>
      )}
      {/* Hero Profile Banner — Official MY ERP SHOP Software Branding (Never replaced by Company/Branch Logo) */}
      <div className="p-6 sm:p-8 bg-gradient-to-br from-white via-slate-50 to-cyan-50 dark:from-slate-900 dark:via-slate-900 dark:to-cyan-950/40 rounded-3xl border border-cyan-200 dark:border-cyan-500/30 shadow-sm dark:shadow-2xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex flex-col sm:flex-row items-center sm:items-center gap-5 text-center sm:text-left">
            <div className="p-1.5 rounded-[28px] bg-gradient-to-tr from-pink-400/40 via-fuchsia-500/30 to-cyan-400/40 shadow-xl shadow-pink-500/20 shrink-0">
              <SoftwareBrandLogo
                size="xl"
                alt="MY ERP SHOP Official Software Logo"
                className="bg-white ring-2 ring-white/80 dark:ring-slate-800"
              />
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-cyan-100 dark:bg-cyan-500/20 text-cyan-800 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-500/30 text-[11px] font-medium mb-1.5">
                <Sparkles className="w-3 h-3" />
                <span>{t('About Software')}</span>
              </div>
              <div className="flex flex-wrap items-baseline justify-center sm:justify-start gap-2.5">
                <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                  {OFFICIAL_SOFTWARE_NAME}
                </h1>
                <span className="text-sm sm:text-base font-bold text-cyan-700 dark:text-cyan-400">
                  {OFFICIAL_SOFTWARE_AUTHOR}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                {t('Complete Business Management for Retail & Service')} · {t('Created & Developed By')}:{' '}
                <strong className="font-semibold text-slate-900 dark:text-white">Jahagir</strong>
              </p>
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-4 mt-2 text-xs">
                <span className="font-mono text-cyan-700 dark:text-cyan-400 font-semibold" dir="ltr">{OWNER_DEFAULT_PHONE}</span>
                <span className="font-mono text-slate-600 dark:text-slate-300 flex items-center gap-1" dir="ltr"><Mail className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" /> jahagir8525@gmail.com</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a href={`tel:${OWNER_DEFAULT_PHONE}`} className="flex items-center gap-2 px-3.5 py-2 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-cyan-700 dark:text-cyan-300 font-medium text-xs rounded-xl border border-slate-300 dark:border-slate-700 transition shadow-sm">
              <Phone className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
              <span>{t('Call')} <span className="font-mono" dir="ltr">{OWNER_DEFAULT_PHONE}</span></span>
            </a>
            <a href="https://wa.me/9779800961009" target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs rounded-xl shadow transition">
              <MessageSquare className="w-3.5 h-3.5" />
              <span>{t('WhatsApp')} (<span dir="ltr">{OWNER_DEFAULT_PHONE}</span>)</span>
              <ExternalLink className="w-3 h-3 opacity-80" />
            </a>
          </div>
        </div>
      </div>

      {/* Info Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 bg-white dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700/80 space-y-1.5 shadow-sm">
          <div className="w-9 h-9 rounded-xl bg-cyan-100 dark:bg-cyan-500/20 text-cyan-700 dark:text-cyan-400 flex items-center justify-center">
            <User className="w-4 h-4" />
          </div>
          <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-wider block">{t('Created & Developed By')}</span>
          <div className="text-base font-bold text-slate-900 dark:text-white">Jahagir</div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400">
            {t('Super Admin authority across all branches, cost decoding, profit protection, and sales master toggles.')}
          </p>
        </div>

        <div className="p-4 bg-white dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700/80 space-y-1.5 shadow-sm">
          <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
            <Phone className="w-4 h-4" />
          </div>
          <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-wider block">{t('Contact Number & Email')}</span>
          <div className="text-base font-mono font-bold text-emerald-700 dark:text-emerald-400" dir="ltr">{OWNER_DEFAULT_PHONE}</div>
          <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300" dir="ltr">jahagir8525@gmail.com</div>
        </div>

        <div className="p-4 bg-white dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700/80 space-y-1.5 shadow-sm">
          <div className="w-9 h-9 rounded-xl bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-400 flex items-center justify-center">
            <Code2 className="w-4 h-4" />
          </div>
          <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-wider block">{t('Application & Software Version')}</span>
          <div className="flex flex-wrap items-baseline gap-2" dir="ltr">
            <span className="text-base font-bold text-purple-700 dark:text-purple-300">MY ERP SHOP</span>
            <span
              data-testid="about-software-version"
              className="text-xs font-mono font-bold px-2 py-0.5 rounded-md bg-purple-100 dark:bg-purple-500/20 text-purple-800 dark:text-purple-200 border border-purple-200 dark:border-purple-500/30"
            >
              v{updater.currentVersion}
            </span>
          </div>
          <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300 space-y-0.5" dir="ltr">
            <div data-testid="about-software-build">
              Build: <strong className="text-slate-800 dark:text-slate-100">{updater.buildNumber}</strong>
              {updater.installedReleaseDate ? ` · ${updater.installedReleaseDate}` : ''}
            </div>
            {updater.lastUpdateDate && (
              <div className="text-[10px] text-emerald-700 dark:text-emerald-400">
                Last Updated: {new Date(updater.lastUpdateDate).toLocaleString()}
                {updater.lastUpdateMethod ? ` (${updater.lastUpdateMethod})` : ''}
              </div>
            )}
          </div>
          {updater.installedReleaseNotes && (
            <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2">
              {updater.installedReleaseNotes}
            </p>
          )}
        </div>
      </div>

      {/* Shop Profile Form */}
      <div className="p-6 bg-white dark:bg-slate-800/50 rounded-3xl border border-slate-200 dark:border-slate-700 space-y-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-700 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-cyan-100 dark:bg-cyan-500/20 text-cyan-700 dark:text-cyan-400 flex items-center justify-center">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white text-base">{t('Shop Information & Logo Branding')}</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {t('Super Admin (Jahagir) can update store branding, printed receipt headers, and logo URL.')}
              </p>
            </div>
          </div>

          {!isOwner && (
            <div className="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-600/50 text-amber-800 dark:text-amber-300 text-xs font-semibold">
              {t('Editable by Super Admin Only')}
            </div>
          )}
        </div>

        {saveSuccess && (
          <div className="p-3 bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-300 dark:border-emerald-500 text-emerald-800 dark:text-emerald-200 text-xs font-bold rounded-2xl flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>{t('Shop profile & branding updated successfully!')}</span>
          </div>
        )}

        <form onSubmit={handleSaveShopInfo} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="text-slate-600 dark:text-slate-400 block mb-1 font-semibold">{t('Shop Name (English)')}</label>
              <input type="text" value={shopNameEn} onChange={(e) => setShopNameEn(e.target.value)} disabled={!isOwner} className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2.5 text-base md:text-xs text-slate-900 dark:text-white font-bold disabled:opacity-60" required />
            </div>

            <div>
              <label className="text-slate-600 dark:text-slate-400 block mb-1 font-semibold">{t('Default Country Code')}</label>
              <CountryCodeSelect
                value={defaultWhatsappCountryCode}
                onChange={setDefaultWhatsappCountryCode}
                disabled={!isOwner}
                className="py-2.5 bg-slate-50 dark:bg-slate-900"
              />
            </div>

            <div>
              <label className="text-slate-600 dark:text-slate-400 block mb-1 font-semibold">{t('Contact Number')}</label>
              <PhoneNumberInput
                value={phone}
                onChange={setPhone}
                defaultCountryCode={defaultWhatsappCountryCode}
                disabled={!isOwner}
                required
                placeholder="9800961009"
                ariaLabel={t('Contact Number')}
              />
            </div>

            <div>
              <label className="text-slate-600 dark:text-slate-400 block mb-1 font-semibold">{t('Owner / Shop Email')}</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={!isOwner} dir="ltr" className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2.5 text-base md:text-xs text-slate-900 dark:text-white disabled:opacity-60" />
            </div>

            <div>
              <label className="text-slate-600 dark:text-slate-400 block mb-1 font-semibold">{t('Address (English)')}</label>
              <input type="text" value={addressEn} onChange={(e) => setAddressEn(e.target.value)} disabled={!isOwner} className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2.5 text-base md:text-xs text-slate-900 dark:text-white disabled:opacity-60" />
            </div>

            <div>
              <label className="text-slate-600 dark:text-slate-400 block mb-1 font-semibold">{t('Company / Shop Logo (Bills & Invoices — Separate from Software Logo)')}</label>
              <div className="flex items-center gap-2">
                {logoUrl && (
                  <img
                    src={logoUrl}
                    alt="Company Logo Preview"
                    className="w-10 h-10 rounded-lg object-contain border border-slate-300 dark:border-slate-700 bg-white p-0.5 shrink-0"
                  />
                )}
                <input type="url" value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} disabled={!isOwner} placeholder="https://example.com/logo.png" dir="ltr" className="flex-1 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2.5 text-base md:text-xs text-slate-900 dark:text-white font-mono disabled:opacity-60" />
                {isOwner && (
                  <label className="inline-flex items-center gap-1 px-3 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-medium cursor-pointer shrink-0">
                    <Upload className="w-3.5 h-3.5" /> {t('Upload')}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        try {
                          const compact = await compressShopLogoFile(file);
                          setLogoUrl(compact);
                        } catch {
                          // ignore invalid image
                        }
                      }}
                    />
                  </label>
                )}
              </div>
            </div>
          </div>

          {isOwner && (
            <div className="flex justify-end pt-2">
              <button type="submit" className="flex items-center gap-2 px-6 py-2.5 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white font-bold text-xs rounded-xl shadow-lg transition">
                <Save className="w-4 h-4" />
                <span>{t('Save Shop Information')}</span>
              </button>
            </div>
          )}
        </form>
      </div>

      {/* Department Architecture */}
      <div className="p-6 bg-white dark:bg-slate-800/40 rounded-3xl border border-slate-200 dark:border-slate-700/60 space-y-4 shadow-sm">
        <h3 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
          <Layers className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
          {t('Enterprise Department & Control Structure')}
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3.5 bg-slate-50 dark:bg-slate-900/80 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-1">
            <div className="flex items-center gap-2 text-cyan-700 dark:text-cyan-400 font-bold"><Smartphone className="w-4 h-4" /><span>{t('Mobile Department')}</span></div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">{t('Strict IMEI 1 tracking, anti-duplicate stock lock, barcode/cost cipher, and RMA warranty.')}</p>
          </div>
          <div className="p-3.5 bg-slate-50 dark:bg-slate-900/80 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-1">
            <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 font-bold"><Watch className="w-4 h-4" /><span>{t('Watch Department')}</span></div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">{t('Serial & barcode driven watch inventory, isolated ledger, and department sales toggles.')}</p>
          </div>
          <div className="p-3.5 bg-slate-50 dark:bg-slate-900/80 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-1">
            <div className="flex items-center gap-2 text-rose-700 dark:text-rose-400 font-bold"><Wrench className="w-4 h-4" /><span>{t('Mobile Service Lab')}</span></div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">{t('Official job sheets with 7-item checklists, auto parts deduction, and warranty tracking.')}</p>
          </div>
          <div className="p-3.5 bg-slate-50 dark:bg-slate-900/80 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-1">
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-bold"><DollarSign className="w-4 h-4" /><span>{t('Daily Cash & Security')}</span></div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">{t('Driver collection reconciliation, Admin Password approvals, and Supervisor read-only lock.')}</p>
          </div>
        </div>
      </div>

      {/* COMPLETE APP FEATURES & INTERACTIVE HELP / TRAINING GUIDE */}
      {(() => {
        const helpTopics: Array<{
          id: string;
          title: string;
          summary: string;
          steps: string[];
        }> = [
          {
            id: 'post_sale',
            title: '1. POST SALE (Billing, Barcode & WhatsApp Bill)',
            summary: 'Fast billing for Mobiles, Watches, Accessories & Repairing with Cash, Card (ATM), Split & Credit payments.',
            steps: [
              'POST SALE खोलें → Barcode / IMEI scan करें या item का नाम लिखकर जोड़ें।',
              'Payment चुनें: CASH, CARD (ATM), SPLIT या CREDIT। Card payment में ATM deduction अपने आप Net Sale में adjust होता है।',
              'Save / Print दबाएं → Invoice खुलते ही हरा "WhatsApp Bill" बटन दबाकर customer के नंबर पर सीधे bill भेज सकते हैं।',
              'नया bill हमेशा Bill History और Reports में सबसे ऊपर दिखता है।',
            ],
          },
          {
            id: 'purchase_expense',
            title: '2. Purchase Entry, Purchase Return & EXPENSE PRODUCT',
            summary: 'Supplier से stock खरीदें, Watch/Mobile/Accessory अलग-अलग maintain करें और Shop Consumables (Bags, Price Rolls) अलग रखें।',
            steps: [
              'Purchase में Supplier चुनें → Items add करें → Save & Post करें। Watch हमेशा Watch Stock में single barcode के साथ जाती है।',
              'Shop के इस्तेमाल वाले सामान (Plastic Bags, Price Rolls, Packaging) के लिए "EXPENSE" बटन दबाकर EXPENSE PRODUCT में add करें — यह normal sale stock से अलग रहता है।',
              'इस्तेमाल होने पर "EXPENSE OUT" दबाएं (stock घटेगा और expense record बनेगा)। गलती होने पर "Cancel & Restore" से stock वापस आ जाएगा।',
              'Purchase Return करने पर stock तुरंत कम होता है और Supplier का payable balance ठीक उतने ही पैसे से घट जाता है।',
            ],
          },
          {
            id: 'cash_closing_atm',
            title: '3. Daily Cash Closing, ATM Card Close & ATM Cash Receive',
            summary: 'हर branch की shift/daily cash closing, ATM Card Cash Close और दूसरे branch से ATM Cash Receive का पूरा हिसाब।',
            steps: [
              'Daily Cash Closing में पूरे दिन की Cash Sale, Card (Net), Cash Return, Expenses और Expected Cash दिखता है।',
              'ATM CARD CASH CLOSE: जब ATM का पैसा दुकान में आ जाए, तब ATM Balance से राशि घटाकर उसी branch के Cash Drawer में जोड़ें (यह Cash Closing या Profit में दो बार count नहीं होता)।',
              'ATM CARD CASH RECEIVE: जब Branch A से Branch B को ATM का पैसा मिले, तो Bill Number और Amount डालें — Sending Branch का Cash कम / ATM बढ़ेगा और Receiving Branch का ATM कम / Cash बढ़ेगा।',
              'Supervisor और Super Admin सभी branches की Cash Closing Approve कर सकते हैं।',
            ],
          },
          {
            id: 'staff_branch',
            title: '4. Staff Creation, Roles & Multi-Branch Isolation',
            summary: 'Super Admin, Branch Admin, Supervisor, Salesman और Driver के लिए strict branch isolation।',
            steps: [
              'Staff Management में नया Staff बनाते समय सिर्फ नाम, Username, Password, Role और Permissions भरें।',
              'Staff बनने के बाद Branch Management → "Staff Branch Assignment" में जाकर Branch assign करें।',
              'Salesman को सिर्फ 1 Branch मिलती है; Supervisor और Driver को "ALL BRANCH" या specific branch दी जा सकती है।',
              'Salesman को Warranty Collection, Warranty Diary और Warranty Paper Creator सीधे खोलने का access मिलता है।',
            ],
          },
          {
            id: 'reports_print',
            title: '5. Reports, Arial Thermal Print, Darkness & Backup',
            summary: '35+ Financial & Stock Reports, Unified Arial Font, Print Darkness (1–5), Offline-First Auto Backup & MDB Restore।',
            steps: [
              'Reports खोलते ही Full-Screen में "Sales & Profit Report" खुलती है। Item-Wise में Payment (CASH/CARD), ATM Gross और Net Sale दिखता है।',
              'सभी prints (Invoice, Cash Close, Shop Money Excess, Warranty, Job Sheet, ATM Slip, Barcode) में एक ही Arial font है। Print Darkness slider (1–5) से print हल्का या गहरा कर सकते हैं।',
              'Printer Settings बदलते ही अपने आप Auto-Save हो जाती हैं (Epson TM-U220, Zebra GC420t, 58/76/80mm)।',
              'Shortcuts: F2 (POS Sale), F3 (Purchase), F5 (Refresh), F7 (Stock), F8 (Reports), F9 (Cash Closing), F11 (Cost Hide/Show), Alt+B (Back)।',
            ],
          },
        ];

        const q = helpSearch.trim().toLowerCase();
        const filteredTopics = q
          ? helpTopics.filter(
              (item) =>
                item.title.toLowerCase().includes(q) ||
                item.summary.toLowerCase().includes(q) ||
                item.steps.some((s) => s.toLowerCase().includes(q))
            )
          : helpTopics;
        const selectedTopic =
          filteredTopics.find((item) => item.id === activeHelpTopic) || filteredTopics[0] || helpTopics[0];

        return (
          <div
            data-erp-help-guide="true"
            className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 shadow-sm space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <HelpCircle className="w-5 h-5 text-[#7D1747] dark:text-[#E9B7C8]" />
                  <span>{t('HELP & Learning Center — MY ERP SHOP Guide')}</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('किसी भी module या feature को समझने के लिए नीचे topic चुनें या search करें।')}
                </p>
              </div>
              <input
                type="search"
                value={helpSearch}
                onChange={(e) => setHelpSearch(e.target.value)}
                placeholder={t('Search help topic (e.g. ATM, Watch, Print, Return)...')}
                className="w-full sm:w-72 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                {filteredTopics.map((topic) => (
                  <button
                    key={topic.id}
                    type="button"
                    onClick={() => setActiveHelpTopic(topic.id)}
                    className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs font-bold transition flex items-center gap-2 ${
                      selectedTopic.id === topic.id
                        ? 'bg-[#7D1747] text-white border-[#7D1747] shadow-sm'
                        : 'bg-slate-50 dark:bg-slate-950/70 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-800 hover:border-[#7D1747]/50'
                    }`}
                  >
                    <BookOpen className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{topic.title}</span>
                  </button>
                ))}
              </div>

              <div className="lg:col-span-2 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <div>
                  <h4 className="text-sm font-black text-slate-900 dark:text-white">{selectedTopic.title}</h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{selectedTopic.summary}</p>
                </div>
                <ol className="space-y-2 text-xs text-slate-800 dark:text-slate-200 list-decimal list-inside">
                  {selectedTopic.steps.map((step, idx) => (
                    <li key={idx} className="leading-relaxed bg-white dark:bg-slate-900 px-3 py-2 rounded-xl border border-slate-200/80 dark:border-slate-800">
                      {step}
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
