# MY ERP SHOP

Offline-First Multi-Branch Retail & Service ERP (React + TypeScript + Vite + Firebase/Firestore + Electron Desktop + Android APK).

- **Current Version:** `v1.10.10`
- **Build Number:** `20261225.11010`
- **Release Date:** `2026-12-25`
- **Channel:** `stable`

## Key Capabilities
- Multi-Branch Strict Data Isolation (Single / Multiple / All Branch access modes)
- POS Billing, Mobile & Watch Purchase/Sales, Repairing & Warranty Service Management
- Daily Cash Closing, Driver Portal, Supervisor & Store Portal, Branch Cash Receipt Vouchers
- Hardware Printing: Epson TM-U220 Direct Receipt, Zebra GC420t 52x25 mm Barcode Labels, A4/A5 Vouchers
- Offline-First Local Storage + Automatic Backup / Rollback + Online / Offline ZIP & EXE Updates

## Latest Updates & Release Changelog

### v1.10.10 (Build 20261225.11010) — 2026-12-25
- Auto-release v1.10.10: fix(ts): add optional model on sticker input and optional printRegLabel/printTaxLabel

### v1.10.9 (Build 20261225.1109) — 2026-12-25
- Auto-release v1.10.9: fix(backup): handle Firestore quota limits and adjust chunk sizes

### v1.10.8 (Build 20261225.1108) — 2026-12-25
- Auto-release v1.10.8: ci: handle unpublished releases gracefully and exclude heavy binaries from hosting

### v1.10.7 (Build 20261225.1107) — 2026-12-25
- Expenses: Auto-included active assigned branch salesmen/staff salaries with strict branch isolation, auto-transfer on branch reassignment (zero double-counting), and Monthly SHOP IN PROFIT / SHOP IN LOSS breakdown (also added to P&L Report); Barcode Defaults: Set default darkness to 13 and font size to 9 (price 9.5, distributor 8.5) across all branches while preserving custom user-locked settings; Bill Auto Fix: Fixed residual ~0.6mm rightward drift and balanced margins/safety padding (1.5mm) with 0.1mm X/Y step controls; Supervisor Vouchers: Removed empty zero-collection auto-reconciled rows from Pending Vouchers / CREATE ALL VOUCHER without deleting any database records; About & Voucher Typography: Role/branch-scoped About screen (no Blue Max fallback) and bold voucher labels with thin normal-weight values; Online Update ZIP & GitHub Safety: Auto-healed legacy OFFLINE-ZIP label for online update ZIPs; added .gitignore rules for 152MB unused chat screenshots, old release ZIPs, binaries, and keys; fixed CI screenshot folder test

### v1.10.6 (Build 20261224.1106) — 2026-12-24
- Added About Software and Software Updates inside Supervisor Portal and Driver Portal; fixed Online Update ZIP history method display (ONLINE) even on older app.asar; fixed Driver Collection & Dashboard branchCashCollections totals for Salesman/All-Branch views; synced GitHub README changelog automatically

### v1.10.5 (Build 20261224.1105) — 2026-12-24
- Driver Collection & Dashboard full Branch Cash Collections sync (including single-branch Salesman auto-reconciliation); Online Update ZIP history label fix

### v1.10.4 (Build 20261224.1104) — 2026-12-24
- Unified single-line clickable BranchSelectorBoxes with pinned All Branches and scroll arrows across Supervisor/Store Portal, Driver Portal (All/Individual/Multiple + manual entry), Admin Dashboard, Driver Collection, Warranty Collection, and Daily Cash Management; Branch Cash Voucher print cleanup (removed Included Cash Receipts from print/preview, QAR. format, selective medium-bold); Daily Cash close auto-sync fix; live Arabic/Hindi/Nepali portal translation fixes.

### v1.10.3 (Build 20261223.1103) — 2026-12-23
- Barcode Label Master Price Fix; 1-Click Direct Update & Auto-Restart + Login Header Update Button; Mobile View & Popover Clipping Fix; Unified Web, Mobile Web & Android Version Sync; AI Studio Proxy Host Support

### v1.10.2 (Build 20261223.1102) — 2026-12-23
- Auto-release v1.10.2: fix(release): preserve existing build number in github workflow

### v1.10.1 (Build 20261223.1101) — 2026-12-23
- Auto-release v1.10.1: chore(release): bump version to 1.10.1 and cleanup AI studio assets

### v1.10.0 (Build 20261223.1100) — 2026-12-23
- Auto-release v1.10.0: ci: generate fallback debug keystore for Android builds

### v1.0.28 (Build 20261222.1028) — 2026-12-22
- Auto-release v1.0.28: fix: deploy Cloudflare website with each desktop release (#29)

### v1.0.27 (Build 20261222.1027) — 2026-12-22
- Auto-release v1.0.27: fix: use public GitHub releases for desktop updates (#28)

### v1.0.26 (Build 20261222.1026) — 2026-12-22
- Auto-release v1.0.26: fix: route desktop updates through Firebase Hosting (#27)

### v1.0.25 (Build 20261222.1025) — 2026-12-22
- Auto-release v1.0.25: feat(version): add centralized version management and auto-bump APIs

### v1.0.24 (Build 20261222.1024) — 2026-12-22
- Supervisor cash closing auto-approval & collection lifecycle, barcode QAR consistency & persistent settings, branch branding fix, and GitHub push auto-version release.

### v1.0.16 (Build 20261213.116) — 2026-12-13
- Reports auto Full Screen on PC + Back button; Item-Wise Sale & card totals show net amount after card fee; Watch purchase keeps Watch department (no duplicate barcode/mobile entries); more PC modules open full display; silent crash-safe PC auto-backup with offline recovery (no startup popup).

### v1.0.13 (Build 20261207.113) — 2026-12-07
- Full-Page Mobile Repairing POS Viewport Fix; Centralized Common Invoice Header across ALL Print Modules (Sales, Shop Access, Daily Closing, Payment Vouchers, Recharge, Reports & Stock Master) with 100% Dynamic Branch Branding; Upgraded Taller & Clearer Shop Access Print; Dashboard Duplicate Bottom Section Cleanup; Alt+S Shortcut Fix (Browser + Electron + Active Branch Auto-Open); Recharge Monthly Closing Automatic Non-Stock Profit Invoice & Single Daily Cash Integration (Duplicate-Protected) + Polished Top Header; Purchase Distributor Enter Navigation & Direct Item Name Focus on New Row.

### v1.0.12 (Build 20261207.112) — 2026-12-07
- Unified ATM/Card Whole-QAR Net Sync across Cashbook, Financials, Invoice & Cash Closing; Full-Page Top-Aligned Mobile Repairing POS; Compact Single-Line Firebase Quota Bar; Responsive Auto-Fit Sidebar with Full Menu Labels & Always-Visible Back Button; Dynamic Branch & Staff Dashboard Quick Functions Grid above Sales Summary (Admin Portal untouched); Strict Super Admin Module Access Enforcement across Sidebar & Dashboard; Card Receipt Print Choice Popup with Separate Sequential Both Copies (Customer Copy then Shop Copy).

### v1.0.11 (Build 20261207.111) — 2026-12-07
- Dedicated Mobile Repairing POS Billing & Strict Repairing-Only Filtering (old & new Repairing bills isolated from Mobile/Watch/Accessories while keeping Main POS untouched); Cash Closing 0.50 QAR ATM/Card Net Reconciliation & Locked A4/A5 Print Alignment; Software Update Online ZIP Download/Install/Restart Root-Cause Fix with Windows EPERM/EBUSY Lock-Safe Swap.

### v1.0.10 (Build 20261207.110) — 2026-12-07
- Old Bills ATM Card Payment Calculation Auto-Sync (whole-QAR half-up Shop Net across Invoice Modal, Sales History, Dashboard, Admin Portal & Reports); Compact Dismissible Firebase Quota Notification (Dashboard never covered); Full Arabic Company Name on Top of Every Bill + Cached Automatic Arabic/Hindi/Nepali Translation; Fixed Thermal Receipt Font, Arabic Unicode & Single-Line ATM Settlement Alignment; Responsive Auto-Fitting Payment Voucher Columns (existing layout preserved); Full Day Cash Closing Only (Shift option removed, any date selectable).

### v1.0.9 (Build 20261207.109) — 2026-12-07
- Automatic Idempotent Historical Data Migration across all branches with pre-migration backup & rollback; Premium Unified Print Design with auto serial numbering (No., Item Name / Product Name, Description / Model, Qty, Price, Discount, Amount) & Zebra GC420t / Epson TM-U220 preservation; ATM Card Whole-QAR Half-Up NET BALANCE Rounding & Cash Closing Synchronization + Actual NET Display across Invoice List, Reports & Admin Portal; Complete Microsoft Access (.mdb) Multi-Table Import & Manual Column Mapping; Online Update ZIP Relaunch & Cache-Busting Fix; Desktop & Mobile Recent Features Functionality Fixes.

### v1.0.8 (Build 20261207.108) — 2026-12-07
- Premium Mobile App UI/UX Redesign + Single-Screen Mobile POS, Premium Admin Portal (Desktop + Mobile), All Branches View-Only Overview & Full Branch Working Mode, Back Button & Navigation History System (Desktop + Mobile + Browser/Android Back), Super Admin Global Access & Firestore Protection, Per-Item Distributor Tracking & Zebra GC420t High-Clarity English/Arabic Barcode Printing.

### v1.0.7 (Build 20261206.107) — 2026-12-06
- Full ERP System Audit: Unified cross-module calculations (Sales, Purchase, Stock, Reports, Monthly Profit), Unified Print Header across all 8 printable modules (Customer Copy untouched), Duplicate Icon cleanup across 10 views, End-to-End Integration & Branch Isolation verification, and my-erp-shop-updates Firebase Hosting update feed.

### v1.0.6 (Build 20261206.106) — 2026-12-06
- ATM/Card Tips (Driver/Staff/Other/Custom) with unchanged Customer Copy, Daily Cash Closing TOTAL ATM PAYMENT & Print Summary, Product Category Wise ATM Reporting, Monthly Income/Profit Final Net accuracy, Warranty Diary module, Shop Money Access, and dependency updates.

### v1.0.5 (Build 20261205.105) — 2026-12-05
- Stale offline-ZIP bundle auto-superseding for v1.0.5 Windows EXE and legacy cache/translation cleanup.

### v1.0.5 (Build 20261203.105) — 2026-12-03
- Fix Cloudflare Workers deployment lockfile mismatch by removing bun.lock and standardizing on npm package-lock.json

### v1.0.4 (Build 20261202.104) — 2026-12-02
- Fix duplicate Invoice Cancel confirmation popup and enforce compact centered content-fitted Liquid Glass dialog sizing

### v1.0.3 (Build 20261202.103) — 2026-12-02
- Apple iOS 26 Liquid Glass UI design, ultra-fast 120-180ms GPU animations, and low-spec PC animation/glass controls

### v1.0.2 (Build 20261201.102) — 2026-12-01
- Complete Online, Offline ZIP, and Offline EXE update system with pre-update safety backups, integrity verification, and automatic rollback protection.
